-- Each Teacher's own Class names: undo. Allows only one active Class with each
-- name again, across every Teacher.
--
-- This works only while no two Teachers have an active Class with the same
-- name. Otherwise it stops with an error and changes nothing.

begin;

create unique index if not exists classes_shared_active_name_unique
  on public.classes (lower(trim(class_name)))
  where active = true;

drop index if exists public.classes_teacher_active_name_unique;

commit;
