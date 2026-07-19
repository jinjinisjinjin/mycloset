import type { ClothingItem } from "@/lib/store";

export type GarmentRole = "top" | "bottom" | "onePiece" | "outer" | "shoes" | "accessory";

const ONE_PIECE_HINTS = ["连衣裙", "吊带裙", "背带裙", "旗袍", "公主裙", "连体裤", "连体衣"];

/** 把产品品类归一成穿搭槽位，避免模型把裤子、半身裙和连衣裙同时使用。 */
export function getGarmentRole(item: ClothingItem): GarmentRole {
  const detail = `${item.subCategory || ""} ${item.name || ""} ${(item.tags || []).join(" ")}`;
  if (ONE_PIECE_HINTS.some((hint) => detail.includes(hint))) return "onePiece";
  if (item.category === "外套" || item.category === "西装") return "outer";
  if (item.category === "上衣") return "top";
  if (item.category === "裤子" || item.category === "裙子" || item.category === "下装") return "bottom";
  if (item.category === "鞋子" || item.category === "鞋") return "shoes";
  return "accessory";
}

function pickWeatherSuitable(items: ClothingItem[], temp: number, used: Set<string>) {
  return items
    .filter((item) => !used.has(item.id))
    .sort((a, b) => {
      const aFits = temp >= a.tempRange[0] && temp <= a.tempRange[1] ? 1 : 0;
      const bFits = temp >= b.tempRange[0] && temp <= b.tempRange[1] ? 1 : 0;
      return bFits - aFits;
    })[0];
}

export interface ValidatedOutfit {
  items: ClothingItem[];
  adjusted: boolean;
}

/**
 * 对 AI/本地规则结果做确定性校验：
 * - 连体单品与上装、裤子、半身裙互斥
 * - 普通搭配最多一个下装；炎热天气最多一件上装，冷天允许两层
 * - 外套、鞋各最多一件，配饰最多两件
 * - 普通搭配缺上装或下装时，从衣橱补齐一个适温单品
 */
export function validateOutfitStructure(
  proposed: ClothingItem[],
  wardrobe: ClothingItem[],
  temp: number,
): ValidatedOutfit {
  const unique = proposed.filter(
    (item, index, list) => item && list.findIndex((other) => other.id === item.id) === index,
  );
  const roles = unique.map((item) => ({ item, role: getGarmentRole(item) }));
  const onePieces = roles.filter((entry) => entry.role === "onePiece").map((entry) => entry.item);
  const tops = roles.filter((entry) => entry.role === "top").map((entry) => entry.item);
  const bottoms = roles.filter((entry) => entry.role === "bottom").map((entry) => entry.item);

  // 有完整的“上装 + 下装”时采用分体方案；否则连体单品优先于孤立下装。
  const useOnePiece = onePieces.length > 0 && !(tops.length > 0 && bottoms.length > 0);
  const used = new Set<string>();
  const result: ClothingItem[] = [];
  const push = (item?: ClothingItem) => {
    if (!item || used.has(item.id)) return;
    used.add(item.id);
    result.push(item);
  };

  if (useOnePiece) {
    push(onePieces[0]);
  } else {
    const maxTops = temp < 15 ? 2 : 1;
    tops.slice(0, maxTops).forEach(push);
    push(bottoms[0]);

    if (!tops.length) {
      push(pickWeatherSuitable(wardrobe.filter((item) => getGarmentRole(item) === "top"), temp, used));
    }
    if (!bottoms.length) {
      push(pickWeatherSuitable(wardrobe.filter((item) => getGarmentRole(item) === "bottom"), temp, used));
    }
  }

  push(roles.find((entry) => entry.role === "outer")?.item);
  push(roles.find((entry) => entry.role === "shoes")?.item);
  roles.filter((entry) => entry.role === "accessory").slice(0, 2).forEach((entry) => push(entry.item));

  return {
    items: result.slice(0, 6),
    adjusted: result.map((item) => item.id).join("|") !== unique.map((item) => item.id).join("|"),
  };
}
