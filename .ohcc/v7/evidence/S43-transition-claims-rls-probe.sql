do $$ begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='ohcc_v7_transition_claims' and c.relrowsecurity) then raise exception 'RLS missing for claims'; end if;
  if has_table_privilege('anon','public.ohcc_v7_transition_claims','SELECT') or has_table_privilege('anon','public.ohcc_v7_transition_claims','INSERT') then raise exception 'anon has privileges on claims'; end if;
  if has_table_privilege('authenticated','public.ohcc_v7_transition_claims','SELECT') or has_table_privilege('authenticated','public.ohcc_v7_transition_claims','INSERT') then raise exception 'authenticated has privileges on claims'; end if;
  if not has_table_privilege('service_role','public.ohcc_v7_transition_claims','INSERT') then raise exception 'service_role lost insert on claims'; end if;
  raise notice 'PASS RLS and privileges ohcc_v7_transition_claims';
end $$;
begin;
set local role service_role;
insert into public.ohcc_v7_transition_claims(project_key,branch,phase,head,tool,mode,action,decision,owner_id) values ('probe','dev','P01',repeat('9',40),'probe','MANUAL','HOLD','{"action":"HOLD"}','123');
delete from public.ohcc_v7_transition_claims where project_key='probe';
rollback;