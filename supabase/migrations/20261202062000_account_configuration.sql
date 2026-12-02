BEGIN;
CREATE TABLE IF NOT EXISTS public.account_configuration (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 lists jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.account_configuration ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_configuration_owner ON public.account_configuration FOR ALL TO authenticated
 USING(user_id=auth.uid() AND public.is_current_session_active())
 WITH CHECK(user_id=auth.uid() AND public.is_current_session_active());
GRANT SELECT ON public.account_configuration TO authenticated;
-- Only this validated merge RPC writes settings, so independent offline changes
-- do not replace another device's additions or silently undo its removals.
CREATE OR REPLACE FUNCTION public.merge_account_configuration(changes jsonb, expected_account_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_lists jsonb; entry record; merged jsonb; desired jsonb; baseline jsonb;
BEGIN
 IF expected_account_id IS DISTINCT FROM auth.uid() OR NOT public.is_current_session_active() THEN
  RAISE EXCEPTION 'account session mismatch' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(changes)<>'object' OR octet_length(changes::text)>100000 THEN RAISE EXCEPTION 'invalid settings'; END IF;
 INSERT INTO public.account_configuration(user_id) VALUES(auth.uid()) ON CONFLICT DO NOTHING;
 SELECT lists INTO current_lists FROM public.account_configuration WHERE user_id=auth.uid() FOR UPDATE;
 FOR entry IN SELECT * FROM jsonb_each(changes) LOOP
  IF entry.key NOT IN ('categories','materials','scenes','styles','deletedCategories') THEN RAISE EXCEPTION 'invalid setting'; END IF;
  desired:=entry.value->'value'; baseline:=entry.value->'base';
  IF jsonb_typeof(desired)<>'array' OR jsonb_typeof(baseline)<>'array' OR jsonb_array_length(desired)>200 OR jsonb_array_length(baseline)>200 THEN RAISE EXCEPTION 'invalid list'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(desired||baseline) x WHERE jsonb_typeof(x)<>'string' OR length(x#>>'{}')>100) THEN RAISE EXCEPTION 'invalid entry'; END IF;
  -- Current remote values, minus explicit local removals, plus local additions.
  SELECT coalesce(jsonb_agg(v ORDER BY v),'[]') INTO merged FROM (
   SELECT DISTINCT v FROM (
    SELECT value AS v FROM jsonb_array_elements(coalesce(current_lists->entry.key,'[]'))
     WHERE NOT (baseline @> jsonb_build_array(value) AND NOT desired @> jsonb_build_array(value))
    UNION SELECT value FROM jsonb_array_elements(desired)
     WHERE NOT baseline @> jsonb_build_array(value)
   ) values_to_keep
  ) unique_values;
  current_lists:=jsonb_set(current_lists,ARRAY[entry.key],merged,true);
 END LOOP;
 UPDATE public.account_configuration SET lists=current_lists,updated_at=now() WHERE user_id=auth.uid();
 RETURN current_lists;
END $$;
REVOKE ALL ON FUNCTION public.merge_account_configuration(jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merge_account_configuration(jsonb,uuid) TO authenticated;
COMMIT;
