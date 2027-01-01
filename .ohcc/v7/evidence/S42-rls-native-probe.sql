-- Run ONLY against a disposable local PostgreSQL DB. Never production.
-- Preconditions: apply the exact candidate migrations as DB owner, with existing
-- test roles anon/authenticated/service_role and production-like default grants.
DO $$
DECLARE t text; r text; p text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ohcc_v7_builds','ohcc_v7_defects','ohcc_v7_defect_counters','ohcc_v7_answer_artifacts','ohcc_v7_answer_parts'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity) THEN
      RAISE EXCEPTION 'RLS missing for %',t;
    END IF;
    FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] LOOP
        IF has_table_privilege(r, 'public.'||t, p) THEN RAISE EXCEPTION 'unsafe grant % % %',r,t,p; END IF;
      END LOOP;
    END LOOP;
    FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT has_table_privilege('service_role','public.'||t,p) THEN RAISE EXCEPTION 'service role regression % %',t,p; END IF;
    END LOOP;
    RAISE NOTICE 'PASS RLS and effective privileges %',t;
  END LOOP;
END $$;
-- Actual service_role round-trip in a transaction; synthetic values only.
BEGIN;
SET LOCAL ROLE service_role;
INSERT INTO public.ohcc_v7_answer_parts(task_id,seq,of,body) VALUES ('cc7-qa-synthetic',1,1,'qa');
UPDATE public.ohcc_v7_answer_parts SET body='qa-updated' WHERE task_id='cc7-qa-synthetic';
DO $$ BEGIN IF (SELECT body FROM public.ohcc_v7_answer_parts WHERE task_id='cc7-qa-synthetic') IS DISTINCT FROM 'qa-updated' THEN RAISE EXCEPTION 'service role readback failed'; END IF; END $$;
DELETE FROM public.ohcc_v7_answer_parts WHERE task_id='cc7-qa-synthetic';
ROLLBACK;
-- Actual denied requests should additionally be exercised by PostgREST for both roles,
-- with a service-role positive control and 401/403 or PostgreSQL permission denied.
