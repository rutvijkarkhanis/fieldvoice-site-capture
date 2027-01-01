-- Reminders as notifications on the phone (Web Push), free, in place of or beside the email. Same timer, same settings.
-- Adds one table and six functions, and two secrets in Vault; replaces the bodies of three reminder functions. Changes no row and no existing policy.
create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/' and length(endpoint) < 1000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  label text not null default 'Phone' check (length(label) < 40),
  created_at timestamptz not null default now(),
  last_sent timestamptz,
  last_error text
);
create index push_devices_owner on public.push_devices (owner_id);
alter table public.push_devices enable row level security;   -- no policy: only the functions below use it
revoke all on public.push_devices from anon, authenticated;

select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'crm_push_secret');

-- Hands one notification to the crm-push function. False when this person has no phone signed up.
create function public.reminder_push(who uuid, title text, body text, path text, tag text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.push_devices where owner_id = who) then return false; end if;
  perform net.http_post(url := 'https://dkgjsobfljqoggalivzt.supabase.co/functions/v1/crm-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-crm-push', (select decrypted_secret from vault.decrypted_secrets where name = 'crm_push_secret')),
    body := jsonb_build_object('who', who, 'title', title, 'body', body, 'path', path, 'tag', tag), timeout_milliseconds := 15000);
  return true;
end $$;

-- The three below are for the crm-push function alone.
create function public.push_public(fresh jsonb default null) returns text language plpgsql security definer set search_path = '' as $$
declare k jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('crm_push_keys'));
  select decrypted_secret::jsonb into k from vault.decrypted_secrets where name = 'crm_push_keys';
  if k is null and fresh is not null then perform vault.create_secret(fresh::text, 'crm_push_keys'); k := fresh; end if;
  return k->>'public';
end $$;
create function public.push_job(secret text, who uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'crm_push_secret') then return null; end if;
  return jsonb_build_object('keys', (select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'crm_push_keys'),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)), '[]') from public.push_devices d where d.owner_id = who));
end $$;
create function public.push_done(device uuid, gone boolean, error text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if gone then delete from public.push_devices where id = device;
  else update public.push_devices set last_error = left(error, 200), last_sent = case when error is null then now() else last_sent end where id = device; end if;
end $$;

-- What the Reminders page calls.
create function public.add_device(endpoint text, p256dh text, auth text, label text, morning time default '08:30') returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first'; end if;
  insert into public.push_devices as d (owner_id, endpoint, p256dh, auth, label) values (me, add_device.endpoint, add_device.p256dh, add_device.auth, add_device.label)
    on conflict on constraint push_devices_endpoint_key do update set owner_id = me, p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label, last_error = null;
  delete from public.push_devices where owner_id = me and id not in (select id from public.push_devices where owner_id = me order by created_at desc limit 10);
  perform public.set_reminders(true, morning);
end $$;
create function public.my_reminders() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('enabled', coalesce(s.enabled, false), 'morning_at', to_char(coalesce(s.morning_at, '08:30'), 'HH24:MI'), 'last_error', s.last_error,
    'email', exists (select 1 from vault.secrets where name = 'crm_resend_' || auth.uid()),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'label', d.label, 'last_error', d.last_error) order by d.created_at), '[]') from public.push_devices d where d.owner_id = auth.uid()))
  from (select auth.uid() as me) m left join public.reminder_settings s on s.owner_id = m.me $$;

