import { Shirt, CalendarDays, User } from "lucide-react";
import WardrobeIcon from "@/components/icons/WardrobeIcon";
import { useLocation, useNavigate } from "react-router-dom";

const tabs = [
  { path: "/wardrobe", label: "数字衣橱", icon: WardrobeIcon, size: 26 },
  { path: "/today", label: "今日穿搭", icon: Shirt },
  { path: "/calendar", label: "穿搭日历", icon: CalendarDays },
  { path: "/profile", label: "个人中心", icon: User },
];

export default function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();

  // Hide on welcome + login pages
  if (location.pathname === "/" || location.pathname === "/login") return null;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 glass-card rounded-none rounded-t-2xl border-t border-border/40 px-2 pb-safe">
      <div className="flex items-center justify-around py-2">
        {tabs.map((tab) => {
          const active = location.pathname === tab.path;
          const Icon = tab.icon;
          return (
            <button
              key={tab.path}
              onClick={() => navigate(tab.path)}
              className={`flex flex-col items-center gap-0.5 px-1 py-1 transition-colors ${
                active ? "tab-active" : "tab-inactive"
              }`}
            >
              <Icon size={tab.size || 22} strokeWidth={active ? 2.5 : 1.8} />
              <span className="text-[11px] font-medium">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
