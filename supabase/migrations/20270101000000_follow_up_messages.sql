-- Saved follow-up messages with photos, videos and PDFs, and which lead has had which message.
-- Adds two tables and one private storage bucket. Changes no existing table, row or policy.
create table public.follow_up_messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  after_days integer not null default 3 check (after_days between 0 and 365),
  status text,                                  -- null: any stage of the deal
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index follow_up_messages_owner on public.follow_up_messages (owner_id, after_days);

create table public.follow_up_sends (
  message_id uuid not null references public.follow_up_messages (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (message_id, lead_id)
);
create index follow_up_sends_lead on public.follow_up_sends (lead_id);

alter table public.follow_up_messages enable row level security;
alter table public.follow_up_sends enable row level security;
revoke all on public.follow_up_messages, public.follow_up_sends from anon;
grant select, insert, update, delete on public.follow_up_messages, public.follow_up_sends to authenticated;

create policy "own follow-up messages" on public.follow_up_messages for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- Only for a message of your own and a lead you can already see.
create policy "own follow-up sends" on public.follow_up_sends for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.follow_up_messages m where m.id = message_id and m.owner_id = (select auth.uid()))
    and exists (select 1 from public.leads l where l.id = lead_id));

-- Private: files open only for the signed-in person whose folder they are in.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('follow-up-media', 'follow-up-media', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'video/mp4', 'video/quicktime', 'application/pdf']);
create policy "follow-up media read" on storage.objects for select to authenticated
  using (bucket_id = 'follow-up-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "follow-up media add" on storage.objects for insert to authenticated
  with check (bucket_id = 'follow-up-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "follow-up media remove" on storage.objects for delete to authenticated
  using (bucket_id = 'follow-up-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
