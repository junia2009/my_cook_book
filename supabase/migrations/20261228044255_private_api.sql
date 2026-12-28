-- Only the invoker entry point belongs in the Data API. Storage policies
-- reference functions by OID and keep their binding across the schema move.
create schema cookbook_api;
revoke all on schema cookbook_api from public, anon, authenticated;
grant usage on schema cookbook_api to authenticated;
alter function public.can_read_photo(text) set schema cookbook_api;
alter function public.cook(text,jsonb) set schema cookbook_api;
revoke all on function cookbook_api.cook(text,jsonb), cookbook_api.can_read_photo(text) from public, anon;
grant execute on function cookbook_api.cook(text,jsonb), cookbook_api.can_read_photo(text) to authenticated;

create function public.cook(action text, args jsonb default '{}')
 returns jsonb language sql security invoker set search_path='' as $$
 select cookbook_api.cook(action,args)
$$;
revoke all on function public.cook(text,jsonb) from public,anon;
grant execute on function public.cook(text,jsonb) to authenticated;

alter table cookbook.audit add column id bigint generated always as identity primary key;
create index books_owner_idx on cookbook.books(owner);
create index members_person_idx on cookbook.members(person);
create index uploads_book_idx on cookbook.uploads(book);
create index uploads_person_time_idx on cookbook.uploads(person,created);
create index audit_actor_event_time_idx on cookbook.audit(actor,event,at);
