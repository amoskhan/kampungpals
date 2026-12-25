-- Each Teacher's own Class names (issue #72).
--
-- The live database lets only one active Class have each name, across every
-- Teacher, so a second Teacher can't create a TG1. This makes the rule apply to
-- each Teacher separately. A Teacher still can't have two active Classes with
-- the same name, ignoring capitals and outer spaces.
--
-- No rows change. The new rule is looser than the old one, so existing Classes
-- can't break it. The older rule classes_teacher_id_class_name_key, which also
-- covers archived Classes, stays until issue #75.
-- Run by hand in the Supabase SQL editor, then run check.sql.

begin;

create unique index if not exists classes_teacher_active_name_unique
  on public.classes (teacher_id, lower(trim(class_name)))
  where active = true;

drop index if exists public.classes_shared_active_name_unique;

commit;
