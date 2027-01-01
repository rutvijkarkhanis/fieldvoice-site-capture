-- Undo of 20270102000000_lead_who_they_are.sql. Refuses once any of it has been filled in.
do $$ begin
  if exists (select 1 from public.leads where num_nonnulls(person_role, firm_type, project_kinds, city, live_projects, decides) > 0) then raise exception 'details are filled in: export them first'; end if;
end $$;
alter table public.leads drop column person_role, drop column firm_type, drop column project_kinds, drop column city, drop column live_projects, drop column decides;
