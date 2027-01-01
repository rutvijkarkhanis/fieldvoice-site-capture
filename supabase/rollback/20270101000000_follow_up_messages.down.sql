-- Removes what 20270101000000_follow_up_messages.sql added, with any saved messages. Refuses while files are stored:
-- empty the follow-up-media bucket in Storage first.
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'follow-up-media') then raise exception 'follow-up-media still holds files'; end if;
end $$;
select set_config('storage.allow_delete_query', 'true', true); -- Supabase otherwise refuses to remove a bucket from SQL
drop policy "follow-up media read" on storage.objects;
drop policy "follow-up media add" on storage.objects;
drop policy "follow-up media remove" on storage.objects;
delete from storage.buckets where id = 'follow-up-media';
drop table public.follow_up_sends;
drop table public.follow_up_messages;
