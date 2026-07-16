-- ============================================================================
-- 修复 profiles 表的 RLS，使其同时支持两种登录身份：
--   1) 微信登录用户：profiles.user_id 存的是 auth.uid()（UUID）
--   2) 手机号登录用户：profiles.user_id 存的是手机号（与 auth.users.phone 相同）
--
-- 此前 20260716233000 的策略只写了 auth.uid()::text = user_id::text，
-- 手机号用户登录后无法读写自己的 profiles（user_id 是手机号，永远不等于 UUID），
-- 导致云资料同步失败、个人页资料丢失。本脚本补上"手机号匹配"分支。
--
-- 本脚本幂等，可重复执行。
-- ============================================================================

DROP POLICY IF EXISTS "profiles_owner_all" ON public.profiles;

CREATE POLICY "profiles_owner_all" ON public.profiles
  FOR ALL
  USING (
    auth.uid()::text = user_id::text
    OR user_id::text = (SELECT phone FROM auth.users WHERE id = auth.uid())
  )
  WITH CHECK (
    auth.uid()::text = user_id::text
    OR user_id::text = (SELECT phone FROM auth.users WHERE id = auth.uid())
  );
