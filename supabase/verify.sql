-- Run as project admin after migrations. Returns booleans only.
select
  exists(select from cookbook.creators) as has_creator,
  (select count(*)=7 and bool_and(c.relrowsecurity)
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='cookbook' and c.relkind='r') as private_tables_rls,
  not has_schema_privilege('anon','cookbook','USAGE')
    and not has_schema_privilege('authenticated','cookbook','USAGE') as no_direct_access,
  not has_function_privilege('anon','public.cook(text,jsonb)','EXECUTE')
    and has_function_privilege('authenticated','public.cook(text,jsonb)','EXECUTE') as authenticated_rpc,
  not exists(select from pg_proc where oid='public.cook(text,jsonb)'::regprocedure and prosecdef)
    and not has_schema_privilege('anon','cookbook_api','USAGE')
    and has_schema_privilege('authenticated','cookbook_api','USAGE')
    and to_regprocedure('public.can_read_photo(text)') is null as private_implementations,
  not has_function_privilege('anon','public.cook_cleanup(text[])','EXECUTE')
    and not has_function_privilege('authenticated','public.cook_cleanup(text[])','EXECUTE')
    and has_function_privilege('service_role','public.cook_cleanup(text[])','EXECUTE') as cleanup_restricted,
  exists(select from storage.buckets where id='cookbook' and public=false
    and file_size_limit=524288 and allowed_mime_types=array['image/jpeg']::text[]) as private_bucket,
  exists(select from pg_policies where schemaname='storage' and tablename='objects'
    and policyname='cookbook_view' and cmd='SELECT' and roles=array['authenticated']::name[]) as photo_policy;
