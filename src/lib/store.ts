// Data model & localStorage helpers for Style Keeper

import { readStored, stringList, clothingList, outfitList, favoriteList, profileList, settingsShape, record, setIntegrityScopeResolver } from "./storageIntegrity";
import { safeSetItem } from "@/lib/storageGuard";

export const DEFAULT_WARDROBE_CATEGORIES = [
  "外套", "上衣", "裤子", "裙子", "西装", "鞋子", "包", "帽子",
  "腰带", "围巾", "丝巾", "手套", "项链", "耳环", "手镯", "戒指", "发饰", "墨镜", "胸针", "首饰", "其他"
] as const;

export const WARDROBE_CATEGORIES = DEFAULT_WARDROBE_CATEGORIES;

const CUSTOM_CATEGORIES_KEY = () => `sk_custom_categories_${userScope()}`;

export function loadCustomCategories(): string[] {
  return readStored(CUSTOM_CATEGORIES_KEY(), stringList, []);
}

export function saveCustomCategories(cats: string[]) {
  safeSetItem(CUSTOM_CATEGORIES_KEY(), JSON.stringify(cats));
}

export function getDeletedDefaultCategories(): string[] {
  return readStored(`sk_deleted_default_categories_${userScope()}`, stringList, []);
}

export function getAllCategories(): string[] {
  const deleted = getDeletedDefaultCategories();
  const defaults = [...DEFAULT_WARDROBE_CATEGORIES].filter(c => !deleted.includes(c));
  return ["全部", ...defaults, ...loadCustomCategories()];
}

export const CATEGORY_TAGS: Record<string, string[]> = {
  外套: ["夹克", "大衣", "羽绒服", "棉服", "防晒衣", "冲锋衣", "皮草外套", "风衣", "牛仔外套", "其他"],
  上衣: ["衬衫", "马甲", "毛衣", "卫衣", "T恤", "背心", "打底衫", "针织衫", "其他"],
  裤子: ["运动裤", "休闲裤", "牛仔裤", "皮裤", "长裤", "短裤", "五分裤", "七分裤", "九分裤", "阔腿裤", "紧身裤", "直筒裤", "喇叭裤", "工装裤", "背带裤", "连体裤", "其他"],
  裙子: ["连衣裙", "半身裙", "超短裙", "短裙", "长裙", "吊带裙", "背带裙", "百褶裙", "A字裙", "包臀裙", "鱼尾裙", "蛋糕裙", "公主裙", "旗袍", "其他"],
  鞋子: ["高跟鞋", "平底鞋", "坡跟鞋", "运动鞋", "休闲鞋", "凉鞋", "拖鞋", "皮鞋", "短靴", "中靴", "长靴", "雪地靴", "帆布鞋", "板鞋", "乐福鞋", "豆豆鞋", "洞洞鞋", "其他"],
  包: ["手提包", "单肩包", "斜挎包", "双肩包", "腰包", "胸包", "旅行包", "公文包", "其他"],
  帽子: ["棒球帽", "鸭舌帽", "贝雷帽", "渔夫帽", "毛线帽", "草帽", "其他"],
  腰带: ["皮质腰带", "帆布腰带", "金属腰带", "编织腰带", "其他"],
  "围巾/丝巾/手套": ["围巾", "披肩", "丝巾", "手套"],
  耳环发饰: ["一字夹", "水滴夹", "鲨鱼夹", "发箍", "发带", "发簪", "发套", "蝴蝶结发饰", "其他"],
  耳环: ["耳钉", "耳坠", "耳环", "圈圈耳环", "流苏耳环", "其他"],
  发饰: ["一字夹", "水滴夹", "鲨鱼夹", "发箍", "发带", "发簪", "发套", "蝴蝶结发饰", "其他"],
  围巾: ["羊绒围巾", "羊毛围巾", "棉麻围巾", "丝质围巾", "毛线围巾", "其他"],
  丝巾: ["方巾", "长巾", "小丝巾", "披肩丝巾", "其他"],
  手套: ["皮手套", "毛线手套", "棉手套", "触屏手套", "其他"],
  项链: ["锁骨链", "吊坠链", "长链", "choker", "珍珠项链", "其他"],
  手镯: ["金属手镯", "玉石手镯", "编织手镯", "珠串手镯", "其他"],
  戒指: ["素圈戒指", "钻戒", "尾戒", "指节戒", "其他"],
  墨镜: ["飞行员墨镜", "猫眼墨镜", "圆框墨镜", "方框墨镜", "其他"],
  胸针: ["金属胸针", "珍珠胸针", "布艺胸针", "其他"],
  首饰: ["套装首饰", "混搭首饰", "其他"],
  西装: ["单排扣西装", "双排扣西装", "休闲西装", "其他"],
  其他: ["其他"],
};

