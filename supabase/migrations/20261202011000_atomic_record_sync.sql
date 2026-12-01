DROP FUNCTION IF EXISTS public.save_account_records(text, jsonb, text[]);
CREATE OR REPLACE FUNCTION public.save_account_records(record_kind text, records jsonb, deleted_dates text[], expected_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  account_id uuid := auth.uid();
BEGIN
  IF account_id IS NULL OR account_id <> expected_account_id OR expected_account_id IS NULL OR public.current_account_profile_ids() IS NULL THEN
    RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501';
  END IF;
  IF record_kind NOT IN ('outfits', 'favorites') OR jsonb_typeof(records) <> 'array' THEN
    RAISE EXCEPTION 'Invalid record type';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(account_id::text || record_kind, 0));
  IF record_kind = 'outfits' THEN
    DELETE FROM public.outfits WHERE user_id = account_id AND date = ANY(deleted_dates);
    INSERT INTO public.outfits (date, user_id, items, weather, scene, season, style, avatar_url, thumbnail)
      SELECT x.date, account_id, x.items, x.weather, x.scene, x.season, x.style, x."avatarUrl", x.thumbnail
      FROM jsonb_to_recordset(records) AS x(
        date text, items jsonb, weather jsonb, scene text, season text, style text, "avatarUrl" text, thumbnail text
      )
    ON CONFLICT (date, user_id) DO UPDATE SET
      items = EXCLUDED.items, weather = EXCLUDED.weather, scene = EXCLUDED.scene,
      season = EXCLUDED.season, style = EXCLUDED.style, avatar_url = EXCLUDED.avatar_url,
      thumbnail = EXCLUDED.thumbnail;
  ELSE
    DELETE FROM public.favorites WHERE user_id = account_id AND date = ANY(deleted_dates);
    INSERT INTO public.favorites (date, user_id, items, scene, season, thumbnail, "favoritedAt")
      SELECT x.date, account_id, x.items, x.scene, x.season, x.thumbnail, x."favoritedAt"
      FROM jsonb_to_recordset(records) AS x(
        date text, items jsonb, scene text, season text, thumbnail text, "favoritedAt" text
      )
    ON CONFLICT (date, user_id) DO UPDATE SET
      items = EXCLUDED.items, scene = EXCLUDED.scene, season = EXCLUDED.season,
      thumbnail = EXCLUDED.thumbnail, "favoritedAt" = EXCLUDED."favoritedAt";
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.save_account_records(text, jsonb, text[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_account_records(text, jsonb, text[], uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
