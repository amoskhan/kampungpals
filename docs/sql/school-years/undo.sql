-- School years for archived Classes: undo. This deletes every school year that
-- Teachers have given. Put the earlier page back first: the new one can't
-- archive a Class without this column.

begin;

alter table public.classes
  drop column if exists school_year;

commit;

notify pgrst, 'reload schema';
