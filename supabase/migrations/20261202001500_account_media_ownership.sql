-- Only the deletion backend may inspect object ownership.
CREATE OR REPLACE FUNCTION public.account_owned_media_paths(account_id uuid, candidate_paths text[])
RETURNS TABLE(name text, owned boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.name, (
      o.owner_id = account_id::text
      OR (
        o.owner_id IS NULL AND (
          split_part(o.name, '/', 1) = account_id::text
          OR EXISTS (
            SELECT 1 FROM public.clothing_items c
            WHERE c.user_id = account_id::text AND split_part(o.name, '/', 1) = c.id::text
          )
          OR EXISTS (
            SELECT 1 FROM public.wardrobe w
            WHERE w.user_id = account_id AND split_part(o.name, '/', 1) = w.id
          )
          OR o.name = 'avatars/' || account_id::text || '.jpg'
          OR EXISTS (
            SELECT 1 FROM auth.users u
            WHERE u.id = account_id AND u.phone IS NOT NULL AND u.phone <> ''
              AND (
                split_part(o.name, '/', 1) = ANY(ARRAY[u.phone, '+' || u.phone, right(u.phone, 11)])
                OR o.name = ANY(ARRAY[
                  'avatars/' || u.phone || '.jpg',
                  'avatars/+' || u.phone || '.jpg',
                  'avatars/' || right(u.phone, 11) || '.jpg'
                ])
              )
          )
        )
      )
    ) AS owned
  FROM storage.objects o
  WHERE o.bucket_id = 'clothing-images'
    AND o.name = ANY(candidate_paths);
$$;
REVOKE ALL ON FUNCTION public.account_owned_media_paths(uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_owned_media_paths(uuid, text[]) TO service_role;

-- A manual cleanup request must survive account deletion for legacy unowned media.
CREATE TABLE IF NOT EXISTS public.account_deletion_media_reviews (
  account_id uuid PRIMARY KEY,
  storage_paths text[] NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.account_deletion_media_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_media_reviews FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.account_deletion_media_reviews TO service_role;
