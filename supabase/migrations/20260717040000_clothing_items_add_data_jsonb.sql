-- ============================================================================
-- 给 clothing_items 加 data JSONB 列
-- 存完整 ClothingItem 对象（含 transparentUrl/tags/tempRange 等结构化列存不下
-- 的字段），供前端登录后从云端还原完整衣橱。
--
-- 结构化列（category/sub_category/color/material/style/season/thickness 等）
-- 保留不变，recommend-outfit Edge Function 仍用它们做 SQL 筛选。
--
-- 本脚本只加列，不碰 user_id / RLS（由 20260716233000 负责），与身份模型无关。
-- 幂等，可重复执行。
-- ============================================================================

ALTER TABLE public.clothing_items
  ADD COLUMN IF NOT EXISTS data JSONB;

COMMENT ON COLUMN public.clothing_items.data IS '完整 ClothingItem 对象（JSON），供前端登录后从云端还原衣橱；旧数据该列为 NULL，前端用结构化列兜底';
