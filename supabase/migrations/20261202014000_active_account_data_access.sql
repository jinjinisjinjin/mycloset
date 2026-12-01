DROP POLICY IF EXISTS clothing_items_owner_all ON public.clothing_items;
CREATE POLICY clothing_items_owner_all ON public.clothing_items FOR ALL TO authenticated
USING (user_id = auth.uid()::text AND public.current_account_profile_ids() IS NOT NULL)
WITH CHECK (user_id = auth.uid()::text AND public.current_account_profile_ids() IS NOT NULL);
DROP POLICY IF EXISTS outfits_owner_all ON public.outfits;
CREATE POLICY outfits_owner_all ON public.outfits FOR ALL TO authenticated
USING (user_id = auth.uid() AND public.current_account_profile_ids() IS NOT NULL)
WITH CHECK (user_id = auth.uid() AND public.current_account_profile_ids() IS NOT NULL);
DROP POLICY IF EXISTS favorites_owner_all ON public.favorites;
CREATE POLICY favorites_owner_all ON public.favorites FOR ALL TO authenticated
USING (user_id = auth.uid() AND public.current_account_profile_ids() IS NOT NULL)
WITH CHECK (user_id = auth.uid() AND public.current_account_profile_ids() IS NOT NULL);
