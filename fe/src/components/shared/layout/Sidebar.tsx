import { useState, useCallback, useEffect } from "react";
import { getRoleLabel } from "~/constants/roles";
import { NavLink, useLocation } from "react-router-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  LogOut,
  Settings,
  User,
  Menu,
  X,
  ChevronsUpDown,
  Shield,
  Sparkles,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { useAuth } from "~/context/auth-context";
import { useSidebar } from "~/context/sidebar-context";
import { OPEN_NAV_EVENT } from "~/onboarding/engine";
import { useTranslation } from "react-i18next";
import type { NavGroup, NavItem } from "~/types/common/sidebar";
import { AlertDot } from "~/components/shared/AlertDot";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

interface SidebarProps {
  items: NavItem[];
  /// Nhóm thu/mở được, vẽ dưới các mục trên cùng (đã lọc quyền, nhóm rỗng đã bỏ).
  groups?: NavGroup[];
  /// Đường dẫn mục có việc mới cần admin vào kiểm tra ngay ⇒ hiện chấm đỏ trên icon.
  alerts?: Record<string, boolean>;
  userName?: string;
  onSettingsClick?: () => void;
}

const OPEN_GROUPS_KEY = "admin.sidebar.openGroups";

function readOpenGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(OPEN_GROUPS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function Sidebar({
  items,
  groups = [],
  alerts = {},
  userName = "Admin",
  onSettingsClick,
}: SidebarProps) {
  const {
    isExpanded,
    toggleSidebar: toggleDesktopSidebar,
    setIsExpanded,
    sidebarWidth,
  } = useSidebar();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  const location = useLocation();
  const { user, logout } = useAuth();
  const { t } = useTranslation();

  const displayName = userName !== "Admin" ? userName : (user?.fullName || userName);
  // Không bịa email: tài khoản chưa có email thì ẩn dòng này
  const displayEmail = user?.email?.trim() || null;
  // Nhãn vai trò theo ngôn ngữ đang chọn (không hiện mã DRONE_TECHNICIAN…); ADMIN đứng đầu.
  // Ẩn vai trò Khách hàng: trong khu quản trị chỉ hiện vai trò vận hành của tài khoản.
  const roles = (Array.isArray(user?.role) ? user.role : user?.role ? [user.role] : [])
    .filter((role) => !/^(ROLE_)?CUSTOMER$/i.test(role))
    .sort((a, b) => Number(/ADMIN$/i.test(b)) - Number(/ADMIN$/i.test(a)));
  const displayRole = roles.length ? roles.map(getRoleLabel).join(", ") : t("shared.roles.admin");

  // Tự động đóng sidebar mobile khi chuyển trang
  useEffect(() => {
    setIsMobileOpen(false);
  }, [location.pathname]);

  // Hướng dẫn trên màn hình (F3-G13): màn hẹp phải mở menu ngăn kéo trước khi khoanh mục trong đó.
  useEffect(() => {
    const open = () => setIsMobileOpen(true);
    window.addEventListener(OPEN_NAV_EVENT, open);
    return () => window.removeEventListener(OPEN_NAV_EVENT, open);
  }, []);

  // Detect tablet / mobile screens
  useEffect(() => {
    const checkScreenSize = () => {
      const width = window.innerWidth;
      setIsTablet(width < 1024);
      if (width >= 1024) {
        setIsMobileOpen(false);
      } else if (width < 768) {
        setIsExpanded(false);
      }
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);
    return () => window.removeEventListener("resize", checkScreenSize);
  }, [setIsExpanded]);

  const toggleSidebar = useCallback(() => {
    if (isTablet) {
      setIsMobileOpen((prev) => !prev);
    } else {
      toggleDesktopSidebar();
    }
  }, [isTablet, toggleDesktopSidebar]);

  // logout() thu hồi refresh token ở backend (best-effort) rồi mới xoá phiên
  const handleLogout = useCallback(async () => {
    await logout();
    window.location.href = "/auth/login";
  }, [logout]);

  const isItemActive = useCallback(
    (itemPath: string) => {
      if (location.pathname === itemPath) return true;
      if (itemPath === "/" || itemPath === "/admin") {
        return false;
      }
      return location.pathname.startsWith(`${itemPath}/`);
    },
    [location.pathname],
  );

  // Nhóm chưa từng đóng thì mở; lựa chọn đóng/mở được nhớ trên trình duyệt này.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(readOpenGroups);
  const isGroupOpen = (groupId: string) => openGroups[groupId] !== false;

  const setGroupOpen = useCallback((groupId: string, open: boolean) => {
    setOpenGroups((prev) => {
      if ((prev[groupId] !== false) === open) return prev;
      const next = { ...prev, [groupId]: open };
      try {
        localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // Không lưu được (chế độ riêng tư…) thì chỉ nhớ trong phiên này.
      }
      return next;
    });
  }, []);

  // Mở trang nằm trong nhóm đang đóng (từ ô tìm kiếm, link…) ⇒ mở nhóm đó để thấy mục đang chọn.
  // Chỉ chạy khi đổi trang: người dùng tự đóng nhóm chứa trang hiện tại thì để yên.
  const activeGroupId = groups.find((group) =>
    group.items.some((item) => isItemActive(item.path)),
  )?.id;
  useEffect(() => {
    if (activeGroupId) {
      setGroupOpen(activeGroupId, true);
    }
  }, [location.pathname, activeGroupId, setGroupOpen]);

  const showLabels = isExpanded || isMobileOpen;

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = isItemActive(item.path);
    const label = t(item.label);
    const hasAlert = Boolean(alerts[item.path]);
    const alertLabel = t("admin.sidebar.alertHint");

    const linkContent = (
      <NavLink
        to={item.path}
        onClick={() => isTablet && setIsMobileOpen(false)}
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors relative group",
          isActive
            ? "bg-sidebar-primary text-sidebar-primary-foreground font-medium shadow-xs"
            : "text-sidebar-muted-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent",
          !showLabels && "justify-center px-2",
        )}
      >
        <span className="relative shrink-0 inline-flex">
          <Icon
            size={18}
            className={cn(
              "transition-colors",
              isActive ? "text-sidebar-primary-foreground" : "text-sidebar-muted-foreground group-hover:text-sidebar-accent-foreground",
            )}
          />
          {hasAlert && (
            <AlertDot
              label={alertLabel}
              ringClassName={isActive ? "ring-sidebar-primary" : "ring-sidebar-background group-hover:ring-sidebar-accent"}
            />
          )}
        </span>

        {showLabels && <span className="truncate flex-1">{label}</span>}
      </NavLink>
    );

    // If sidebar is collapsed, wrap with Tooltip
    if (!showLabels && !isTablet) {
      return (
        <Tooltip key={item.path}>
          <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
          <TooltipContent side="right" sideOffset={12} className="text-xs font-medium">
            {label}
            {hasAlert && <span className="block font-normal text-red-500">{alertLabel}</span>}
          </TooltipContent>
        </Tooltip>
      );
    }

    return <div key={item.path}>{linkContent}</div>;
  };

  return (
    <TooltipProvider delayDuration={150}>
      {/* Mobile Backdrop */}
      {isMobileOpen && isTablet && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs z-40 lg:hidden transition-opacity"
        />
      )}

      {/* Mobile Toggle Button (chỉ hiển thị khi menu đang đóng để không đè lên logo) */}
      {!isMobileOpen && (
        <button
          onClick={toggleSidebar}
          className={cn(
            "fixed top-3.5 left-4 z-50 p-2 rounded-lg bg-card text-foreground border border-border shadow-xs lg:hidden",
            "hover:bg-accent transition-colors",
          )}
          aria-label={t("common.a11y.toggleMenu")}
        >
          <Menu size={18} />
        </button>
      )}

      {/* Sidebar Container */}
      <aside
        data-tour="nav-sidebar"
        className={cn(
          "fixed left-0 top-0 h-screen bg-sidebar-background text-sidebar-foreground border-r border-sidebar-border flex flex-col z-50 transition-all duration-300 ease-in-out",
          isTablet && !isMobileOpen && "-translate-x-full lg:translate-x-0",
        )}
        style={{
          width: isTablet ? (isMobileOpen ? 260 : 0) : sidebarWidth,
        }}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "relative flex items-center justify-between px-4 h-16 border-b border-sidebar-border shrink-0",
            // Thu gọn chỉ còn 72px: căn giữa logo, nút toggle nổi ra mép để không bóp logo
            !isTablet && !isExpanded && "justify-center px-0",
          )}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            {/* Logo Lock.R — cùng biểu tượng với favicon */}
            <img
              src="/favicon.svg"
              alt="Lock.R"
              className="w-9 h-9 rounded-lg shadow-xs shrink-0"
            />
            {(isExpanded || isMobileOpen) && (
              <div className="flex flex-col min-w-0 transition-opacity duration-200">
                <span className="font-semibold text-sm text-sidebar-foreground truncate tracking-tight">
                  Lock.R Admin
                </span>
                <span className="text-[11px] text-sidebar-muted-foreground font-medium flex items-center gap-1 truncate">
                  <Shield size={10} className="text-sidebar-muted-foreground" />
                  Admin Portal
                </span>
              </div>
            )}
          </div>

          {/* Desktop Toggle Button */}
          {!isTablet && (
            <button
              data-tour="nav-collapse"
              onClick={toggleSidebar}
              className={cn(
                "p-1.5 rounded-md text-sidebar-muted-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors",
                !isExpanded &&
                  "absolute -right-3 top-1/2 -translate-y-1/2 z-10 p-1 rounded-full border border-sidebar-border bg-sidebar-background shadow-xs",
              )}
              aria-label={isExpanded ? t("shared.layout.collapse") : t("shared.layout.expand")}
            >
              {isExpanded ? (
                <ChevronLeft size={16} />
              ) : (
                <ChevronRight size={14} />
              )}
            </button>
          )}

          {/* Mobile Close Button */}
          {isTablet && isMobileOpen && (
            <button
              onClick={() => setIsMobileOpen(false)}
              className="p-1.5 rounded-md text-sidebar-muted-foreground hover:text-sidebar-accent-foreground hover:bg-sidebar-accent"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Navigation List */}
        <nav className="flex-1 py-3 px-3 space-y-1 overflow-y-auto">
          <div data-tour="nav-top" className="space-y-1">
            {items.map((item) => renderItem(item))}
          </div>

          {groups.map((group, index) => {
            if (!showLabels) {
              // Thu gọn: chỉ còn icon, mỗi nhóm cách nhau một vạch kẻ.
              return (
                <div key={group.id} className="space-y-1">
                  <div className="my-2 border-t border-sidebar-border" />
                  {group.items.map((item) => renderItem(item))}
                </div>
              );
            }

            const GroupIcon = group.icon;
            const open = isGroupOpen(group.id);
            const hasActive = group.items.some((item) => isItemActive(item.path));
            // Nhóm đang đóng vẫn phải báo có mục bên trong cần kiểm tra.
            const groupHasAlert = !open && group.items.some((item) => alerts[item.path]);

            return (
              <div key={group.id}>
                {index === 0 && <div className="my-3 border-t border-sidebar-border" />}
                <button
                  data-tour={index === 0 ? "nav-group-toggle" : undefined}
                  type="button"
                  onClick={() => setGroupOpen(group.id, !open)}
                  aria-expanded={open}
                  className={cn(
                    "group/nav-group w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-semibold transition-colors",
                    "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    !open && hasActive && "bg-sidebar-accent",
                  )}
                >
                  <span className="relative shrink-0 inline-flex">
                    <GroupIcon size={18} />
                    {groupHasAlert && (
                      <AlertDot
                        label={t("admin.sidebar.alertHint")}
                        ringClassName={cn(
                          "group-hover/nav-group:ring-sidebar-accent",
                          !open && hasActive ? "ring-sidebar-accent" : "ring-sidebar-background",
                        )}
                      />
                    )}
                  </span>
                  <span className="truncate flex-1 text-left">{t(group.label)}</span>
                  {open ? (
                    <ChevronUp size={14} className="shrink-0 text-sidebar-muted-foreground" />
                  ) : (
                    <ChevronDown size={14} className="shrink-0 text-sidebar-muted-foreground" />
                  )}
                </button>
                {open && (
                  <div className="ml-[1.3rem] mt-1 mb-2 pl-2 border-l border-sidebar-border space-y-1">
                    {group.items.map((item) => renderItem(item))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Profile / Menu Footer */}
        <div className="p-3 border-t border-sidebar-border shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                data-tour="nav-account"
                className={cn(
                  "w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-sidebar-accent transition-colors text-left group",
                  !isExpanded && !isMobileOpen && "justify-center p-1.5",
                )}
              >
                <div className="w-8 h-8 rounded-full bg-sidebar-accent flex items-center justify-center text-sidebar-foreground font-medium text-xs shrink-0 border border-sidebar-border">
                  <User size={15} />
                </div>

                {(isExpanded || isMobileOpen) && (
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-sidebar-foreground truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-sidebar-muted-foreground truncate">
                      {displayRole}
                    </p>
                  </div>
                )}

                {(isExpanded || isMobileOpen) && (
                  <ChevronsUpDown
                    size={14}
                    className="text-sidebar-muted-foreground group-hover:text-sidebar-foreground shrink-0"
                  />
                )}
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent
              side={!isExpanded && !isMobileOpen ? "right" : "top"}
              align="end"
              sideOffset={8}
              className="w-56"
            >
              <DropdownMenuLabel data-tour="nav-account-info" className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium text-foreground leading-none">
                    {displayName}
                  </p>
                  {displayEmail && (
                    <p className="text-xs leading-none text-muted-foreground">
                      {displayEmail}
                    </p>
                  )}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />

              {onSettingsClick && (
                <DropdownMenuItem
                  data-tour="nav-account-preferences"
                  onClick={onSettingsClick}
                  className="cursor-pointer gap-2"
                >
                  <Settings size={15} />
                  <span>{t("admin.sidebar.settings")}</span>
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              <DropdownMenuItem
                data-tour="nav-account-logout"
                onClick={handleLogout}
                className="cursor-pointer gap-2 text-destructive focus:text-destructive focus:bg-destructive/10"
              >
                <LogOut size={15} />
                <span>{t("button.logout")}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </TooltipProvider>
  );
}
