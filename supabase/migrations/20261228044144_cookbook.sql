begin;
create schema cookbook;
revoke all on schema cookbook from public, anon, authenticated;

-- Only initial book creators need operator approval. Invitees need none.
create table cookbook.creators(email text primary key);
create table cookbook.books (
 id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users,
 name text not null check (length(trim(name)) between 1 and 70)
);
create table cookbook.members (
 book uuid references cookbook.books on delete cascade, person uuid references auth.users on delete cascade,
 access text not null check (access in ('edit','read')), primary key(book,person)
);
create table cookbook.invites (
 id uuid primary key default gen_random_uuid(), book uuid not null references cookbook.books on delete cascade,
 email text not null check(length(email) between 3 and 254), access text not null check(access in ('edit','read')),
 digest bytea unique not null, expires timestamptz not null default now()+interval '72 hours', unique(book,email)
);
create table cookbook.recipes (
 id uuid primary key default gen_random_uuid(), book uuid not null references cookbook.books on delete cascade,
 data jsonb not null, previous jsonb, version integer not null default 1,
 changed timestamptz not null default now(), author uuid not null, deleted timestamptz
);
create index on cookbook.recipes(book);
create table cookbook.uploads (
 path text primary key, book uuid references cookbook.books on delete cascade,
 person uuid not null, created timestamptz default now()
);
create table cookbook.audit (
 book uuid, actor uuid, event text, target uuid, at timestamptz default now()
);
do $$
declare t text;
begin
 foreach t in array array['creators','books','members','invites','recipes','uploads','audit'] loop
 execute format('alter table cookbook.%I enable row level security', t);
 end loop;
end $$;

create function cookbook.role_for(b uuid, u uuid) returns text language sql stable
 set search_path='' as $$
 select case when owner=u then 'owner' else
 (select access from cookbook.members where book=b and person=u) end
 from cookbook.books where id=b
$$;

create function cookbook.photos(d jsonb) returns setof text language sql immutable
 set search_path='' as $$
 select d->>'cover' union select d->>'thumb' union
 select value->>'photo' from jsonb_array_elements(d->'steps')
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('cookbook','cookbook',false,524288,array['image/jpeg']);

create function public.can_read_photo(filename text) returns boolean language sql
 stable security definer set search_path='' as $$
 select exists(select 1 from cookbook.uploads p join cookbook.recipes r on r.book=p.book
 where p.path=filename and cookbook.role_for(p.book,auth.uid()) is not null
 and (r.deleted is null or (r.deleted>now()-interval '30 days' and cookbook.role_for(p.book,auth.uid())='owner'))
 and (filename in (select cookbook.photos(r.data)) or
 (cookbook.role_for(p.book,auth.uid())='owner' and filename in (select cookbook.photos(r.previous)))))
$$;
revoke all on function public.can_read_photo from public, anon;
grant execute on function public.can_read_photo to authenticated;
create policy cookbook_view on storage.objects for select to authenticated
 using (bucket_id='cookbook' and public.can_read_photo(name));

create function cookbook.bytes_used() returns bigint language sql stable set search_path='' as $$
 select (select coalesce(sum(coalesce((o.metadata->>'size')::bigint,524288)),0)
    from cookbook.uploads up left join storage.objects o on o.bucket_id='cookbook' and o.name=up.path)::bigint
$$;

-- The caller cannot choose an identity or write to tables directly.
create function public.cook(action text, args jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); b uuid:=(args->>'book')::uuid; k uuid:=(args->>'id')::uuid;
 a text; mail text; target_mail text:=lower(trim(args->>'email')); result jsonb;
 token_hash bytea:=sha256(convert_to(args->>'token','UTF8'));
 d jsonb:=args->'data'; rec cookbook.recipes; inv cookbook.invites; path_key text;