export interface ClothingItem {
  id: string;
  name?: string;
  category: string;
  subCategory?: string;
  tags: string[];
  imageUrl: string;
  /** 透明背景版——换装时优先使用，无白边遮挡身体 */
  transparentUrl?: string;
  rendered3dUrl?: string;
  purchaseLink?: string;
  price: number;
  notes?: string;
  tempRange: [number, number];
  addedAt: string;
  size?: string;
  material?: string;
  season?: string;
  color?: string;
  colorGroup?: string;
  scene?: string;
  purchaseDate?: string;
}

// ── 颜色体系统一定义 ──
export const COLOR_TAGS: Record<string, string> = {
  // 中性色
  "黑": "中性色", "白": "中性色", "灰": "中性色", "米色": "中性色", "卡其": "中性色",
  // 暖色系
  "红": "暖色系", "粉": "暖色系", "橙": "暖色系", "黄": "暖色系", "棕": "暖色系",
  // 冷色系
  "蓝": "冷色系", "藏青": "冷色系", "绿": "冷色系", "紫": "冷色系", "军绿": "冷色系",
  // 特殊色
  "牛仔蓝": "特殊色", "条纹/格纹": "特殊色", "多色印花": "特殊色",
};
export const ALL_COLORS = Object.keys(COLOR_TAGS);
export const COLOR_GROUPS = ["中性色", "暖色系", "冷色系", "特殊色"] as const;

/**
 * 生成新衣物的唯一 ID。
 * ⚠️ 重要：必须用 UUID 格式，因为 Supabase 的 clothing_items.id 列是 uuid 类型。
 * 之前用 Date.now().toString() 会导致类型不匹配、插入失败（这也是之前 400 报错的根因之一）。
 * Wardrobe.tsx 里所有 `id: Date.now().toString()` 和 `id: ${Date.now() + i + 1}` 的地方，
 * 都需要换成 `id: generateItemId()`。
 */
export function generateItemId(): string {
  return crypto.randomUUID();
}

// Category to body part mapping
export const BODY_PART_MAP: Record<string, string> = {
  外套: "outerwear",
  上衣: "top",
  裤子: "bottom",
  下装: "bottom",
  裙子: "bottom",
  鞋子: "shoes",
  鞋: "shoes",
  包包: "accessory",
  配饰: "accessory",
  帽子: "accessory",
  腰带: "accessory",
  "围巾/丝巾/手套": "accessory",
  围巾: "accessory",
  丝巾: "accessory",
  手套: "accessory",
  项链: "accessory",
  耳环发饰: "accessory",
  耳环: "accessory",
  发饰: "accessory",
};

export const DEFAULT_OUTFIT_SCENES = ["通勤", "约会", "运动", "休闲", "聚会", "旅行", "宅家", "见crush"] as const;
export type OutfitScene = string;

const CUSTOM_SCENES_KEY = () => `sk_custom_scenes_${userScope()}`;

export function loadCustomScenes(): string[] {
  return readStored(CUSTOM_SCENES_KEY(), stringList, []);
}

export function saveCustomScenes(scenes: string[]) {
  safeSetItem(CUSTOM_SCENES_KEY(), JSON.stringify(scenes));
}

export const DEFAULT_MATERIALS = ["棉", "亚麻", "羊毛", "牛仔", "真丝", "聚酯纤维", "针织", "麂皮", "羽绒"] as const;

const CUSTOM_MATERIALS_KEY = () => `sk_custom_materials_${userScope()}`;

export function loadCustomMaterials(): string[] {
  return readStored(CUSTOM_MATERIALS_KEY(), stringList, []);
}

export function saveCustomMaterials(mats: string[]) {
  safeSetItem(CUSTOM_MATERIALS_KEY(), JSON.stringify(mats));
}

export function getAllMaterials(): string[] {
  return [...DEFAULT_MATERIALS, ...loadCustomMaterials()];
}

export function getAllScenes(): string[] {
  return [...DEFAULT_OUTFIT_SCENES, ...loadCustomScenes()];
}

// 穿搭风格
export const DEFAULT_OUTFIT_STYLES = ["简约", "日系", "通勤", "街头", "复古", "甜美", "运动", "法式", "极简", "美式"] as const;

const CUSTOM_STYLES_KEY = () => `sk_custom_styles_${userScope()}`;

export function loadCustomStyles(): string[] {
  return readStored(CUSTOM_STYLES_KEY(), stringList, []);
}

