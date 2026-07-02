import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect } from "react";
import { AppProvider } from "@/contexts/AppContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { cleanProfilesOnStartup, setQuotaToastHandler } from "@/lib/storageGuard";
import { toast } from "@/hooks/use-toast";
import BottomNav from "@/components/BottomNav";
import Wardrobe from "@/pages/Wardrobe";
import TodayOutfit from "@/pages/TodayOutfit";
import OutfitCalendar from "@/pages/OutfitCalendar";
import WelcomePage from "@/pages/WelcomePage";
import LoginPage from "@/pages/LoginPage";
import ProfilePage from "@/pages/ProfilePage";
import EditProfilePage from "@/pages/EditProfilePage";
import BodyInfoPage from "@/pages/BodyInfoPage";
import StylePrefPage from "@/pages/StylePrefPage";
import AboutPage from "@/pages/AboutPage";
import AccountSettingsPage from "@/pages/AccountSettingsPage";
import PrivacyPolicyPage from "@/pages/PrivacyPolicyPage";
import TermsPage from "@/pages/TermsPage";
import NotFound from "@/pages/NotFound";

const queryClient = new QueryClient();

const AppContent = () => {
  // 启动时：清理 localStorage 中的 base64 头像 + 注册 quota toast
  useEffect(() => {
    cleanProfilesOnStartup();
    setQuotaToastHandler((msg) => toast({ title: "⚠️ 存储空间", description: msg }));
  }, []);

  return (
  <>
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/wardrobe" element={<Wardrobe />} />
      <Route path="/today" element={<TodayOutfit />} />
      <Route path="/calendar" element={<OutfitCalendar />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/profile/edit" element={<EditProfilePage />} />
      <Route path="/profile/body" element={<BodyInfoPage />} />
      <Route path="/profile/style" element={<StylePrefPage />} />
      <Route path="/profile/about" element={<AboutPage />} />
      <Route path="/settings" element={<AccountSettingsPage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    <BottomNav />
  </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AppProvider>
        <AuthProvider>
          <Toaster />
          <Sonner />
          <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AppContent />
          </HashRouter>
        </AuthProvider>
      </AppProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
