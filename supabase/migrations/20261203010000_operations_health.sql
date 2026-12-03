BEGIN;
ALTER TABLE public.sms_dispatches ADD COLUMN IF NOT EXISTS failure_code text;
ALTER TABLE public.sms_dispatches DROP CONSTRAINT IF EXISTS sms_dispatches_failure_code_check;
ALTER TABLE public.sms_dispatches ADD CONSTRAINT sms_dispatches_failure_code_check
 CHECK (failure_code IS NULL OR failure_code IN ('billing','configuration','provider','delivery_unknown'));

-- Aggregate operations data only. Never expose phone numbers, OTPs or user rows.
CREATE OR REPLACE FUNCTION public.ops_health_snapshot()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object(
  'schemaVersion',1,'observedAt',now(),
  'rowSecurityEnabled',(
    SELECT count(*)=5 AND bool_and(c.relrowsecurity)
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('clothing_items','outfits','favorites','profiles','account_configuration')
  ),
  'sms',jsonb_build_object(
    'hour',jsonb_build_object('used',count(*) FILTER(WHERE created_at>now()-interval '1 hour'),'limit',10),
    'day',jsonb_build_object('used',count(*) FILTER(WHERE created_at>now()-interval '24 hours'),'limit',30),
    'failedRecent',count(*) FILTER(WHERE status='failed' AND created_at>now()-interval '15 minutes'),
    'stalledRecent',count(*) FILTER(WHERE status='reserved' AND created_at<now()-interval '5 minutes' AND created_at>now()-interval '24 hours'),
    'lastOutcome',(SELECT jsonb_build_object('status',status,'failureCode',failure_code,'at',created_at)
      FROM public.sms_dispatches WHERE status IN ('sent','failed') ORDER BY created_at DESC,id DESC LIMIT 1)
  )) FROM public.sms_dispatches;
$$;
REVOKE ALL ON FUNCTION public.ops_health_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ops_health_snapshot() TO service_role;
COMMIT;