export function saveCustomStyles(styles: string[]) {
  safeSetItem(CUSTOM_STYLES_KEY(), JSON.stringify(styles));
}

export function getAllStyles(): string[] {
  return [...DEFAULT_OUTFIT_STYLES, ...loadCustomStyles()];
}

export interface OutfitRecord {
  date: string;
  items: ClothingItem[];
  avatarUrl?: string;
  weather?: { temp: number; desc: string; icon: string };
  style?: string;
  season?: string;
  scene?: OutfitScene;
  thumbnail?: string;
}

// ── Favorites ──
export interface FavoriteRecord {
  date: string;
  items: ClothingItem[];
  scene?: string;
  season?: string;
  thumbnail: string;
  favoritedAt: string;
}

export function loadFavorites(): FavoriteRecord[] {
  inspectRecordMetadata("favorites",userScope());
  try {
    const scope = userScope();
    const newKey = KEYS._favorites(scope);
    let data = localStorage.getItem(newKey);
    if (!data && scope === "default") {
      data = localStorage.getItem(KEYS._old.FAVORITES);
      if (data) {
        if (safeSetItem(newKey, data)) {
          localStorage.removeItem(KEYS._old.FAVORITES);
        }
      }
    }
    return readStored(localStorage.getItem(newKey)!==null||scope!=="default"?newKey:KEYS._old.FAVORITES, favoriteList, []);
  } catch { return []; }
}

export function saveFavorites(records: FavoriteRecord[]): boolean {
  inspectRecordMetadata("favorites",userScope());
  return safeSetItem(KEYS._favorites(userScope()), JSON.stringify(records));
}

export interface UserProfile {
  /** Internal durable sync marker; excluded from public backups and cloud rows. */
  __pendingCloudSync?: string;
  id: string;
  name: string;
  bio?: string;
  avatarUrl?: string;
  gender?: "male" | "female";
  height?: number;
  weight?: number;
  bodyType?: string;
  shoulder?: number;
  bust?: number;
  waist?: number;
  hip?: number;
  styleTags?: string[];
  customStyleTags?: string[];
  customScenes?: string[];
  photoUrl?: string;
  digitalAvatarUrl?: string;
}

export interface OutfitPost {
  id: string;
  profileId: string;
  profileName: string;
  avatarUrl?: string;
  items: ClothingItem[];
  weather?: { temp: number; desc: string; icon: string };
  style?: string;
  description?: string;
  /** @deprecated use imageUrls */
  imageUrl?: string;
  /** Up to 9 images */
  imageUrls?: string[];
  createdAt: string;
}

export interface WeatherInfo {
  temp: number;
  feelsLike: number;
  description: string;
  icon: string;
  city: string;
  weatherCode?: number;
  advice?: string;
}

export interface AppSettings {
  priceVisible: boolean;
  activeProfileId: string;
}

// Temperature to clothing mapping
export function getRecommendedCategories(temp: number): string[] {
  if (temp <= 5) return ['羽绒服', '毛衣', '厚裤子', '围巾', '手套'];
  if (temp <= 10) return ['大衣', '毛衣', '牛仔裤', '围巾'];
  if (temp <= 15) return ['薄外套', '卫衣', '长裤'];
  if (temp <= 22) return ['衬衫', '薄外套', '休闲裤'];
  if (temp <= 28) return ['T恤', '短袖衬衫', '短裤', '裙子'];
  return ['背心', '短裤', '凉鞋', '防晒衫'];
}

// ── Outfit template library ──
type TemplateSlot = { keywords: string[]; categoryHint: string };

interface OutfitTemplate {
  top?: TemplateSlot[];          // 上装（可多层）
  bottom?: TemplateSlot;          // 下装
  dress?: TemplateSlot;           // 连体单品（连衣裙/连体裤）
  outer?: TemplateSlot;           // 外套
  shoes: TemplateSlot;            // 鞋子
  acc?: TemplateSlot[];           // 配饰
}