begin
 if u is null then raise exception '認証が必要です'; end if;
 select lower(i.identity_data->>'email') into mail from auth.identities i
 join auth.users au on au.id=i.user_id
 where i.user_id=u and i.provider='google' and i.identity_data->>'email_verified'='true'
 and lower(au.email)=lower(i.identity_data->>'email');
 if mail is null then raise exception 'Google アカウントを確認してください'; end if;
 if action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'role',cookbook.role_for(id,u)) order by name,id),'[]')
   into result from cookbook.books where cookbook.role_for(id,u) is not null;
  return result;
 elsif action='create' then
  if not exists(select from cookbook.creators where email=mail) then
   raise exception '料理本の作成には管理者の登録が必要です。招待された方はリンクから参加できます。'; end if;
  if (select count(*) from cookbook.books where owner=u)>=30 then raise exception '作成上限です'; end if;
  insert into cookbook.books(name,owner) values(trim(args->>'name'),u) returning id into b;
  return to_jsonb(b);
 elsif action='accept' then
  select book into b from cookbook.invites where digest=token_hash and email=mail;
 end if;
 perform 1 from cookbook.books where id=b for update;
 a:=cookbook.role_for(b,u);
 if action='accept' then
  delete from cookbook.invites where book=b and digest=token_hash and email=mail and expires>clock_timestamp() returning * into inv;
  if not found or a is not null then raise exception '招待を確認できません。宛先と期限をご確認ください'; end if;
  insert into cookbook.members values(b,u,inv.access);
  insert into cookbook.audit values(b,u,action,u,now());
  return to_jsonb(b);
 end if;
 if a is null then raise exception 'この料理本は開けません'; end if;
 if action='open' then
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'version',version,'changed',changed,
  'author',coalesce(au.raw_user_meta_data->>'full_name','メンバー'),'data',data,
  'deleted',deleted,'previous',case when a='owner' then previous end) order by changed desc),'[]')
  into result from cookbook.recipes r left join auth.users au on au.id=r.author
  where book=b and (deleted is null or (a='owner' and deleted>now()-interval '30 days'));
  return jsonb_build_object('role',a,'recipes',result,'storageWarning',case when a='owner' then cookbook.bytes_used()>=800000000 else false end,'name',(select name from cookbook.books where id=b));
 elsif action='leave' and a<>'owner' then
  delete from cookbook.members where person=u and book=b;
  delete from cookbook.invites where email=mail and book=b;
  k:=u;
 elsif action in ('reserve','save') and a in ('owner','edit') then
  if action='reserve' then
   perform pg_advisory_xact_lock(287154);
   if (select count(*) from cookbook.uploads where person=u and created>now()-interval '1 hour')>=100
    or cookbook.bytes_used()>899475712 then raise exception '写真の保存上限です'; end if;
   path_key:=b::text||'/'||gen_random_uuid()::text||'.jpg';
   insert into cookbook.uploads(path,book,person) values(path_key,b,u);
   return to_jsonb(path_key);
  end if;
  if not coalesce(jsonb_typeof(d)='object' and octet_length(d::text)<64000
   and jsonb_typeof(d->'title')='string' and length(trim(d->>'title')) between 1 and 100
   and jsonb_array_length(d->'ingredients') between 1 and 100
   and jsonb_array_length(d->'steps') between 1 and 60
   and jsonb_typeof(d->'minutes')='number' and (d->>'minutes')::int between 0 and 9999
   and jsonb_typeof(d->'servings')='number' and (d->>'servings')::int between 0 and 99
   and jsonb_typeof(d->'category')='string' and jsonb_typeof(d->'memo')='string'
   and jsonb_typeof(d->'cover')='string' and jsonb_typeof(d->'thumb')='string',false)
   or exists(select from jsonb_array_elements(d->'steps') x where not coalesce(
   jsonb_typeof(x->'text')='string' and trim(x->>'text')<>'' and jsonb_typeof(x->'photo')='string',false))
   or exists(select from jsonb_array_elements(d->'ingredients') x where not coalesce(
   jsonb_typeof(x->'name')='string' and trim(x->>'name')<>'' and jsonb_typeof(x->'amount')='string'
   and trim(x->>'amount')<>'' and jsonb_typeof(x->'unit')='string' and jsonb_typeof(x->'scale')='boolean',false))
   then raise exception '入力内容と文字数を確認してください'; end if;
  if exists(select from cookbook.photos(d) f where f<>'' and not exists(
    select from cookbook.uploads p join storage.objects o on o.name=p.path and o.bucket_id='cookbook'
    where p.book=b and p.path=f and (p.person=u and p.created>now()-interval '1 day' or exists(select from cookbook.recipes active where active.id=k and active.book=b and active.deleted is null and f in(select cookbook.photos(active.data))))))
   then raise exception '写真を再度選択してください'; end if;
  if k is null then
   if (select count(*) from cookbook.recipes where book=b)>=1000 then raise exception 'レシピ上限です'; end if;
   insert into cookbook.recipes(book,data,author) values(b,d,u) returning id into k;
  else
   update cookbook.recipes set previous=data,data=d,version=version+1,changed=now(),author=u
   where book=b and id=k and version=(args->>'version')::int and deleted is null;
   if not found then raise exception 'CONFLICT'; end if;
  end if;
  return to_jsonb(k);
 elsif a='owner' then
  case action
  when 'rename' then update cookbook.books set name=trim(args->>'name') where id=b;
  when 'members' then
   return jsonb_build_object('people',coalesce((select jsonb_agg(jsonb_build_object('id',person,'email',au.email,'access',access))
   from cookbook.members m join auth.users au on au.id=m.person where book=b),'[]'),
   'pending',coalesce((select jsonb_agg(jsonb_build_object('id',id,'email',email,'access',access,'expires',expires))
   from cookbook.invites where book=b and expires>now()),'[]'));
  when 'invite' then
   if mail=target_mail or coalesce(length(args->>'token'),0)<40 or
   exists(select from cookbook.members m join auth.users au on au.id=m.person where book=b and lower(au.email)=target_mail)
   or (select count(*) from cookbook.audit where actor=u and event='invite' and at>now()-interval '1 hour')>=30
   then raise exception '招待先または招待回数を確認してください'; end if;
   insert into cookbook.invites(book,email,access,digest) values(b,target_mail,args->>'access',token_hash)
   on conflict(book,email) do update set digest=excluded.digest,access=excluded.access,expires=excluded.expires returning id into k;
  when 'cancel' then delete from cookbook.invites where book=b and id=k;
  when 'role' then update cookbook.members set access=args->>'access' where book=b and person=k;
  when 'remove' then
   delete from cookbook.members where book=b and person=k;
   delete from cookbook.invites where book=b and email=(select lower(email) from auth.users where id=k);
  when 'trash','restore','revert' then
   select * into rec from cookbook.recipes where id=k and book=b and version=(args->>'version')::int;
   if not found or (action='restore' and (rec.deleted is null or rec.deleted<=now()-interval '30 days'))
    or (action<>'restore' and rec.deleted is not null) or (action='revert' and rec.previous is null) then raise exception 'CONFLICT'; end if;
   update cookbook.recipes set deleted=case when action='trash' then now() end,
   data=case when action='revert' then previous else data end,previous=case when action='revert' then data else previous end,
   version=version+1,changed=now(),author=u where id=k;
  else raise exception '許可されていない操作です'; end case;
 else raise exception '許可されていない操作です'; end if;
 insert into cookbook.audit values(b,u,action,k,now());
 return 'true';
end $$;
revoke all on function public.cook from public,anon;
grant execute on function public.cook to authenticated;
-- Return a bounded batch. Storage deletion precedes acknowledgment so errors can retry.
create function public.cook_cleanup(removed text[] default '{}') returns text[]
language plpgsql security definer set search_path='' as $$
begin
 delete from cookbook.invites where expires<=now();
 delete from cookbook.recipes where deleted<=now()-interval '30 days';
 delete from cookbook.audit where at<now()-interval '90 days';
 delete from cookbook.uploads p where p.path=any(removed) and p.created<now()-interval '1 day'
 and not exists(select from storage.objects o where o.bucket_id='cookbook' and o.name=p.path);
 return array(select p.path from cookbook.uploads p
 where p.created<now()-interval '1 day'
 and not exists(select from cookbook.recipes r where r.book=p.book and
 (p.path in (select cookbook.photos(r.data)) or p.path in (select cookbook.photos(r.previous))))
 limit 100);
end $$;
revoke all on function public.cook_cleanup from public,anon,authenticated;
grant execute on function public.cook_cleanup to service_role;
commit;
