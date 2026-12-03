import StorageIntegrityNotice from "@/components/StorageIntegrityNotice";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useEffect, lazy, Suspense } from "react";
import { AppProvider } from "@/contexts/AppContext";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { inspectProfilesOnStartup, setQuotaToastHandler } from "@/lib/storageGuard";
import { toast } from "@/hooks/use-toast";
import CloudSync from "@/components/CloudSync";
import BottomNav from "@/components/BottomNav";
import ErrorBoundary from "@/components/ErrorBoundary";
import ScrollRestoration from "@/components/ScrollRestoration";
import WelcomePage from "@/pages/WelcomePage";
import LoginPage from "@/pages/LoginPage";

// 其余页面懒加载，拆分主包（首屏 WelcomePage 保持静态引入，避免首屏闪烁）
const Wardrobe = lazy(() => import("@/pages/Wardrobe"));
const TodayOutfit = lazy(() => import("@/pages/TodayOutfit"));
const OutfitCalendar = lazy(() => import("@/pages/OutfitCalendar"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const WardrobeInsightsPage = lazy(() => import("@/pages/WardrobeInsightsPage"));
const EditProfilePage = lazy(() => import("@/pages/EditProfilePage"));
const AboutPage = lazy(() => import("@/pages/AboutPage"));
const FeedbackPage = lazy(() => import("@/pages/FeedbackPage"));
const DataProtectionPage = lazy(() => import("@/pages/DataProtectionPage"));
const AccountSettingsPage = lazy(() => import("@/pages/AccountSettingsPage"));
const SetPasswordPage = lazy(() => import("@/pages/SetPasswordPage"));
const PrivacyPolicyPage = lazy(() => import("@/pages/PrivacyPolicyPage"));
const TermsPage = lazy(() => import("@/pages/TermsPage"));
const AutoTagTestPage = import.meta.env.DEV ? lazy(() => import("@/pages/AutoTagTestPage")) : null;
const NotFound = lazy(() => import("@/pages/NotFound"));

const queryClient = new QueryClient();

const PageLoading = () => (
  <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
    加载中…
  </div>
);

// 全局强制设密码守卫：只要已登录且 app_metadata.password_set !== true，
// 无论之前从哪个入口进入，都会被带到设密码页（register/reset 模式不可跳过）。
const PasswordSetupGuard = () => {
  const { user, session, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (loading) return;
    if (!user || !session) return;
    // 只有手机号账号需要设置登录密码；微信/邮箱账号没有 phone，不应被强跳设密码页
    if (!user.phone) return;
    const passwordSet = session.user?.app_metadata?.password_set === true;
    if (!passwordSet && location.pathname !== "/set-password") {
      navigate("/set-password", { state: { mode: "register" }, replace: true });
    }
  }, [loading, user, session, location.pathname, navigate]);

  return null;
};

const AppContent = () => {
  const { user } = useAuth();
  // 启动时：检查资料完整性并注册存储空间提示
  useEffect(() => {
    inspectProfilesOnStartup();
    setQuotaToastHandler((msg) => toast({ title: "⚠️ 存储空间", description: msg }));

    // 页面稳定运行后，允许下一次真正的模块缓存故障自动恢复一次。
    const stableTimer = window.setTimeout(() => {
      sessionStorage.removeItem("mycloset:module-reload-attempted");
    }, 5000);
    return () => window.clearTimeout(stableTimer);
  }, []);

  return (
  <>
    <StorageIntegrityNotice />
    <CloudSync />
    <ScrollRestoration />
    <ErrorBoundary>
      <Suspense fallback={<PageLoading />}>
        <PasswordSetupGuard />
        <Routes>
          <Route path="/" element={user ? <Navigate to="/wardrobe" replace /> : <WelcomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/wardrobe" element={<Wardrobe />} />
          <Route path="/today" element={<TodayOutfit />} />
          <Route path="/calendar" element={<OutfitCalendar />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/insights" element={<WardrobeInsightsPage />} />
          <Route path="/profile/edit" element={<EditProfilePage />} />
          <Route path="/profile/about" element={<AboutPage />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/settings/backup" element={<DataProtectionPage />} />
          <Route path="/settings" element={<AccountSettingsPage />} />
          <Route path="/set-password" element={<SetPasswordPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          {AutoTagTestPage && <Route path="/dev/auto-tag" element={<AutoTagTestPage />} />}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
    <BottomNav />
  </>
  );
};

const AccountContent = () => {
  const { user, loading } = useAuth();
  if (loading) return <PageLoading />;
  return (
    <AppProvider key={user?.id || "guest"}>
      <AppContent />
    </AppProvider>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <ErrorBoundary>
        <AuthProvider>
          <Toaster />
          <Sonner />
          <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AccountContent />
          </HashRouter>
        </AuthProvider>
      </ErrorBoundary>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
