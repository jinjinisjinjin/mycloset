/**
 * 穿衣区域配置 — 数字人底图标注
 *
 * 根据用户性别选择对应底图。
 * 标注工具: /tools/annotate.html
 *
 * ⚠️ 当前为初始估算值，请用标注工具微调后替换。
 */

export interface DressingZone {
  part: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AvatarConfig {
  src: string;
  width: number;
  height: number;
  zones: DressingZone[];
}

export const LAYER_ORDER: Record<string, number> = {
  "裤子": 1,
  "裙子": 1,
  "上衣": 2,
  "外套": 3,
  "鞋子": 4,
  "包包": 5,
  "帽子": 5,
  "腰带": 4,
  "围巾/丝巾/手套": 3,
  "耳环发饰": 5,
  围巾: 3, 丝巾: 3, 手套: 4, 项链: 4, 耳环: 5, 发饰: 5,
};

/**
 * 女性底图 769×1024
 * 区域设计原则：y起始在锁骨下方，w控制在肩宽内，h不超过腰
 */
export const AVATARS: Record<string, AvatarConfig> = {
  female: {
    src: "/avatars/avatar-female.png",
    width: 896,
    height: 1193,
    zones: [
      { part: "上衣", x: 270, y: 315, w: 360, h: 290 },
      { part: "外套", x: 245, y: 290, w: 410, h: 340 },
      { part: "裤子", x: 280, y: 618, w: 340, h: 430 },
      { part: "裙子", x: 280, y: 618, w: 340, h: 360 },
      { part: "鞋子", x: 315, y: 1060, w: 255, h: 70 },
    ],
  },
  /** 男性底图 896×1193 */
  male: {
    src: "/avatars/avatar-male.png",
    width: 896,
    height: 1193,
    zones: [
      { part: "上衣", x: 280, y: 310, w: 340, h: 300 },
      { part: "外套", x: 260, y: 290, w: 380, h: 340 },
      { part: "裤子", x: 300, y: 630, w: 300, h: 420 },
      { part: "裙子", x: 300, y: 630, w: 300, h: 360 },
      { part: "鞋子", x: 330, y: 1060, w: 240, h: 70 },
    ],
  },
};

export function getAvatarKey(gender?: string): string {
  if (gender === "male") return "male";
  return "female";
}

export const DEFAULT_AVATAR_KEY = "***";

export function getZone(avatarKey: string, category: string): DressingZone | null {
  const cfg = AVATARS[avatarKey];
  if (!cfg) return null;
  return cfg.zones.find(z => z.part === category) || null;
}

export function getLayerOrder(category: string): number {
  return LAYER_ORDER[category] ?? 3;
}
