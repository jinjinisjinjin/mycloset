/**
 * ── 品类分组规则 ──
 * 供画布排版 / 换装引擎 / 智能穿搭等所有模块统一读取。
 * 未知标签默认归入配饰组。
 */

/** 核心组 — 穿着于身体躯干的主体衣物 */
export const MAIN_GROUP: ReadonlySet<string> = new Set([
  "外套", "上衣", "裤子", "裙子", "西装",
]);

/** 配饰组 — 穿戴于身体外围的配件与装饰 */
export const ACCESSORY_GROUP: ReadonlySet<string> = new Set([
  "鞋子", "包", "帽子", "腰带", "围巾", "丝巾", "手套",
  "项链", "耳环", "手镯", "戒指", "发饰", "墨镜", "胸针", "首饰", "其他",
]);

/** 连衣裙/连体单品 — 属于核心组但需特殊排版处理 */
export const ONE_PIECE_GROUP: ReadonlySet<string> = new Set([
  "连衣裙",
]);

/**
 * 判断品类属于核心组还是配饰组。
 * 未知标签默认归入配饰组。
 */
export function classifyGroup(category: string): "main" | "accessory" {
  if (MAIN_GROUP.has(category)) return "main";
  return "accessory";
}
