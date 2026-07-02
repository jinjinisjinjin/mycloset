## 修复 profiles 表 400 错误

**根因**：Supabase 自动创建的 `profiles` 表里 `user_id` 是 UUID 类型，但 app 用手机号（如 `+8619905938268`）作为 ID，导致 PostgreSQL 报 `invalid input syntax for type uuid`。

**修复步骤**：在 Supabase Dashboard → SQL Editor 中执行以下 SQL（表是空的，直接重建）：

```sql
-- 1. Drop the old profiles table (UUID user_id)
DROP TABLE IF EXISTS public.profiles CASCADE;

-- 2. Recreate with TEXT user_id
CREATE TABLE public.profiles (
  user_id    TEXT PRIMARY KEY,
  name       TEXT DEFAULT '自己',
  bio        TEXT DEFAULT '',
  avatar_url TEXT DEFAULT '',
  gender     TEXT DEFAULT 'female',
  height     REAL DEFAULT 165,
  weight     REAL DEFAULT 55,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Re-enable RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 4. RLS policies
CREATE POLICY "profiles_select_all"
  ON public.profiles FOR SELECT
  USING (true);

CREATE POLICY "profiles_insert_all"
  ON public.profiles FOR INSERT
  WITH CHECK (true);

CREATE POLICY "profiles_update_all"
  ON public.profiles FOR UPDATE
  USING (true);

CREATE POLICY "profiles_delete_all"
  ON public.profiles FOR DELETE
  USING (true);
```
