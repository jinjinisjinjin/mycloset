-- ============================================================================
-- 用户数据隔离（Row Level Security）
-- 修复此前 "USING (true)" 导致任何人（持 anon key 直连 API）可读写全部用户数据
-- 的致命漏洞。App 已在读写时带上 user_id = auth.uid()，本脚本在数据库层强制隔离。
-- 本脚本幂等，可重复执行。
-- ============================================================================

-- 1) 为缺少 user_id 的表补列
--    clothing_items 迁移中未建该列；wardrobe/outfits/favorites 若不存在也一并补上。
ALTER TABLE public.clothing_items
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);

ALTER TABLE public.wardrobe
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.outfits
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
ALTER TABLE public.favorites
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);
-- profiles 已存在 user_id(TEXT)，跳过。

-- 2) 开启 RLS（幂等）
ALTER TABLE public.clothing_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wardrobe       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outfits        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites      ENABLE ROW LEVEL SECURITY;

-- 3) 删除这些表上已有的（开放）策略，避免重复/冲突
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('clothing_items', 'profiles', 'wardrobe', 'outfits', 'favorites')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

-- 4) 创建按用户隔离的策略
-- clothing_items：user_id 列类型按实际库结构（可能是 TEXT），统一用文本比对避免 uuid=text 类型错误
CREATE POLICY "clothing_items_owner_all" ON public.clothing_items
  FOR ALL
  USING (auth.uid()::text = user_id::text)
  WITH CHECK (auth.uid()::text = user_id::text);

-- profiles：user_id 为 TEXT（存 auth.users.id 的字符串形式）
CREATE POLICY "profiles_owner_all" ON public.profiles
  FOR ALL
  USING (auth.uid()::text = user_id::text)
  WITH CHECK (auth.uid()::text = user_id::text);

-- wardrobe / outfits / favorites：统一用文本比对，兼容 UUID 或 TEXT 列
CREATE POLICY "wardrobe_owner_all" ON public.wardrobe
  FOR ALL
  USING (auth.uid()::text = user_id::text)
  WITH CHECK (auth.uid()::text = user_id::text);

CREATE POLICY "outfits_owner_all" ON public.outfits
  FOR ALL
  USING (auth.uid()::text = user_id::text)
  WITH CHECK (auth.uid()::text = user_id::text);

CREATE POLICY "favorites_owner_all" ON public.favorites
  FOR ALL
  USING (auth.uid()::text = user_id::text)
  WITH CHECK (auth.uid()::text = user_id::text);

-- 5) 存储桶 clothing-images：公开可读（图片需在 App 内渲染），
--    但关闭“匿名上传/修改/删除”，防止存储桶被滥用或投毒。
DROP POLICY IF EXISTS "Anyone can read clothing images" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload clothing images" ON storage.objects;

CREATE POLICY "clothing_images_read_public" ON storage.objects
  FOR SELECT
  USING (bucket_id = 'clothing-images');

CREATE POLICY "clothing_images_insert_auth" ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'clothing-images');

CREATE POLICY "clothing_images_update_auth" ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'clothing-images')
  WITH CHECK (bucket_id = 'clothing-images');

CREATE POLICY "clothing_images_delete_auth" ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'clothing-images');

-- ============================================================================
-- 备注（手动步骤）：
--   * 执行本脚本前已存在、且 user_id 为 NULL 的历史数据，在 RLS 生效后将对所有人
--     不可见。上线前请让各用户重新登录触发一次云端同步（storage.ts 的
--     syncLocalToCloud），即可把本地数据以正确的 user_id 写回云端。
--   * custom_scenes / custom_categories / custom_materials 三张表在数据库中尚不存在
--     （云端同步目前是本地兜底），待建表时请同样加上 user_id 与对应 RLS。
-- ============================================================================
