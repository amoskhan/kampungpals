-- School years for archived Classes (issue #74).
--
-- Adds an optional school year to a Class, which the Teacher gives when
-- archiving it. Classes that are already archived have none. The page that is
-- live before this change ignores the new column.
-- Run by hand in the Supabase SQL editor, then run check.sql.

begin;

alter table public.classes
  add column if not exists school_year integer;

alter table public.classes
  drop constraint if exists classes_school_year_check;

alter table public.classes
  add constraint classes_school_year_check
  check (school_year between 2000 and 2099);

commit;

-- Lets the app see the new column straight away.
notify pgrst, 'reload schema';
