-- From a business card: the person's email, and where the card was collected ("FOAID Delhi 2026").
-- Adds two empty columns to leads. Changes no existing row, column or policy.
alter table public.leads
  add column email text,
  add column met_at text;
