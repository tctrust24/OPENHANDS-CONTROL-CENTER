do $$
DECLARE t text; r text; p text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ohcc_v7_builds','ohcc_v7_defects','ohcc_v7_defect_counters','ohcc_v7_answer_artifacts','ohcc_v7_answer_parts','ohcc_v7_transition_claims'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity) THEN
      RAISE EXCEPTION 'RLS missing for %',t; END IF;
    FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF has_table_privilege(r,'public.'||t,p) THEN RAISE EXCEPTION 'unsafe grant % % %',r,t,p; END IF;
      END LOOP;
    END LOOP;
    FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT has_table_privilege('service_role','public.'||t,p) THEN RAISE EXCEPTION 'service role regression % %',t,p; END IF;
    END LOOP;
    RAISE NOTICE 'PASS RLS and privileges %',t;
  END LOOP;
END $$;