-- Reusing an archived Class's name: undo. Stops a Teacher using a name twice,
-- even after archiving the Class.
--
-- This works only while no Teacher has two Classes with the same name, active
-- or archived. Otherwise it stops with an error and changes nothing.

begin;

alter table public.classes
  add constraint classes_teacher_id_class_name_key unique (teacher_id, class_name);

commit;
