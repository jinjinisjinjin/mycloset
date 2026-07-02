import { Cloud, Thermometer } from "lucide-react";
import { WeatherInfo, getTempLabel, getRecommendedCategories } from "@/lib/store";

interface WeatherCardProps {
  weather: WeatherInfo;
  onTap?: () => void;
  expanded?: boolean;
}

export default function WeatherCard({ weather, onTap, expanded }: WeatherCardProps) {
  const recommended = getRecommendedCategories(weather.temp);

  return (
    <div
      className="glass-card p-4 cursor-pointer transition-all duration-300 animate-fade-in"
      onClick={onTap}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-3xl">{weather.icon}</span>
          <div>
            <p className="text-2xl font-semibold text-foreground">{weather.temp}°C</p>
            <p className="text-xs text-muted-foreground">
              {weather.city} · {weather.description} · 体感 {weather.feelsLike}°C
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-primary/15 px-3 py-1">
          <Thermometer size={14} className="text-primary" />
          <span className="text-xs font-medium text-primary">{getTempLabel(weather.temp)}</span>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 animate-fade-in">
          <p className="text-xs text-muted-foreground mb-2"> 根据气温推荐穿搭：</p>
          <div className="flex flex-wrap gap-2">
            {recommended.map((cat) => (
              <span
                key={cat}
                className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground"
              >
                {cat}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
