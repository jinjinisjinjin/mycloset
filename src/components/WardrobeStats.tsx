import { useMemo } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { loadWardrobe, loadOutfits, type OutfitRecord, COLOR_TAGS, COLOR_GROUPS, ALL_COLORS } from "@/lib/store";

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

const DETAIL_COLORS = [
  "#2C2C2C","#E0E0E0","#9E9E9E","#F5E6D3","#C4A882",
  "#D64545","#F4A7B9","#F5A623","#F8E71C","#8B572A",
  "#4A90D9","#1B3A5C","#50C878","#8E44AD","#5D7A3E",
  "#6C8EBF","#B0B0B0","#E8C547",
];

/** 兼容旧季节值 → 新四项：夏季/春秋/冬季/一年四季 */
function normalizeSeason(raw: string): string {
  if (!raw) return "";
  const s = raw.trim();
  if (s === "春" || s === "秋" || s === "春天" || s === "秋天") return "春秋";
  if (s === "夏" || s === "夏天") return "夏季";
  if (s === "冬" || s === "冬天") return "冬季";
  return s;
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
    const map: Record<string, number> = { "夏季": 0, "春秋": 0, "冬季": 0, "一年四季": 0 };
    wardrobe.forEach((item) => {
      const s = normalizeSeason(item.season || "");
      if (!s || !map.hasOwnProperty(s)) return;
      map[s] = (map[s] || 0) + 1;
    });
    return Object.entries(map)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [wardrobe]);

  const colorGroupData = useMemo(() => {
    const map: Record<string, number> = { "中性色": 0, "暖色系": 0, "冷色系": 0, "特殊色": 0 };
    wardrobe.forEach((item) => {
      const group = item.colorGroup || (item.color ? COLOR_TAGS[item.color] : undefined);
      if (group && map.hasOwnProperty(group)) map[group] = (map[group] || 0) + 1;
    });
    return Object.entries(map).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value }));
  }, [wardrobe]);

  const colorData = useMemo(() => {
    const map: Record<string, number> = {};
    wardrobe.forEach((item) => {
      if (item.color) map[item.color] = (map[item.color] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, value]) => ({ name, value }));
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

      {/* Color pies */}
      {wardrobe.some(i => i.color) && (
        <div className="col-span-2 grid grid-cols-2 gap-3">
          {/* 色系大类占比 */}
          <div className="glass-card p-3 flex flex-col items-center">
            <p className="text-xs font-semibold text-foreground mb-1">色系占比</p>
            <ResponsiveContainer width="100%" height={140}>
              <PieChart>
                <Pie
                  data={colorGroupData}
                  dataKey="value"
                  cx="50%" cy="50%" outerRadius={50} innerRadius={20}
                  paddingAngle={2}
                  label={renderLabel}
                  labelLine={false}
                  fontSize={8}
                >
                  {colorGroupData.map((_, i) => (
                    <Cell key={i} fill={["#8B7355","#E87A5D","#5B8DB8","#C4A882"][i % 4]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-wrap justify-center gap-1 mt-1">
              {colorGroupData.map((d, i) => (
                <span key={d.name} className="flex items-center gap-0.5 text-[9px] text-muted-foreground">
                  <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: ["#8B7355","#E87A5D","#5B8DB8","#C4A882"][i % 4] }} />
                  {d.name}
                </span>
              ))}
            </div>
          </div>

          {/* 具体颜色占比 */}
          <div className="glass-card p-3 flex flex-col items-center">
            <p className="text-xs font-semibold text-foreground mb-1">颜色分布</p>
            <ResponsiveContainer width="100%" height={140}>
              <PieChart>
                <Pie data={colorData} dataKey="value" cx="50%" cy="50%" outerRadius={50} innerRadius={20} paddingAngle={2} label={renderLabel} labelLine={false} fontSize={8}>
                  {colorData.map((_, i) => (
                    <Cell key={i} fill={DETAIL_COLORS[i % DETAIL_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-wrap justify-center gap-1 mt-1">
              {colorData.map((d, i) => (
                <span key={d.name} className="flex items-center gap-0.5 text-[9px] text-muted-foreground">
                  <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: DETAIL_COLORS[i % DETAIL_COLORS.length] }} />
                  {d.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Style card */}
      <div className="glass-card p-3 flex flex-col items-center col-span-2">
        <p className="text-xs font-semibold text-foreground mb-2">风格偏好</p>
        {topStyle ? (
          <div className="flex items-center gap-4 w-full justify-center">
            <div className="flex flex-col items-center">
              <span className="text-2xl font-bold text-primary">
                {topStyle[0]}
              </span>
              <span className="text-xs text-muted-foreground">
                {((topStyle[1] / styleResult.total) * 100).toFixed(0)}%
              </span>
            </div>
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
