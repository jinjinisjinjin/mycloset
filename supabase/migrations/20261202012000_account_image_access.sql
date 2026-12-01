CREATE OR REPLACE FUNCTION public.can_access_clothing_image(object_name text, object_owner text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND (
      object_owner = u.id::text OR (
        object_owner IS NULL AND (
          split_part(object_name, '/', 1) = u.id::text
          OR object_name = ANY(ARRAY[
            'avatars/' || u.id::text || '.jpg',
            'avatars/' || u.phone || '.jpg',
            'avatars/+' || ltrim(u.phone, '+') || '.jpg',
            'avatars/' || right(u.phone, 11) || '.jpg'
          ])
          OR EXISTS (
            SELECT 1 FROM public.clothing_items c
            WHERE c.user_id = ANY(public.current_account_profile_ids()) AND (
              split_part(object_name, '/', 1) = c.id::text
              OR split_part(object_name, '/', 1) = c.local_id
            )
          )
          OR EXISTS (
            SELECT 1 FROM public.wardrobe w
            WHERE w.user_id = u.id AND split_part(object_name, '/', 1) = w.id
          )
        )
      )
    )
  );
$$;
REVOKE ALL ON FUNCTION public.can_access_clothing_image(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_clothing_image(text, text) TO authenticated;

DROP POLICY IF EXISTS "Anyone can read clothing images" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload clothing images" ON storage.objects;
DROP POLICY IF EXISTS clothing_images_delete_auth ON storage.objects;
DROP POLICY IF EXISTS clothing_images_insert_auth ON storage.objects;
DROP POLICY IF EXISTS clothing_images_read_public ON storage.objects;
DROP POLICY IF EXISTS clothing_images_update_auth ON storage.objects;

CREATE POLICY clothing_images_account_select ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'clothing-images' AND public.can_access_clothing_image(name, owner_id));
CREATE POLICY clothing_images_account_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'clothing-images' AND split_part(name, '/', 1) = auth.uid()::text
  AND owner_id = auth.uid()::text AND public.current_account_profile_ids() IS NOT NULL
);
CREATE POLICY clothing_images_account_update ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'clothing-images' AND public.can_access_clothing_image(name, owner_id))
WITH CHECK (bucket_id = 'clothing-images' AND public.can_access_clothing_image(name, owner_id));
CREATE POLICY clothing_images_account_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'clothing-images' AND public.can_access_clothing_image(name, owner_id));
NOTIFY pgrst, 'reload schema';
