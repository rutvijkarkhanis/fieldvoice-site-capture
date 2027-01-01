-- Who a lead is: their role, the kind of firm, and what that firm does. For finding and sorting people.
-- Adds six empty columns to leads. Changes no existing row, column or policy.
alter table public.leads
  add column person_role text,
  add column firm_type text,
  add column project_kinds text[],
  add column city text,
  add column live_projects integer check (live_projects >= 0),
  add column decides text;
