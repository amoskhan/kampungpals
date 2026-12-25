-- Reusing an archived Class's name (issue #75).
--
-- Removes the older rule that a Teacher can never use a Class name twice, even
-- after archiving it. A Teacher still can't have two active Classes with the
-- same name: own-class-names must be applied first, and this checks that it is.
-- No rows change.
-- Run by hand in the Supabase SQL editor, then run check.sql.

begin;

do $$
begin
  if to_regclass('public.classes_teacher_active_name_unique') is null then
    raise exception 'Run docs/sql/own-class-names/apply.sql first.';
  end if;
end;
$$;

alter table public.classes
  drop constraint if exists classes_teacher_id_class_name_key;

commit;
