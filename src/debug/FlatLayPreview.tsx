/**
 * Debug preview page for FlatLayOutfit component.
 * Used during development to test visual layout without touching the main app.
 *
 * Remove this file after Phase 4 verification is complete.
 */
import { useState } from "react";
import FlatLayOutfit from "@/components/FlatLayOutfit";
import OutfitSwitcher from "@/components/OutfitSwitcher";
import type { ClothingItem } from "@/lib/store";

const MOCK_WARDROBE: ClothingItem[] = [
  {
    id: "a1", name: "白色棉质T恤", category: "上衣",
    tags: ["T恤", "白色", "棉"], imageUrl: "", price: 89,
    tempRange: [20, 35], addedAt: "2026-06-01",
  },
  {
    id: "a2", name: "牛仔夹克", category: "外套",
    tags: ["夹克", "牛仔", "蓝色"], imageUrl: "", price: 399,
    tempRange: [10, 22], addedAt: "2026-06-02",
  },
  {
    id: "a3", name: "卡其休闲裤", category: "裤子",
    tags: ["休闲裤", "卡其色"], imageUrl: "", price: 259,
    tempRange: [10, 28], addedAt: "2026-06-03",
  },
  {
    id: "a4", name: "黑色帆布鞋", category: "鞋子",
    tags: ["帆布鞋", "黑色"], imageUrl: "", price: 199,
    tempRange: [5, 40], addedAt: "2026-06-04",
  },
  {
    id: "a5", name: "棕色斜挎包", category: "包包",
    tags: ["斜挎包", "棕色"], imageUrl: "", price: 299,
    tempRange: [0, 40], addedAt: "2026-06-05",
  },
  {
    id: "a6", name: "黑色棒球帽", category: "帽子",
    tags: ["棒球帽", "黑色"], imageUrl: "", price: 69,
    tempRange: [0, 40], addedAt: "2026-06-06",
  },
  {
    id: "a7", name: "灰色羊毛围巾", category: "围巾/丝巾/手套",
    tags: ["围巾", "灰色", "羊毛"], imageUrl: "", price: 149,
    tempRange: [-5, 10], addedAt: "2026-06-07",
  },
  {
    id: "a8", name: "珍珠耳钉", category: "耳环发饰",
    tags: ["耳饰", "珍珠"], imageUrl: "", price: 59,
    tempRange: [0, 40], addedAt: "2026-06-08",
  },
];

// Extra wardrobe items for OutfitSwitcher demo
const FULL_WARDROBE: ClothingItem[] = [
  ...MOCK_WARDROBE,
  {
    id: "b1", name: "黑色连帽卫衣", category: "上衣",
    tags: ["卫衣", "黑色"], imageUrl: "", price: 249,
    tempRange: [10, 22], addedAt: "2026-06-09",
  },
  {
    id: "b2", name: "米色针织衫", category: "上衣",
    tags: ["针织衫", "米色"], imageUrl: "", price: 199,
    tempRange: [15, 25], addedAt: "2026-06-10",
  },
  {
    id: "b3", name: "深蓝牛仔裤", category: "裤子",
    tags: ["牛仔裤", "深蓝"], imageUrl: "", price: 299,
    tempRange: [5, 30], addedAt: "2026-06-11",
  },
  {
    id: "b4", name: "白色运动鞋", category: "鞋子",
    tags: ["运动鞋", "白色"], imageUrl: "", price: 499,
    tempRange: [0, 40], addedAt: "2026-06-12",
  },
];

export default function FlatLayPreview() {
  const [items, setItems] = useState<ClothingItem[]>(MOCK_WARDROBE.slice(0, 6));
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherCategory, setSwitcherCategory] = useState("");
  const [switcherItemId, setSwitcherItemId] = useState("");

  const handleItemClick = (item: ClothingItem) => {
    setSwitcherCategory(item.category);
    setSwitcherItemId(item.id);
    setSwitcherOpen(true);
  };

  const handleSwap = (newItem: ClothingItem) => {
    setItems((prev) =>
      prev.map((i) => (i.id === switcherItemId ? newItem : i))
    );
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Header */}
      <div className="bg-card px-4 py-3 border-b border-border/30">
        <h1 className="text-base font-bold text-foreground">
          🔧 FlatLay 平铺穿搭预览
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          开发调试页面 · 点击单品可测试 OutfitSwitcher
        </p>
      </div>

      {/* Mock weather bar */}
      <div className="bg-card/60 px-4 py-2 flex items-center gap-2 text-sm">
        <span>☀️</span>
        <span className="font-semibold">26°C</span>
        <span className="text-muted-foreground">上海 · 晴 · 体感 28°C</span>
      </div>

      {/* Flat lay outfit */}
      <div className="bg-white/80 rounded-xl mx-3 mt-3 shadow-sm border border-border/20 min-h-[400px]">
        <FlatLayOutfit
          items={items}
          onItemClick={handleItemClick}
          emptyMessage="点击下方按钮智能推荐穿搭"
        />
      </div>

      {/* Stats */}
      <div className="px-4 py-2">
        <p className="text-xs text-muted-foreground">
          当前穿搭：{items.length} 件单品 · 点击任意单品可测试替换
        </p>
      </div>

      {/* Outfit Switcher */}
      <OutfitSwitcher
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        category={switcherCategory}
        wardrobe={FULL_WARDROBE}
        currentItemId={switcherItemId}
        onSelect={handleSwap}
      />
    </div>
  );
}
