ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS photo_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS digital_avatar_url text DEFAULT '';
ALTER TABLE public.outfits
  ADD COLUMN IF NOT EXISTS style text,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS thumbnail text;
ALTER TABLE public.favorites
  ADD COLUMN IF NOT EXISTS season text,
  ADD COLUMN IF NOT EXISTS thumbnail text DEFAULT '',
  ADD COLUMN IF NOT EXISTS "favoritedAt" text;
-- The UI supports custom values and a larger taxonomy than the initial enum set.
-- Preserve the existing strings and complete JSON payload.
ALTER TABLE public.clothing_items
  ALTER COLUMN sub_category TYPE text USING sub_category::text,
  ALTER COLUMN color TYPE text USING color::text,
  ALTER COLUMN material TYPE text USING material::text,
  ALTER COLUMN style TYPE text USING style::text;
NOTIFY pgrst, 'reload schema';
