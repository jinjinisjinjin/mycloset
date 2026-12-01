import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from "react";
import {
  AppSettings, UserProfile,
  loadSettings, saveSettings, loadProfiles, saveProfiles, getActiveProfile
} from "@/lib/store";
import { safeSetItem } from "@/lib/storageGuard";

const THEME_MAP: Record<string, Record<string, string>> = {
  warm: {
    "--background": "45 100% 97%",
    "--foreground": "30 20% 15%",
    "--card": "45 80% 95%",
    "--card-foreground": "30 20% 15%",
    "--popover": "45 100% 97%",
    "--popover-foreground": "30 20% 15%",
    "--primary": "42 80% 55%",
    "--primary-foreground": "45 100% 97%",
    "--secondary": "45 60% 90%",
    "--secondary-foreground": "30 20% 25%",
    "--muted": "45 40% 92%",
    "--muted-foreground": "30 10% 50%",
    "--accent": "42 90% 65%",
    "--accent-foreground": "30 20% 15%",
    "--border": "42 40% 85%",
    "--input": "42 40% 88%",
    "--ring": "42 80% 55%",
    "--warm-gradient": "linear-gradient(135deg, hsl(0, 0%, 98%), hsl(0, 0%, 94%))",
    "--card-shadow": "0 2px 12px hsl(42, 40%, 70%, 0.2)",
  },
  purple: {
    "--background": "270 60% 97%",
    "--foreground": "270 20% 15%",
    "--card": "270 50% 95%",
    "--card-foreground": "270 20% 15%",
    "--popover": "270 60% 97%",
    "--popover-foreground": "270 20% 15%",
    "--primary": "270 60% 60%",
    "--primary-foreground": "270 100% 98%",
    "--secondary": "270 40% 90%",
    "--secondary-foreground": "270 20% 25%",
    "--muted": "270 30% 92%",
    "--muted-foreground": "270 10% 50%",
    "--accent": "270 70% 70%",
    "--accent-foreground": "270 20% 15%",
    "--border": "270 30% 85%",
    "--input": "270 30% 88%",
    "--ring": "270 60% 60%",
    "--warm-gradient": "linear-gradient(135deg, hsl(270, 60%, 97%), hsl(270, 50%, 90%))",
    "--card-shadow": "0 2px 12px hsl(270, 30%, 70%, 0.2)",
  },
  blue: {
    "--background": "210 70% 97%",
    "--foreground": "210 20% 15%",
    "--card": "210 50% 95%",
    "--card-foreground": "210 20% 15%",
    "--popover": "210 70% 97%",
    "--popover-foreground": "210 20% 15%",
    "--primary": "210 70% 55%",
    "--primary-foreground": "210 100% 98%",
    "--secondary": "210 40% 90%",
    "--secondary-foreground": "210 20% 25%",
    "--muted": "210 30% 92%",
    "--muted-foreground": "210 10% 50%",
    "--accent": "210 80% 65%",
    "--accent-foreground": "210 20% 15%",
    "--border": "210 30% 85%",
    "--input": "210 30% 88%",
    "--ring": "210 70% 55%",
    "--warm-gradient": "linear-gradient(135deg, hsl(210, 70%, 97%), hsl(210, 50%, 90%))",
    "--card-shadow": "0 2px 12px hsl(210, 30%, 70%, 0.2)",
  },
  red: {
    "--background": "0 70% 97%",
    "--foreground": "0 20% 15%",
    "--card": "0 50% 95%",
    "--card-foreground": "0 20% 15%",
    "--popover": "0 70% 97%",
    "--popover-foreground": "0 20% 15%",
    "--primary": "0 70% 60%",
    "--primary-foreground": "0 100% 98%",
    "--secondary": "0 40% 90%",
    "--secondary-foreground": "0 20% 25%",
    "--muted": "0 30% 92%",
    "--muted-foreground": "0 10% 50%",
    "--accent": "0 80% 68%",
    "--accent-foreground": "0 20% 15%",
    "--border": "0 30% 85%",
    "--input": "0 30% 88%",
    "--ring": "0 70% 60%",
    "--warm-gradient": "linear-gradient(135deg, hsl(0, 70%, 97%), hsl(0, 50%, 90%))",
    "--card-shadow": "0 2px 12px hsl(0, 30%, 70%, 0.2)",
  },
  white: {
    "--background": "0 0% 98%",
    "--foreground": "0 0% 15%",
    "--card": "0 0% 96%",
    "--card-foreground": "0 0% 15%",
    "--popover": "0 0% 98%",
    "--popover-foreground": "0 0% 15%",
    "--primary": "0 0% 35%",
    "--primary-foreground": "0 0% 98%",
    "--secondary": "0 0% 92%",
    "--secondary-foreground": "0 0% 25%",
    "--muted": "0 0% 94%",
    "--muted-foreground": "0 0% 50%",
    "--accent": "0 0% 40%",
    "--accent-foreground": "0 0% 15%",
    "--border": "0 0% 88%",
    "--input": "0 0% 90%",
    "--ring": "0 0% 35%",
    "--warm-gradient": "linear-gradient(135deg, hsl(0, 0%, 98%), hsl(0, 0%, 94%))",
    "--card-shadow": "0 2px 12px hsl(0, 0%, 70%, 0.15)",
  },
};

interface AppContextType {
  settings: AppSettings;
  profiles: UserProfile[];
  activeProfile: UserProfile;
  togglePriceVisible: () => void;
  switchProfile: (id: string) => void;
  updateProfiles: (profiles: UserProfile[]) => void;
  refreshProfiles: () => void;
  setTheme: (themeId: string) => void;
  currentTheme: string;
}

const AppContext = createContext<AppContextType | null>(null);

function applyTheme(themeId: string) {
  const vars = THEME_MAP[themeId];
  if (!vars) return;
  const root = document.documentElement;
  Object.entries(vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadSettings());
  const [profiles, setProfilesState] = useState<UserProfile[]>(loadProfiles());
  const [currentTheme, setCurrentTheme] = useState(() => localStorage.getItem("sk_theme") || "white");

  const activeProfile = profiles.find(p => p.id === settings.activeProfileId) || { id: settings.activeProfileId || "default", name: "自己" };

  useEffect(() => {
    applyTheme(currentTheme);
  }, [currentTheme]);

  const togglePriceVisible = useCallback(() => {
    const next = { ...settings, priceVisible: !settings.priceVisible };
    setSettings(next);
    saveSettings(next);
  }, [settings]);

  const switchProfile = useCallback((id: string) => {
    const next = { ...settings, activeProfileId: id };
    setSettings(next);
    saveSettings(next);
  }, [settings]);

  const updateProfiles = useCallback((p: UserProfile[]) => {
    setProfilesState(p);
    saveProfiles(p);
  }, []);

  const refreshProfiles = useCallback(() => {
    setProfilesState(loadProfiles());
  }, []);

  const setTheme = useCallback((themeId: string) => {
    setCurrentTheme(themeId);
    safeSetItem("sk_theme", themeId);
    applyTheme(themeId);
  }, []);

  return (
    <AppContext.Provider value={{ settings, profiles, activeProfile, togglePriceVisible, switchProfile, updateProfiles, refreshProfiles, setTheme, currentTheme }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
