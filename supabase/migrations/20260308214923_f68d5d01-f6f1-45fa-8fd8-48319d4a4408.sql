
-- Enums for structured clothing classification
CREATE TYPE public.clothing_category AS ENUM ('上衣', '下装', '外套', '鞋', '配饰');
CREATE TYPE public.clothing_sub_category AS ENUM (
  'T恤', '衬衫', '背心', '毛衣', '卫衣', '针织衫', '打底衫', '马甲', 'Polo衫',
  '牛仔裤', '休闲裤', '运动裤', '短裤', '阔腿裤', '西裤', '紧身裤', '工装裤',
  '短裙', '半身裙', '长裙', '连衣裙', '百褶裙', 'A字裙',
  '羽绒服', '大衣', '风衣', '夹克', '棉服', '西装', '皮衣', '冲锋衣', '防晒衣', '开衫',
  '运动鞋', '休闲鞋', '高跟鞋', '平底鞋', '凉鞋', '拖鞋', '皮鞋', '短靴', '长靴', '帆布鞋', '板鞋',
  '包包', '帽子', '围巾', '丝巾', '手套', '腰带', '耳饰', '发饰', '墨镜', '手表'
);
CREATE TYPE public.clothing_color AS ENUM (
  '黑色', '白色', '灰色', '米色', '棕色', '卡其色',
  '红色', '粉色', '橙色', '黄色', '绿色', '蓝色', '紫色',
  '藏青色', '酒红色', '军绿色', '驼色', '花色', '条纹', '格纹'
);
CREATE TYPE public.clothing_style AS ENUM ('休闲', '通勤', '运动', '极简', '甜酷', '韩系', '日系', '街头', '复古', '优雅');
CREATE TYPE public.clothing_material AS ENUM ('棉', '牛仔', '针织', '羽绒', '西装料', '雪纺', '丝绸', '皮革', '麻', '涤纶', '羊毛', '灯芯绒', '尼龙');
CREATE TYPE public.clothing_season AS ENUM ('春夏', '秋冬', '四季皆宜');

CREATE TABLE public.clothing_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  local_id TEXT,
  image_url TEXT NOT NULL,
  rendered_3d_url TEXT,
  category public.clothing_category NOT NULL,
  sub_category public.clothing_sub_category NOT NULL,
  color public.clothing_color NOT NULL DEFAULT '黑色',
  style public.clothing_style NOT NULL DEFAULT '休闲',
  material public.clothing_material NOT NULL DEFAULT '棉',
  thickness INTEGER NOT NULL DEFAULT 3 CHECK (thickness >= 1 AND thickness <= 5),
  season public.clothing_season NOT NULL DEFAULT '四季皆宜',
  name TEXT,
  price NUMERIC DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Public access for now (no auth)
ALTER TABLE public.clothing_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all access to clothing_items" ON public.clothing_items FOR ALL USING (true) WITH CHECK (true);