-- The same three as before, now also to the phone.
create or replace function public.send_follow_up_reminders(at timestamptz default now()) returns integer language plpgsql security definer set search_path = '' as $$
declare s record; n integer := 0; here timestamp := at at time zone 'Asia/Kolkata'; list text; short text; c integer; ok boolean; mailed boolean; f record;
begin
  for s in select r.* from public.reminder_settings r where r.enabled loop
    begin
      -- the next follow-up of each lead (its time is stored as text on production); dates copied over from FieldVoice don't count
      create temp table if not exists reminder_due (id uuid, lead_id uuid, due_date date, due_time time, note text, name text, sub text, phone text) on commit drop;
      truncate pg_temp.reminder_due;
      insert into pg_temp.reminder_due
        select distinct on (u.lead_id) u.id, u.lead_id, u.due_date, case when u.due_time::text ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]' then left(u.due_time::text, 5)::time end, left(u.reminder_notes, 200), coalesce(l.contact_name, l.architect_name, l.site_name),
          nullif(concat_ws(', ', l.person_role, coalesce(l.company_name, nullif(l.site_name, coalesce(l.contact_name, l.architect_name)))), ''), nullif(regexp_replace(coalesce(l.contact_phone, ''), '[^0-9+]', '', 'g'), '')
        from public.followups u join public.leads l on l.id = u.lead_id
        where u.user_id = s.owner_id and u.status = 'Pending' and u.due_date <= here::date
          and not exists (select 1 from public.activities a where a.lead_id = u.lead_id and a.activity_type = 'Copied from FieldVoice' and a.created_at >= u.created_at)
        order by u.lead_id, u.due_date, u.due_time nulls last;
      if here::time >= s.morning_at and s.last_morning is distinct from here::date then
        select count(*), string_agg(format('<li style="margin:0 0 14px"><a href="https://crm.cunstruct.com/leads/%s" style="color:#111;font-weight:600;font-size:18px">%s</a><br>%s</li>', lead_id, public.reminder_text(name),
            concat_ws('<br>', nullif(public.reminder_text(sub), ''), case when due_date < here::date then 'Was due ' || to_char(due_date, 'FMDD Mon') when due_time is not null then 'Today at ' || to_char(due_time, 'FMHH12:MI AM') else 'Today' end, '<a href="tel:' || phone || '">' || phone || '</a>')), ''
            order by due_date = here::date desc, due_time nulls last, due_date desc) filter (where true),
            string_agg(name || case when due_date = here::date and due_time is not null then ', ' || to_char(due_time, 'FMHH12:MI AM') else '' end, E'\n' order by due_date = here::date desc, due_time nulls last, due_date desc) filter (where row <= 4)
          into c, list, short from (select *, row_number() over (order by due_date = here::date desc, due_time nulls last, due_date desc) as row from pg_temp.reminder_due limit 40) d;
        ok := c = 0;
        if c > 0 then
          ok := public.reminder_push(s.owner_id, case when c = 1 then '1 person to reach today' else c || ' people to reach today' end, short || case when c > 4 then E'\nand ' || c - 4 || ' more' else '' end, '/', 'today');
          mailed := public.reminder_mail(s.owner_id, case when c = 1 then '1 person to reach today' else c || ' people to reach today' end,
            '<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.45;color:#111"><ul style="list-style:none;padding:0">' || list || '</ul><a href="https://crm.cunstruct.com">Open the CRM</a></div>');
          ok := ok or mailed;
        end if;
        if ok then
          update public.reminder_settings set last_morning = here::date where owner_id = s.owner_id; n := n + (c > 0)::int;
        end if;
      end if;
      for f in select * from pg_temp.reminder_due d where d.due_date = here::date and d.due_time is not null and d.due_date + d.due_time between here - interval '5 minutes' and here + interval '20 minutes'
          and not exists (select 1 from public.reminder_sends x where x.followup_id = d.id and x.due = d.due_date + d.due_time) loop
        ok := public.reminder_push(s.owner_id, to_char(f.due_time, 'FMHH12:MI AM') || ': ' || f.name, concat_ws(E'\n', f.sub, f.phone, f.note), '/leads/' || f.lead_id, f.id::text);
        mailed := public.reminder_mail(s.owner_id, to_char(f.due_time, 'FMHH12:MI AM') || ': ' || f.name, format('<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.45;color:#111"><p style="font-size:20px;font-weight:600">%s</p><p>%s</p><a href="https://crm.cunstruct.com/leads/%s">Open in the CRM</a></div>',
            public.reminder_text(f.name), concat_ws('<br>', nullif(public.reminder_text(f.sub), ''), '<a href="tel:' || f.phone || '">' || f.phone || '</a>', nullif(public.reminder_text(f.note), '')), f.lead_id));
        if ok or mailed then
          insert into public.reminder_sends values (f.id, f.due_date + f.due_time); n := n + 1;
        end if;
      end loop;
      update public.reminder_settings set last_error = null where owner_id = s.owner_id and last_error is not null;
    exception when others then update public.reminder_settings set last_error = left(sqlerrm, 300) where owner_id = s.owner_id;  -- one person's problem never stops the others
    end;
  end loop;
  return n;
end $$;
create or replace function public.set_reminders(turn_on boolean, morning time, mail_key text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); had uuid;
begin
  if me is null then raise exception 'sign in first'; end if;
  select id into had from vault.secrets where name = 'crm_resend_' || me;
  if mail_key is not null then
    if mail_key !~ '^re_[A-Za-z0-9_]{10,100}$' then raise exception 'That is not a Resend key. It starts with re_'; end if;
    if had is null then perform vault.create_secret(mail_key, 'crm_resend_' || me); else perform vault.update_secret(had, mail_key); end if;
  elsif had is null and turn_on and not exists (select 1 from public.push_devices where owner_id = me) then raise exception 'Turn on notifications on your phone first';
  end if;
  insert into public.reminder_settings (owner_id, morning_at, enabled, last_morning) values (me, morning, turn_on, case when (now() at time zone 'Asia/Kolkata')::time >= morning then (now() at time zone 'Asia/Kolkata')::date end)
    on conflict (owner_id) do update set morning_at = excluded.morning_at, enabled = excluded.enabled;
end $$;
create or replace function public.test_reminder() returns boolean language plpgsql security definer set search_path = '' as $$
declare ok boolean; mailed boolean;
begin
  update public.reminder_settings set last_test = now() where owner_id = auth.uid() and (last_test is null or last_test < now() - interval '30 seconds');
  if not found then raise exception 'Wait half a minute, then try again'; end if;
  ok := public.reminder_push(auth.uid(), 'Reminders are working', 'This is how your follow-ups will arrive.', '/', 'test');
  mailed := public.reminder_mail(auth.uid(), 'Reminders are working', '<p style="font-family:Helvetica,Arial,sans-serif;font-size:16px">This is where your follow-up reminders will arrive.</p>');
  return ok or mailed;
end $$;

revoke all on function public.reminder_push(uuid, text, text, text, text), public.push_public(jsonb), public.push_job(text, uuid), public.push_done(uuid, boolean, text), public.add_device(text, text, text, text, time), public.my_reminders() from public, anon, authenticated;
grant execute on function public.push_public(jsonb), public.push_job(text, uuid), public.push_done(uuid, boolean, text) to service_role;
grant execute on function public.add_device(text, text, text, text, time), public.my_reminders() to authenticated;
