import { Outlet } from "react-router-dom";
import { useState, useEffect } from "react";
import { Sidebar } from "~/components/shared/layout/Sidebar";
import { Header } from "~/components/shared/layout/Header";
import { MockBanner } from "~/components/shared/mock-indicator";
import { useAuth } from "~/context/auth-context";
import { SidebarProvider, useSidebar } from "~/context/sidebar-context";
import { ADMIN_NAV_GROUPS, ADMIN_NAV_TOP } from "~/constants/sidebar";
import { useInitialPrefetch } from "~/hooks/use-route-prefetch";
import { useAdminRealtimeSync } from "~/hooks/useAdminRealtimeSync";
import { useAdminNavAlerts } from "~/hooks/useAdminNavAlerts";
import PreferencesModal from "./preferences-modal";
import { TourProvider } from "~/onboarding/TourProvider";

// Inner component that uses sidebar context
function AdminLayoutInner() {
  const { hasPermission } = useAuth();
  const { sidebarWidth } = useSidebar();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  // Prefetch popular routes after initial render
  useInitialPrefetch();

  // Dữ liệu đổi ở bất cứ đâu (app khách, KTV, kiosk, admin khác) ⇒ trang đang mở tự tải lại.
  useAdminRealtimeSync();

  // Chấm đỏ trên sidebar: mục có việc mới admin cần vào kiểm tra ngay.
  const navAlerts = useAdminNavAlerts();

  useEffect(() => {
    const checkScreen = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    checkScreen();
    window.addEventListener("resize", checkScreen);
    return () => window.removeEventListener("resize", checkScreen);
  }, []);

  const canSee = (item: { permission?: string }) =>
    !item.permission || hasPermission(item.permission);
  const visibleNavItems = ADMIN_NAV_TOP.filter(canSee);
  const visibleNavGroups = ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(canSee),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen bg-background">
      {/* Mock Data Banner */}
      <MockBanner />

      {/* Sidebar - Fixed position */}
      <Sidebar
        items={visibleNavItems}
        groups={visibleNavGroups}
        alerts={navAlerts}
        onSettingsClick={() => setIsSettingsOpen(true)}
      />

      {/* Main Content - Push by sidebar width on desktop */}
      <div
        className="transition-all duration-300 ease-in-out min-h-screen flex flex-col"
        style={{
          marginLeft: isDesktop ? sidebarWidth : 0,
        }}
      >
        <Header />
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6">
          <div className="w-full max-w-[1600px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>

      <PreferencesModal open={isSettingsOpen} onOpenChange={setIsSettingsOpen} />
    </div>
  );
}

// Wrap with SidebarProvider
export default function AdminLayout() {
  return (
    <SidebarProvider>
      {/* Hướng dẫn lần đầu trên màn hình (F3-G13): chỉ trong khu quản trị, sau khi đã đăng nhập + 2FA */}
      <TourProvider>
        <AdminLayoutInner />
      </TourProvider>
    </SidebarProvider>
  );
}
