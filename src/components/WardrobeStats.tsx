import CachedImage from "@/components/CachedImage";
import { useMemo } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { loadWardrobe, loadOutfits, type OutfitRecord, COLOR_TAGS } from "@/lib/store";

const CATEGORY_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--accent-foreground))",
  "hsl(24, 70%, 55%)",
  "hsl(142, 50%, 45%)",
  "hsl(262, 50%, 55%)",
  "hsl(340, 60%, 55%)",
  "hsl(45, 70%, 50%)",
  "hsl(200, 60%, 50%)",
  "hsl(0, 50%, 55%)",
  "hsl(170, 50%, 45%)",
];

const SEASON_COLORS = [
  "hsl(40, 80%, 55%)",
  "hsl(142, 50%, 45%)",
  "hsl(210, 60%, 50%)",
  "hsl(340, 60%, 55%)",
];

const SCENE_COLORS = [
  "hsl(var(--primary))",
  "hsl(24, 70%, 55%)",
  "hsl(340, 60%, 55%)",
  "hsl(200, 60%, 50%)",
  "hsl(45, 70%, 50%)",
  "hsl(170, 50%, 45%)",
  "hsl(0, 50%, 55%)",
  "hsl(142, 50%, 45%)",
];

const COLOR_GROUP_COLORS: Record<string, string> = {
  "中性色": "#77736D",
  "暖色系": "#E57B5F",
  "冷色系": "#5B8DB8",
  "特殊色": "#9B6BB3",
};

/** 兼容旧季节值 → 新四项：夏季/春秋/冬季/一年四季 */
function normalizeSeason(raw: string): string {
  if (!raw) return "";
  const s = raw.trim();
  if (s === "春" || s === "秋" || s === "春天" || s === "秋天") return "春秋";
  if (s === "夏" || s === "夏天") return "夏季";
  if (s === "冬" || s === "冬天") return "冬季";
  return s;
}

interface Props {
  outfits?: OutfitRecord[];
}

