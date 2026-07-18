import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import WardrobeStats from "@/components/WardrobeStats";
import { loadOutfits, loadWardrobe, type OutfitRecord } from "@/lib/store";
import { getOutfits } from "@/lib/storage";

export default function WardrobeInsightsPage() {
  const navigate = useNavigate();
  const [outfits, setOutfits] = useState<OutfitRecord[]>(() => loadOutfits());
  const wardrobeCount = loadWardrobe().length;

  useEffect(() => {
    getOutfits()
      .then((data) => setOutfits([...data].sort((a, b) => b.date.localeCompare(a.date))))
      .catch(() => setOutfits(loadOutfits()));
  }, []);

  return (
    <div className="app-page app-bottom-space bg-[#F7F7F7] px-4 page-noscale">
      <header className="sticky top-0 z-20 -mx-4 flex h-16 items-center border-b border-black/5 bg-[#F7F7F7]/95 px-4 backdrop-blur">
        <button onClick={() => navigate(-1)} className="btn-icon flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm" aria-label="返回">
          <ChevronLeft size={20} />
        </button>
        <h1 className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-base font-semibold text-foreground">衣橱洞察</h1>
      </header>

      <div className="pb-4 pt-2">
        <p className="px-1 text-xs leading-5 text-muted-foreground">了解衣物构成、穿搭习惯和最近90天的衣物使用情况。</p>
        {wardrobeCount > 0 ? (
          <WardrobeStats outfits={outfits} />
        ) : (
          <div className="mt-4 rounded-2xl bg-white px-5 py-10 text-center shadow-sm">
            <p className="text-sm font-medium text-foreground">衣橱还是空的</p>
            <p className="mt-2 text-xs text-muted-foreground">添加衣物后即可查看衣橱洞察。</p>
          </div>
        )}
      </div>
    </div>
  );
}
