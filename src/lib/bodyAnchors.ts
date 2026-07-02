/**
 * 数字人骨骼锚点 — 品类自适应缩放 & 居中对齐的核心参照系
 *
 * 每套底图定义：
 *  - shoulderCenter: 领口/肩线中心 (上衣/外套 X 锚点, Y 锚点)
 *  - waistCenter:    腰部中心 (裤子/裙子 X 锚点, Y 锚点)
 *  - shoulderWidth:  肩宽像素 (上衣目标宽度的参照)
 *  - waistWidth:     腰宽像素 (下装目标宽度的参照)
 *
 * 所有值均为对应 896×1193 底图的绝对像素坐标。
 */

export interface BodyAnchor {
  /** 肩线中心 x */
  shoulderCX: number;
  /** 肩线中心 y (领口附近) */
  shoulderCY: number;
  /** 腰部中心 x */
  waistCX: number;
  /** 腰部中心 y (腰带线) */
  waistCY: number;
  /** 肩宽像素 */
  shoulderWidth: number;
  /** 腰宽像素 */
  waistWidth: number;
}

/**
 * 品类 → 目标锚点映射
 */
export type AnchorTarget = "shoulder" | "waist";

export const CATEGORY_ANCHOR: Record<string, AnchorTarget> = {
  "上衣": "shoulder",
  "外套": "shoulder",
  "西装": "shoulder",
  "T恤": "shoulder",
  "衬衫": "shoulder",
  "卫衣": "shoulder",
  "毛衣": "shoulder",
  "裤子": "waist",
  "裙子": "waist",     // 默认下装锚点，连衣裙在引擎层特殊处理
  "短裤": "waist",
};

/**
 * 检测是否为连衣裙（子类别含"连衣裙"）
 * 连衣裙应锚到 shoulder，且不和裤子/裙子冲突
 */
export function isOnePieceDress(tags?: string[], name?: string): boolean {
  const keywords = ["连衣裙", "onepiece", "one-piece", "连体裤"];
  return tags?.some(t => keywords.some(k => t.includes(k))) ||
         name?.match(/连衣裙|onepiece|one.?piece/i) != null ||
         false;
}

/** 贴合系数：衣服宽度 = 锚点宽度 × 该系数，设 1.05 保证微宽于身体 */
export const FIT_COEFFICIENT = 1.05;

export const ANCHORS: Record<string, BodyAnchor> = {
  female: {
    shoulderCX: 450,
    shoulderCY: 260,   // 领口位，高于锁骨线
    waistCX: 450,
    waistCY: 625,
    shoulderWidth: 355,
    waistWidth: 340,
  },
  male: {
    shoulderCX: 450,
    shoulderCY: 250,
    waistCX: 450,
    waistCY: 640,
    shoulderWidth: 340,
    waistWidth: 300,
  },
};