export default function WardrobeStats({ outfits: outfitsProp }: Props) {
  const wardrobe = loadWardrobe();
  const outfits = outfitsProp ?? loadOutfits();

  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    wardrobe.forEach((item) => {
      map[item.category] = (map[item.category] || 0) + 1;
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [wardrobe]);

  const seasonData = useMemo(() => {
    const map: Record<string, number> = { "夏季": 0, "春秋": 0, "冬季": 0, "一年四季": 0 };
    wardrobe.forEach((item) => {
      const s = normalizeSeason(item.season || "");
      if (!s || !Object.prototype.hasOwnProperty.call(map, s)) return;
      map[s] = (map[s] || 0) + 1;
    });
    return Object.entries(map)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [wardrobe]);

  const sceneData = useMemo(() => {
    const map: Record<string, number> = {};
    outfits.forEach((outfit) => {
      const scene = outfit.scene?.trim();
      if (!scene || scene.toLowerCase() === "default") return;
      map[scene] = (map[scene] || 0) + 1;
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [outfits]);

  const colorGroupData = useMemo(() => {
    const map: Record<string, number> = { "中性色": 0, "暖色系": 0, "冷色系": 0, "特殊色": 0 };
    wardrobe.forEach((item) => {
      const group = item.colorGroup || (item.color ? COLOR_TAGS[item.color] : undefined);
      if (group && Object.prototype.hasOwnProperty.call(map, group)) map[group] += 1;
    });
    return Object.entries(map)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [wardrobe]);

  const utilization = useMemo(() => {
    const DAY = 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - 90 * DAY;
    const recentOutfits = outfits.filter((outfit) => {
      const time = new Date(`${outfit.date}T00:00:00`).getTime();
      return Number.isFinite(time) && time >= cutoff;
    });
    const wornIds = new Set(recentOutfits.flatMap((outfit) => outfit.items.map((item) => item.id)));
    const recentlyWorn = wardrobe.filter((item) => wornIds.has(item.id));
    const idle = wardrobe.filter((item) => {
      if (wornIds.has(item.id)) return false;
      const addedTime = new Date(item.addedAt).getTime();
      return Number.isFinite(addedTime) && addedTime < cutoff;
    });
    const waitingForData = wardrobe.filter((item) => !wornIds.has(item.id) && !idle.some((idleItem) => idleItem.id === item.id));
    return {
      recentlyWorn,
      idle,
      waitingForData,
      percentage: wardrobe.length > 0 ? Math.round((recentlyWorn.length / wardrobe.length) * 100) : 0,
    };
  }, [outfits, wardrobe]);

  if (wardrobe.length === 0) return null;

  const renderLabel = ({ name, percent }: { name: string; percent: number }) =>
    `${name} ${(percent * 100).toFixed(0)}%`;

  return (
    <div className="grid grid-cols-2 gap-3 mt-4">
      {/* Category pie */}
      <div className="glass-card p-3 flex flex-col items-center">
        <p className="text-xs font-semibold text-foreground mb-1">衣物种类</p>
        <ResponsiveContainer width="100%" height={140}>
          <PieChart>
            <Pie
              data={categoryData}
              dataKey="value"
              cx="50%"
              cy="50%"
              outerRadius={50}
              innerRadius={20}
              paddingAngle={2}
              label={renderLabel}
              labelLine={false}
              fontSize={8}
            >
              {categoryData.map((_, i) => (
                <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap justify-center gap-1 mt-1">
          {categoryData.map((d, i) => (
            <span key={d.name} className="flex items-center gap-0.5 text-[9px] text-muted-foreground">
              <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: CATEGORY_COLORS[i % CATEGORY_COLORS.length] }} />
              {d.name}
            </span>
          ))}
        </div>
      </div>

      {/* Season pie */}
      <div className="glass-card p-3 flex flex-col items-center">
        <p className="text-xs font-semibold text-foreground mb-1">季节占比</p>
        <ResponsiveContainer width="100%" height={140}>
          <PieChart>
            <Pie
              data={seasonData}
              dataKey="value"
              cx="50%"
              cy="50%"
              outerRadius={50}
              innerRadius={20}
              paddingAngle={2}
              label={renderLabel}
              labelLine={false}
              fontSize={8}
            >
              {seasonData.map((_, i) => (
                <Cell key={i} fill={SEASON_COLORS[i % SEASON_COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap justify-center gap-1 mt-1">
          {seasonData.map((d, i) => (
            <span key={d.name} className="flex items-center gap-0.5 text-[9px] text-muted-foreground">
              <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: SEASON_COLORS[i % SEASON_COLORS.length] }} />
              {d.name}
            </span>
          ))}
        </div>
      </div>

      {/* Scene and color pies */}
      {(sceneData.length > 0 || colorGroupData.length > 0) && (
        <div className="col-span-2 grid grid-cols-2 gap-3">
          {/* 穿搭场景占比 */}
          <div className="glass-card p-3 flex flex-col items-center">
            <p className="text-xs font-semibold text-foreground mb-1">穿搭场景占比</p>
            {sceneData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height={140}>
                  <PieChart>
                    <Pie data={sceneData} dataKey="value" cx="50%" cy="50%" outerRadius={50} innerRadius={20} paddingAngle={2} label={renderLabel} labelLine={false} fontSize={8}>
                      {sceneData.map((_, i) => (
                        <Cell key={i} fill={SCENE_COLORS[i % SCENE_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex flex-wrap justify-center gap-1 mt-1">
                  {sceneData.map((d, i) => (
                    <span key={d.name} className="flex items-center gap-0.5 text-[9px] text-muted-foreground">
                      <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: SCENE_COLORS[i % SCENE_COLORS.length] }} />
                      {d.name}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="flex min-h-[140px] items-center text-center text-[10px] text-muted-foreground">保存穿搭并选择场景后解锁</p>
            )}
          </div>

          {/* 色系分布 */}
          <div className="glass-card p-3 flex flex-col items-center">
            <p className="text-xs font-semibold text-foreground mb-1">色系分布</p>
            {colorGroupData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height={140}>
                  <PieChart>
                    <Pie data={colorGroupData} dataKey="value" cx="50%" cy="50%" outerRadius={50} innerRadius={20} paddingAngle={2} label={renderLabel} labelLine={false} fontSize={8}>
                      {colorGroupData.map((item) => (
                        <Cell key={item.name} fill={COLOR_GROUP_COLORS[item.name]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex flex-wrap justify-center gap-1 mt-1">
                  {colorGroupData.map((item) => (
                    <span key={item.name} className="flex items-center gap-0.5 text-[9px]" style={{ color: COLOR_GROUP_COLORS[item.name] }}>
                      <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: COLOR_GROUP_COLORS[item.name] }} />
                      {item.name}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className="flex min-h-[140px] items-center text-center text-[10px] text-muted-foreground">为衣物选择颜色后解锁</p>
            )}
          </div>
        </div>
      )}

      {/* Clothing utilization */}
      <div className="glass-card col-span-2 p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">衣物利用率</p>
            <p className="mt-1 text-[10px] text-muted-foreground">最近90天穿过 {utilization.recentlyWorn.length} / {wardrobe.length} 件</p>
          </div>
          <p className="text-2xl font-semibold tabular-nums text-foreground">{utilization.percentage}%</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${utilization.percentage}%` }} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <UtilizationGroup title="近期穿过" items={utilization.recentlyWorn} emptyText="近90天暂无记录" />
          <UtilizationGroup title="闲置衣物" items={utilization.idle} emptyText="暂未发现闲置衣物" />
        </div>
        {utilization.waitingForData.length > 0 && (
          <p className="mt-3 text-[10px] text-muted-foreground">另有 {utilization.waitingForData.length} 件新加入衣物正在积累穿搭记录，不计为闲置。</p>
        )}
      </div>
    </div>
  );
}

function UtilizationGroup({ title, items, emptyText }: { title: string; items: ReturnType<typeof loadWardrobe>; emptyText: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground">{title}</p>
        <span className="text-[10px] text-muted-foreground">{items.length}件</span>
      </div>
      {items.length > 0 ? (
        <div className="flex gap-1.5 overflow-hidden">
          {items.slice(0, 4).map((item) => (
            <div key={item.id} className="min-w-0 flex-1">
              <div className="aspect-square overflow-hidden rounded-lg bg-white">
                <CachedImage src={item.imageUrl} alt={item.name || item.category} className="h-full w-full object-contain" loading="lazy" />
              </div>
              <p className="mt-1 truncate text-center text-[9px] text-muted-foreground">{item.name || item.category}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex min-h-[58px] items-center justify-center rounded-xl bg-secondary/40 px-2 text-center text-[9px] text-muted-foreground">{emptyText}</div>
      )}
    </div>
  );
}
