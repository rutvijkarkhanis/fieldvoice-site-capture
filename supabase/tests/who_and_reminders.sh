#!/usr/bin/env bash
# Runs both changes on a throwaway local Postgres. auth, vault, net and cron are small stand-ins, so no mail is sent.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(dirname "$(ls /usr/lib/postgresql/*/bin/initdb | tail -1)"); T=$(mktemp -d); chmod 755 "$T"; RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$T"; RUN=(runuser -u postgres --); }
"${RUN[@]}" "$BIN/initdb" -D "$T/d" -A trust -U postgres >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$T/d" -o "-p 54397 -k $T -c listen_addresses=" -l "$T/log" -w start >/dev/null
trap '"${RUN[@]}" "$BIN/pg_ctl" -D "$T/d" -m immediate stop >/dev/null; rm -rf "${T:?}"' EXIT
P=(psql -h "$T" -p 54397 -U postgres -v ON_ERROR_STOP=1 -qAt)
"${P[@]}" <<'S'
create role anon; create role authenticated; create schema auth; create schema vault; create schema net; create schema cron; grant usage on schema auth, public to anon, authenticated;
create table auth.users (id uuid primary key, email text); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text); create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(a text, b text) returns uuid language sql as $$ insert into vault.secrets (name, secret) values (b, a) returning id $$;
create function vault.update_secret(a uuid, b text) returns void language sql as $$ update vault.secrets set secret = b where id = a $$;
create table net.sent (id serial, url text, headers jsonb, body jsonb); create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.sent (url, headers, body) values ($1, $4, $2) returning id $$;
create table cron.job (jobname text, schedule text, command text); create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a, b, c); select 1::bigint $$; create function cron.unschedule(a text) returns boolean language sql as $$ delete from cron.job where jobname = a; select true $$;
create table public.leads (id uuid primary key default gen_random_uuid(), owner_id uuid, site_name text not null, contact_name text, architect_name text, company_name text, contact_phone text); alter table public.leads enable row level security; grant all on public.leads to authenticated; create policy own on public.leads for all to authenticated using (owner_id = auth.uid());
create table public.followups (id uuid primary key default gen_random_uuid(), lead_id uuid references public.leads on delete cascade, user_id uuid, due_date date, due_time text, reminder_notes text, status text default 'Pending', created_at timestamptz default now());
create table public.activities (id serial, lead_id uuid, activity_type text, created_at timestamptz default now());
alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'a@example.com'), ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.leads (id, owner_id, site_name) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Before');
S
grep -v '^create extension' migrations/20270102010000_follow_up_reminders.sql > "$T/r.sql"; "${P[@]}" -1 -f migrations/20270102000000_lead_who_they_are.sql; "${P[@]}" -1 -f "$T/r.sql"
Aid=00000000-0000-0000-0000-00000000000a; A="set role authenticated; set test.uid = '$Aid';" B="set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000b';"
is() { local got; got=$("${P[@]}" -c "$2" 2>&1 | tail -1); [ "$got" = "$3" ] && echo "PASS $1" || { echo "FAIL $1: got '$got'"; exit 1; }; }
no() { if "${P[@]}" -c "$2" >/dev/null 2>&1; then echo "FAIL $1: was allowed"; exit 1; else echo "PASS $1"; fi; }
is "who they are is saved" "$A insert into leads (owner_id, site_name, person_role, firm_type, project_kinds, city, live_projects, decides) values ('$Aid', 'x', 'Director', 'Contractor', '{Homes,Offices}', 'Pune', 4, 'Yes') returning project_kinds[2]" Offices
is "a lead from before has them empty" "select num_nonnulls(person_role, firm_type, project_kinds, city, live_projects, decides) from leads where site_name = 'Before'" 0
no "reminders need a key" "$A select set_reminders(true, '08:30')"; no "a wrong key is refused" "$A select set_reminders(true, '08:30', 'hello')"; no "signed out can't" "set role anon; select set_reminders(true, '08:30', 're_abcdefghijklmnop')"
"${P[@]}" -c "$A select set_reminders(true, '08:30', 're_abcdefghijklmnop')" >/dev/null
is "settings are seen by their owner" "$A select enabled from reminder_settings" t; is "and by nobody else" "$B select count(*) from reminder_settings" 0
no "nobody reads the send function" "$A select send_follow_up_reminders()"; no "nobody mails as someone else" "$B select reminder_mail('$Aid', 'x', 'x')"; no "the key can't be read" "$A select * from vault.decrypted_secrets"
"${P[@]}" <<S
update reminder_settings set last_morning = null;
insert into leads (id, owner_id, site_name, contact_name, company_name, person_role, contact_phone) values ('00000000-0000-0000-0000-0000000000c1', '$Aid', 'S', 'Anita <b>', 'Tara & Co', 'Director', '98765 43210'), ('00000000-0000-0000-0000-0000000000c2', '$Aid', 'Late one', null, null, null, null), ('00000000-0000-0000-0000-0000000000c3', '$Aid', 'Old FieldVoice', null, null, null, null), ('00000000-0000-0000-0000-0000000000c4', '$Aid', 'Tomorrow', null, null, null, null);
insert into followups (lead_id, user_id, due_date, due_time, created_at) values ('00000000-0000-0000-0000-0000000000c1', '$Aid', '2027-01-02', '11:00', '2027-01-01'), ('00000000-0000-0000-0000-0000000000c2', '$Aid', '2026-12-30', null, '2026-12-01'), ('00000000-0000-0000-0000-0000000000c3', '$Aid', '2026-06-01', null, '2026-05-01'), ('00000000-0000-0000-0000-0000000000c4', '$Aid', '2027-01-03', null, '2027-01-01');
insert into activities (lead_id, activity_type, created_at) values ('00000000-0000-0000-0000-0000000000c3', 'Copied from FieldVoice', '2027-01-01');
S
go() { echo "select send_follow_up_reminders('2027-01-02 $1+05:30')"; }
is "nothing before the morning time" "$(go 08:25)" 0
is "the morning list goes once" "$(go 08:30)" 1; is "not twice" "$(go 08:35)" 0
is "to the sign-in address, with the day's people" "select body->'to'->>0 || ' ' || (body->>'subject') from net.sent order by id desc limit 1" "a@example.com 2 people to reach today"
is "names are safe, today first, old and tomorrow's left out" "select (strpos(h, 'Anita &lt;b&gt;') > 0 and strpos(h, 'Director, Tara &amp; Co') > 0 and strpos(h, 'Today at 11:00 AM') between 1 and strpos(h, 'Was due 30 Dec') and strpos(h, 'FieldVoice') = 0 and strpos(h, 'Tomorrow') = 0)::text from (select body->>'html' h from net.sent order by id desc limit 1) x" true
is "no nudge half an hour before" "$(go 10:30)" 0; is "a nudge before the call" "$(go 10:40)" 1; is "once" "$(go 10:45)" 0
is "the nudge says when and who" "select body->>'subject' from net.sent order by id desc limit 1" "11:00 AM: Anita <b>"
"${P[@]}" -c "update followups set due_time = '15:00' where due_time = '11:00'"; is "a moved call is nudged again" "$(go 14:45)" 1
is "the next morning it goes again" "$(go 08:31 | sed s/01-02/01-03/)" 1
is "a test mail can be sent" "$A select test_reminder()" t; no "but not over and over" "$A select test_reminder()"
"${P[@]}" -c "$A select set_reminders(false, '08:30')" >/dev/null; is "off means off" "$(go 08:31 | sed s/01-02/01-04/)" 0
# ---- notifications on the phone
"${P[@]}" -c "create role service_role" ; "${P[@]}" -1 -f migrations/20270103000000_phone_notifications.sql >/dev/null
KEY=$(printf 'B%.0s' $(seq 87)); AU=$(printf 'a%.0s' $(seq 22)); add() { echo "select add_device('$1', '$KEY', '$AU', 'iPhone')"; }
"${P[@]}" -c "delete from vault.secrets where name like 'crm_resend%'; delete from reminder_settings; delete from reminder_sends; update followups set due_time = '11:00', due_date = '2027-02-02' where due_time = '15:00'" >/dev/null
no "a phone needs a sign-in" "set role anon; $(add https://web.push.apple.com/x)"; no "only real push services" "$A $(add https://evil.example/x)"; no "still needs a phone or a key" "$A select set_reminders(true, '08:30')"
"${P[@]}" -c "$A $(add https://web.push.apple.com/one)" >/dev/null; is "signing up a phone turns reminders on" "$A select my_reminders()->>'enabled' || jsonb_array_length(my_reminders()->'devices')" true1; is "nobody else sees it" "$B select my_reminders()->>'enabled' || jsonb_array_length(my_reminders()->'devices')" false0
no "the phone's address can't be read" "$A select * from push_devices"; no "the sending job can't be read" "$A select push_job('', '$Aid')"; no "nobody notifies someone else" "$B select reminder_push('$Aid', 'x', 'x', '/', 'x')"
"${P[@]}" -c "update reminder_settings set last_morning = null; truncate net.sent" >/dev/null
feb() { go "$1" | sed s/01-02/02-02/; }; is "the morning list goes to the phone, without any email key" "$(feb 08:30)" 1; is "once" "$(feb 08:35)" 0
is "it names the people, today first" "select body->>'title' || '|' || split_part(body->>'body', E'\n', 1) || '|' || (body->>'path') || '|' || (headers->>'x-crm-push' = (select secret from vault.secrets where name = 'crm_push_secret')) from net.sent" "3 people to reach today|Anita <b>, 11:00 AM|/|true"
is "and a nudge before the call, opening that person" "$(feb 10:41)" 1; is "with the time" "select (body->>'title') || (body->>'path') from net.sent order by id desc limit 1" "11:00 AM: Anita <b>/leads/00000000-0000-0000-0000-0000000000c1"; is "one nudge" "$(feb 10:46)" 0
S="set role service_role;"; is "keys are made once" "$S select push_public('{\"public\":\"p1\",\"private\":\"d1\"}'); select push_public('{\"public\":\"p2\",\"private\":\"d2\"}')" p1
is "a wrong secret gets nothing" "$S select coalesce(push_job('guess', '$Aid')::text, 'none')" none; is "the right one gets the phones" "select push_job((select secret from vault.secrets where name = 'crm_push_secret'), '$Aid')->'devices'->0->>'endpoint'" https://web.push.apple.com/one
"${P[@]}" -c "select push_done(id, false, '403 BadJwtToken') from push_devices" >/dev/null; is "a problem is shown" "$A select my_reminders()->'devices'->0->>'last_error'" "403 BadJwtToken"; "${P[@]}" -c "select push_done(id, true, '410') from push_devices" >/dev/null; is "a phone that left is forgotten" "$A select jsonb_array_length(my_reminders()->'devices')" 0
"${P[@]}" -c "$A $(add https://web.push.apple.com/two)" >/dev/null; "${P[@]}" -c "$B $(add https://web.push.apple.com/two)" >/dev/null; is "one phone belongs to whoever signed in last" "$A select jsonb_array_length(my_reminders()->'devices')" 0
"${P[@]}" -1 -f rollback/20270103000000_phone_notifications.down.sql >/dev/null; is "phones can be undone, email still works" "$A select set_reminders(true, '08:30', 're_abcdefghijklmnop'); select enabled from reminder_settings" t
"${P[@]}" -1 -f rollback/20270102010000_follow_up_reminders.down.sql >/dev/null; is "reminders can be undone" "select (to_regclass('reminder_settings') is null and (select count(*) from cron.job) + (select count(*) from vault.secrets) = 0)::text" true
if "${P[@]}" -1 -f rollback/20270102000000_lead_who_they_are.down.sql >/dev/null 2>&1; then echo "FAIL undo dropped filled-in details"; exit 1; else echo "PASS the undo refuses to drop filled-in details"; fi
"${P[@]}" -c "delete from leads where firm_type is not null or person_role is not null"; "${P[@]}" -1 -f rollback/20270102000000_lead_who_they_are.down.sql; is "empty details can be undone" "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'leads' and column_name = 'firm_type'" 0
