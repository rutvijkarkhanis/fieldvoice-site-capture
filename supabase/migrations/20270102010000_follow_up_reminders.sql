-- Follow-up reminders by email to the person who set the follow-up: the day's list in the morning, and a nudge before a timed call.
-- Each person uses their own Resend key, kept in Vault, and mail only ever goes to the address they sign in with.
-- Adds two tables, five functions and one timer. Changes no existing table, row or policy.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.reminder_settings (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  morning_at time not null default '08:30',
  enabled boolean not null default true,
  last_morning date,
  last_test timestamptz,
  last_error text                               -- why the last run failed; empty when it worked
);
create table public.reminder_sends (
  followup_id uuid not null references public.followups (id) on delete cascade,
  due timestamp not null,                       -- moved to another time: reminded again
  sent_at timestamptz not null default now(),
  primary key (followup_id, due)
);
alter table public.reminder_settings enable row level security;
alter table public.reminder_sends enable row level security;   -- no policy: only the functions below use it
revoke all on public.reminder_settings, public.reminder_sends from anon, authenticated;
grant select on public.reminder_settings to authenticated;
create policy "own reminder settings" on public.reminder_settings for select to authenticated using (owner_id = (select auth.uid()));

create function public.reminder_text(t text) returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') $$;

-- Hands one email to Resend. False when this person has no key or no address.
create function public.reminder_mail(who uuid, subject text, html text) returns boolean language plpgsql security definer set search_path = '' as $$
declare k text; a text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'crm_resend_' || who;
  select email into a from auth.users where id = who;
  if k is null or a is null then return false; end if;
  perform net.http_post(url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'Cunstruct CRM <onboarding@resend.dev>', 'to', jsonb_build_array(a), 'subject', subject, 'html', html));
  return true;
end $$;

create function public.send_follow_up_reminders(at timestamptz default now()) returns integer language plpgsql security definer set search_path = '' as $$
declare s record; n integer := 0; here timestamp := at at time zone 'Asia/Kolkata'; list text; c integer; f record;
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
            order by due_date = here::date desc, due_time nulls last, due_date desc) filter (where true)
          into c, list from (select * from pg_temp.reminder_due order by due_date = here::date desc, due_time nulls last, due_date desc limit 40) d;
        if c = 0 or public.reminder_mail(s.owner_id, case when c = 1 then '1 person to reach today' else c || ' people to reach today' end,
            '<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.45;color:#111"><ul style="list-style:none;padding:0">' || list || '</ul><a href="https://crm.cunstruct.com">Open the CRM</a></div>') then
          update public.reminder_settings set last_morning = here::date where owner_id = s.owner_id; n := n + (c > 0)::int;
        end if;
      end if;
      for f in select * from pg_temp.reminder_due d where d.due_date = here::date and d.due_time is not null and d.due_date + d.due_time between here - interval '5 minutes' and here + interval '20 minutes'
          and not exists (select 1 from public.reminder_sends x where x.followup_id = d.id and x.due = d.due_date + d.due_time) loop
        if public.reminder_mail(s.owner_id, to_char(f.due_time, 'FMHH12:MI AM') || ': ' || f.name, format('<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.45;color:#111"><p style="font-size:20px;font-weight:600">%s</p><p>%s</p><a href="https://crm.cunstruct.com/leads/%s">Open in the CRM</a></div>',
            public.reminder_text(f.name), concat_ws('<br>', nullif(public.reminder_text(f.sub), ''), '<a href="tel:' || f.phone || '">' || f.phone || '</a>', nullif(public.reminder_text(f.note), '')), f.lead_id)) then
          insert into public.reminder_sends values (f.id, f.due_date + f.due_time); n := n + 1;
        end if;
      end loop;
      update public.reminder_settings set last_error = null where owner_id = s.owner_id and last_error is not null;
    exception when others then update public.reminder_settings set last_error = left(sqlerrm, 300) where owner_id = s.owner_id;  -- one person's problem never stops the others
    end;
  end loop;
  return n;
end $$;

-- What the Reminders page calls. `mail_key` is only needed the first time; it can't be read back.
create function public.set_reminders(turn_on boolean, morning time, mail_key text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); had uuid;
begin
  if me is null then raise exception 'sign in first'; end if;
  select id into had from vault.secrets where name = 'crm_resend_' || me;
  if mail_key is not null then
    if mail_key !~ '^re_[A-Za-z0-9_]{10,100}$' then raise exception 'That is not a Resend key. It starts with re_'; end if;
    if had is null then perform vault.create_secret(mail_key, 'crm_resend_' || me); else perform vault.update_secret(had, mail_key); end if;
  elsif had is null and turn_on then raise exception 'Add the Resend key first';
  end if;
  insert into public.reminder_settings (owner_id, morning_at, enabled, last_morning) values (me, morning, turn_on, case when (now() at time zone 'Asia/Kolkata')::time >= morning then (now() at time zone 'Asia/Kolkata')::date end)
    on conflict (owner_id) do update set morning_at = excluded.morning_at, enabled = excluded.enabled;
end $$;
create function public.test_reminder() returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.reminder_settings set last_test = now() where owner_id = auth.uid() and (last_test is null or last_test < now() - interval '30 seconds');
  if not found then raise exception 'Wait half a minute, then try again'; end if;
  return public.reminder_mail(auth.uid(), 'Reminders are working', '<p style="font-family:Helvetica,Arial,sans-serif;font-size:16px">This is where your follow-up reminders will arrive.</p>');
end $$;

revoke all on function public.reminder_text(text), public.reminder_mail(uuid, text, text), public.send_follow_up_reminders(timestamptz), public.set_reminders(boolean, time, text), public.test_reminder() from public, anon, authenticated;
grant execute on function public.set_reminders(boolean, time, text), public.test_reminder() to authenticated;

select cron.schedule('crm-follow-up-reminders', '*/5 * * * *', 'select public.send_follow_up_reminders()');
