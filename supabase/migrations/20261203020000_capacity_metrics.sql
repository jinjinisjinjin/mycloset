BEGIN;
-- Read-only aggregate metrics. No caller-supplied account identifiers or user rows.
CREATE OR REPLACE FUNCTION public.ops_capacity_snapshot()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH files AS (
  SELECT owner_id,CASE WHEN metadata->>'size' ~ '^[0-9]{1,15}$'
   THEN (metadata->>'size')::bigint END AS bytes FROM storage.objects
 ), media AS (
  SELECT owner_id,sum(bytes) AS bytes FROM files GROUP BY owner_id
 ), wardrobes AS (
  SELECT u.id,count(c.id)::bigint AS clothes,coalesce(m.bytes,0) AS image_bytes FROM auth.users u
  LEFT JOIN public.clothing_items c ON c.user_id::text=u.id::text
  LEFT JOIN media m ON m.owner_id=u.id::text GROUP BY u.id,m.bytes
 )
 SELECT jsonb_build_object('schemaVersion',1,'observedAt',now(),
  'databaseBytes',pg_database_size(current_database()),
  'storageBytes',(SELECT coalesce(sum(bytes),0) FROM files),
  'storedFiles',(SELECT count(*) FROM files),
  'unmeasuredFiles',(SELECT count(*) FROM files WHERE bytes IS NULL),
  'accounts',jsonb_build_object('count',(SELECT count(*) FROM wardrobes),
   'maxClothes',(SELECT coalesce(max(clothes),0) FROM wardrobes),
   'totalClothes',(SELECT coalesce(sum(clothes),0) FROM wardrobes),
   'maxImageBytes',(SELECT coalesce(max(image_bytes),0) FROM wardrobes),
   'unassignedClothes',(SELECT count(*) FROM public.clothing_items c
     WHERE NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id::text=c.user_id::text))))
$$;
REVOKE ALL ON FUNCTION public.ops_capacity_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ops_capacity_snapshot() TO service_role;
COMMIT;