const TEMPLATES_HOT: OutfitTemplate[] = [
  { top: [{ keywords: ["短袖", "T恤", "白色"], categoryHint: "上衣" }], bottom: { keywords: ["短裤", "棉", "黑色"], categoryHint: "裤子" }, shoes: { keywords: ["帆布鞋", "白"], categoryHint: "鞋子" }, acc: [{ keywords: ["项链", "银色"], categoryHint: "项链" }] },
  { top: [{ keywords: ["衬衫", "棉麻", "浅蓝"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔", "短裤", "深蓝"], categoryHint: "裤子" }, shoes: { keywords: ["板鞋", "白"], categoryHint: "鞋子" }, acc: [{ keywords: ["发带", "蓝"], categoryHint: "发饰" }] },
  { top: [{ keywords: ["无袖", "T恤", "黑"], categoryHint: "上衣" }], bottom: { keywords: ["工装", "短裤", "卡其"], categoryHint: "裤子" }, shoes: { keywords: ["凉鞋", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["墨镜", "黑"], categoryHint: "配饰" }] },
  { dress: { keywords: ["吊带", "连衣裙", "黑"], categoryHint: "裙子" }, shoes: { keywords: ["平底", "凉鞋", "白"], categoryHint: "鞋子" }, acc: [{ keywords: ["珍珠", "耳钉"], categoryHint: "耳环" }] },
  { top: [{ keywords: ["短袖", "棉麻", "米白"], categoryHint: "上衣" }], bottom: { keywords: ["短裤", "宽松", "浅灰"], categoryHint: "裤子" }, shoes: { keywords: ["帆船鞋", "米"], categoryHint: "鞋子" }, acc: [{ keywords: ["草编", "手链"], categoryHint: "手饰" }] },
];

const TEMPLATES_WARM: OutfitTemplate[] = [
  { top: [{ keywords: ["V领", "T恤", "短袖", "白"], categoryHint: "上衣" }], bottom: { keywords: ["西裤", "九分", "黑"], categoryHint: "裤子" }, shoes: { keywords: ["乐福鞋", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["项链", "细", "金"], categoryHint: "项链" }] },
  { top: [{ keywords: ["Polo", "藏青"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔裤", "直筒", "浅蓝"], categoryHint: "裤子" }, shoes: { keywords: ["运动鞋", "白"], categoryHint: "鞋子" }, acc: [{ keywords: ["皮带", "黑"], categoryHint: "腰带" }] },
  { top: [{ keywords: ["针织", "短袖", "米"], categoryHint: "上衣" }], bottom: { keywords: ["半身裙", "A字", "咖啡"], categoryHint: "裙子" }, shoes: { keywords: ["穆勒鞋", "米"], categoryHint: "鞋子" }, acc: [{ keywords: ["发箍", "咖"], categoryHint: "发饰" }] },
  { top: [{ keywords: ["衬衫", "棉", "浅灰"], categoryHint: "上衣" }], bottom: { keywords: ["西装", "短裤", "深灰"], categoryHint: "裤子" }, shoes: { keywords: ["帆布鞋", "白"], categoryHint: "鞋子" }, acc: [{ keywords: ["手链", "银"], categoryHint: "手饰" }] },
  { top: [{ keywords: ["雪纺", "衬衫", "杏"], categoryHint: "上衣" }], bottom: { keywords: ["阔腿裤", "米白"], categoryHint: "裤子" }, shoes: { keywords: ["单鞋", "卡其"], categoryHint: "鞋子" }, acc: [{ keywords: ["耳环", "珍珠"], categoryHint: "耳环" }] },
];

const TEMPLATES_MILD: OutfitTemplate[] = [
  { top: [{ keywords: ["打底衫", "纯棉", "白"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔裤", "直筒", "复古蓝"], categoryHint: "裤子" }, outer: { keywords: ["针织", "开衫", "黑"], categoryHint: "外套" }, shoes: { keywords: ["帆布鞋", "黑白"], categoryHint: "鞋子" }, acc: [{ keywords: ["戒指", "银"], categoryHint: "配饰" }] },
  { top: [{ keywords: ["打底", "半高领", "燕麦"], categoryHint: "上衣" }], bottom: { keywords: ["阔腿裤", "巧克力"], categoryHint: "裤子" }, outer: { keywords: ["风衣", "米白"], categoryHint: "外套" }, shoes: { keywords: ["短靴", "棕"], categoryHint: "鞋子" }, acc: [{ keywords: ["贝雷帽", "咖"], categoryHint: "帽子" }] },
  { top: [{ keywords: ["牛津纺", "衬衫", "蓝"], categoryHint: "上衣" }], bottom: { keywords: ["斜纹", "布裤", "卡其"], categoryHint: "裤子" }, outer: { keywords: ["毛衣", "圆领", "藏青"], categoryHint: "外套" }, shoes: { keywords: ["乐福鞋", "深棕"], categoryHint: "鞋子" } },
  { top: [{ keywords: ["短袖", "纯棉", "白"], categoryHint: "上衣" }], bottom: { keywords: ["西裤", "深灰"], categoryHint: "裤子" }, outer: { keywords: ["西装", "外套", "浅灰"], categoryHint: "外套" }, shoes: { keywords: ["板鞋", "白"], categoryHint: "鞋子" }, acc: [{ keywords: ["腰带", "黑"], categoryHint: "腰带" }] },
  { top: [{ keywords: ["木耳边", "衬衫", "杏"], categoryHint: "上衣" }], bottom: { keywords: ["百褶", "半身裙", "咖"], categoryHint: "裙子" }, outer: { keywords: ["针织", "马甲", "米"], categoryHint: "外套" }, shoes: { keywords: ["切尔西靴", "棕"], categoryHint: "鞋子" }, acc: [{ keywords: ["发夹", "珍珠"], categoryHint: "发饰" }] },
];

const TEMPLATES_COOL: OutfitTemplate[] = [
  { top: [{ keywords: ["毛衣", "半高领", "黑"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔裤", "直筒", "白"], categoryHint: "裤子" }, outer: { keywords: ["大衣", "羊毛", "灰"], categoryHint: "外套" }, shoes: { keywords: ["切尔西靴", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["围巾", "灰"], categoryHint: "围巾" }] },
  { top: [{ keywords: ["毛衣", "堆堆领", "米"], categoryHint: "上衣" }], bottom: { keywords: ["灯芯绒", "裤", "咖啡"], categoryHint: "裤子" }, outer: { keywords: ["泰迪", "外套", "燕麦"], categoryHint: "外套" }, shoes: { keywords: ["马丁靴", "深棕"], categoryHint: "鞋子" }, acc: [{ keywords: ["毛线帽", "咖"], categoryHint: "帽子" }] },
  { top: [{ keywords: ["T恤", "厚", "棉", "白"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔", "原牛", "深蓝"], categoryHint: "裤子" }, outer: { keywords: ["牛仔", "夹克", "中蓝"], categoryHint: "外套" }, shoes: { keywords: ["工装靴", "棕黄"], categoryHint: "鞋子" } },
  { top: [{ keywords: ["打底衫", "高领", "灰"], categoryHint: "上衣" }], bottom: { keywords: ["小脚裤", "加绒", "黑"], categoryHint: "裤子" }, outer: { keywords: ["大衣", "切斯特", "黑"], categoryHint: "外套" }, shoes: { keywords: ["短靴", "厚底", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["耳钉", "银"], categoryHint: "耳环" }] },
  { top: [{ keywords: ["毛衣", "杏"], categoryHint: "上衣" }], bottom: { keywords: ["半身裙", "毛呢", "咖"], categoryHint: "裙子" }, outer: { keywords: ["羽绒", "马甲", "米"], categoryHint: "外套" }, shoes: { keywords: ["膝靴", "咖"], categoryHint: "鞋子" }, acc: [{ keywords: ["贝雷帽", "米"], categoryHint: "帽子" }] },
];

const TEMPLATES_COLD: OutfitTemplate[] = [
  { top: [{ keywords: ["保暖", "内衣", "黑"], categoryHint: "上衣" }, { keywords: ["毛衣", "灰"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔裤", "加绒", "黑"], categoryHint: "裤子" }, outer: { keywords: ["羽绒服", "长款", "黑"], categoryHint: "外套" }, shoes: { keywords: ["雪地靴", "防滑", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["帽子", "针织", "黑"], categoryHint: "帽子" }, { keywords: ["围巾", "黑"], categoryHint: "围巾" }] },
  { top: [{ keywords: ["保暖", "内衣", "白"], categoryHint: "上衣" }, { keywords: ["毛衣", "燕麦"], categoryHint: "上衣" }], bottom: { keywords: ["休闲裤", "加绒", "米白"], categoryHint: "裤子" }, outer: { keywords: ["棉服", "长款", "米"], categoryHint: "外套" }, shoes: { keywords: ["雪地靴", "卡其"], categoryHint: "鞋子" }, acc: [{ keywords: ["耳罩", "毛绒", "米"], categoryHint: "配饰" }] },
  { top: [{ keywords: ["保暖", "内衣", "白"], categoryHint: "上衣" }, { keywords: ["卫衣", "黑"], categoryHint: "上衣" }], bottom: { keywords: ["工装裤", "加绒", "军绿"], categoryHint: "裤子" }, outer: { keywords: ["派克", "大衣", "黑"], categoryHint: "外套" }, shoes: { keywords: ["马丁靴", "加绒", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["冷帽", "黑"], categoryHint: "帽子" }] },
  { top: [{ keywords: ["保暖", "内衣", "米"], categoryHint: "上衣" }, { keywords: ["毛衣", "咖"], categoryHint: "上衣" }], bottom: { keywords: ["牛仔裤", "加绒", "深蓝"], categoryHint: "裤子" }, outer: { keywords: ["皮毛", "一体", "棕"], categoryHint: "外套" }, shoes: { keywords: ["雪地靴", "深棕"], categoryHint: "鞋子" }, acc: [{ keywords: ["围巾", "针织", "咖"], categoryHint: "围巾" }] },
  { top: [{ keywords: ["保暖", "内衣", "黑"], categoryHint: "上衣" }, { keywords: ["毛衣", "浅灰"], categoryHint: "上衣" }], bottom: { keywords: ["毛呢裤", "深灰"], categoryHint: "裤子" }, outer: { keywords: ["大衣", "羊毛", "炭灰"], categoryHint: "外套" }, shoes: { keywords: ["切尔西靴", "加绒", "黑"], categoryHint: "鞋子" }, acc: [{ keywords: ["围巾", "羊绒", "灰"], categoryHint: "围巾" }] },
];

function pickTemplate(temp: number, weatherCode: number): OutfitTemplate {
  let pool: OutfitTemplate[];
  if (temp >= 30) pool = TEMPLATES_HOT;
  else if (temp >= 25) pool = TEMPLATES_WARM;
  else if (temp >= 15) pool = TEMPLATES_MILD;
  else if (temp >= 5) pool = TEMPLATES_COOL;
  else pool = TEMPLATES_COLD;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Fuzzy match an item to a template slot
function fuzzyScore(item: ClothingItem, slot: TemplateSlot): number {
  const hay = (`${item.name || ""} ${item.category} ${(item.tags || []).join(" ")} ${item.material || ""} ${item.notes || ""} ${item.color || ""}`).toLowerCase();
  let score = 0;
  const kwOr = slot.keywords;
  for (const kw of kwOr) {
    const parts = kw.toLowerCase().split(/\s+/);
    for (const p of parts) {
      if (hay.includes(p)) score += 10;
    }
  }
  // category bonus
  if (hay.includes(slot.categoryHint.toLowerCase())) score += 5;
  return score;
}

function matchSlot(wardrobe: ClothingItem[], slot: TemplateSlot, excludeIds: Set<string>): ClothingItem | null {
  let best: ClothingItem | null = null;
  let bestScore = 0;
  for (const item of wardrobe) {
    if (excludeIds.has(item.id)) continue;
    const s = fuzzyScore(item, slot);
    if (s > bestScore) { bestScore = s; best = item; }
  }
  if (best) excludeIds.add(best.id);
  return best;
}

// Weather adjustments
function isRain(wc: number) { return (wc >= 51 && wc <= 65) || (wc >= 80 && wc <= 82); }
function isSnow(wc: number) { return wc >= 71 && wc <= 77; }
function isFog(wc: number) { return wc === 45 || wc === 48; }

/** Main entry: return a single outfit array from user's wardrobe */
export function recommendOutfit(wardrobe: ClothingItem[], temp: number, weatherCode: number): ClothingItem[] {
  const tmpl = pickTemplate(temp, weatherCode);
  const used = new Set<string>();
  const result: ClothingItem[] = [];

  // dress (连体单品) — always 1 item
  if (tmpl.dress) {
    const d = matchSlot(wardrobe, tmpl.dress, used);
    if (d) result.push(d);
  }
  // top (can be multi-layer)
  if (!tmpl.dress && tmpl.top) {
    for (const t of tmpl.top) {
      const item = matchSlot(wardrobe, t, used);
      if (item) result.push(item);
    }
  }
  // bottom
  if (!tmpl.dress && tmpl.bottom) {
    const b = matchSlot(wardrobe, tmpl.bottom, used);
    if (b) result.push(b);
  }
  // outer
  if (tmpl.outer) {
    const outerSlot = { ...tmpl.outer };
    // Weather adjustments on outer keywords
    if (isRain(weatherCode)) outerSlot.keywords = [...outerSlot.keywords, "风衣", "棉", "深"];
    if (isSnow(weatherCode)) outerSlot.keywords = [...outerSlot.keywords, "厚", "羽绒", "棉"];
    if (isFog(weatherCode)) outerSlot.keywords = [...outerSlot.keywords, "亮", "白", "浅", "米"];
    const o = matchSlot(wardrobe, outerSlot, used);
    if (o) result.push(o);
  }
  // shoes
  const shoeSlot = { ...tmpl.shoes };
  if (isSnow(weatherCode)) shoeSlot.keywords = [...shoeSlot.keywords, "靴", "防滑", "加绒"];
  if (isRain(weatherCode)) shoeSlot.keywords = [...shoeSlot.keywords, "防水", "深"];
  const shoe = matchSlot(wardrobe, shoeSlot, used);
  if (shoe) result.push(shoe);
  // accessories
  if (tmpl.acc) {
    for (const a of tmpl.acc) {
      const item = matchSlot(wardrobe, a, used);
      if (item && result.length < 6) result.push(item);
    }
  }

  return result;
}

export function getTempLabel(temp: number): string {
  if (temp <= 5) return '严寒';
  if (temp <= 10) return '寒冷';
  if (temp <= 15) return '微凉';
  if (temp <= 22) return '舒适';
  if (temp <= 28) return '温暖';
  return '炎热';
}

export function getMockWeather(): WeatherInfo {
  return { temp: 22, feelsLike: 20, description: '多云', icon: '⛅', city: '北京', weatherCode: 2 };
}

// Storage keys — scoped by active user
function userScope(): string {
  const settings = loadSettings();
  return settings.activeProfileId || 'default';
}

const KEYS = {
  _wardrobe: (s: string) => `sk_wardrobe_${s}`,
  _outfits:   (s: string) => `sk_outfits_${s}`,
  _favorites: (s: string) => `sk_favorites_${s}`,
  _posts:     (s: string) => `sk_posts_${s}`,
  PROFILES:   'sk_profiles',
  SETTINGS:   'sk_settings',
  // Old shared keys (for migration)
  _old: { WARDROBE: 'sk_wardrobe', OUTFITS: 'sk_outfits', FAVORITES: 'sk_favorites', POSTS: 'sk_posts' },
};

function migrateItems<T>(oldKey: string, newKey: string): T[] | null {
  try {
    const old = localStorage.getItem(oldKey);
    if (old) {
      if (safeSetItem(newKey, old)) {
        localStorage.removeItem(oldKey);
      }
      return JSON.parse(old) as T[];
    }
  } catch { /* ignore */ }
  return null;
}

function inspectWardrobeMetadata(scope:string){
 readStored(`sk_pending_wardrobe_${scope}`,stringList,[]);readStored(`sk_deleted_ids_${scope}`,stringList,[]);
}
function inspectRecordMetadata(kind:string,scope:string){
 readStored(`sk_pending_${kind}_${scope}`,value=>record(value)&&stringList(value.deleted),{deleted:[]});
}

// Wardrobe
export function loadWardrobe(): ClothingItem[] {
  const scope = userScope();
  inspectWardrobeMetadata(scope);
  const newKey = KEYS._wardrobe(scope);
  const oldKey = KEYS._old.WARDROBE;

  // Migrate old data on first access per scope
  let data = localStorage.getItem(newKey);
  if (!data && scope === "default") {
    data = localStorage.getItem(oldKey);
    if (data) {
      if (safeSetItem(newKey, data)) {
        localStorage.removeItem(oldKey);
      }
    }
  }

  const items = readStored<ClothingItem[]>(localStorage.getItem(newKey)!==null||scope!=="default"?newKey:oldKey, clothingList, getDefaultWardrobe());
  // Migrate old "围巾/丝巾/手套" to "围巾" and add new categories to registry if needed
  let changed = false;
  for (const item of items) {
    if (item.category === "围巾/丝巾/手套") {
      item.category = "围巾";
      changed = true;
    }
    if (item.category === "耳环发饰") {
      item.category = "发饰";
      changed = true;
    }
  }
  if (changed) saveWardrobe(items);
  return items;
}
export function saveWardrobe(items: ClothingItem[]): boolean {
  inspectWardrobeMetadata(userScope());
  return safeSetItem(KEYS._wardrobe(userScope()), JSON.stringify(items));
}

// Outfits
export function loadOutfits(): OutfitRecord[] {
  const scope = userScope();
  inspectRecordMetadata("outfits",scope);
  const newKey = KEYS._outfits(scope);
  let data = localStorage.getItem(newKey);
  if (!data && scope === "default") {
    data = localStorage.getItem(KEYS._old.OUTFITS);
    if (data) {
      if (safeSetItem(newKey, data)) {
        localStorage.removeItem(KEYS._old.OUTFITS);
      }
    }
  }
  return readStored(localStorage.getItem(newKey)!==null||scope!=="default"?newKey:KEYS._old.OUTFITS, outfitList, []);
}
export function saveOutfits(records: OutfitRecord[]): boolean {
  inspectRecordMetadata("outfits",userScope());
  const key = KEYS._outfits(userScope());
  if (safeSetItem(key, JSON.stringify(records))) return true;

  // Fallback: thumbnails can be regenerated; preserve the actual outfit records.
  const stripped = records.map((record) => ({ ...record, thumbnail: "" }));
  return safeSetItem(key, JSON.stringify(stripped));
}

// Profiles (multi-character)
export function loadProfiles(): UserProfile[] {
  const data = localStorage.getItem(KEYS.PROFILES);
  if (data) return readStored(KEYS.PROFILES, profileList, []);
  const defaultProfile: UserProfile = { id: 'default', name: '自己' };
  return [defaultProfile];
}
export function saveProfiles(profiles: UserProfile[]): boolean {
  return safeSetItem(KEYS.PROFILES, JSON.stringify(profiles));
}

// Settings
let sessionScope: string | null = null;
export function setSessionScope(id:string):void {sessionScope=id;}
export function loadSettings(): AppSettings {
  const settings=readStored<AppSettings>(KEYS.SETTINGS,settingsShape,{priceVisible:true,activeProfileId:'default'});
  return sessionScope===null?settings:{...settings,activeProfileId:sessionScope};
}
setIntegrityScopeResolver(()=>loadSettings().activeProfileId);
export function saveSettings(settings: AppSettings) {
  sessionScope=settings.activeProfileId;
  safeSetItem(KEYS.SETTINGS, JSON.stringify(settings));
}

// Active profile helper
export function getActiveProfile(): UserProfile {
  const profiles = loadProfiles();
  const settings = loadSettings();
  return profiles.find(p => p.id === settings.activeProfileId) || { id: settings.activeProfileId || "default", name: "自己" };
}

/** 切换当前活跃 profile —— 不同手机号对应不同 profile */
export function setActiveProfileId(id: string): void {
  sessionScope=id;
  const settings = loadSettings();
  settings.activeProfileId = id;
  saveSettings(settings);
  // 如果该 id 的 profile 不存在，创建一个空壳
  const profiles = loadProfiles();
  if (!profiles.find(p => p.id === id)) {
    const newProfile: UserProfile = { id, name: '自己' };
    profiles.unshift(newProfile);
    saveProfiles(profiles);
  }
}

// Posts (灵感广场)
export function loadPosts(): OutfitPost[] {
  const scope = userScope();
  const newKey = KEYS._posts(scope);
  let data = localStorage.getItem(newKey);
  if (!data && scope === "default") {
    data = localStorage.getItem(KEYS._old.POSTS);
    if (data) {
      if (safeSetItem(newKey, data)) {
        localStorage.removeItem(KEYS._old.POSTS);
      }
    }
  }
  return readStored(newKey, v => Array.isArray(v) && v.every(x => record(x) && typeof x.id === "string" && Array.isArray(x.items)), []);
}
export function savePosts(posts: OutfitPost[]) {
  safeSetItem(KEYS._posts(userScope()), JSON.stringify(posts));
}

// Legacy compat
export function loadProfile(): UserProfile {
  return getActiveProfile();
}
export function saveProfile(profile: UserProfile): boolean {
  const profiles = loadProfiles();
  const idx = profiles.findIndex(p => p.id === profile.id);
  if (idx >= 0) profiles[idx] = profile;
  else profiles.push(profile);
  return saveProfiles(profiles);
}

/**
 * No default items — wardrobe starts empty.
 * User adds items via the 上传 page; they persist to localStorage + Supabase.
 */
function getDefaultWardrobe(): ClothingItem[] {
  return [];
}

export function migrateAccountScope(previousScopes: string[], targetScope: string): void {
  const prefixes = [
    "sk_wardrobe_", "sk_outfits_", "sk_favorites_", "sk_posts_",
    "sk_custom_categories_", "sk_custom_scenes_", "sk_custom_materials_", "sk_custom_styles_",
    "sk_today_draft_", "sk_deleted_ids_", "sk_cloud_sync_", "sk_deleted_default_categories_", "sk_config_base_",
    "sk_pending_wardrobe_", "sk_pending_outfits_", "sk_pending_favorites_", "sk_profile_pending_",
  ];
  for (const prefix of prefixes) {
    const target = prefix + targetScope;
    if (localStorage.getItem(target) !== null) continue;
    const source = previousScopes.map((scope) => localStorage.getItem(prefix + scope))
      .find((value) => value !== null);
    if (source !== undefined) safeSetItem(target, source);
  }
  const profiles = loadProfiles();
  if (!profiles.some((profile) => profile.id === targetScope)) {
    const legacy = profiles.find((profile) => previousScopes.includes(profile.id));
    if (legacy) saveProfiles([...profiles, { ...legacy, id: targetScope }]);
  }
}
