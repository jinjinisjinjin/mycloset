BEGIN;
-- Auth's standard session rows are the revocation authority. Old custom JWTs have
-- no session_id and must sign in once again; no account/password/data is changed.
CREATE OR REPLACE FUNCTION public.is_account_session_active(session_id uuid, account_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
 WHERE s.id=session_id AND s.user_id=account_id
 AND (s.not_after IS NULL OR s.not_after>now()) AND s.created_at>now()-interval '90 days'
 AND (u.banned_until IS NULL OR u.banned_until<now()));
$$;
REVOKE ALL ON FUNCTION public.is_account_session_active(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.is_account_session_active(uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.is_current_session_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.is_account_session_active(nullif(auth.jwt()->>'session_id','')::uuid,auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_current_session_active() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_current_session_active() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.current_account_profile_ids()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT ARRAY[u.id::text] || CASE WHEN u.phone IS NULL OR u.phone='' THEN ARRAY[]::text[]
 ELSE ARRAY[u.phone,'+'||ltrim(u.phone,'+'),right(u.phone,11)] END
 FROM auth.users u WHERE u.id=auth.uid() AND public.is_current_session_active();
$$;
-- The owner branch of the old media helper must also check revocation.
CREATE OR REPLACE FUNCTION public.can_access_clothing_image(object_name text, object_owner text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.is_current_session_active() AND object_owner=auth.uid()::text;
$$;
CREATE OR REPLACE FUNCTION public.account_owned_media_paths(account_id uuid,candidate_paths text[])
RETURNS TABLE(name text,owned boolean) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT o.name,coalesce(o.owner_id=account_id::text,false)
 FROM storage.objects o WHERE o.bucket_id='clothing-images' AND o.name=ANY(candidate_paths);
$$;
COMMIT;
