-- Keep the cloud profile schema aligned with src/lib/store.ts::UserProfile.
-- All statements are idempotent so this migration is safe on existing projects.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS body_type TEXT,
  ADD COLUMN IF NOT EXISTS shoulder NUMERIC,
  ADD COLUMN IF NOT EXISTS bust NUMERIC,
  ADD COLUMN IF NOT EXISTS waist NUMERIC,
  ADD COLUMN IF NOT EXISTS hip NUMERIC,
  ADD COLUMN IF NOT EXISTS style_tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS custom_style_tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS custom_scenes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS photo_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS digital_avatar_url TEXT NOT NULL DEFAULT '';

COMMENT ON COLUMN public.profiles.body_type IS 'User-selected body shape';
COMMENT ON COLUMN public.profiles.photo_url IS 'Source photo used by the digital avatar';
COMMENT ON COLUMN public.profiles.digital_avatar_url IS 'Generated digital avatar image';
