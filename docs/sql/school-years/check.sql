-- School years for archived Classes: read-only check. Every row should say ok = true.

select 'a Class can have a school year' as item,
       exists (
         select 1 from information_schema.columns
         where table_schema = 'public'
           and table_name = 'classes'
           and column_name = 'school_year'
           and data_type = 'integer'
           and is_nullable = 'YES'
       ) as ok
union all
select 'only real years are allowed',
       exists (
         select 1 from pg_constraint
         where conrelid = 'public.classes'::regclass
           and conname = 'classes_school_year_check'
       )
union all
select 'Teachers can save it',
       has_table_privilege('authenticated', 'public.classes', 'update');
