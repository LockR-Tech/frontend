import { formatDateTime, parseBackendDateTime } from "~/lib/datetime";
import { getCellTypeCodeLabel } from "~/lib/lockerLayoutHelper";
import { AppLoading } from "~/components/ui/app-loading";
import { useState, useMemo, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  UserCheck,
  Wifi,
  WifiOff,
  Wrench,
  Clock,
  CheckCircle,
  Boxes,
  Drone as DroneIcon,
  CalendarClock,
  BatteryCharging,
  BatteryWarning,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  SlidersHorizontal,
  Loader2,
  History,
  Users,
  User,
  Search,
  X,
  RotateCcw,
  Sparkles,
  Plus,
  Radio,
  Trash2,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "~/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "~/components/ui/tabs";
import { toast } from "sonner";
import { PageHeader } from "~/components/shared/page-header";
import { RepairLogDialog } from "./RepairLogDialog";
import { MaintenanceSchedules } from "./MaintenanceSchedules";
import type { TechnicianSummary } from "./technician-detail";
import { AssignReportDialog } from "./AssignReportDialog";
import { useGetPublicBusinessSettingsQuery } from "~/stores/apis/admin/businessSettings";
import { cleanDescription, isDroneReport } from "./maintenancePhotos";
import { AlertDot } from "~/components/shared/AlertDot";
import { useScheduleAwaitingReviewCount } from "~/hooks/useAdminNavAlerts";
import { ReportPhotoGroups } from "./ReportPhotoGroups";
import { ResolveReportDialog } from "./ResolveReportDialog";
import { SlaCountdownBadge } from "./SlaCountdownBadge";
import { PhotoPicker } from "~/components/shared/media";
import { isHandledUploadError, useImageUpload } from "~/hooks/useImageUpload";
import { getMediaErrorMessage } from "~/lib/media";
import type { ReportAttachmentRequest } from "~/stores/apis/media";
import {
  useGetFaultCellsQuery,
  useGetMaintenanceReportsQuery,
  useGetAllAdminReportsQuery,
  useGetMaintenanceSchedulesQuery,
  useClaimReportMutation,
  useResolveAdminReportMutation,
  useClearBoxFaultMutation,
  useGetDeviceStatusesQuery,
  useGetDroneMaintenanceHistoryQuery,
  useGetStaffLockersQuery,
  useDeleteReportMutation,
  useDeleteReportsBatchMutation,
  type LockerReportResponse,
} from "~/stores/apis/admin/lockerOps";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import {
  useGetDronesQuery,
  useCreateDroneIncidentReportMutation,
  type DroneResponse,
} from "~/stores/apis/admin/drones";
import { clickableCardProps } from "~/lib/clickable-card";
import { scrollToList } from "~/lib/scroll-to-list";
import { StandalonePagination } from "~/components/shared/data-table/DataTablePagination";
import { DeleteReasonDialog } from "~/components/shared/data-table";
import { ProcessLink } from "~/components/shared/ProcessLink";

// Bản cũ dựng Date từ chuỗi trần nên hiển thị giờ UTC; dùng formatDateTime
// dùng chung (src/lib/datetime.ts) để ra đúng giờ VN.

const REPORT_BADGE: Record<string, string> = {
  OPEN: "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200 font-semibold",
  IN_PROGRESS: "bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200 font-semibold",
  RESOLVED: "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200 font-semibold",
  // KTV kiểm tra không đúng như mô tả: phiếu đóng, đã phản hồi người báo.
  REJECTED: "bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200 font-semibold",
};

// Khớp DroneStatus của backend: IDLE, RESERVED, CHARGING, IN_FLIGHT, RETURNING, MAINTENANCE, FAULT
const DRONE_STATUS_BADGE: Record<string, string> = {
  IDLE: "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200 font-semibold",
  RESERVED: "bg-cyan-100 text-cyan-800 border-cyan-300 hover:bg-cyan-200 font-semibold",
  CHARGING: "bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200 font-semibold",
  IN_FLIGHT: "bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200 font-semibold",
  RETURNING: "bg-sky-100 text-sky-800 border-sky-300 hover:bg-sky-200 font-semibold",
  MAINTENANCE: "bg-purple-100 text-purple-800 border-purple-300 hover:bg-purple-200 font-semibold",
  FAULT: "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200 font-semibold",
};

// Lưu khoá i18n; dịch lúc render bằng t()
const DRONE_STATUS_LABEL_KEYS: Record<string, string> = {
  IDLE: "admin.maintenance.droneStatus.idle",
  RESERVED: "admin.maintenance.droneStatus.reserved",
  CHARGING: "admin.maintenance.droneStatus.charging",
  IN_FLIGHT: "admin.maintenance.droneStatus.inFlight",
  RETURNING: "admin.maintenance.droneStatus.returning",
  MAINTENANCE: "admin.maintenance.droneStatus.maintenance",
  FAULT: "admin.maintenance.droneStatus.fault",
};

function droneStatusLabel(t: TFunction, status: string): string {
  const key = DRONE_STATUS_LABEL_KEYS[status];
  return key ? t(key) : status;
}

/** Bộ lọc trạng thái phiếu; ACTIVE = đang mở (mới mở + đang xử lý). Thẻ số và danh sách dùng chung hàm này. */
function matchesReportFilter(report: LockerReportResponse, filter: string): boolean {
  switch (filter) {
    case "ALL":
      return true;
    case "ACTIVE":
      return report.status === "OPEN" || report.status === "IN_PROGRESS";
    case "OVERDUE":
      return Boolean(report.overdue);
    default:
      return report.status === filter;
  }
}

/** Số phiếu mỗi trang ở hai danh sách phiếu sự cố. */
const REPORT_PAGE_SIZE = 20;

// Cùng cửa sổ backend dùng cho bộ điều khiển tủ: quá 150 s không thấy heartbeat ⇒ mất kết nối
const HEARTBEAT_ONLINE_WINDOW_MS = 150_000;

function batteryColor(pct: number): string {
  if (pct < 20) return "bg-rose-500";
  if (pct < 50) return "bg-amber-500";
  return "bg-emerald-500";
}

function getRelativeAge(t: TFunction, dateStr?: string | null): string {
  if (!dateStr) return "";
  const createdAt = parseBackendDateTime(dateStr);
  if (!createdAt) return "";
  const diffMs = Date.now() - createdAt.getTime();
  if (diffMs < 0) return t("admin.maintenance.relativeTime.justNow");
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return t("admin.maintenance.relativeTime.justNow");
  if (diffMins < 60) return t("admin.maintenance.relativeTime.minutesAgo", { count: diffMins });
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return t("admin.maintenance.relativeTime.hoursAgo", { count: diffHours });
  const diffDays = Math.floor(diffHours / 24);
  return t("admin.maintenance.relativeTime.daysAgo", { count: diffDays });
}

function timestampOf(value?: string | null): number {
  return parseBackendDateTime(value)?.getTime() ?? 0;
}

export type MaintenanceScope = "kiosk" | "drone" | "all";

export default function MaintenanceAdminPage({
  scope = "all",
}: {
  scope?: MaintenanceScope;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusReportId = Number(searchParams.get("reportId")) || null;
  const focusScheduleId = Number(searchParams.get("scheduleId")) || null;

  // Kiosk operations queries — kích hoạt tự động đồng bộ (polling) để phiếu mới luôn lập tức xuất hiện
  const faults = useGetFaultCellsQuery();
  const reports = useGetMaintenanceReportsQuery(undefined, { pollingInterval: 15000 });
  const deviceStatuses = useGetDeviceStatusesQuery();
  const [claim] = useClaimReportMutation();
  // Admin đóng phiếu qua endpoint admin (PUT /api/admin/lockers/reports/{id}/resolve)
  const [resolveAdmin] = useResolveAdminReportMutation();
  const [clearFault] = useClearBoxFaultMutation();
  const [deleteReportMutation, { isLoading: isDeletingSingle }] = useDeleteReportMutation();
  const [deleteReportsBatchMutation, { isLoading: isDeletingBatch }] = useDeleteReportsBatchMutation();

  const [selectedKioskIds, setSelectedKioskIds] = useState<number[]>([]);
  const [selectedDroneIds, setSelectedDroneIds] = useState<number[]>([]);
  const [reportToDelete, setReportToDelete] = useState<LockerReportResponse | null>(null);
  const [batchDeleteConfirm, setBatchDeleteConfirm] = useState<{
    open: boolean;
    category: "KIOSK" | "DRONE";
    count: number;
    ids?: number[];
    all?: boolean;
  }>({
    open: false,
    category: "KIOSK",
    count: 0,
  });

  // Drone fleet queries & mutations
  const dronesQuery = useGetDronesQuery(undefined, { pollingInterval: 15000 });
  const [createDroneIncidentReport] = useCreateDroneIncidentReportMutation();

  // Users query to get all technicians
  const usersQuery = useGetAllUsersQuery({ page: 0, size: 1000 });
  const staffLockersQuery = useGetStaffLockersQuery(undefined, {
    skip: scope === "drone",
    pollingInterval: 30000,
  });
  const allReportsQuery = useGetAllAdminReportsQuery(undefined, { pollingInterval: 15000 });
  // Chỉ cần tải danh sách lịch ở route cũ /admin/maintenance khi cần tự phân loại scheduleId về Kiosk hay Drone
  const schedulesQuery = useGetMaintenanceSchedulesQuery(undefined, {
    skip: scope !== "all" || !focusScheduleId,
  });
  const schedulesList = useMemo(() => schedulesQuery.data?.data ?? [], [schedulesQuery.data]);

  const [pending, setPending] = useState<number | null>(null);
  const defaultTab = scope === "drone" ? "drone" : "kiosk";
  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get("tab");
    if (tab === "schedules" || focusScheduleId != null) return "schedules";
    if (scope === "kiosk") return "kiosk";
    if (scope === "drone") return "drone";
    return tab && ["kiosk", "drone", "schedules"].includes(tab) ? tab : defaultTab;
  });

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const techIdParam = searchParams.get("techId");
    const hasScheduleId = Boolean(searchParams.get("scheduleId"));
    if (tabParam === "schedules" || hasScheduleId) {
      setActiveTab("schedules");
    } else if (scope === "kiosk") {
      setActiveTab("kiosk");
    } else if (scope === "drone") {
      setActiveTab("drone");
    } else if (tabParam && ["kiosk", "drone", "schedules"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    if (techIdParam) {
      if (scope === "drone" || tabParam === "drone") {
        setDroneTechFilter(techIdParam);
      } else {
        setSelectedTechFilter(techIdParam);
      }
    }
  }, [searchParams, scope]);
  // Đổi tab bằng tay ⇒ ghi lên URL và bỏ các tham số của lần mở trước, để bấm lại cùng một link vẫn có tác dụng.
  const changeTab = (tab: string) => {
    setActiveTab(tab);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        ["reportId", "scheduleId", "techId", "subTab", "status", "action"].forEach((key) => next.delete(key));
        if (tab === "schedules") next.set("tab", tab);
        else next.delete("tab");
        return next;
      },
      { replace: true },
    );
  };
  // Link tới đúng một phiếu (lịch sử nghiệm thu, nhật ký tủ, thẻ ô, thông báo): /admin/kiosk-maintenance?reportId=29
  // hoặc /admin/drone-maintenance?reportId=29.
  // `seq` tăng mỗi lần mở lại, kể cả khi mở đúng phiếu vừa xem.
  const [focused, setFocused] = useState<{ id: number; seq: number } | null>(null);
  const focusedReportId = focused?.id ?? null;
  const [openReportId, setOpenReportId] = useState<number | null>(null);
  const handledFocusKey = useRef<string | null>(null);
  const refetchedFocusKey = useRef<string | null>(null);
  const closeFocusedReport = () => {
    setOpenReportId(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("reportId");
        next.delete("tab"); // phiếu luôn nằm ở tab sự cố
        return next;
      },
      { replace: true },
    );
  };
  const [viewingDrone, setViewingDrone] = useState<DroneResponse | null>(null);
  const [creatingDroneReport, setCreatingDroneReport] = useState(false);
  const [droneFilter, setDroneFilter] = useState<string>("ALL");
  const [droneReportFilter, setDroneReportFilter] = useState<string>("ALL");
  const [droneSearchQuery, setDroneSearchQuery] = useState("");
  const [droneTechFilter, setDroneTechFilter] = useState<string>("ALL");
  const [droneUnitFilter, setDroneUnitFilter] = useState<string>("ALL");
  const [droneDateFilter, setDroneDateFilter] = useState<string>("ALL");
  const [droneReportSort, setDroneReportSort] = useState<"NEWEST_FIRST" | "PRIORITY_NEW" | "SLA_URGENT" | "OLDEST_FIRST">("NEWEST_FIRST");
  const [droneFleetSearch, setDroneFleetSearch] = useState("");
  const [droneBatteryFilter, setDroneBatteryFilter] = useState<"ALL" | "LOW" | "MEDIUM" | "READY">("ALL");

  // Bộ lọc phiếu sự cố Kiosk nâng cao
  const [reportFilter, setReportFilter] = useState<string>("ALL");
  const [selectedTechFilter, setSelectedTechFilter] = useState<string>("ALL");
  const [selectedLockerFilter, setSelectedLockerFilter] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<"NEWEST_FIRST" | "PRIORITY_NEW" | "SLA_URGENT" | "OLDEST_FIRST">("NEWEST_FIRST");
  // Phân trang phía trình duyệt cho hai danh sách phiếu (trước đây hiện hết một lần, trang dài hàng chục nghìn px).
  const [kioskPage, setKioskPage] = useState(0);
  const [kioskPageSize, setKioskPageSize] = useState(REPORT_PAGE_SIZE);
  const [dronePage, setDronePage] = useState(0);
  const [dronePageSize, setDronePageSize] = useState(REPORT_PAGE_SIZE);

  const [assigningReport, setAssigningReport] = useState<LockerReportResponse | null>(null);

  const faultList = faults.data?.data ?? [];
  const allAdminReports = useMemo(() => allReportsQuery.data?.data ?? [], [allReportsQuery.data]);
  const reportList = useMemo(
    () => (allAdminReports.length > 0 ? allAdminReports : (reports.data?.data ?? [])),
    [allAdminReports, reports.data]
  );
  // Chỉ lấy phiếu sự cố Kiosk — loại bỏ hoàn toàn phiếu drone để tab Sự cố Kiosk không lẫn lộn
  const kioskReportList = useMemo(
    () => reportList.filter((r) => !isDroneReport(r)),
    [reportList]
  );
  // Chỉ phiếu thật: trước đây ghim phiếu giả DRN-DROP-2026-001 lên đầu kèm đồng hồ SLA (test 2026-10-29).
  const droneReportList = useMemo(() => reportList.filter(isDroneReport), [reportList]);
  // Route cũ /admin/maintenance: tự nhận diện Kiosk hay Drone từ reportId / scheduleId / tab / subTab rồi chuyển hướng sang trang riêng.
  useEffect(() => {
    if (scope !== "all") return;
    const tabParam = searchParams.get("tab");
    const subTabParam = searchParams.get("subTab");

    const redirectTo = (kind: "kiosk" | "drone", forceSchedulesTab = false) => {
      const next = new URLSearchParams(searchParams);
      next.delete("subTab");
      if (forceSchedulesTab) {
        next.set("tab", "schedules");
      } else if (next.get("tab") === "kiosk" || next.get("tab") === "drone") {
        next.delete("tab");
      }
      const qs = next.toString();
      const basePath = kind === "drone" ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance";
      navigate(qs ? `${basePath}?${qs}` : basePath, { replace: true });
    };

    if (focusReportId != null) {
      const target = reportList.find((r) => r.id === focusReportId);
      if (target) {
        redirectTo(isDroneReport(target) ? "drone" : "kiosk");
        return;
      }
      if (!allReportsQuery.isLoading && !allReportsQuery.isFetching && !reports.isLoading && !reports.isFetching) {
        redirectTo(tabParam === "drone" || subTabParam === "drone" ? "drone" : "kiosk");
      }
      return;
    }

    if (focusScheduleId != null) {
      const target = schedulesList.find((s) => s.id === focusScheduleId);
      if (target) {
        const isDrone = target.droneUnitId != null || Boolean(target.droneCode);
        redirectTo(isDrone ? "drone" : "kiosk", true);
        return;
      }
      if (!schedulesQuery.isLoading && !schedulesQuery.isFetching) {
        redirectTo(subTabParam === "drone" || tabParam === "drone" ? "drone" : "kiosk", true);
      }
      return;
    }

    redirectTo(tabParam === "drone" || subTabParam === "drone" ? "drone" : "kiosk", tabParam === "schedules");
  }, [
    scope,
    searchParams,
    focusReportId,
    focusScheduleId,
    reportList,
    schedulesList,
    allReportsQuery.isLoading,
    allReportsQuery.isFetching,
    reports.isLoading,
    reports.isFetching,
    schedulesQuery.isLoading,
    schedulesQuery.isFetching,
    navigate,
  ]);

  // Có phiếu cần mở: chuyển đúng tab, bỏ bộ lọc đang che nó, cuộn tới và mở chi tiết. Nhận biết theo lượt điều hướng
  // (`location.key`) chứ không theo mã phiếu, nên bấm lại đúng phiếu vừa xem vẫn nhảy tới.
  useEffect(() => {
    if (scope === "all") return;
    if (!focusReportId || handledFocusKey.current === location.key) return;
    const target = reportList.find((r) => r.id === focusReportId);
    if (!target) {
      if (!allReportsQuery.isSuccess || allReportsQuery.isFetching) return;
      // Danh sách đang có thể cũ (phiếu vừa tạo): tải lại một lần rồi mới báo không thấy.
      if (refetchedFocusKey.current !== location.key) {
        refetchedFocusKey.current = location.key;
        void allReportsQuery.refetch();
        return;
      }
      handledFocusKey.current = location.key;
      toast.error(t("admin.maintenance.toast.reportNotFound", { id: focusReportId }));
      return;
    }
    handledFocusKey.current = location.key;
    const targetIsDrone = isDroneReport(target);
    // Mở phiếu Drone trên trang Kiosk (hoặc ngược lại) ⇒ sang đúng trang, giữ nguyên tham số.
    if ((scope === "kiosk" && targetIsDrone) || (scope === "drone" && !targetIsDrone)) {
      const basePath = targetIsDrone ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance";
      navigate(`${basePath}?${searchParams.toString()}`, { replace: true });
      return;
    }
    if (targetIsDrone) {
      setActiveTab("drone");
      setDroneReportFilter("ALL");
      setDroneSearchQuery("");
      setDroneTechFilter("ALL");
      setDroneUnitFilter("ALL");
      setDroneDateFilter("ALL");
    } else {
      setActiveTab("kiosk");
      setReportFilter("ALL");
      setSelectedTechFilter("ALL");
      setSelectedLockerFilter("ALL");
      setDateFilter("ALL");
      setSearchQuery("");
    }
    setFocused((prev) => ({ id: focusReportId, seq: (prev?.seq ?? 0) + 1 }));
    setOpenReportId(focusReportId);
    window.setTimeout(() => {
      document.getElementById(`report-${focusReportId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 200);
  }, [scope, focusReportId, location.key, reportList, allReportsQuery, searchParams, navigate, t]);

  // Danh sách các trạm Kiosk duy nhất có phiếu để hiển thị trong bộ lọc
  const availableLockers = useMemo(() => {
    const map = new Map<number, { id: number; name: string; code?: string | null }>();
    kioskReportList.forEach((r) => {
      if (r.lockerId && !map.has(r.lockerId)) {
        map.set(r.lockerId, {
          id: r.lockerId,
          name: r.lockerName || `Kiosk #${r.lockerId}`,
          code: r.lockerCode,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [kioskReportList]);
  const droneList = useMemo(() => dronesQuery.data?.data ?? [], [dronesQuery.data]);
  const availableDrones = useMemo(
    () => [...droneList].sort((a, b) => (a.code || "").localeCompare(b.code || "")),
    [droneList],
  );
  const deviceList = deviceStatuses.data?.data ?? [];

  // Extract technicians
  const technicians: TechnicianSummary[] = useMemo(() => {
    const raw = usersQuery.data?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : (raw as { content?: any[] })?.content ?? [];

    return list
      .filter((u) => {
        const roles = u.roles ?? [];
        return (
          roles.includes("LOCKER_TECHNICIAN") ||
          roles.includes("ROLE_LOCKER_TECHNICIAN") ||
          roles.includes("DRONE_TECHNICIAN")
        );
      })
      .map((u) => {
        const roles: string[] = u.roles ?? [];
        const isKiosk =
          roles.includes("LOCKER_TECHNICIAN") ||
          roles.includes("ROLE_LOCKER_TECHNICIAN");
        const specialty: "KIOSK" | "DRONE" = isKiosk ? "KIOSK" : "DRONE";
        const specialtyLabel = isKiosk
          ? t("admin.maintenance.specialty.kiosk")
          : t("admin.maintenance.specialty.drone");

        return {
          id: u.id,
          fullName: u.fullName || u.name || t("admin.maintenance.techFallback", { id: u.id }),
          email: u.email || "",
          phoneNumber: u.phoneNumber || "",
          status: (u.status || "ACTIVE").toUpperCase(),
          imageUrl: u.imageUrl || "",
          enabled: (u.status || "ACTIVE").toUpperCase() === "ACTIVE",
          roles,
          specialty,
          specialtyLabel,
        };
      });
  }, [usersQuery.data, t]);

  const techniciansMap = useMemo(() => {
    const map: Record<number, TechnicianSummary> = {};
    for (const tech of technicians) {
      map[tech.id] = tech;
    }
    return map;
  }, [technicians]);

  // Kiosk Stats — chỉ tính trên phiếu Kiosk (không drone). `status` là nguồn sự thật:
  // KTV tự báo đã được server giao luôn (IN_PROGRESS), không đoán theo tên người báo.
  const countKiosk = (filter: string) => kioskReportList.filter((r) => matchesReportFilter(r, filter)).length;
  const activeReports = countKiosk("ACTIVE");
  const openReports = countKiosk("OPEN");
  const inProgressReports = countKiosk("IN_PROGRESS");
  const resolvedReports = countKiosk("RESOLVED");
  const overdueReports = countKiosk("OVERDUE");

  const { data: lockerSettingsRes } = useGetPublicBusinessSettingsQuery("locker");
  const droneLowBatteryPercent = (lockerSettingsRes?.data?.["app.locker.drone-low-battery-percent"] as number) ?? 20;

  // Drone Stats
  const needsAttention = (d: DroneResponse) =>
    d.status === "FAULT" ||
    d.status === "MAINTENANCE" ||
    (d.batteryPercent != null && d.batteryPercent < droneLowBatteryPercent);
  const droneActive = droneList.filter((d) => d.status === "IN_FLIGHT" || d.status === "RESERVED" || d.status === "RETURNING").length;
  const droneReady = droneList.filter((d) => d.status === "IDLE" || d.status === "CHARGING").length;
  const countDrone = (filter: string) => droneReportList.filter((r) => matchesReportFilter(r, filter)).length;
  const droneActiveReports = countDrone("ACTIVE");
  const droneOpenReports = countDrone("OPEN");
  const droneInProgressReports = countDrone("IN_PROGRESS");
  const droneResolvedReports = countDrone("RESOLVED");
  const droneOverdueReports = countDrone("OVERDUE");

  // Bấm thẻ số: bỏ các bộ lọc khác, chỉ còn đúng những phiếu được đếm, cuộn tới danh sách.
  const kioskListRef = useRef<HTMLDivElement>(null);
  const droneReportsRef = useRef<HTMLDivElement>(null);
  const showKioskReports = (filter: string) => {
    setSearchQuery("");
    setSelectedTechFilter("ALL");
    setSelectedLockerFilter("ALL");
    setDateFilter("ALL");
    setReportFilter(filter);
    scrollToList(kioskListRef.current);
  };
  const showDroneReports = (filter: string) => {
    setDroneSearchQuery("");
    setDroneTechFilter("ALL");
    setDroneUnitFilter("ALL");
    setDroneDateFilter("ALL");
    setDroneReportFilter(filter);
    scrollToList(droneReportsRef.current);
  };

  // Lịch bảo trì có phiếu kiểm tra KTV đã nộp, chờ admin ghi nhận ⇒ chấm đỏ trên tab "Lịch bảo trì".
  const lockerAwaitingReview = useScheduleAwaitingReviewCount("LOCKER", scope === "drone");
  const droneAwaitingReview = useScheduleAwaitingReviewCount("DRONE", scope === "kiosk");
  const schedulesAwaitingReview =
    (scope === "drone" ? 0 : lockerAwaitingReview) + (scope === "kiosk" ? 0 : droneAwaitingReview);

  const [resolvingReport, setResolvingReport] = useState<LockerReportResponse | null>(null);

  // Tên hiển thị "Người tải" cho ảnh phiếu (mọi user, KTV có hậu tố)
  const userNames = useMemo(() => {
    const raw = usersQuery.data?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : (raw as { content?: any[] })?.content ?? [];
    const map: Record<number, string> = {};
    for (const u of list) {
      const name = u.fullName || u.name;
      if (u.id != null && name) map[u.id] = name;
    }
    for (const tech of technicians) map[tech.id] = t("admin.maintenance.techNameSuffix", { name: tech.fullName });
    return map;
  }, [usersQuery.data, technicians, t]);

  // KTV phụ trách gắn cố định trên từng tủ Kiosk (kể cả khi KTV đang ngoài ca).
  const lockerTechMap = useMemo(() => {
    const map: Record<number, { id: number; name?: string | null }> = {};
    for (const locker of staffLockersQuery.data?.data ?? []) {
      if (locker.id != null && locker.assignedTechnicianId != null) {
        map[locker.id] = {
          id: locker.assignedTechnicianId,
          name: locker.assignedTechnicianName,
        };
      }
    }
    return map;
  }, [staffLockersQuery.data]);

  const act = async (
    id: number,
    fn: () => Promise<unknown>,
    ok: { title: string; description?: string } | string,
    fail: { title: string; description?: string } | string,
  ) => {
    setPending(id);
    try {
      await fn();
      if (typeof ok === "string") {
        toast.success(ok, { description: t("admin.maintenance.toast.actionRecorded") });
      } else {
        toast.success(ok.title, { description: ok.description });
      }
    } catch (err: any) {
      const errorMsg =
        err?.data?.message || err?.message || (typeof fail === "string" ? fail : fail.description) || t("admin.maintenance.toast.processingError");
      if (typeof fail === "string") {
        toast.error(fail, { description: errorMsg });
      } else {
        toast.error(fail.title, { description: errorMsg });
      }
    } finally {
      setPending(null);
    }
  };

  const filteredDrones = useMemo(() => {
    const filteredByStatus = droneFilter === "ALL"
      ? droneList
      : droneFilter === "ATTENTION"
        ? droneList.filter(needsAttention)
        : droneList.filter((d) => d.status === droneFilter);

    const query = droneFleetSearch.trim().toLowerCase();
    return filteredByStatus
      .filter((d) => {
        const battery = d.batteryPercent ?? 0;
        if (droneBatteryFilter === "LOW" && battery >= droneLowBatteryPercent) return false;
        if (droneBatteryFilter === "MEDIUM" && (battery < droneLowBatteryPercent || battery >= 50)) return false;
        if (droneBatteryFilter === "READY" && battery < 50) return false;
        if (!query) return true;
        return [d.code, d.lockerName, d.assignedTechnicianName, d.faultReason]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      })
      .sort((a, b) => {
        const attentionA = a.status === "FAULT" || a.status === "MAINTENANCE" || (a.batteryPercent ?? 0) < droneLowBatteryPercent ? 1 : 0;
        const attentionB = b.status === "FAULT" || b.status === "MAINTENANCE" || (b.batteryPercent ?? 0) < droneLowBatteryPercent ? 1 : 0;
        if (attentionA !== attentionB) return attentionB - attentionA;
        return (a.code || "").localeCompare(b.code || "");
      });
  }, [droneList, droneFilter, droneFleetSearch, droneBatteryFilter, droneLowBatteryPercent]);

  const filteredDroneReports = useMemo(() => {
    const query = droneSearchQuery.trim().toLowerCase();
    return droneReportList
      .filter((r) => {
        if (!matchesReportFilter(r, droneReportFilter)) return false;
        if (droneTechFilter === "UNASSIGNED" && r.assignedToUserId) return false;
        if (droneTechFilter !== "ALL" && droneTechFilter !== "UNASSIGNED" && String(r.assignedToUserId) !== droneTechFilter) return false;
        const droneCode = r.droneCode;
        if (
          droneUnitFilter !== "ALL"
          && droneCode !== droneUnitFilter
          && !r.title.toLowerCase().includes(droneUnitFilter.toLowerCase())
        ) return false;
        if (droneDateFilter !== "ALL" && r.createdAt) {
          const age = Date.now() - timestampOf(r.createdAt);
          if (droneDateFilter === "TODAY" && age > 86400000) return false;
          if (droneDateFilter === "7_DAYS" && age > 7 * 86400000) return false;
          if (droneDateFilter === "30_DAYS" && age > 30 * 86400000) return false;
        }
        if (!query) return true;
        return [
          `rpt-${r.id}`,
          r.title,
          cleanDescription(r.description),
          (r as LockerReportResponse & { droneCode?: string }).droneCode,
          r.lockerName,
          r.reporterName,
          r.reporterPhone,
        ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
      })
      .sort((a, b) => {
        const timeA = timestampOf(a.createdAt);
        const timeB = timestampOf(b.createdAt);
        if (droneReportSort === "OLDEST_FIRST") return timeA - timeB;
        if (droneReportSort === "PRIORITY_NEW") {
          const priorityA = a.status === "OPEN" ? 1 : 0;
          const priorityB = b.status === "OPEN" ? 1 : 0;
          return priorityB - priorityA || timeB - timeA;
        }
        if (droneReportSort === "SLA_URGENT") {
          const slaA = a.slaDueAt ? timestampOf(a.slaDueAt) : Infinity;
          const slaB = b.slaDueAt ? timestampOf(b.slaDueAt) : Infinity;
          return slaA - slaB;
        }
        return timeB - timeA;
      });
  }, [droneReportList, droneReportFilter, droneSearchQuery, droneTechFilter, droneUnitFilter, droneDateFilter, droneReportSort]);

  useEffect(() => {
    setDronePage(0);
  }, [droneReportFilter, droneSearchQuery, droneTechFilter, droneUnitFilter, droneDateFilter, droneReportSort]);
  const dronePageCount = Math.max(1, Math.ceil(filteredDroneReports.length / dronePageSize));
  const dronePageIndex = Math.min(dronePage, dronePageCount - 1);
  const pagedDroneReports = useMemo(
    () => filteredDroneReports.slice(dronePageIndex * dronePageSize, (dronePageIndex + 1) * dronePageSize),
    [filteredDroneReports, dronePageIndex, dronePageSize],
  );


  const hasDroneReportFilters = droneSearchQuery.trim() !== "" || droneReportFilter !== "ALL" || droneTechFilter !== "ALL" || droneUnitFilter !== "ALL" || droneDateFilter !== "ALL" || droneReportSort !== "NEWEST_FIRST";
  const resetDroneReportFilters = () => {
    setDroneSearchQuery("");
    setDroneReportFilter("ALL");
    setDroneTechFilter("ALL");
    setDroneUnitFilter("ALL");
    setDroneDateFilter("ALL");
    setDroneReportSort("NEWEST_FIRST");
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    reportFilter !== "ALL" ||
    selectedTechFilter !== "ALL" ||
    selectedLockerFilter !== "ALL" ||
    dateFilter !== "ALL" ||
    sortBy !== "NEWEST_FIRST";

  const handleResetFilters = () => {
    setSearchQuery("");
    setReportFilter("ALL");
    setSelectedTechFilter("ALL");
    setSelectedLockerFilter("ALL");
    setDateFilter("ALL");
    setSortBy("NEWEST_FIRST");
  };

  const filteredReports = useMemo(() => {
    const list = kioskReportList.filter((r) => {
      // 1. Trạng thái phiếu
      if (!matchesReportFilter(r, reportFilter)) return false;

      // 2. Kỹ thuật viên
      if (selectedTechFilter === "UNASSIGNED") {
        if (r.assignedToUserId) return false;
      } else if (selectedTechFilter !== "ALL") {
        if (String(r.assignedToUserId) !== selectedTechFilter) return false;
      }

      // 3. Trạm Kiosk
      if (selectedLockerFilter !== "ALL") {
        if (String(r.lockerId) !== selectedLockerFilter) return false;
      }

      // 4. Mốc thời gian
      if (dateFilter !== "ALL" && r.createdAt) {
        const created = parseBackendDateTime(r.createdAt);
        if (!created) return false;
        const now = new Date();
        if (dateFilter === "TODAY") {
          const isToday =
            created.getDate() === now.getDate() &&
            created.getMonth() === now.getMonth() &&
            created.getFullYear() === now.getFullYear();
          if (!isToday) return false;
        } else if (dateFilter === "7_DAYS") {
          const diffMs = now.getTime() - created.getTime();
          if (diffMs > 7 * 86400000) return false;
        } else if (dateFilter === "30_DAYS") {
          const diffMs = now.getTime() - created.getTime();
          if (diffMs > 30 * 86400000) return false;
        }
      }

      // 5. Tìm kiếm từ khóa (Mã phiếu, Tiêu đề, Mô tả, Tên trạm, Mã trạm, Số ô, Người báo, SĐT)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const idStr = `#${r.id}`;
        const rptStr = `rpt-${r.id}`;
        const match =
          idStr.includes(q) ||
          rptStr.includes(q) ||
          String(r.id).includes(q) ||
          (r.title || "").toLowerCase().includes(q) ||
          (r.description || "").toLowerCase().includes(q) ||
          (r.lockerName || "").toLowerCase().includes(q) ||
          (r.lockerCode || "").toLowerCase().includes(q) ||
          (r.boxNumber
            ? t("admin.maintenance.ui.search.boxToken", { n: r.boxNumber })
            : r.boxId
              ? t("admin.maintenance.ui.search.boxToken", { n: r.boxId })
              : ""
          ).toLowerCase().includes(q) ||
          (r.reporterName || "").toLowerCase().includes(q) ||
          (r.reporterPhone || "").toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });

    // Sắp xếp: đảm bảo các phiếu khi vừa mới có phải hiển thị lên đầu tiên
    return list.sort((a, b) => {
      const timeA = timestampOf(a.createdAt);
      const timeB = timestampOf(b.createdAt);

      if (sortBy === "PRIORITY_NEW") {
        // Ưu tiên cao nhất: Phiếu OPEN hoặc Quá hạn SLA lên trước
        const isPriorityA = a.status === "OPEN" || Boolean(a.overdue) ? 1 : 0;
        const isPriorityB = b.status === "OPEN" || Boolean(b.overdue) ? 1 : 0;
        if (isPriorityA !== isPriorityB) return isPriorityB - isPriorityA;
        return timeB - timeA;
      }

      if (sortBy === "SLA_URGENT") {
        const slaA = a.slaDueAt ? timestampOf(a.slaDueAt) : Infinity;
        const slaB = b.slaDueAt ? timestampOf(b.slaDueAt) : Infinity;
        return slaA - slaB;
      }

      if (sortBy === "OLDEST_FIRST") {
        return timeA - timeB;
      }

      // Mặc định: NEWEST_FIRST (Mới nhất lên đầu)
      return timeB - timeA;
    });
  }, [
    kioskReportList,
    reportFilter,
    selectedTechFilter,
    selectedLockerFilter,
    dateFilter,
    searchQuery,
    sortBy,
    t,
  ]);

  // Đổi bộ lọc ⇒ về trang đầu; dữ liệu tự làm mới (15 giây) không làm nhảy trang.
  useEffect(() => {
    setKioskPage(0);
  }, [reportFilter, selectedTechFilter, selectedLockerFilter, dateFilter, searchQuery, sortBy]);
  const kioskPageCount = Math.max(1, Math.ceil(filteredReports.length / kioskPageSize));
  const kioskPageIndex = Math.min(kioskPage, kioskPageCount - 1);
  const pagedReports = useMemo(
    () => filteredReports.slice(kioskPageIndex * kioskPageSize, (kioskPageIndex + 1) * kioskPageSize),
    [filteredReports, kioskPageIndex, kioskPageSize],
  );

  // Mở phiếu từ liên kết (?report=…) ⇒ chuyển tới trang chứa phiếu đó trước khi cuộn tới.
  useEffect(() => {
    if (focusedReportId == null) return;
    const kioskIndex = filteredReports.findIndex((r) => r.id === focusedReportId);
    if (kioskIndex >= 0) setKioskPage(Math.floor(kioskIndex / kioskPageSize));
    const droneIndex = filteredDroneReports.findIndex((r) => r.id === focusedReportId);
    if (droneIndex >= 0) setDronePage(Math.floor(droneIndex / dronePageSize));
    // Chỉ chạy ở mỗi lượt mở phiếu từ liên kết.
  }, [focused]);

  // Phiếu OPEN chưa ai nhận: chờ KTV phụ trách tủ (routedToUserId) hoặc đã báo mọi KTV tủ (null).
  // undefined = backend cũ chưa trả trường định tuyến.
  const routingLabel = (r: LockerReportResponse): string => {
    if (r.routedToUserId === undefined) return t("common.unassigned");
    // Phiếu tạo trước khi có định tuyến cũng không có routedToUserId ⇒ ghi trung tính.
    if (r.routedToUserId === null) {
      if (!isDroneReport(r) && r.lockerId != null && lockerTechMap[r.lockerId]) {
        return t("admin.maintenance.routing.offDutyBroadcast");
      }
      return t("admin.maintenance.routing.awaitingLockerTech");
    }
    const name =
      techniciansMap[r.routedToUserId]?.fullName ??
      userNames[r.routedToUserId] ??
      t("admin.maintenance.techFallback", { id: r.routedToUserId });
    return t("admin.maintenance.routing.awaitingNamed", { name });
  };

  // --- Chọn và xóa phiếu sự cố Kiosk ---
  const isAllKioskSelected =
    filteredReports.length > 0 &&
    filteredReports.every((r) => selectedKioskIds.includes(r.id));
  const isPartialKioskSelected =
    filteredReports.some((r) => selectedKioskIds.includes(r.id)) && !isAllKioskSelected;

  const handleToggleSelectAllKiosk = (checked: boolean) => {
    if (checked) {
      const allIds = Array.from(new Set([...selectedKioskIds, ...filteredReports.map((r) => r.id)]));
      setSelectedKioskIds(allIds);
    } else {
      const filteredIdSet = new Set(filteredReports.map((r) => r.id));
      setSelectedKioskIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    }
  };

  const handleToggleKioskReport = (id: number) => {
    setSelectedKioskIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // --- Chọn và xóa phiếu sự cố Drone ---
  const isAllDroneSelected =
    filteredDroneReports.length > 0 &&
    filteredDroneReports.every((r) => selectedDroneIds.includes(r.id));
  const isPartialDroneSelected =
    filteredDroneReports.some((r) => selectedDroneIds.includes(r.id)) && !isAllDroneSelected;

  const handleToggleSelectAllDrone = (checked: boolean) => {
    if (checked) {
      const allIds = Array.from(new Set([...selectedDroneIds, ...filteredDroneReports.map((r) => r.id)]));
      setSelectedDroneIds(allIds);
    } else {
      const filteredIdSet = new Set(filteredDroneReports.map((r) => r.id));
      setSelectedDroneIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    }
  };

  const handleToggleDroneReport = (id: number) => {
    setSelectedDroneIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // --- Handler xóa 1 phiếu sự cố ---
  const handleDeleteSingleReport = async (reason: string) => {
    if (!reportToDelete) return;
    try {
      await deleteReportMutation({ reportId: reportToDelete.id, reason }).unwrap();
      toast.success(
        t("admin.maintenance.ui.deleteToast.single", { code: reportToDelete.reportCode || `RPT-${reportToDelete.id}` })
      );
      setSelectedKioskIds((prev) => prev.filter((id) => id !== reportToDelete.id));
      setSelectedDroneIds((prev) => prev.filter((id) => id !== reportToDelete.id));
      setReportToDelete(null);
    } catch (err: any) {
      toast.error(t("admin.maintenance.ui.deleteToast.singleFailed"), {
        description: err?.data?.message || err?.message || t("admin.maintenance.ui.deleteToast.singleFailedDesc"),
      });
    }
  };

  // --- Handler xóa nhiều phiếu hoặc xóa tất cả ---
  const handleExecuteBatchDelete = async (reason: string) => {
    const { category, ids, all } = batchDeleteConfirm;
    const isKiosk = category === "KIOSK";
    const selectedIds = ids || (isKiosk ? selectedKioskIds : selectedDroneIds);

    try {
      if (all) {
        const res = await deleteReportsBatchMutation({
          deleteAll: true,
          category: isKiosk ? "KIOSK" : "DRONE",
          reason,
        }).unwrap();
        const count = res.data?.deletedCount ?? 0;
        toast.success(
          t("admin.maintenance.ui.deleteToast.allDeleted", { count, category: isKiosk ? "Kiosk" : "Drone" })
        );
        if (isKiosk) setSelectedKioskIds([]);
        else setSelectedDroneIds([]);
      } else {
        let count = 0;
        if (selectedIds.length > 0) {
          const res = await deleteReportsBatchMutation({
            reportIds: selectedIds,
            category: isKiosk ? "KIOSK" : "DRONE",
            reason,
          }).unwrap();
          count = res.data?.deletedCount ?? selectedIds.length;
        }
        toast.success(
          t("admin.maintenance.ui.deleteToast.batchDeleted", { count, category: isKiosk ? "Kiosk" : "Drone" })
        );
        if (isKiosk) setSelectedKioskIds([]);
        else setSelectedDroneIds([]);
      }
      setBatchDeleteConfirm({ open: false, category: "KIOSK", count: 0 });
    } catch (err: any) {
      toast.error(t("admin.maintenance.ui.deleteToast.batchFailed"), {
        description: err?.data?.message || err?.message || t("admin.maintenance.ui.deleteToast.batchFailedDesc"),
      });
    }
  };

  const openReport = openReportId == null ? undefined : reportList.find((r) => r.id === openReportId);

  const refetchAll = () => {
    faults.refetch();
    reports.refetch();
    deviceStatuses.refetch();
    dronesQuery.refetch();
    usersQuery.refetch();
    allReportsQuery.refetch();
    toast.info(t("admin.maintenance.page.syncing"));
  };

  if (scope === "all") {
    return <AppLoading size={80} className="py-16" />;
  }

  const pageTitle =
    scope === "kiosk"
      ? t("admin.maintenance.page.kioskTitle")
      : t("admin.maintenance.page.droneTitle");
  const pageDescription =
    scope === "kiosk"
      ? t("admin.maintenance.page.kioskDescription")
      : t("admin.maintenance.page.droneDescription");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader title={pageTitle} description={pageDescription} />
        <div className="flex flex-wrap items-center gap-2">
          {scope === "kiosk" && (
            <ProcessLink process="admin-incident-tickets" data-tour="maintenance-process" className="h-9 shadow-xs" />
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 font-medium shadow-xs"
            onClick={refetchAll}
            data-tour="maintenance-sync"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t("admin.maintenance.page.syncDevices")}
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={changeTab} className="space-y-6">
        <TabsList
          data-tour="maintenance-tabs"
          className="grid w-full grid-cols-1 sm:grid-cols-2 max-w-xl h-11 p-1 bg-muted/60 border border-border/50 rounded-xl"
        >
          {scope === "kiosk" && (
            <TabsTrigger
              value="kiosk"
              data-tour="maintenance-tab-kiosk"
              className="rounded-lg gap-2 text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
            >
              <span className="relative inline-flex">
                <Boxes className="w-4 h-4 text-orange-600" />
                {(openReports > 0 || overdueReports > 0) && (
                  <AlertDot label={t("admin.maintenance.tabs.newOrOverdueAlert")} />
                )}
              </span>
              {t("admin.maintenance.tabs.kiosk", { count: openReports + inProgressReports })}
            </TabsTrigger>
          )}
          {scope === "drone" && (
            <TabsTrigger
              value="drone"
              data-tour="maintenance-tab-drone"
              className="rounded-lg gap-2 text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
            >
              <span className="relative inline-flex">
                <DroneIcon className="w-4 h-4 text-blue-600" />
                {(droneOpenReports > 0 || droneOverdueReports > 0) && (
                  <AlertDot label={t("admin.maintenance.tabs.newOrOverdueAlert")} />
                )}
              </span>
              {t("admin.maintenance.tabs.drone", { count: droneOpenReports + droneInProgressReports })}
            </TabsTrigger>
          )}
          <TabsTrigger
            value="schedules"
            data-tour="maintenance-tab-schedules"
            className="rounded-lg gap-2 text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
          >
            <span className="relative inline-flex">
              <CalendarClock className="w-4 h-4 text-emerald-600" />
              {schedulesAwaitingReview > 0 && (
                <AlertDot label={t("admin.maintenance.tabs.awaitingReviewAlert")} />
              )}
            </span>
            {t("admin.maintenance.tabs.schedules")}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: BẢO TRÌ KIOSK */}
        <TabsContent value="kiosk" className="space-y-6">
          {/* Kiosk KPI Cards */}
          <div className="grid gap-4 grid-cols-2 md:grid-cols-4" data-tour="maintenance-kiosk-kpis">
            <Card {...clickableCardProps(() => showKioskReports("ACTIVE"), reportFilter === "ACTIVE", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.kpi.openIncidents")}</p>
                  <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200/60 flex items-center justify-center text-rose-600">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {activeReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-rose-600">
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{activeReports > 0 ? t("admin.maintenance.kpi.needsAction") : t("admin.maintenance.kpi.noIncidents")}</span>
                </div>
              </CardContent>
            </Card>

            <Card {...clickableCardProps(() => showKioskReports("OPEN"), reportFilter === "OPEN", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.kpi.newReports")}</p>
                  <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {openReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-amber-600">
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{openReports > 0 ? t("admin.maintenance.kpi.awaitingTech", { count: openReports }) : t("admin.maintenance.kpi.allClaimed")}</span>
                </div>
              </CardContent>
            </Card>

            <Card {...clickableCardProps(() => showKioskReports("IN_PROGRESS"), reportFilter === "IN_PROGRESS", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.status.inProgress")}</p>
                  <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
                    <Wrench className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {inProgressReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-blue-600">
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{t("admin.maintenance.kpi.techWorking")}</span>
                </div>
              </CardContent>
            </Card>

            <Card {...clickableCardProps(() => showKioskReports("RESOLVED"), reportFilter === "RESOLVED", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.status.resolved")}</p>
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600">
                    <CheckCircle className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {resolvedReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-emerald-600">
                  <ArrowDownRight className="w-3 h-3" />
                  <span>{t("admin.maintenance.kpi.highCompletion")}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Alert Banner cảnh báo sự cố Kiosk quá hạn SLA */}
          {overdueReports > 0 && (
            <Card className="border-amber-200/80 bg-amber-50/40 shadow-xs" data-tour="maintenance-kiosk-overdue">
              <CardContent className="p-4 flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-amber-900">
                      {t("admin.maintenance.overdueBanner.kioskTitle", { count: overdueReports })}
                    </h4>
                    <p className="text-xs text-amber-700 mt-0.5">
                      {t("admin.maintenance.overdueBanner.kioskDesc")}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 bg-white"
                  onClick={() => showKioskReports("OVERDUE")}
                >
                  {t("admin.maintenance.overdueBanner.viewOverdue")}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Phiếu Sự Cố Kiosk */}
          <Card ref={kioskListRef} className="border border-border/80 shadow-xs scroll-mt-20">
            <CardHeader className="pb-3 border-b border-border/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-orange-500" />
                    {t("admin.maintenance.reports.kioskTitle", { count: kioskReportList.length })}
                    {overdueReports > 0 && (
                      <button type="button" onClick={() => showKioskReports("OVERDUE")}>
                        <Badge variant="outline" className="ml-1 bg-rose-100 text-rose-800 border-rose-300 font-semibold text-xs hover:bg-rose-200">
                          {t("admin.maintenance.reports.overdueCount", { count: overdueReports })}
                        </Badge>
                      </button>
                    )}
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    {t("admin.maintenance.reports.kioskDesc")}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs font-mono font-medium bg-muted">
                    {t("admin.maintenance.reports.showing", { shown: filteredReports.length, total: kioskReportList.length })}
                  </Badge>
                  {hasActiveFilters && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleResetFilters}
                      className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t("admin.maintenance.filters.resetFilters")}
                    </Button>
                  )}
                </div>
              </div>

              {/* BỘ LỌC ĐA NĂNG (FILTER TOOLBAR) */}
              <div className="mt-4 pt-3 border-t border-border/40 space-y-3">
                {/* Hàng 1: Ô tìm kiếm + Các Dropdown lọc */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-2.5 items-center" data-tour="maintenance-kiosk-filters">
                  {/* Ô tìm kiếm */}
                  <div className="relative md:col-span-4">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder={t("admin.maintenance.reports.kioskSearch")}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-8 pr-7 h-8 text-xs bg-background"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Lọc KTV */}
                  <div className="md:col-span-2">
                    <Select value={selectedTechFilter} onValueChange={setSelectedTechFilter}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background">
                        <SelectValue placeholder={t("admin.maintenance.filters.filterByTech")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.filters.allTechnicians")}</SelectItem>
                        <SelectItem value="UNASSIGNED">{t("admin.maintenance.filters.unassignedNew")}</SelectItem>
                        {technicians.map((tech) => (
                          <SelectItem key={tech.id} value={String(tech.id)}>
                            {tech.fullName} (#{tech.id})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Lọc Trạm Kiosk */}
                  <div className="md:col-span-2">
                    <Select value={selectedLockerFilter} onValueChange={setSelectedLockerFilter}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background">
                        <SelectValue placeholder={t("admin.maintenance.filters.kioskStation")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.filters.allKioskStations")}</SelectItem>
                        {availableLockers.map((lk) => (
                          <SelectItem key={lk.id} value={String(lk.id)}>
                            {lk.name} {lk.code ? `(${lk.code})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Lọc Thời gian */}
                  <div className="md:col-span-2">
                    <Select value={dateFilter} onValueChange={setDateFilter}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background">
                        <SelectValue placeholder={t("common.time")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.filters.allTime")}</SelectItem>
                        <SelectItem value="TODAY">{t("common.today")}</SelectItem>
                        <SelectItem value="7_DAYS">{t("admin.maintenance.filters.last7Days")}</SelectItem>
                        <SelectItem value="30_DAYS">{t("admin.maintenance.filters.last30Days")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Sắp xếp */}
                  <div className="md:col-span-2">
                    <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background font-medium border-primary/40 text-primary">
                        <SelectValue placeholder={t("common.sort")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NEWEST_FIRST">{t("admin.maintenance.filters.sortNewest")}</SelectItem>
                        <SelectItem value="PRIORITY_NEW">{t("admin.maintenance.filters.sortPriority")}</SelectItem>
                        <SelectItem value="SLA_URGENT">{t("admin.maintenance.filters.sortSla")}</SelectItem>
                        <SelectItem value="OLDEST_FIRST">{t("admin.maintenance.filters.sortOldest")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Hàng 2: Nút chọn Trạng thái (Status Tabs) & Filter tags */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1" data-tour="maintenance-kiosk-status">
                  <div className="flex gap-1.5 flex-wrap">
                    {[
                      { id: "ALL", label: t("admin.maintenance.filters.statusAll", { count: kioskReportList.length }) },
                      { id: "ACTIVE", label: t("admin.maintenance.filters.statusActive", { count: activeReports }) },
                      { id: "OPEN", label: t("admin.maintenance.filters.statusOpen", { count: openReports }), isNewPulse: openReports > 0 },
                      { id: "IN_PROGRESS", label: t("admin.maintenance.filters.statusInProgress", { count: inProgressReports }) },
                      { id: "OVERDUE", label: t("admin.maintenance.filters.statusOverdue", { count: overdueReports }), isDanger: overdueReports > 0 },
                      { id: "RESOLVED", label: t("admin.maintenance.filters.statusResolved", { count: resolvedReports }) },
                    ].map(({ id: st, label, isNewPulse, isDanger }) => (
                      <Button
                        key={st}
                        variant="outline"
                        size="sm"
                        onClick={() => setReportFilter(st)}
                        className={`h-7 px-2.5 text-xs font-medium transition-all ${
                          reportFilter === st
                            ? st === "OVERDUE"
                              ? "bg-rose-600 text-white border-rose-600 hover:bg-rose-700 shadow-xs"
                              : st === "OPEN"
                                ? "bg-amber-600 text-white border-amber-600 hover:bg-amber-700 shadow-xs"
                                : "bg-primary text-primary-foreground border-primary shadow-xs"
                            : isDanger
                              ? "text-rose-600 border-rose-300 bg-rose-50/60 hover:bg-rose-100"
                              : isNewPulse
                                ? "text-amber-700 border-amber-300 bg-amber-50/70 hover:bg-amber-100 font-semibold"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {isNewPulse && (
                          <span className="relative flex h-2 w-2 mr-1.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                          </span>
                        )}
                        {label}
                      </Button>
                    ))}
                  </div>

                  {/* Active Filter summary tags */}
                  {(searchQuery || selectedTechFilter !== "ALL" || selectedLockerFilter !== "ALL" || dateFilter !== "ALL") && (
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground flex-wrap">
                      <span>{t("admin.maintenance.filters.activeFilters")}</span>
                      {searchQuery && (
                        <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">
                          {t("admin.maintenance.filters.keywordChip", { query: searchQuery })}
                          <X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setSearchQuery("")} />
                        </Badge>
                      )}
                      {selectedTechFilter !== "ALL" && (
                        <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">
                          {selectedTechFilter === "UNASSIGNED"
                            ? t("common.unassigned")
                            : t("admin.maintenance.technicianLabel", { name: techniciansMap[Number(selectedTechFilter)]?.fullName ?? selectedTechFilter })}
                          <X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setSelectedTechFilter("ALL")} />
                        </Badge>
                      )}
                      {selectedLockerFilter !== "ALL" && (
                        <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">
                          {t("admin.maintenance.labels.station", { name: availableLockers.find((l) => String(l.id) === selectedLockerFilter)?.name ?? selectedLockerFilter })}
                          <X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setSelectedLockerFilter("ALL")} />
                        </Badge>
                      )}
                      {dateFilter !== "ALL" && (
                        <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">
                          {t("admin.maintenance.filters.timeChip", {
                            range: dateFilter === "TODAY"
                              ? t("common.today")
                              : dateFilter === "7_DAYS"
                                ? t("admin.maintenance.filters.past7Days")
                                : t("admin.maintenance.filters.past30Days"),
                          })}
                          <X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setDateFilter("ALL")} />
                        </Badge>
                      )}
                    </div>
                  )}
                </div>

                {/* Hàng 3: Chọn tất cả và Thanh tác vụ xóa nhiều phiếu Kiosk */}
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-border/40 flex-wrap" data-tour="maintenance-kiosk-bulk">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="select-all-kiosk"
                      checked={isAllKioskSelected ? true : isPartialKioskSelected ? "indeterminate" : false}
                      onCheckedChange={(checked) => handleToggleSelectAllKiosk(Boolean(checked))}
                    />
                    <label
                      htmlFor="select-all-kiosk"
                      className="text-xs font-medium cursor-pointer select-none text-foreground flex items-center gap-1.5"
                    >
                      {t("admin.maintenance.ui.select.allFiltered", { count: filteredReports.length })}
                      {selectedKioskIds.length > 0 && (
                        <Badge variant="outline" className="text-[11px] font-mono bg-rose-50 text-rose-700 border-rose-300">
                          {t("admin.maintenance.ui.select.selectedCount", { count: selectedKioskIds.length })}
                        </Badge>
                      )}
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedKioskIds.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedKioskIds([])}
                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {t("common.batchDelete.clear")}
                      </Button>
                    )}
                    {selectedKioskIds.length > 0 && (
                      <Button
                        variant="destructive"
                        size="sm"
                        className="h-7 px-3 text-xs font-semibold gap-1.5 bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
                        onClick={() =>
                          setBatchDeleteConfirm({
                            open: true,
                            category: "KIOSK",
                            count: selectedKioskIds.length,
                            ids: selectedKioskIds,
                            all: false,
                          })
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t("admin.maintenance.ui.select.deleteSelected", { count: selectedKioskIds.length })}
                      </Button>
                    )}
                    {kioskReportList.length > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900/60 dark:text-rose-400 gap-1.5"
                        onClick={() =>
                          setBatchDeleteConfirm({
                            open: true,
                            category: "KIOSK",
                            count: kioskReportList.length,
                            all: true,
                          })
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t("admin.maintenance.ui.select.deleteAll", { count: kioskReportList.length })}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent data-tour="maintenance-kiosk-list">
              {(() => {
                const openCount = filteredReports.filter((r) => r.status === "OPEN").length;
                return openCount > 0 ? (
                  <div className="mb-3 p-3 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-900 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                      </span>
                      <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                        <Trans
                          i18nKey="admin.maintenance.reports.newBannerKiosk"
                          values={{ count: openCount }}
                          components={{ b: <span className="font-bold" /> }}
                        />
                      </p>
                    </div>
                    {reportFilter !== "OPEN" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setReportFilter("OPEN")}
                        className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300"
                      >
                        {t("admin.maintenance.reports.onlyNew")}
                      </Button>
                    )}
                  </div>
                ) : null;
              })()}

              {filteredReports.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">{t("admin.maintenance.reports.noMatchKiosk")}</p>
                  <p className="text-xs text-muted-foreground">{t("admin.maintenance.reports.noMatchHint")}</p>
                  {hasActiveFilters && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetFilters}
                      className="h-8 text-xs gap-1 mt-2"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t("admin.maintenance.filters.resetAllFilters")}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {pagedReports.map((r, index) => {
                    const isNew = r.status === "OPEN";
                    const isRecent = r.createdAt && (Date.now() - timestampOf(r.createdAt)) < 3600000;
                    const assignedTech = r.assignedToUserId ? techniciansMap[r.assignedToUserId] : undefined;
                    const lockerTech = r.lockerId != null ? lockerTechMap[r.lockerId] : undefined;
                    const lockerTechName = lockerTech
                      ? (lockerTech.name ?? techniciansMap[lockerTech.id]?.fullName ?? userNames[lockerTech.id] ?? t("admin.maintenance.techFallback", { id: lockerTech.id }))
                      : undefined;
                    const isSelected = selectedKioskIds.includes(r.id);
                    const isFocused = r.id === focusedReportId;
                    const description = cleanDescription(r.description) || r.description;

                    return (
                      <div
                        key={r.id}
                        id={`report-${r.id}`}
                        data-tour={index === 0 ? "maintenance-kiosk-first-info" : undefined}
                        className={`flex flex-col gap-3 rounded-2xl border px-4 py-4 sm:px-5 shadow-xs transition-all scroll-mt-24 ${
                          isFocused ? "ring-2 ring-primary ring-offset-2 ring-offset-background " : ""
                        }${
                          isSelected
                            ? "bg-rose-50/60 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900/60 ring-1 ring-rose-300 dark:ring-rose-900/60"
                            : isNew
                              ? "bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-900/50"
                              : "bg-card border-slate-200 dark:border-border hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                      >
                        {/* Hàng 1: chọn phiếu · mã + tiêu đề · các nút */}
                        <div className="flex items-start gap-x-3 gap-y-2 flex-wrap">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => handleToggleKioskReport(r.id)}
                            className="mt-1 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600 shrink-0"
                            aria-label={t("admin.maintenance.ui.select.selectReport", { code: r.reportCode || `RPT-${r.id}` })}
                          />
                          <h3 className="flex-1 min-w-[14rem] font-semibold text-[15px] leading-6 text-foreground">
                            {r.reportCode || `RPT-${r.id}`} · {r.title}
                            {r.ticketType === "STORAGE_RETRIEVAL" && (
                              <span className="ml-2 inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 align-middle text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                {t("admin.maintenance.reports.storageRetrievalBadge")}
                              </span>
                            )}
                          </h3>
                          <div className="flex flex-wrap gap-2 items-center">
                            <RepairLogDialog
                              data-tour={index === 0 ? "maintenance-kiosk-first-log" : undefined}
                              reportId={r.id}
                              title={`${r.reportCode || `RPT-${r.id}`} · ${r.title}`}
                              technicianName={
                                r.assignedToUserId
                                  ? assignedTech?.fullName ?? userNames[r.assignedToUserId]
                                  : undefined
                              }
                              lockerTechnicianName={lockerTechName}
                              report={r}
                            />

                            {r.status === "OPEN" && (
                              <Button
                                size="sm"
                                className="h-8 text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm font-semibold hover:shadow-indigo-200"
                                onClick={() => setAssigningReport(r)}
                                data-tour={index === 0 ? "maintenance-kiosk-first-assign" : undefined}
                              >
                                <Boxes className="w-3.5 h-3.5" /> {t("admin.maintenance.reports.assignTech")}
                              </Button>
                            )}

                            {r.status === "IN_PROGRESS" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1 border-slate-300 text-slate-700 hover:bg-slate-50"
                                onClick={() => setAssigningReport(r)}
                                data-tour={index === 0 ? "maintenance-kiosk-first-assign" : undefined}
                              >
                                <UserCheck className="w-3.5 h-3.5" /> {t("admin.maintenance.reports.changeTech")}
                              </Button>
                            )}

                            {(r.status === "OPEN" || r.status === "IN_PROGRESS") && r.ticketType === "STORAGE_RETRIEVAL" && (
                              <span className="inline-flex items-center h-8 px-2.5 text-[11px] text-muted-foreground">
                                {t("admin.maintenance.reports.storageRetrievalHint")}
                              </span>
                            )}

                            {(r.status === "OPEN" || r.status === "IN_PROGRESS") && r.ticketType !== "STORAGE_RETRIEVAL" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                onClick={() => setResolvingReport(r)}
                                disabled={pending === r.id}
                                data-tour={index === 0 ? "maintenance-kiosk-first-complete" : undefined}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> {t("admin.maintenance.reports.complete")}
                              </Button>
                            )}

                            {r.status === "RESOLVED" && (
                              <span className="inline-flex items-center gap-1 h-8 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                                <CheckCircle2 className="w-3.5 h-3.5" /> {t("admin.maintenance.reports.techDone")}
                              </span>
                            )}

                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 w-8 p-0 text-xs border-rose-200 dark:border-rose-900/60 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              title={t("admin.maintenance.ui.deleteThisReport")}
                              onClick={() => setReportToDelete(r)}
                              data-tour={index === 0 ? "maintenance-kiosk-first-delete" : undefined}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        {/* Thân thẻ, thụt vào thẳng hàng với tiêu đề */}
                        <div className="ml-7 flex flex-col gap-2.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {/* Status Badge */}
                            {isNew ? (
                              <Badge
                                variant="outline"
                                className="h-6 bg-amber-500 text-white border-amber-600 font-bold text-xs shadow-xs flex items-center gap-1.5 px-2.5 py-0.5 animate-pulse"
                              >
                                <span className="relative flex h-2 w-2">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                                </span>
                                {t("admin.maintenance.status.openAwaitingTechUpper")}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className={`h-6 text-xs ${REPORT_BADGE[r.status] ?? ""}`}>
                                {r.status === "IN_PROGRESS" ? t("admin.maintenance.status.inProgress") : r.status === "RESOLVED" ? t("admin.maintenance.status.resolved") : r.status === "REJECTED" ? t("admin.maintenance.status.rejected") : r.status}
                              </Badge>
                            )}
                            {isRecent && !isNew && (
                              <Badge variant="outline" className="h-6 bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold text-[11px] shadow-xs flex items-center gap-1 px-2 py-0.5">
                                <Sparkles className="w-3 h-3 text-emerald-600" />
                                {t("admin.maintenance.status.justCreated")}
                              </Badge>
                            )}
                            {r.blocksLocker && r.status !== "RESOLVED" && (
                              <Badge
                                variant="outline"
                                className="h-6 bg-rose-100 text-rose-800 border-rose-300 font-semibold text-xs"
                                title={t("admin.maintenance.reports.blocksLockerHint")}
                              >
                                {t("admin.maintenance.reports.blocksLocker")}
                              </Badge>
                            )}
                            {r.scheduleId != null && (
                              <Link
                                to={`/admin/kiosk-maintenance?tab=schedules&scheduleId=${r.scheduleId}`}
                                title={t("admin.maintenance.reports.fromScheduleHint", { id: r.scheduleId })}
                                className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full border border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 hover:border-sky-400 font-semibold text-xs transition-colors"
                              >
                                <span>{t("admin.maintenance.reports.fromScheduleCode", { id: r.scheduleId })}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </Link>
                            )}
                            {r.overdue && (
                              <Badge variant="outline" className="h-6 bg-rose-100 text-rose-800 border-rose-300 font-semibold text-xs">
                                {t("admin.maintenance.status.overdueSla")}
                              </Badge>
                            )}
                            <SlaCountdownBadge
                              className="h-6"
                              slaDueAt={r.slaDueAt}
                              createdAt={r.createdAt}
                              slaHours={r.slaHours ?? 4}
                              status={r.status}
                            />
                            {/* Technician badge — chỉ theo người được giao (assignedToUserId) */}
                            {r.assignedToUserId ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/technicians/${r.assignedToUserId}`)}
                                className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 border border-indigo-300 hover:bg-indigo-200 transition-colors cursor-pointer"
                                title={t("admin.maintenance.reports.viewTechProfile")}
                              >
                                <UserCheck className="w-3 h-3 text-indigo-700" />
                                <span>
                                  {t("admin.maintenance.technicianLabel", { name: assignedTech?.fullName ?? userNames[r.assignedToUserId] ?? t("admin.maintenance.deletedAccount", { id: r.assignedToUserId }) })}
                                </span>
                                {assignedTech?.phoneNumber && (
                                  <span className="text-[10px] text-indigo-600 font-mono">
                                    ({assignedTech.phoneNumber})
                                  </span>
                                )}
                              </button>
                            ) : r.status === "OPEN" ? (
                              <>
                                {r.routedToUserId == null && lockerTech && lockerTechName && (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/admin/technicians/${lockerTech.id}`)}
                                    className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer"
                                    title={t("admin.maintenance.reports.viewTechProfile")}
                                  >
                                    <UserCheck className="w-3 h-3 text-indigo-600" />
                                    <span>{t("admin.maintenance.routing.lockerTechLabel", { name: lockerTechName })}</span>
                                  </button>
                                )}
                                <Badge variant="outline" className="h-6 bg-amber-100 text-amber-800 border-amber-300 text-xs font-semibold">
                                  {routingLabel(r)}
                                </Badge>
                              </>
                            ) : null}
                          </div>

                          <div className="space-y-1">
                            {description && <p className="text-[13px] leading-5 text-foreground">{description}</p>}
                            <p className="text-xs leading-5 text-muted-foreground">
                              <span className="font-semibold text-foreground">{r.lockerName ?? `Kiosk #${r.lockerId}`}</span>
                              {r.boxNumber
                                ? ` · ${t("admin.maintenance.boxNumber", { number: r.boxNumber })}`
                                : r.boxId
                                  ? ` · ${t("admin.maintenance.boxNumber", { number: r.boxId })}`
                                  : ""}
                              {r.cellType ? ` · ${t("admin.maintenance.reports.cellType", { type: getCellTypeCodeLabel(r.cellType) })}` : ""}
                              {" · "}{t("common.createdAtTime")}: <span className="text-foreground font-mono">{formatDateTime(r.createdAt)}</span>{" "}
                              {r.createdAt && (
                                <span className="text-[11px] font-medium">
                                  ({getRelativeAge(t, r.createdAt)})
                                </span>
                              )}
                            </p>
                          </div>

                          {(r.reporterName || r.reporterPhone || r.lockerAddress) && (
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                              {(r.reporterName || r.reporterPhone) && (
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <Phone className="h-3.5 w-3.5 shrink-0" />
                                  {[r.reporterName, r.reporterPhone].filter(Boolean).join(" · ")}
                                </span>
                              )}
                              {r.lockerAddress && (
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                                  {r.lockerAddress}
                                </span>
                              )}
                            </div>
                          )}

                          <ReportPhotoGroups report={r} variant="panel" highlight={isNew && !isSelected ? "amber" : undefined} userNames={userNames} />
                        </div>
                      </div>
                    );
                  })}
                </div>
            )}
              {filteredReports.length > 0 && (
                <StandalonePagination
                  className="pt-4"
                  pageIndex={kioskPageIndex}
                  pageSize={kioskPageSize}
                  pageCount={kioskPageCount}
                  totalRows={filteredReports.length}
                  onPageChange={setKioskPage}
                  onPageSizeChange={(size) => {
                    setKioskPageSize(size);
                    setKioskPage(0);
                  }}
                />
              )}
            </CardContent>
          </Card>

          {/* Sức Khỏe Kiosk (Cabinet Heartbeat) */}
          <Card className="border border-border/80 shadow-xs" data-tour="maintenance-kiosk-heartbeat">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Wifi className="w-4 h-4 text-emerald-600" />
                {t("admin.maintenance.heartbeat.title")}
              </CardTitle>
              <CardDescription className="text-xs">
                {t("admin.maintenance.heartbeat.description")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {deviceList.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">{t("admin.maintenance.heartbeat.empty")}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {deviceList.map((d) => {
                    // Trạng thái lưu có thể cũ (tủ mất điện không kịp báo OFFLINE) ⇒ đòi thêm heartbeat gần đây
                    const lastSeen = parseBackendDateTime(d.lastSeenAt);
                    const online =
                      d.status?.toUpperCase() === "ONLINE" &&
                      lastSeen != null &&
                      Date.now() - lastSeen.getTime() <= HEARTBEAT_ONLINE_WINDOW_MS;
                    return (
                      <div
                        key={d.id}
                        className="p-3 rounded-lg border border-border/70 bg-card/60 flex items-center justify-between gap-3 hover:border-border transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                              online ? "bg-emerald-50 text-emerald-600 border border-emerald-200" : "bg-rose-50 text-rose-600 border border-rose-200"
                            }`}
                          >
                            {online ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-foreground">{d.deviceId}</p>
                            <p className="text-xs text-muted-foreground">
                              {d.lockerId ? t("admin.maintenance.heartbeat.station", { id: d.lockerId }) : t("admin.maintenance.heartbeat.unlinked")}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <Badge
                            variant="outline"
                            className={
                              online
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-xs"
                                : "bg-rose-50 text-rose-700 border-rose-200 text-xs"
                            }
                          >
                            {online ? t("admin.maintenance.heartbeat.online") : t("common.disconnected")}
                          </Badge>
                          <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                            {formatDateTime(d.lastSeenAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: BẢO TRÌ & PIN DRONE */}
        <TabsContent value="drone" className="space-y-6">
          {/* Drone KPI Cards — cùng layout với Bảo trì Kiosk */}
          <div className="grid gap-4 grid-cols-2 md:grid-cols-4" data-tour="maintenance-drone-kpis">
            <Card {...clickableCardProps(() => showDroneReports("ACTIVE"), droneReportFilter === "ACTIVE", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.kpi.openIncidents")}</p>
                  <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200/60 flex items-center justify-center text-rose-600">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {droneActiveReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-rose-600">
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{droneActiveReports > 0 ? t("admin.maintenance.kpi.needsAction") : t("admin.maintenance.kpi.noIncidents")}</span>
                </div>
              </CardContent>
            </Card>

            <Card {...clickableCardProps(() => showDroneReports("OPEN"), droneReportFilter === "OPEN", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.kpi.newReports")}</p>
                  <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {droneOpenReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-amber-600">
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{droneOpenReports > 0 ? t("admin.maintenance.kpi.awaitingTech", { count: droneOpenReports }) : t("admin.maintenance.kpi.allClaimed")}</span>
                </div>
              </CardContent>
            </Card>

            <Card {...clickableCardProps(() => showDroneReports("IN_PROGRESS"), droneReportFilter === "IN_PROGRESS", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.status.inProgress")}</p>
                  <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
                    <Wrench className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {droneInProgressReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-blue-600">
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{t("admin.maintenance.kpi.techWorking")}</span>
                </div>
              </CardContent>
            </Card>

            <Card {...clickableCardProps(() => showDroneReports("RESOLVED"), droneReportFilter === "RESOLVED", "border border-border/80 shadow-xs")}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.status.resolved")}</p>
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-600">
                    <CheckCircle className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-2xl font-bold tracking-tight text-foreground mt-1">
                  {droneResolvedReports}
                </p>
                <div className="text-[11px] font-medium flex items-center gap-1 mt-1 text-emerald-600">
                  <ArrowDownRight className="w-3 h-3" />
                  <span>{t("admin.maintenance.kpi.highCompletion")}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Cảnh báo SLA — cùng layout với Bảo trì Kiosk */}
          {droneOverdueReports > 0 && (
            <Card className="border-amber-200/80 bg-amber-50/40 shadow-xs" data-tour="maintenance-drone-overdue">
              <CardContent className="p-4 flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-amber-900">
                      {t("admin.maintenance.overdueBanner.droneTitle", { count: droneOverdueReports })}
                    </h4>
                    <p className="text-xs text-amber-700 mt-0.5">
                      {t("admin.maintenance.overdueBanner.droneDesc")}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 bg-white"
                  onClick={() => showDroneReports("OVERDUE")}
                >
                  {t("admin.maintenance.overdueBanner.viewOverdue")}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Phiếu sự cố Drone — cùng cấu trúc vận hành với phiếu Kiosk */}
          <Card ref={droneReportsRef} className="border border-border/80 shadow-xs scroll-mt-20">
            <CardHeader className="pb-3 border-b border-border/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-blue-600" />
                    {t("admin.maintenance.reports.droneTitle", { count: droneReportList.length })}
                    {droneOverdueReports > 0 && (
                      <button type="button" onClick={() => showDroneReports("OVERDUE")}>
                        <Badge variant="outline" className="ml-1 bg-rose-100 text-rose-800 border-rose-300 font-semibold text-xs hover:bg-rose-200">
                          {t("admin.maintenance.reports.overdueCount", { count: droneOverdueReports })}
                        </Badge>
                      </button>
                    )}
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    {t("admin.maintenance.reports.droneDesc")}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm font-semibold"
                    onClick={() => setCreatingDroneReport(true)}
                    data-tour="maintenance-drone-create"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t("admin.maintenance.reports.createDrone")}
                  </Button>
                  <Badge variant="secondary" className="text-xs font-mono font-medium bg-muted">
                    {t("admin.maintenance.reports.showing", { shown: filteredDroneReports.length, total: droneReportList.length })}
                  </Badge>
                  {hasDroneReportFilters && (
                    <Button variant="ghost" size="sm" onClick={resetDroneReportFilters} className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1">
                      <RotateCcw className="w-3.5 h-3.5" /> {t("admin.maintenance.filters.resetFilters")}
                    </Button>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border/40 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-2.5 items-center" data-tour="maintenance-drone-filters">
                  <div className="relative md:col-span-4">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder={t("admin.maintenance.reports.droneSearch")}
                      value={droneSearchQuery}
                      onChange={(e) => setDroneSearchQuery(e.target.value)}
                      className="pl-8 pr-7 h-8 text-xs bg-background"
                    />
                    {droneSearchQuery && (
                      <button type="button" onClick={() => setDroneSearchQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <Select value={droneTechFilter} onValueChange={setDroneTechFilter}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background"><SelectValue placeholder={t("admin.maintenance.filters.droneTech")} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.filters.allDroneTechs")}</SelectItem>
                        <SelectItem value="UNASSIGNED">{t("common.unassigned")}</SelectItem>
                        {technicians.filter((tech) => tech.specialty === "DRONE").map((tech) => (
                          <SelectItem key={tech.id} value={String(tech.id)}>{tech.fullName} (#{tech.id})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Select value={droneUnitFilter} onValueChange={setDroneUnitFilter}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background"><SelectValue placeholder={t("admin.maintenance.filters.droneDevice")} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.filters.allDroneDevices")}</SelectItem>
                        {availableDrones.map((drone) => (
                          <SelectItem key={drone.id} value={drone.code}>{drone.code}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Select value={droneDateFilter} onValueChange={setDroneDateFilter}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background"><SelectValue placeholder={t("common.time")} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.filters.allTime")}</SelectItem>
                        <SelectItem value="TODAY">{t("common.today")}</SelectItem>
                        <SelectItem value="7_DAYS">{t("admin.maintenance.filters.last7Days")}</SelectItem>
                        <SelectItem value="30_DAYS">{t("admin.maintenance.filters.last30Days")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Select value={droneReportSort} onValueChange={(value: "NEWEST_FIRST" | "PRIORITY_NEW" | "SLA_URGENT" | "OLDEST_FIRST") => setDroneReportSort(value)}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background font-medium border-primary/40 text-primary"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NEWEST_FIRST">{t("admin.maintenance.filters.sortNewest")}</SelectItem>
                        <SelectItem value="PRIORITY_NEW">{t("admin.maintenance.filters.sortPriority")}</SelectItem>
                        <SelectItem value="SLA_URGENT">{t("admin.maintenance.filters.sortSla")}</SelectItem>
                        <SelectItem value="OLDEST_FIRST">{t("admin.maintenance.filters.sortOldest")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1" data-tour="maintenance-drone-status">
                <div className="flex gap-1.5 flex-wrap">
                  {[
                    { id: "ALL", label: t("admin.maintenance.filters.statusAll", { count: droneReportList.length }) },
                    { id: "ACTIVE", label: t("admin.maintenance.filters.statusActive", { count: droneActiveReports }) },
                    { id: "OPEN", label: t("admin.maintenance.filters.statusOpen", { count: droneOpenReports }), isNewPulse: droneOpenReports > 0 },
                    { id: "IN_PROGRESS", label: t("admin.maintenance.filters.statusInProgress", { count: droneInProgressReports }) },
                    { id: "OVERDUE", label: t("admin.maintenance.filters.statusOverdue", { count: droneOverdueReports }), isDanger: droneOverdueReports > 0 },
                    { id: "RESOLVED", label: t("admin.maintenance.filters.statusResolved", { count: droneResolvedReports }) },
                  ].map(({ id: status, label, isNewPulse, isDanger }) => (
                    <Button
                      key={status}
                      variant="outline"
                      size="sm"
                      onClick={() => setDroneReportFilter(status)}
                      className={`h-7 px-2.5 text-xs font-medium transition-all ${
                        droneReportFilter === status
                          ? status === "OVERDUE"
                            ? "bg-rose-600 text-white border-rose-600 hover:bg-rose-700 shadow-xs"
                            : status === "OPEN"
                              ? "bg-amber-600 text-white border-amber-600 hover:bg-amber-700 shadow-xs"
                              : "bg-primary text-primary-foreground border-primary shadow-xs"
                          : isDanger
                            ? "text-rose-600 border-rose-300 bg-rose-50/60 hover:bg-rose-100"
                            : isNewPulse
                              ? "text-amber-700 border-amber-300 bg-amber-50/70 hover:bg-amber-100 font-semibold"
                              : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {isNewPulse && (
                        <span className="relative flex h-2 w-2 mr-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                        </span>
                      )}
                      {label}
                    </Button>
                  ))}
                </div>
                {(droneSearchQuery || droneTechFilter !== "ALL" || droneUnitFilter !== "ALL" || droneDateFilter !== "ALL") && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground flex-wrap">
                    <span>{t("admin.maintenance.filters.activeFilters")}</span>
                    {droneSearchQuery && <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">{t("admin.maintenance.filters.keywordChip", { query: droneSearchQuery })}<X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setDroneSearchQuery("")} /></Badge>}
                    {droneTechFilter !== "ALL" && <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">{droneTechFilter === "UNASSIGNED" ? t("common.unassigned") : t("admin.maintenance.technicianLabel", { name: techniciansMap[Number(droneTechFilter)]?.fullName ?? droneTechFilter })}<X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setDroneTechFilter("ALL")} /></Badge>}
                    {droneUnitFilter !== "ALL" && <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">Drone: {droneUnitFilter}<X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setDroneUnitFilter("ALL")} /></Badge>}
                    {droneDateFilter !== "ALL" && <Badge variant="outline" className="bg-muted/80 gap-1 text-[11px] font-normal py-0">{t("admin.maintenance.filters.timeChip", { range: droneDateFilter === "TODAY" ? t("common.today") : droneDateFilter === "7_DAYS" ? t("admin.maintenance.filters.past7Days") : t("admin.maintenance.filters.past30Days") })}<X className="w-3 h-3 cursor-pointer hover:text-foreground" onClick={() => setDroneDateFilter("ALL")} /></Badge>}
                  </div>
                )}
                </div>

                {/* Hàng 3: Chọn tất cả và Thanh tác vụ xóa nhiều phiếu Drone */}
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-border/40 flex-wrap" data-tour="maintenance-drone-bulk">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="select-all-drone"
                      checked={isAllDroneSelected ? true : isPartialDroneSelected ? "indeterminate" : false}
                      onCheckedChange={(checked) => handleToggleSelectAllDrone(Boolean(checked))}
                    />
                    <label
                      htmlFor="select-all-drone"
                      className="text-xs font-medium cursor-pointer select-none text-foreground flex items-center gap-1.5"
                    >
                      {t("admin.maintenance.ui.select.allFiltered", { count: filteredDroneReports.length })}
                      {selectedDroneIds.length > 0 && (
                        <Badge variant="outline" className="text-[11px] font-mono bg-rose-50 text-rose-700 border-rose-300">
                          {t("admin.maintenance.ui.select.selectedCount", { count: selectedDroneIds.length })}
                        </Badge>
                      )}
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedDroneIds.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedDroneIds([])}
                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {t("common.batchDelete.clear")}
                      </Button>
                    )}
                    {selectedDroneIds.length > 0 && (
                      <Button
                        variant="destructive"
                        size="sm"
                        className="h-7 px-3 text-xs font-semibold gap-1.5 bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
                        onClick={() =>
                          setBatchDeleteConfirm({
                            open: true,
                            category: "DRONE",
                            count: selectedDroneIds.length,
                            ids: selectedDroneIds,
                            all: false,
                          })
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t("admin.maintenance.ui.select.deleteSelected", { count: selectedDroneIds.length })}
                      </Button>
                    )}
                    {droneReportList.length > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900/60 dark:text-rose-400 gap-1.5"
                        onClick={() =>
                          setBatchDeleteConfirm({
                            open: true,
                            category: "DRONE",
                            count: droneReportList.length,
                            all: true,
                          })
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t("admin.maintenance.ui.select.deleteAll", { count: droneReportList.length })}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent data-tour="maintenance-drone-list">
              {(() => {
                const openCount = filteredDroneReports.filter((report) => report.status === "OPEN").length;
                return openCount > 0 ? (
                  <div className="mb-3 p-3 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-900 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
                      </span>
                      <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                        <Trans
                          i18nKey="admin.maintenance.reports.newBannerDrone"
                          values={{ count: openCount }}
                          components={{ b: <span className="font-bold" /> }}
                        />
                      </p>
                    </div>
                    {droneReportFilter !== "OPEN" && (
                      <Button size="sm" variant="outline" onClick={() => setDroneReportFilter("OPEN")} className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-300">
                        {t("admin.maintenance.reports.onlyNew")}
                      </Button>
                    )}
                  </div>
                ) : null;
              })()}
              {filteredDroneReports.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">{t("admin.maintenance.reports.noMatchDrone")}</p>
                  <p className="text-xs text-muted-foreground">{t("admin.maintenance.reports.noMatchHint")}</p>
                  {hasDroneReportFilters && (
                    <Button variant="outline" size="sm" onClick={resetDroneReportFilters} className="h-8 text-xs gap-1 mt-2">
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t("admin.maintenance.filters.resetAllFilters")}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {pagedDroneReports.map((report, index) => {
                    const assignedTech = report.assignedToUserId ? techniciansMap[report.assignedToUserId] : undefined;
                    const droneCode = (report as LockerReportResponse & { droneCode?: string }).droneCode;
                    const isNew = report.status === "OPEN";
                    const isRecent = Boolean(report.createdAt && (Date.now() - timestampOf(report.createdAt)) < 3600000);
                    const isDropIncident = Boolean(
                      report.isDroneDrop ||
                      report.reportCode?.startsWith("DRN-DROP")
                    );
                    const displayCode = report.reportCode || `RPT-${report.id}`;
                    const isSelected = selectedDroneIds.includes(report.id);
                    const isFocused = report.id === focusedReportId;
                    const description = cleanDescription(report.description) || report.description;
                    return (
                      <div
                        key={report.id}
                        id={`report-${report.id}`}
                        data-tour={index === 0 ? "maintenance-drone-first-info" : undefined}
                        className={`flex flex-col gap-3 rounded-2xl border px-4 py-4 sm:px-5 shadow-xs transition-all scroll-mt-24 ${
                          isFocused ? "ring-2 ring-primary ring-offset-2 ring-offset-background " : ""
                        }${
                          isSelected
                            ? "bg-rose-50/60 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900/60 ring-1 ring-rose-300 dark:ring-rose-900/60"
                            : isDropIncident
                              ? "bg-red-50/70 dark:bg-red-950/30 border-red-300 dark:border-red-900/60 shadow-sm"
                              : isNew
                                ? "bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-900/50"
                                : "bg-card border-slate-200 dark:border-border hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                      >
                        {/* Hàng 1: chọn phiếu · mã + tiêu đề · các nút */}
                        <div className="flex items-start gap-x-3 gap-y-2 flex-wrap">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => handleToggleDroneReport(report.id)}
                            className="mt-1 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600 shrink-0"
                            aria-label={t("admin.maintenance.ui.select.selectReport", { code: displayCode })}
                          />
                          <h3 className="flex-1 min-w-[14rem] font-semibold text-[15px] leading-6 text-foreground">
                            {isDropIncident ? (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/admin/drone-incidents?order=${encodeURIComponent(String(report.orderCode ?? report.orderId ?? ""))}`,
                                  )
                                }
                                className="font-mono font-bold text-xs px-2.5 py-0.5 rounded-md bg-red-100 text-red-700 border border-red-300 shadow-xs tracking-wide hover:bg-red-200 cursor-pointer inline-flex items-center gap-1 align-middle"
                                title={t("admin.maintenance.ui.drop.linkTitle")}
                              >
                                {report.incidentCode
                                  ? `${report.incidentCode} (${displayCode})`
                                  : displayCode}
                                <ExternalLink className="w-3 h-3 opacity-70" />
                              </button>
                            ) : (
                              displayCode
                            )}
                            {" · "}{report.title}
                          </h3>
                          <div className="flex flex-wrap gap-2 items-center">
                            {isDropIncident && (
                              <Button
                                size="sm"
                                className="h-8 text-xs gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold shadow-xs"
                                data-tour={index === 0 ? "maintenance-drone-first-dispatch" : undefined}
                                onClick={() => navigate(`/admin/drone-incidents?order=${encodeURIComponent(String(report.orderCode ?? report.orderId ?? ""))}`)}
                              >
                                <Radio className="w-3.5 h-3.5 animate-pulse" />
                                {t("admin.maintenance.ui.drop.dispatchRadius")}
                              </Button>
                            )}
                            <RepairLogDialog data-tour={index === 0 ? "maintenance-drone-first-log" : undefined} reportId={report.id} title={`${displayCode} · ${report.title}`} technicianName={assignedTech?.fullName} report={report} />
                            {(report.status === "OPEN" || report.status === "IN_PROGRESS") && (
                              <Button size="sm" variant={report.status === "OPEN" ? "default" : "outline"} className="h-8 text-xs gap-1.5" onClick={() => setAssigningReport(report)} data-tour={index === 0 ? "maintenance-drone-first-assign" : undefined}>
                                <UserCheck className="w-3.5 h-3.5" /> {report.status === "OPEN" ? t("admin.maintenance.reports.assignDroneTech") : t("admin.maintenance.reports.changeTech")}
                              </Button>
                            )}
                            {(report.status === "OPEN" || report.status === "IN_PROGRESS") && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                onClick={() => setResolvingReport(report)}
                                data-tour={index === 0 ? "maintenance-drone-first-complete" : undefined}
                                disabled={pending === report.id}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> {t("admin.maintenance.reports.complete")}
                              </Button>
                            )}
                            {report.status === "RESOLVED" && <span className="inline-flex items-center gap-1 h-8 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 rounded-md border border-emerald-200"><CheckCircle2 className="w-3.5 h-3.5" /> {t("admin.maintenance.reports.techDone")}</span>}

                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 w-8 p-0 text-xs border-rose-200 dark:border-rose-900/60 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              title={t("admin.maintenance.ui.deleteThisReport")}
                              onClick={() => setReportToDelete(report)}
                              data-tour={index === 0 ? "maintenance-drone-first-delete" : undefined}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        {/* Thân thẻ, thụt vào thẳng hàng với tiêu đề */}
                        <div className="ml-7 flex flex-col gap-2.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isDropIncident && (
                              <Badge className="h-6 bg-red-600 text-white border-red-700 font-bold text-xs shadow-xs animate-pulse flex items-center gap-1.5">
                                <Radio className="w-3 h-3 animate-ping" />
                                {t("admin.maintenance.ui.drop.emergencyBadge")}
                              </Badge>
                            )}
                            {isNew && !isDropIncident ? (
                              <Badge
                                variant="outline"
                                className="h-6 bg-amber-500 text-white border-amber-600 font-bold text-xs shadow-xs flex items-center gap-1.5 px-2.5 py-0.5 animate-pulse"
                              >
                                <span className="relative flex h-2 w-2">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                                  <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                                </span>
                                {t("admin.maintenance.status.openAwaitingDroneTech")}
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className={`h-6 text-xs ${
                                  isDropIncident
                                    ? "bg-red-100 text-red-800 border-red-300 font-semibold"
                                    : REPORT_BADGE[report.status] ?? ""
                                }`}
                              >
                                {report.status === "OPEN"
                                  ? t("admin.maintenance.ui.drop.openStatus")
                                  : report.status === "IN_PROGRESS"
                                    ? t("admin.maintenance.status.inProgress")
                                    : report.status === "RESOLVED"
                                      ? t("admin.maintenance.status.resolved")
                                      : report.status === "REJECTED"
                                        ? t("admin.maintenance.status.rejected")
                                        : report.status}
                              </Badge>
                            )}
                            {isRecent && !isNew && (
                              <Badge variant="outline" className="h-6 bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold text-[11px] shadow-xs flex items-center gap-1 px-2 py-0.5">
                                <Sparkles className="w-3 h-3 text-emerald-600" />
                                {t("admin.maintenance.status.justCreated")}
                              </Badge>
                            )}
                            {report.scheduleId != null && (
                              <Link
                                to={`/admin/drone-maintenance?tab=schedules&scheduleId=${report.scheduleId}`}
                                title={t("admin.maintenance.reports.fromScheduleHint", { id: report.scheduleId })}
                                className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full border border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 hover:border-sky-400 font-semibold text-xs transition-colors"
                              >
                                <span>{t("admin.maintenance.reports.fromScheduleCode", { id: report.scheduleId })}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </Link>
                            )}
                            {report.overdue && <Badge variant="outline" className="h-6 bg-rose-100 text-rose-800 border-rose-300 font-semibold text-xs">{t("admin.maintenance.status.overdueSla")}</Badge>}
                            <SlaCountdownBadge className="h-6" slaDueAt={report.slaDueAt} createdAt={report.createdAt} slaHours={report.slaHours ?? 4} status={report.status} />
                            {report.assignedToUserId ? (
                              <button type="button" onClick={() => navigate(`/admin/technicians/${report.assignedToUserId}`)} className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 border border-indigo-300 hover:bg-indigo-200">
                                <UserCheck className="w-3 h-3" /> {t("admin.maintenance.technicianLabel", { name: assignedTech?.fullName ?? userNames[report.assignedToUserId] ?? t("admin.maintenance.deletedAccount", { id: report.assignedToUserId }) })}
                              </button>
                            ) : report.status === "OPEN" ? (
                              <Badge variant="outline" className="h-6 bg-amber-100 text-amber-800 border-amber-300 text-xs font-semibold">
                                {routingLabel(report)}
                              </Badge>
                            ) : null}
                          </div>

                          <div className="space-y-1">
                            {description && <p className="text-[13px] leading-5 text-foreground">{description}</p>}
                            <p className="text-xs leading-5 text-muted-foreground">
                              <span className="font-semibold text-foreground">{droneCode ? `Drone ${droneCode}` : report.lockerName ?? t("admin.maintenance.reports.flyingDevice")}</span>
                              {report.dropLatitude != null && (
                                <>
                                  {" · "}{t("admin.maintenance.ui.drop.coordinates")} <span className="font-mono text-red-700 font-semibold">{report.dropLatitude.toFixed(6)}, {report.dropLongitude?.toFixed(6)}</span>
                                </>
                              )}
                              {report.orderCode && (
                                <>
                                  {" · "}{t("admin.maintenance.ui.drop.orderCode")}{" "}
                                  <Link
                                    to={`/admin/orders/${report.orderId ?? report.orderCode}`}
                                    className="font-mono text-primary font-semibold hover:underline inline-flex items-center gap-0.5"
                                    title={t("admin.maintenance.ui.drop.viewOrder")}
                                  >
                                    {report.orderCode}
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </Link>
                                </>
                              )}
                              {report.incidentCode && (
                                <>
                                  {" · "}{t("admin.maintenance.ui.drop.incidentCode")}{" "}
                                  <Link
                                    to={`/admin/drone-incidents?order=${report.orderCode ?? report.orderId ?? ""}`}
                                    className="font-mono text-red-600 font-semibold hover:underline inline-flex items-center gap-0.5"
                                    title={t("admin.maintenance.ui.drop.viewIncident")}
                                  >
                                    {report.incidentCode}
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </Link>
                                </>
                              )}
                              {" · "}{t("common.createdAtTime")}: <span className="text-foreground font-mono">{formatDateTime(report.createdAt)}</span>{" "}
                              <span className="text-[11px] font-medium">({getRelativeAge(t, report.createdAt)})</span>
                            </p>
                          </div>

                          {(report.reporterName || report.reporterPhone) && (
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1.5 min-w-0">
                                <Phone className="h-3.5 w-3.5 shrink-0" />
                                {[report.reporterName, report.reporterPhone].filter(Boolean).join(" · ")}
                              </span>
                            </div>
                          )}

                          <ReportPhotoGroups
                            report={report}
                            variant="panel"
                            highlight={isSelected ? undefined : isDropIncident ? "red" : isNew ? "amber" : undefined}
                            userNames={userNames}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {filteredDroneReports.length > 0 && (
                <StandalonePagination
                  className="pt-4"
                  pageIndex={dronePageIndex}
                  pageSize={dronePageSize}
                  pageCount={dronePageCount}
                  totalRows={filteredDroneReports.length}
                  onPageChange={setDronePage}
                  onPageSizeChange={(size) => {
                    setDronePageSize(size);
                    setDronePage(0);
                  }}
                />
              )}
            </CardContent>
          </Card>

          {/* Danh sách Drone & Thao Tác Kỹ Thuật */}
          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <DroneIcon className="w-4 h-4 text-blue-600" />
                    {t("admin.maintenance.fleet.title", { count: droneList.length })}
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    {t("admin.maintenance.fleet.description")}
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="text-xs font-mono font-medium bg-muted">
                  {t("admin.maintenance.fleet.showing", { shown: filteredDrones.length, total: droneList.length })}
                </Badge>
              </div>
              <div className="mt-4 pt-3 border-t border-border/40 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5" data-tour="maintenance-fleet-filters">
                  <div className="relative md:col-span-8">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder={t("admin.maintenance.fleet.search")}
                      value={droneFleetSearch}
                      onChange={(e) => setDroneFleetSearch(e.target.value)}
                      className="pl-8 pr-7 h-8 text-xs bg-background"
                    />
                    {droneFleetSearch && (
                      <button type="button" onClick={() => setDroneFleetSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="md:col-span-4">
                    <Select value={droneBatteryFilter} onValueChange={(value: "ALL" | "LOW" | "MEDIUM" | "READY") => setDroneBatteryFilter(value)}>
                      <SelectTrigger className="w-full h-8 text-xs bg-background"><SelectValue placeholder={t("admin.maintenance.fleet.batteryLevel")} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{t("admin.maintenance.fleet.allBattery")}</SelectItem>
                        <SelectItem value="LOW">{t("admin.maintenance.fleet.lowBattery")}</SelectItem>
                        <SelectItem value="MEDIUM">{t("admin.maintenance.fleet.mediumBattery")}</SelectItem>
                        <SelectItem value="READY">{t("admin.maintenance.fleet.readyBattery")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5" data-tour="maintenance-fleet-status">
                  {[
                    { id: "ALL", label: t("admin.maintenance.filters.statusAll", { count: droneList.length }) },
                    { id: "ATTENTION", label: t("admin.maintenance.fleet.attention", { count: droneList.filter(needsAttention).length }) },
                    { id: "IDLE", label: `${droneStatusLabel(t, "IDLE")} (${droneList.filter((d) => d.status === "IDLE").length})` },
                    { id: "RESERVED", label: `${droneStatusLabel(t, "RESERVED")} (${droneList.filter((d) => d.status === "RESERVED").length})` },
                    { id: "IN_FLIGHT", label: `${droneStatusLabel(t, "IN_FLIGHT")} (${droneList.filter((d) => d.status === "IN_FLIGHT").length})` },
                    { id: "RETURNING", label: `${droneStatusLabel(t, "RETURNING")} (${droneList.filter((d) => d.status === "RETURNING").length})` },
                    { id: "CHARGING", label: `${droneStatusLabel(t, "CHARGING")} (${droneList.filter((d) => d.status === "CHARGING").length})` },
                    { id: "MAINTENANCE", label: `${droneStatusLabel(t, "MAINTENANCE")} (${droneList.filter((d) => d.status === "MAINTENANCE").length})` },
                    { id: "FAULT", label: t("admin.maintenance.fleet.faultCount", { count: droneList.filter((d) => d.status === "FAULT").length }) },
                  ].map((f) => (
                    <Button
                      key={f.id}
                      variant="outline"
                      size="sm"
                      onClick={() => setDroneFilter(f.id)}
                      className={`h-7 px-2.5 text-xs font-medium ${
                        droneFilter === f.id ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"
                      }`}
                    >
                      {f.label}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredDrones.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <DroneIcon className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm font-medium">{t("admin.maintenance.fleet.noMatch")}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredDrones.map((d, index) => {
                    const battery = d.batteryPercent ?? 0;
                    const isUnderMaintenance = d.status === "MAINTENANCE";
                    const isFaulty = d.status === "FAULT";

                    return (
                      <Card
                        key={d.id}
                        data-tour={index === 0 ? "maintenance-fleet-first" : undefined}
                        className={`border transition-all ${
                          isFaulty
                            ? "border-rose-300 bg-rose-50/20 shadow-xs"
                            : isUnderMaintenance
                              ? "border-purple-300 bg-purple-50/20 shadow-xs"
                              : "border-border/80 hover:border-border hover:shadow-xs"
                        }`}
                      >
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 font-bold text-xs">
                                <DroneIcon className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="font-bold text-sm text-foreground">{d.code}</span>
                                <p className="text-[11px] text-muted-foreground">
                                  {d.lockerName ?? (d.lockerId ? t("admin.maintenance.fleet.landingPad", { id: d.lockerId }) : t("admin.maintenance.fleet.noStation"))}
                                </p>
                              </div>
                            </div>
                            <Badge
                              variant="outline"
                              className={`text-xs ${DRONE_STATUS_BADGE[d.status] ?? "bg-slate-50 text-slate-700"}`}
                            >
                              {droneStatusLabel(t, d.status)}
                            </Badge>
                          </div>

                          {/* Battery Bar */}
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                <BatteryCharging className="w-3.5 h-3.5 text-foreground" /> {t("admin.maintenance.fleet.batteryLabel")}
                              </span>
                              <span className="font-semibold text-foreground font-mono">{battery}%</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted/80">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${batteryColor(battery)}`}
                                style={{ width: `${Math.max(4, Math.min(100, battery))}%` }}
                              />
                            </div>
                          </div>

                          {/* Fault reason alert if any */}
                          {d.faultReason && (
                            <div className="p-2 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                              <span>{d.faultReason}</span>
                            </div>
                          )}

                          <div className="pt-2 border-t border-border/60">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 w-full text-xs gap-1"
                              onClick={() => setViewingDrone(d)}
                              data-tour={index === 0 ? "maintenance-fleet-first-detail" : undefined}
                            >
                              <History className="w-3 h-3" /> {t("dropdown.viewDetail")}
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: LỊCH BẢO TRÌ ĐỊNH KỲ */}
        <TabsContent value="schedules" className="space-y-6">
          <MaintenanceSchedules lockedKind={scope} />
        </TabsContent>
      </Tabs>

      {/* Chi tiết phiếu mở từ liên kết (?reportId=) — không phụ thuộc trang đang xem của danh sách */}
      {openReport && (
        <RepairLogDialog
          key={openReport.id}
          reportId={openReport.id}
          title={`${openReport.reportCode || `RPT-${openReport.id}`} · ${openReport.title}`}
          technicianName={
            openReport.assignedToUserId
              ? techniciansMap[openReport.assignedToUserId]?.fullName ?? userNames[openReport.assignedToUserId]
              : undefined
          }
          lockerTechnicianName={
            openReport.lockerId != null && lockerTechMap[openReport.lockerId]
              ? (lockerTechMap[openReport.lockerId].name ??
                  techniciansMap[lockerTechMap[openReport.lockerId].id]?.fullName ??
                  userNames[lockerTechMap[openReport.lockerId].id] ??
                  t("admin.maintenance.techFallback", { id: lockerTechMap[openReport.lockerId].id }))
              : undefined
          }
          report={openReport}
          hideTrigger
          open
          onOpenChange={(open) => !open && closeFocusedReport()}
          onNavigateAway={() => setOpenReportId(null)}
        />
      )}

      {/* Assign Report Dialog */}
      <AssignReportDialog
        report={assigningReport}
        technicians={technicians}
        open={!!assigningReport}
        onOpenChange={(open) => !open && setAssigningReport(null)}
        onSuccess={() => {
          reports.refetch();
          allReportsQuery.refetch();
        }}
      />

      {/* Hoàn tất phiếu: tuỳ chọn ghi chú + ảnh nghiệm thu (stage RESOLUTION) */}
      <ResolveReportDialog
        open={!!resolvingReport}
        onOpenChange={(open) => !open && setResolvingReport(null)}
        title={resolvingReport ? t("admin.maintenance.resolveDialog.title", { id: resolvingReport.id }) : ""}
        description={
          resolvingReport
            ? t("admin.maintenance.resolveDialog.description", { title: resolvingReport.title })
            : undefined
        }
        onSubmit={async ({ note, attachments }) => {
          if (!resolvingReport) return;
          const id = resolvingReport.id;
          setPending(id);
          try {
            // Lỗi được ResolveReportDialog hiển thị và giữ hộp thoại mở
            await resolveAdmin({ reportId: id, note, attachments }).unwrap();
            toast.success(t("admin.maintenance.resolveDialog.success", { id }), {
              description: attachments?.length
                ? t("admin.maintenance.resolveDialog.successWithPhotos", { count: attachments.length })
                : t("admin.maintenance.resolveDialog.successNoPhotos"),
            });
            faults.refetch();
          } finally {
            setPending(null);
          }
        }}
      />

      {creatingDroneReport && (
        <CreateDroneIncidentDialog
          drones={availableDrones}
          onClose={() => setCreatingDroneReport(false)}
          onSubmit={async ({ drone, title, description, attachments }) => {
            try {
              await createDroneIncidentReport({
                id: drone.id,
                title: title.trim(),
                description: description.trim(),
                attachments,
              }).unwrap();
              await Promise.all([dronesQuery.refetch(), reports.refetch(), allReportsQuery.refetch()]);
              setDroneReportFilter("OPEN");
              setDroneSearchQuery("");
              setDroneTechFilter("ALL");
              setDroneUnitFilter("ALL");
              setDroneDateFilter("ALL");
              setDroneReportSort("NEWEST_FIRST");
              toast.success(t("admin.maintenance.createDrone.success", { code: drone.code }), {
                description: t("admin.maintenance.createDrone.successDesc"),
              });
              setCreatingDroneReport(false);
            } catch (err: any) {
              throw err;
            }
          }}
        />
      )}

      {viewingDrone && <DroneDetailsDialog drone={viewingDrone} onClose={() => setViewingDrone(null)} />}

      {/* Hộp thoại xác nhận xóa 1 phiếu sự cố */}
      {/* Xoá mềm 1 phiếu: bắt buộc lý do, ảnh và nhật ký vẫn được giữ (ADR-0009) */}
      <DeleteReasonDialog
        open={!!reportToDelete}
        onOpenChange={(open) => !open && setReportToDelete(null)}
        title={t("admin.maintenance.ui.deleteDialog.title", { code: reportToDelete?.reportCode || `RPT-${reportToDelete?.id}` })}
        description={
          <Trans
            i18nKey="admin.maintenance.ui.deleteDialog.confirm"
            values={{
              code: reportToDelete?.reportCode || `RPT-${reportToDelete?.id}`,
              title: reportToDelete?.title,
            }}
            components={{ b: <span className="font-semibold text-foreground" /> }}
          />
        }
        note={t("admin.maintenance.ui.deleteDialog.warning")}
        actionLabel={t("admin.maintenance.ui.deleteDialog.action")}
        loading={isDeletingSingle}
        onConfirm={(reason) => void handleDeleteSingleReport(reason)}
      />

      {/* Xoá mềm hàng loạt / toàn bộ phiếu sự cố của một nhóm, cùng một lý do */}
      <DeleteReasonDialog
        open={batchDeleteConfirm.open}
        onOpenChange={(open) =>
          !open && setBatchDeleteConfirm({ open: false, category: "KIOSK", count: 0 })
        }
        title={
          batchDeleteConfirm.all
            ? t("admin.maintenance.ui.batchDialog.titleAll", {
                category: batchDeleteConfirm.category === "KIOSK" ? "Kiosk" : "Drone",
              })
            : t("admin.maintenance.ui.batchDialog.titleSome", { count: batchDeleteConfirm.count })
        }
        description={
          batchDeleteConfirm.all ? (
            <Trans
              i18nKey="admin.maintenance.ui.batchDialog.confirmAll"
              values={{
                count: batchDeleteConfirm.count,
                category: batchDeleteConfirm.category === "KIOSK" ? "Kiosk" : "Drone",
              }}
              components={{
                danger: <span className="font-bold text-rose-600" />,
                b: <span className="font-semibold text-foreground" />,
              }}
            />
          ) : (
            <Trans
              i18nKey="admin.maintenance.ui.batchDialog.confirmSome"
              values={{ count: batchDeleteConfirm.count }}
              components={{ danger: <span className="font-bold text-rose-600" /> }}
            />
          )
        }
        note={t("admin.maintenance.ui.batchDialog.warning")}
        actionLabel={
          batchDeleteConfirm.all
            ? t("admin.maintenance.ui.batchDialog.deleteAll")
            : t("admin.maintenance.ui.batchDialog.deleteCount", { count: batchDeleteConfirm.count })
        }
        loading={isDeletingBatch}
        onConfirm={(reason) => void handleExecuteBatchDelete(reason)}
      />
    </div>
  );
}

function CreateDroneIncidentDialog({
  drones,
  onClose,
  onSubmit,
}: {
  drones: DroneResponse[];
  onClose: () => void;
  onSubmit: (data: { drone: DroneResponse; title: string; description: string; attachments?: ReportAttachmentRequest[] }) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [droneId, setDroneId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const { upload, items, isUploading } = useImageUpload("REPORT_EVIDENCE");
  const busy = submitting || isUploading;

  const submit = async () => {
    const drone = drones.find((item) => String(item.id) === droneId);
    if (!drone) {
      toast.error(t("admin.maintenance.createDrone.selectDroneError"));
      return;
    }
    if (!title.trim() || !description.trim()) {
      toast.error(t("admin.maintenance.createDrone.titleDescRequired"));
      return;
    }

    setSubmitting(true);
    try {
      const attachments = files.length > 0 ? await upload(files) : undefined;
      await onSubmit({ drone, title, description, attachments });
    } catch (error) {
      if (!isHandledUploadError(error)) {
        toast.error(t("admin.maintenance.createDrone.createFailed"), {
          description: getMediaErrorMessage(error, t("admin.maintenance.createDrone.saveFailed")),
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600" />
            {t("admin.maintenance.reports.createDrone")}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-xs text-muted-foreground">
            {t("admin.maintenance.createDrone.intro")}
          </p>
          <div data-tour="create-drone-report-drone">
            <Label className="mb-1.5 block text-xs font-medium">{t("admin.maintenance.createDrone.droneLabel")}</Label>
            <Select value={droneId} onValueChange={setDroneId}>
              <SelectTrigger><SelectValue placeholder={t("admin.maintenance.createDrone.dronePlaceholder")} /></SelectTrigger>
              <SelectContent>
                {drones.map((drone) => (
                  <SelectItem key={drone.id} value={String(drone.id)}>
                    {drone.code}{drone.lockerName ? ` · ${drone.lockerName}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div data-tour="create-drone-report-title">
            <Label className="mb-1.5 block text-xs font-medium">{t("admin.maintenance.createDrone.titleLabel")}</Label>
            <Input placeholder={t("admin.maintenance.createDrone.titlePlaceholder")} value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div data-tour="create-drone-report-desc">
            <Label className="mb-1.5 block text-xs font-medium">{t("admin.maintenance.createDrone.descLabel")}</Label>
            <textarea
              className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              placeholder={t("admin.maintenance.createDrone.descPlaceholder")}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="space-y-1.5" data-tour="create-drone-report-photos">
            <Label className="text-xs font-medium">{t("admin.maintenance.createDrone.photosLabel")}</Label>
            <PhotoPicker
              value={files}
              onChange={setFiles}
              maxFiles={10}
              disabled={busy}
              uploadItems={items}
              hint={t("admin.maintenance.createDrone.photosHint")}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>{t("button.cancel")}</Button>
          <Button onClick={submit} disabled={busy || drones.length === 0} className="bg-rose-600 hover:bg-rose-700 text-white" data-tour="create-drone-report-submit">
            {busy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
            {isUploading
              ? t("admin.maintenance.uploadingPhotos")
              : submitting
                ? t("admin.maintenance.createDrone.creating")
                : t("admin.maintenance.createDrone.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Chi tiết sức khỏe Drone chỉ đọc; mọi cập nhật được thực hiện ở quy trình kỹ thuật riêng.
function DroneDetailsDialog({ drone, onClose }: { drone: DroneResponse; onClose: () => void }) {
  const { t } = useTranslation();
  const historyQuery = useGetDroneMaintenanceHistoryQuery(drone.id);
  const history = historyQuery.data?.data;
  const battery = drone.batteryPercent ?? 0;
  const details: [string, React.ReactNode][] = [
    [t("admin.maintenance.droneDetail.station"), drone.lockerName ?? (drone.lockerId ? `Kiosk #${drone.lockerId}` : t("admin.maintenance.fleet.noStation"))],
    [
      t("admin.maintenance.droneDetail.assignedTech"),
      drone.assignedTechnicianId ? (
        <Link
          to={`/admin/technicians/${drone.assignedTechnicianId}`}
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline hover:text-primary/80 transition-colors"
        >
          <UserCheck className="h-3.5 w-3.5" />
          <span>
            {drone.assignedTechnicianName ??
              t("admin.lockers.table.technicianId", {
                id: drone.assignedTechnicianId,
              })}
          </span>
        </Link>
      ) : (
        drone.assignedTechnicianName ?? t("common.unassigned")
      ),
    ],
    [t("admin.maintenance.droneDetail.lastCharged"), drone.lastChargedAt ? formatDateTime(drone.lastChargedAt) : t("common.noDataYet")],
    [t("admin.maintenance.droneDetail.addedToFleet"), drone.createdAt ? formatDateTime(drone.createdAt) : t("common.noDataYet")],
    [t("admin.maintenance.droneDetail.lastUpdated"), drone.updatedAt ? formatDateTime(drone.updatedAt) : t("common.noDataYet")],
  ];

  return (
    <Dialog open={true} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DroneIcon className="w-5 h-5 text-blue-600" />
            {t("admin.maintenance.droneDetail.title", { code: drone.code })}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <section className="rounded-lg border bg-muted/20 p-4 space-y-4" data-tour="drone-health-ops">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{t("admin.maintenance.droneDetail.opsInfo")}</p>
                <p className="text-xs text-muted-foreground">{t("admin.maintenance.droneDetail.opsInfoDesc")}</p>
              </div>
              <Badge variant="outline" className={DRONE_STATUS_BADGE[drone.status] ?? "bg-slate-50 text-slate-700"}>
                {droneStatusLabel(t, drone.status)}
              </Badge>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground"><BatteryCharging className="w-3.5 h-3.5" /> {t("admin.maintenance.droneDetail.batteryRecorded")}</span>
                <span className="font-mono font-semibold">{battery}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${batteryColor(battery)}`} style={{ width: `${Math.max(4, Math.min(100, battery))}%` }} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {details.map(([label, value]) => (
                <div key={label}>
                  <p className="text-[11px] text-muted-foreground">{label}</p>
                  <p className="text-sm font-medium break-words">{value}</p>
                </div>
              ))}
            </div>
            {drone.faultReason && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                <span className="font-semibold">{t("admin.maintenance.droneDetail.faultRecorded")}</span>{drone.faultReason}
              </div>
            )}
          </section>

          <section className="space-y-2" data-tour="drone-health-maintenance">
            <div className="flex items-center gap-2"><Wrench className="w-4 h-4 text-blue-600" /><h3 className="text-sm font-semibold">{t("admin.maintenance.droneDetail.maintenanceHistory")}</h3></div>
            {historyQuery.isLoading ? (
              <AppLoading size={64} message={t("admin.maintenance.droneDetail.loadingHistory")} className="py-4" />
            ) : !history?.completedMaintenance.length ? (
              <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{t("admin.maintenance.droneDetail.noMaintenance")}</p>
            ) : (
              <div className="space-y-2">
                {history.completedMaintenance.map((log) => (
                  <div key={log.id} className="rounded-md border p-3 text-xs">
                    <div className="flex items-start justify-between gap-3"><span className="font-semibold">{log.status === "PASSED" ? t("admin.maintenance.droneDetail.inspectionPassed") : log.status}</span><span className="shrink-0 text-muted-foreground">{formatDateTime(log.createdAt)}</span></div>
                    <p className="mt-1 text-muted-foreground">{t("admin.maintenance.technicianLabel", { name: log.technicianName ?? t("admin.maintenance.droneDetail.unknown") })}</p>
                    {log.note && <p className="mt-1.5 whitespace-pre-wrap">{log.note}</p>}
                    {!!log.photoUrls?.length && <p className="mt-1 text-muted-foreground">{t("admin.maintenance.droneDetail.photosCount", { count: log.photoUrls.length })}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2" data-tour="drone-health-resolved">
            <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /><h3 className="text-sm font-semibold">{t("admin.maintenance.droneDetail.resolvedIncidents")}</h3></div>
            {historyQuery.isLoading ? null : !history?.resolvedIncidents.length ? (
              <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">{t("admin.maintenance.droneDetail.noResolved")}</p>
            ) : (
              <div className="space-y-2">
                {history.resolvedIncidents.map((report) => (
                  <div key={report.id} className="rounded-md border p-3 text-xs">
                    <div className="flex items-start justify-between gap-3"><span className="font-semibold">#{report.id} · {report.title}</span><span className="shrink-0 text-muted-foreground">{report.resolvedAt ? formatDateTime(report.resolvedAt) : t("admin.maintenance.status.resolved")}</span></div>
                    {report.description && <p className="mt-1.5 text-muted-foreground whitespace-pre-wrap">{cleanDescription(report.description)}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("button.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
