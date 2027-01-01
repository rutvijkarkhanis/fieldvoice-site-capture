#!/usr/bin/env bash
# Runs the change on a throwaway local Postgres: who can see and write what, the undo, and that nothing existing changes.
# auth and storage are small stand-ins here, not the real Supabase services.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(dirname "$(ls /usr/lib/postgresql/*/bin/initdb | tail -1)"); T=$(mktemp -d); chmod 755 "$T"; RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$T"; RUN=(runuser -u postgres --); }
"${RUN[@]}" "$BIN/initdb" -D "$T/d" -A trust -U postgres >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$T/d" -o "-p 54399 -k $T -c listen_addresses=" -l "$T/log" -w start >/dev/null
trap '"${RUN[@]}" "$BIN/pg_ctl" -D "$T/d" -m immediate stop >/dev/null; rm -rf "${T:?}"' EXIT
P=(psql -h "$T" -p 54399 -U postgres -v ON_ERROR_STOP=1 -qAt)
"${P[@]}" <<'S'
create role anon; create role authenticated; create schema auth; create schema storage; grant usage on schema auth, storage, public to anon, authenticated;
create table auth.users (id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text references storage.buckets, name text); alter table storage.objects enable row level security; grant all on storage.objects to authenticated, anon;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create table public.leads (id uuid primary key, owner_id uuid); alter table public.leads enable row level security; grant all on public.leads to authenticated; create policy own on public.leads for all to authenticated using (owner_id = auth.uid());
alter default privileges in schema public grant all on tables to anon, authenticated; -- as Supabase does
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.leads values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b');
S
"${P[@]}" -1 -f migrations/20270101000000_follow_up_messages.sql
A="set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';" B="set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000b';"
M=00000000-0000-0000-0000-0000000000c1 LA=00000000-0000-0000-0000-0000000000a1 LB=00000000-0000-0000-0000-0000000000b1
is() { local got; got=$("${P[@]}" -c "$2" 2>&1 | tail -1); [ "$got" = "$3" ] && echo "PASS $1" || { echo "FAIL $1: got '$got'"; exit 1; }; }
no() { if "${P[@]}" -c "$2" >/dev/null 2>&1; then echo "FAIL $1: was allowed"; exit 1; else echo "PASS $1"; fi; }
is "own message is saved" "$A insert into follow_up_messages (id, title, body) values ('$M', 'Hello', 'Hi {name}') returning after_days" 3
is "nobody else sees it" "$B select count(*) from follow_up_messages" 0
is "nobody else changes it" "$B with x as (update follow_up_messages set body = 'x' returning 1) select count(*) from x" 0
no "signed out: no reading" "set role anon; select * from follow_up_messages"
no "can't write for someone else" "$A insert into follow_up_messages (owner_id, title, body) values ('00000000-0000-0000-0000-00000000000b', 'x', 'x')"
no "empty message refused" "$A insert into follow_up_messages (title, body) values ('x', '  ')"
is "sent is recorded" "$A insert into follow_up_sends (message_id, lead_id) values ('$M', '$LA') on conflict (message_id, lead_id) do update set sent_at = now() returning 1" 1
is "sending again keeps one record" "$A insert into follow_up_sends (message_id, lead_id) values ('$M', '$LA') on conflict (message_id, lead_id) do update set sent_at = now(); select count(*) from follow_up_sends" 1
no "not for a lead you can't see" "$A insert into follow_up_sends (message_id, lead_id) values ('$M', '$LB')"
no "not with someone else's message" "$B insert into follow_up_sends (message_id, lead_id) values ('$M', '$LB')"
is "own file is stored" "$A insert into storage.objects (bucket_id, name) values ('follow-up-media', '00000000-0000-0000-0000-00000000000a/x.jpg') returning 1" 1
is "nobody else sees the file" "$B select count(*) from storage.objects" 0
no "not into someone else's folder" "$B insert into storage.objects (bucket_id, name) values ('follow-up-media', '00000000-0000-0000-0000-00000000000a/y.jpg')"
is "deleting a lead removes only its record" "$A delete from leads where id = '$LA'; select (select count(*) from follow_up_sends) || ' ' || (select count(*) from follow_up_messages)" "0 1"
no "undo refuses while files are stored" "$(cat rollback/20270101000000_follow_up_messages.down.sql)"
"${P[@]}" -c "delete from storage.objects"; "${P[@]}" -1 -f rollback/20270101000000_follow_up_messages.down.sql
is "undo leaves what was there before" "select count(*) || ' ' || (select count(*) from pg_policies) from leads" "1 1"
