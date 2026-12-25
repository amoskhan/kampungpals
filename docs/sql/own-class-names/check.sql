-- Each Teacher's own Class names: read-only check. Every row should say ok = true.

select 'Teachers no longer share Class names' as item,
       to_regclass('public.classes_shared_active_name_unique') is null as ok
union all
select 'each Teacher''s active Class names are unique',
       exists (
         select 1 from pg_indexes
         where schemaname = 'public'
           and tablename = 'classes'
           and indexname = 'classes_teacher_active_name_unique'
           and indexdef like 'CREATE UNIQUE INDEX%(teacher_id, lower(%class_name%WHERE (active = true)'
       )
union all
-- This row turns false once reuse-class-names is applied, which is expected.
select 'the older rule, which covers archived Classes, is still there',
       to_regclass('public.classes_teacher_id_class_name_key') is not null;
