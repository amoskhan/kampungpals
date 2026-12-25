-- Reusing an archived Class's name: read-only check. Every row should say ok = true.

select 'archived names can be used again' as item,
       to_regclass('public.classes_teacher_id_class_name_key') is null as ok
union all
select 'each Teacher''s active Class names are still unique',
       to_regclass('public.classes_teacher_active_name_unique') is not null;
