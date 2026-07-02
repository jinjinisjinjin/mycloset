import { useMemo } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { loadWardrobe, loadOutfits, type OutfitRecord } from "@/lib/store";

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
  "hsl(142, 50%, 50%)",
  "hsl(24, 80%, 55%)",
  "hsl(210, 60%, 50%)",
];

const STYLE_COLORS = [
  "hsl(var(--primary))",
  "hsl(24, 70%, 55%)",
  "hsl(340, 60%, 55%)",
  "hsl(200, 60%, 50%)",
  "hsl(45, 70%, 50%)",
  "hsl(170, 50%, 45%)",
  "hsl(0, 50%, 55%)",
  "hsl(142, 50%, 45%)",
];

// Map store categories to season buckets
function toSeason(tempRange: [number, number] | undefined): string {
  if (!tempRange || tempRange.length < 2) return "春秋";
  const avg = (tempRange[0] + tempRange[1]) / 2;
  if (avg >= 25) return "夏季";
  if (avg <= 10) return "冬季";
  return "春秋";
}

/** 从穿搭记录中统计场景/风格频次 */
function computeStyleData(outfits: OutfitRecord[]) {
  const map: Record<string, number> = {};
  outfits.forEach((o) => {
    const scene = o.scene?.trim();
    if (!scene) return;
    map[scene] = (map[scene] || 0) + 1;
  });
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  return { entries, total };
}

interface Props {
  outfits?: OutfitRecord[];
}

export default function WardrobeStats({ outfits: outfitsProp }: Props) {
  const wardrobe = loadWardrobe();
  const outfits = outfitsProp ?? loadOutfits();

  const styleResult = useMemo(() => computeStyleData(outfits), [outfits]);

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
    const map: Record<string, number> = { "春秋": 0, "夏季": 0, "冬季": 0 };
    wardrobe.forEach((item) => {
      const s = toSeason(item.tempRange);
      map[s] = (map[s] || 0) + 1;
    });
    return Object.entries(map)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [wardrobe]);

  if (wardrobe.length === 0) return null;

  const renderLabel = ({ name, percent }: { name: string; percent: number }) =>
    `${name} ${(percent * 100).toFixed(0)}%`;

  const stylePieData = styleResult.entries.map(([k, v]) => ({ name: k, value: v }));
  const topStyle = styleResult.entries[0];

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

      {/* Style card — 最常穿风格 */}
      <div className="glass-card p-3 flex flex-col items-center col-span-2">
        <p className="text-xs font-semibold text-foreground mb-2">风格偏好</p>
        {topStyle ? (
          <div className="flex items-center gap-4 w-full justify-center">
            {/* Highlight: top style */}
            <div className="flex flex-col items-center">
              <span className="text-2xl font-bold text-primary">
                {topStyle[0]}
              </span>
              <span className="text-xs text-muted-foreground">
                {((topStyle[1] / styleResult.total) * 100).toFixed(0)}%
              </span>
            </div>
            {/* Mini pie for remaining */}
            {stylePieData.length > 1 && (
              <ResponsiveContainer width="140" height={100}>
                <PieChart>
                  <Pie
                    data={stylePieData}
                    dataKey="value"
                    cx="50%"
                    cy="50%"
                    outerRadius={42}
                    innerRadius={18}
                    paddingAngle={2}
                  >
                    {stylePieData.map((_, i) => (
                      <Cell key={i} fill={STYLE_COLORS[i % STYLE_COLORS.length]} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            )}
            {/* Legend */}
            {stylePieData.length > 1 && (
              <div className="flex flex-col gap-0.5">
                {stylePieData.slice(0, 5).map((d, i) => (
                  <span key={d.name} className="flex items-center gap-1 text-[9px] text-muted-foreground">
                    <span className="w-2 h-2 rounded-full inline-block shrink-0" style={{ backgroundColor: STYLE_COLORS[i % STYLE_COLORS.length] }} />
                    {d.name} {((d.value / styleResult.total) * 100).toFixed(0)}%
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground py-2">
            暂无穿搭记录，在「今日穿搭」保存后解锁风格分析
          </p>
        )}
      </div>
    </div>
  );
}
