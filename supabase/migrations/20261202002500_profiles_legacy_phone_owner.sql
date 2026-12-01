-- Preserve historical phone-keyed profiles while requiring the authenticated owner.
CREATE OR REPLACE FUNCTION public.current_account_profile_ids()
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ARRAY[u.id::text] ||
    CASE WHEN u.phone IS NULL OR u.phone = '' THEN ARRAY[]::text[]
    ELSE ARRAY[u.phone, '+' || ltrim(u.phone, '+'), right(u.phone, 11)] END
  FROM auth.users u
  WHERE u.id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.current_account_profile_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_account_profile_ids() TO authenticated, service_role;

DROP POLICY IF EXISTS profiles_owner_all ON public.profiles;
CREATE POLICY profiles_owner_all ON public.profiles
FOR ALL TO authenticated
USING (user_id = ANY((SELECT public.current_account_profile_ids())::text[]))
WITH CHECK (user_id = ANY((SELECT public.current_account_profile_ids())::text[]));
