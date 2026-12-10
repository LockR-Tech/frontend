import { useRef, useState, useMemo, useEffect } from "react";
import { useMapPointDialog } from "~/components/shared/map/MapPointView";
import { getLockerStatusLabel } from "~/lib/lockerLayoutHelper";
import { getDroneStatusLabel } from "~/lib/drone-status";
import { useParams, useSearchParams, useNavigate, Link } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  Shield,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Star,
  Ban,
  Unlock,
  Boxes,
  MapPin,
  FileText,
  History,
  AlertOctagon,
  Copy,
  Calendar,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Layers,
  Send,
  Wrench,
  Loader2,
  RefreshCw,
  Plus,
  Drone as DroneIcon,
  Pencil,
  CalendarClock,
  BatteryCharging,
  Search,
  X,
} from "lucide-react";
import { clickableCardProps } from "~/lib/clickable-card";
import { scrollToList } from "~/lib/scroll-to-list";
import { Input } from "~/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "~/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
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
import { toast } from "sonner";
import { ConfirmActionDialog } from "~/pages/Admin/knowledge/ConfirmActionDialog";
import {
  useGetTechnicianPerformanceQuery,
  useGetAllAdminReportsQuery,
  useUnassignReportMutation,
  useAssignReportToTechnicianMutation,
  useGetMaintenanceSchedulesQuery,
  useGetAllInspectionLogsQuery,
  useSendUserNotificationMutation,
  useGetTechnicianPresencesQuery,
  useGetStaffLockersQuery,
  type LockerReportResponse,
  type TechnicianPresenceResponse,
} from "~/stores/apis/admin/lockerOps";
import { useGetDronesQuery } from "~/stores/apis/admin/drones";
import {
  useGetUserByIdQuery,
  useGetAllUsersQuery,
  useUpdateUserStatusMutation,
  useUpdateUserMutation,
} from "~/stores/apis/admin/users";
import type { UpdateUserRequest } from "~/types";
import { RepairLogDialog } from "./RepairLogDialog";
import { ExtendSlaDialog } from "./ExtendSlaDialog";
import { SlaCountdownBadge } from "./SlaCountdownBadge";
import {
  isDroneReport,
  cleanDescription,
} from "./maintenancePhotos";
import {
  formatDateTime,
  formatDate as formatDateOnly,
  parseBackendDateTime,
  vnCalendarDaysUntil,
} from "~/lib/datetime";
import { useWebSocket } from "~/hooks/useWebSocket";
import { ReportPhotoGroups } from "./ReportPhotoGroups";
import { InspectionChecklistResults } from "./InspectionChecklistResults";
import { ActionLogPanel } from "../audit-logs/components/ActionLogPanel";

export interface TechnicianSummary {
  id: number;
  fullName: string;
  email: string;
  phoneNumber?: string;
  status: string;
  imageUrl?: string;
  enabled: boolean;
  roles?: string[];
  specialty?: "KIOSK" | "DRONE";
  specialtyLabel?: string;
}

// Nhãn lưu dưới dạng khoá i18n; dịch lúc render bằng t()
const SLA_CONFIG = {
  NORMAL: {
    tier: 0,
    titleKey: "admin.maintenance.sla.normal.title",
    badgeLabelKey: "admin.maintenance.sla.normal.badge",
    badgeClass:
      "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700",
    icon: CheckCircle2,
    descKey: "admin.maintenance.sla.normal.desc",
    consequenceKey: "admin.maintenance.sla.normal.consequence",
  },
  WARNING: {
    tier: 1,
    titleKey: "admin.maintenance.sla.warning.title",
    badgeLabelKey: "admin.maintenance.sla.warning.badge",
    badgeClass:
      "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700",
    icon: AlertTriangle,
    descKey: "admin.maintenance.sla.warning.desc",
    consequenceKey: "admin.maintenance.sla.warning.consequence",
  },
  RESTRICTED: {
    tier: 2,
    titleKey: "admin.maintenance.sla.restricted.title",
    badgeLabelKey: "admin.maintenance.sla.restricted.badge",
    badgeClass:
      "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700",
    icon: AlertOctagon,
    descKey: "admin.maintenance.sla.restricted.desc",
    consequenceKey: "admin.maintenance.sla.restricted.consequence",
  },
  SUSPENDED: {
    tier: 3,
    titleKey: "admin.maintenance.sla.suspended.title",
    badgeLabelKey: "admin.maintenance.sla.suspended.badge",
    badgeClass:
      "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700",
    icon: Ban,
    descKey: "admin.maintenance.sla.suspended.desc",
    consequenceKey: "admin.maintenance.sla.suspended.consequence",
  },
};

const TICKET_FILTERS = ["ALL", "IN_PROGRESS", "RESOLVED", "OVERDUE"] as const;
type TicketFilter = (typeof TICKET_FILTERS)[number];

export default function TechnicianDetailPage() {
  const { technicianId } = useParams<{ technicianId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { openMap, dialog: mapDialog } = useMapPointDialog();
  const techId = Number(technicianId);

  const [activeTab, setActiveTab] = useState("tickets");
  // Đình chỉ chặn đăng nhập và thu hồi phiên của KTV ⇒ luôn hỏi lại; mở khoá thì làm ngay.
  const [suspendConfirmOpen, setSuspendConfirmOpen] = useState(false);
  // `?tickets=` — vào từ con số trên thẻ KTV (danh sách Đội ngũ KTV).
  const [urlParams] = useSearchParams();
  const [ticketFilter, setTicketFilter] = useState<TicketFilter>(() => {
    const requested = urlParams.get("tickets") as TicketFilter | null;
    return requested && TICKET_FILTERS.includes(requested) ? requested : "ALL";
  });
  const ticketsRef = useRef<HTMLDivElement>(null);
  const [ticketSearch, setTicketSearch] = useState("");
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [selectedReportToAssign, setSelectedReportToAssign] = useState<
    number | null
  >(null);
  const [unassignTargetId, setUnassignTargetId] = useState<number | null>(null);
  const [extendSlaReport, setExtendSlaReport] =
    useState<LockerReportResponse | null>(null);

  // Edit Phone dialog state
  const [editPhoneOpen, setEditPhoneOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");

  // Queries
  const { data: userData, isLoading: isLoadingUser } = useGetUserByIdQuery(
    techId,
    {
      skip: !techId || isNaN(techId),
    },
  );

  const { data: allUsersData, refetch: refetchAllUsers } = useGetAllUsersQuery({
    page: 0,
    size: 1000,
  });

  const {
    data: perfData,
    isLoading: isLoadingPerf,
    refetch: refetchPerf,
  } = useGetTechnicianPerformanceQuery(techId, {
    skip: !techId || isNaN(techId),
  });

  const {
    data: reportsData,
    isLoading: isLoadingReports,
    refetch: refetchReports,
  } = useGetAllAdminReportsQuery();

  // Mutations
  const [updateStatus, { isLoading: isUpdatingStatus }] =
    useUpdateUserStatusMutation();
  const [updateUser, { isLoading: isUpdatingUser }] = useUpdateUserMutation();
  const [unassign, { isLoading: isUnassigning }] = useUnassignReportMutation();
  const [sendNotification] = useSendUserNotificationMutation();
  const [assignReport, { isLoading: isAssigning }] =
    useAssignReportToTechnicianMutation();

  // Find technician details
  const singleUser = userData?.data;
  const userFromList = useMemo(() => {
    const raw = allUsersData?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : ((raw as { content?: any[] })?.content ?? []);
    return list.find((u) => u.id === techId);
  }, [allUsersData, techId]);

  // Performance data & reports
  const perf = perfData?.data;
  const allReports: LockerReportResponse[] = reportsData?.data ?? [];

  // Phiếu được giao cho KTV này (KTV tự báo đã được server giao luôn — không suy từ người báo)
  const techRoles = singleUser?.roles ||
    userFromList?.roles || ["LOCKER_TECHNICIAN"];
  const isKioskTech =
    techRoles.includes("LOCKER_TECHNICIAN") ||
    techRoles.includes("ROLE_LOCKER_TECHNICIAN");

  const techReports = useMemo(() => {
    return allReports.filter((r) => {
      if (isKioskTech && isDroneReport(r)) return false;
      if (!isKioskTech && !isDroneReport(r)) return false;
      return r.assignedToUserId === techId;
    });
  }, [allReports, techId, isKioskTech]);

  // Preventive Maintenance Schedules & Logs
  const { data: schedulesData } = useGetMaintenanceSchedulesQuery();
  const { data: inspectionLogsData } = useGetAllInspectionLogsQuery({
    technicianId: techId,
  });

  // Assigned devices (Lockers for Kiosk tech, Drones for Drone tech)
  const { data: staffLockersData } = useGetStaffLockersQuery(undefined, {
    skip: !techId || !isKioskTech,
  });
  const { data: dronesData } = useGetDronesQuery(undefined, {
    skip: !techId || isKioskTech,
  });

  const assignedLockers = useMemo(
    () =>
      (staffLockersData?.data ?? []).filter(
        (l) => l.assignedTechnicianId === techId,
      ),
    [staffLockersData, techId],
  );

  const assignedDrones = useMemo(
    () =>
      (dronesData?.data ?? []).filter((d) => d.assignedTechnicianId === techId),
    [dronesData, techId],
  );

  // Live presence and shift status (poll every 15s as background fallback)
  const { data: presencesData, refetch: refetchPresences } =
    useGetTechnicianPresencesQuery(
      { all: true },
      {
        pollingInterval: 15000,
      },
    );

  const [realtimePresence, setRealtimePresence] =
    useState<TechnicianPresenceResponse | null>(null);

  const { subscribe } = useWebSocket({ autoConnect: true });

  useEffect(() => {
    if (!subscribe || !techId) return;

    const handlePresenceMessage = (msg: any) => {
      if (!msg) return;
      const incomingId = Number(msg.userId);
      if (incomingId !== techId) return;

      const nextOnDuty = msg.onDuty === true || msg.onDuty === "true";
      setRealtimePresence((prev) => ({
        ...(prev || {}),
        userId: techId,
        userName: msg.userName ?? prev?.userName,
        technicianType: msg.technicianType ?? prev?.technicianType,
        onDuty: nextOnDuty,
        latitude:
          msg.latitude != null
            ? Number(msg.latitude)
            : (prev?.latitude ?? null),
        longitude:
          msg.longitude != null
            ? Number(msg.longitude)
            : (prev?.longitude ?? null),
        accuracyM:
          msg.accuracyM != null
            ? Number(msg.accuracyM)
            : (prev?.accuracyM ?? null),
        headingDeg:
          msg.headingDeg != null
            ? Number(msg.headingDeg)
            : (prev?.headingDeg ?? null),
        speedMs:
          msg.speedMs != null ? Number(msg.speedMs) : (prev?.speedMs ?? null),
        altitudeM:
          msg.altitudeM != null
            ? Number(msg.altitudeM)
            : (prev?.altitudeM ?? null),
        batteryLevel:
          msg.batteryLevel != null
            ? Number(msg.batteryLevel)
            : (prev?.batteryLevel ?? null),
        deviceInfo: msg.deviceInfo ?? prev?.deviceInfo,
        shiftStartedAt: msg.shiftStartedAt ?? prev?.shiftStartedAt,
        shiftEndedAt: msg.shiftEndedAt ?? prev?.shiftEndedAt,
        lastLocatedAt:
          msg.lastLocatedAt ?? prev?.lastLocatedAt ?? new Date().toISOString(),
        updatedAt: msg.updatedAt ?? new Date().toISOString(),
      }));
      refetchPresences();
    };

    const subGlobal = subscribe<any>(
      "/topic/technicians/presence",
      handlePresenceMessage,
    );
    const subPersonal = subscribe<any>(
      `/topic/technicians/${techId}/presence`,
      handlePresenceMessage,
    );
    const subNotif = subscribe<any>("/topic/notifications", (msg) => {
      if (
        msg?.type === "technician.presence.updated" ||
        msg?.type === "TECHNICIAN_PRESENCE_UPDATED"
      ) {
        handlePresenceMessage(msg);
      }
    });

    return () => {
      subGlobal?.unsubscribe();
      subPersonal?.unsubscribe();
      subNotif?.unsubscribe();
    };
  }, [subscribe, techId, refetchPresences]);

  const technicianPresence: TechnicianPresenceResponse | null = useMemo(() => {
    const list = presencesData?.data ?? [];
    const base = list.find((p) => p.userId === techId) ?? null;
    if (realtimePresence && realtimePresence.userId === techId) {
      return {
        ...(base || {}),
        ...realtimePresence,
      } as TechnicianPresenceResponse;
    }
    return base;
  }, [presencesData, techId, realtimePresence]);

  const assignedSchedules = useMemo(
    () =>
      // Lịch đã bị Admin xoá không còn là việc KTV phụ trách (vẫn xem được ở nhóm "Đã kết thúc").
      (schedulesData?.data ?? []).filter(
        (s) => s.assignedTechnicianId === techId && !s.deleted,
      ),
    [schedulesData, techId],
  );

  const technicianInspectionLogs = inspectionLogsData?.data ?? [];

  // Earliest report date fallback for joined date
  const earliestReportDate = useMemo(() => {
    if (!techReports.length) return null;
    const ts = (v?: string | null) =>
      parseBackendDateTime(v)?.getTime() ?? Infinity;
    return techReports.reduce((earliest: string | null, r) => {
      if (!r.createdAt) return earliest;
      if (!earliest) return r.createdAt;
      return ts(r.createdAt) < ts(earliest) ? r.createdAt : earliest;
    }, null);
  }, [techReports]);

  // Tên hiển thị "Người tải" cho ảnh phiếu
  const photoUserNames = useMemo(() => {
    const raw = allUsersData?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : ((raw as { content?: any[] })?.content ?? []);
    const map: Record<number, string> = {};
    for (const u of list) {
      const name = u.fullName || u.name;
      if (u.id != null && name) map[u.id] = name;
    }
    return map;
  }, [allUsersData]);

  const technician = useMemo(() => {
    if (!singleUser && !userFromList) return null;
    const roles: string[] = singleUser?.roles ||
      userFromList?.roles || ["LOCKER_TECHNICIAN"];
    const isKiosk =
      roles.includes("LOCKER_TECHNICIAN") ||
      roles.includes("ROLE_LOCKER_TECHNICIAN");
    const specialty: "KIOSK" | "DRONE" = isKiosk ? "KIOSK" : "DRONE";
    const specialtyLabel = isKiosk
      ? t("admin.maintenance.specialty.kiosk")
      : t("admin.maintenance.specialty.droneFleet");

    // SĐT chỉ lấy từ hồ sơ user-service — không bao giờ lấy SĐT người báo trong phiếu
    const resolvedPhoneNumber =
      singleUser?.phoneNumber || userFromList?.phoneNumber || "";
    // Trạng thái thật (ACTIVE/INACTIVE…) để gửi kèm khi sửa hồ sơ — PUT thiếu status sẽ bị reset về ACTIVE
    const rawStatus: string | undefined =
      singleUser?.status || userFromList?.status || undefined;

    // Ngày gia nhập: AdminUserView có createdAt -> singleUser -> ngày phiếu đầu tiên
    const resolvedCreatedAt =
      userFromList?.createdAt ||
      (singleUser as any)?.createdAt ||
      earliestReportDate;

    return {
      id: techId,
      fullName:
        (singleUser as any)?.fullName ||
        singleUser?.name ||
        userFromList?.name ||
        (userFromList as any)?.fullName ||
        t("admin.maintenance.technicianFallback", { id: techId }),
      email: singleUser?.email || userFromList?.email || "",
      phoneNumber: resolvedPhoneNumber,
      enabled: singleUser?.enabled ?? userFromList?.enabled ?? true,
      rawStatus,
      imageUrl: singleUser?.imageUrl || userFromList?.imageUrl,
      roles,
      specialty,
      specialtyLabel,
      createdAt: resolvedCreatedAt,
    };
  }, [singleUser, userFromList, techId, earliestReportDate, t]);

  // Unassigned or open reports available for assignment
  const unassignedReports = useMemo(() => {
    return allReports.filter((r) => {
      if (r.status !== "OPEN") return false;
      if (r.assignedToUserId) return false;
      if (isKioskTech && isDroneReport(r)) return false;
      if (!isKioskTech && !isDroneReport(r)) return false;
      return true;
    });
  }, [allReports, isKioskTech]);

  // Quá hạn theo cờ `overdue` server tính (đã gồm mốc gia hạn SLA), không tự tính ở client
  const checkReportOverdue = (r: LockerReportResponse) => r.overdue === true;

  // Metrics: lấy từ endpoint hiệu suất của server; trong lúc tải thì đếm tạm từ danh sách phiếu
  const inProgressCount =
    perf?.inProgress ??
    techReports.filter((r) => r.status === "IN_PROGRESS").length;
  const resolvedCount =
    perf?.resolved ?? techReports.filter((r) => r.status === "RESOLVED").length;
  const overdueCount =
    perf?.overdue ?? techReports.filter(checkReportOverdue).length;
  const totalCount = perf?.totalAssigned ?? techReports.length;
  const completionRate =
    totalCount > 0 ? Math.round((resolvedCount / totalCount) * 100) : 100;

  // Mức chế tài do server tính theo ngưỡng admin cấu hình; tài khoản bị tạm dừng luôn coi là đình chỉ
  const penaltyKey: "NORMAL" | "WARNING" | "RESTRICTED" | "SUSPENDED" =
    !technician?.enabled ? "SUSPENDED" : (perf?.penaltyLevel ?? "NORMAL");
  const slaConfig = SLA_CONFIG[penaltyKey] ?? SLA_CONFIG.NORMAL;
  const SlaIcon = slaConfig.icon;
  const penaltyDesc = !technician?.enabled
    ? t("admin.maintenance.techDetail.accountPaused")
    : perf?.penaltyReason || t(slaConfig.descKey);

  // Ticket counts for filter badges
  const ticketCounts = useMemo(() => {
    let inProgress = 0;
    let resolved = 0;
    let overdue = 0;

    for (const r of techReports) {
      if (r.status === "IN_PROGRESS") inProgress++;
      if (r.status === "RESOLVED") resolved++;
      if (checkReportOverdue(r)) overdue++;
    }

    return {
      all: techReports.length,
      inProgress,
      resolved,
      overdue,
    };
  }, [techReports]);

  // Filtered tickets
  const filteredReports = useMemo(() => {
    return techReports.filter((r) => {
      if (ticketFilter === "IN_PROGRESS" && r.status !== "IN_PROGRESS")
        return false;
      if (ticketFilter === "RESOLVED" && r.status !== "RESOLVED") return false;
      if (ticketFilter === "OVERDUE" && !checkReportOverdue(r)) return false;

      if (ticketSearch.trim()) {
        const query = ticketSearch.toLowerCase().trim();
        const matchesId =
          `rpt-${r.id}`.toLowerCase().includes(query) ||
          String(r.id).includes(query);
        const matchesTitle = r.title?.toLowerCase().includes(query);
        const matchesLocker = r.lockerName?.toLowerCase().includes(query);
        const matchesDrone = r.droneCode?.toLowerCase().includes(query);
        const matchesDesc = r.description?.toLowerCase().includes(query);
        if (
          !matchesId &&
          !matchesTitle &&
          !matchesLocker &&
          !matchesDrone &&
          !matchesDesc
        ) {
          return false;
        }
      }

      return true;
    });
  }, [techReports, ticketFilter, ticketSearch]);

  // Thẻ số đếm từ chính danh sách phiếu bên dưới (bấm vào là ra đúng danh sách); lúc danh sách chưa tải xong thì dùng số
  // của endpoint hiệu suất.
  const kpi = reportsData
    ? ticketCounts
    : { all: totalCount, inProgress: inProgressCount, resolved: resolvedCount, overdue: overdueCount };
  const showTickets = (filter: TicketFilter) => {
    setTicketSearch("");
    setTicketFilter(filter);
    setActiveTab("tickets");
    scrollToList(ticketsRef.current);
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(
      t("admin.maintenance.techDetail.copied", { label, value: text }),
    );
  };

  const handleSavePhone = async () => {
    if (!technician) return;
    const cleanPhone = phoneInput.trim();
    if (!cleanPhone) {
      toast.error(t("admin.maintenance.techDetail.phoneRequired"));
      return;
    }
    // user-service ghi đè status (thiếu ⇒ ACTIVE) nên gửi kèm trạng thái hiện tại; chỉ đổi SĐT
    const payload: UpdateUserRequest = {
      phoneNumber: cleanPhone,
      status: technician.enabled ? "ACTIVE" : "INACTIVE",
    };
    try {
      await updateUser({ id: techId, data: payload }).unwrap();
      setEditPhoneOpen(false);
      refetchAllUsers();
      toast.success(t("admin.maintenance.techDetail.phoneUpdated"));
    } catch (err: any) {
      toast.error(t("admin.maintenance.techDetail.phoneUpdateFailed"), {
        description:
          err?.data?.message || err?.message || t("common.pleaseRetry"),
      });
    }
  };

  const handleToggleStatus = async () => {
    if (!technician) return;
    const newEnabled = !technician.enabled;
    try {
      await updateStatus({
        id: technician.id,
        data: { status: newEnabled ? "ACTIVE" : "INACTIVE" },
      }).unwrap();
      toast.success(
        newEnabled
          ? t("admin.maintenance.techDetail.reactivateSuccess")
          : t("admin.maintenance.techDetail.suspendSuccess"),
        {
          description: newEnabled
            ? t("admin.maintenance.techDetail.nowActive", {
                name: technician.fullName,
              })
            : t("admin.maintenance.techDetail.nowPaused", {
                name: technician.fullName,
              }),
        },
      );
      refetchPerf();
      refetchAllUsers();
    } catch {
      toast.error(
        newEnabled
          ? t("admin.maintenance.techDetail.reactivateFailed")
          : t("admin.maintenance.account.suspendFailed"),
      );
    }
  };

  const handleSendWarning = async () => {
    if (!technician) return;
    try {
      await sendNotification({
        userId: technician.id,
        title: "Cảnh cáo SLA",
        message:
          `Bạn đang có ${overdueCount} phiếu sự cố trễ hạn SLA. Vui lòng xử lý dứt điểm các phiếu tồn đọng; ` +
          "tiếp tục trễ hạn có thể bị hạn chế nhận việc.",
        type: "SLA_WARNING",
      }).unwrap();
      toast.success(
        t("admin.maintenance.techDetail.warningSent", {
          name: technician.fullName,
        }),
        {
          description: t("admin.maintenance.techDetail.warningSentDesc"),
        },
      );
    } catch (err: any) {
      toast.error(t("admin.maintenance.techDetail.warningFailed"), {
        description: err?.data?.message || err?.message,
      });
    }
  };

  const handleConfirmUnassign = async () => {
    if (!unassignTargetId) return;
    try {
      await unassign(unassignTargetId).unwrap();
      toast.success(
        t("admin.maintenance.techDetail.unassigned", { id: unassignTargetId }),
        {
          description: t("admin.maintenance.techDetail.unassignedDesc"),
        },
      );
      refetchReports();
      refetchPerf();
    } catch (err: any) {
      toast.error(t("admin.maintenance.techDetail.unassignFailed"), {
        description:
          err?.data?.message || err?.message || t("common.pleaseRetry"),
      });
    } finally {
      setUnassignTargetId(null);
    }
  };

  const handleAssignSelectedTicket = async () => {
    if (!selectedReportToAssign || !technician) {
      toast.error(t("admin.maintenance.techDetail.selectReportRequired"));
      return;
    }
    try {
      await assignReport({
        reportId: selectedReportToAssign,
        technicianId: technician.id,
      }).unwrap();
      toast.success(
        t("admin.maintenance.techDetail.assignedSuccess", {
          id: selectedReportToAssign,
          name: technician.fullName,
        }),
      );
      setAssignDialogOpen(false);
      setSelectedReportToAssign(null);
      refetchReports();
      refetchPerf();
    } catch (err: any) {
      const errMsg = err?.data?.message || err?.message;
      toast.error(t("admin.maintenance.assign.failed"), {
        description: errMsg || t("common.pleaseRetry"),
      });
    }
  };

  if (isLoadingUser && !technician) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 bg-muted rounded-lg animate-pulse" />
          <div className="h-7 w-48 bg-muted rounded animate-pulse" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-muted rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="h-96 bg-muted rounded-xl animate-pulse" />
          <div className="lg:col-span-2 h-96 bg-muted rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!technician) {
    return (
      <div className="py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
          <User className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-foreground">
            {t("admin.maintenance.techDetail.notFound")}
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {t("admin.maintenance.techDetail.notFoundDesc", {
              id: technicianId,
            })}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => navigate("/admin/technicians")}
          className="gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("admin.maintenance.techDetail.backToList")}
        </Button>
      </div>
    );
  }

  const initials = technician.fullName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6 pb-12">
      {/* ============================================================ */}
      {/* 1. TOP HEADER & BREADCRUMB                                   */}
      {/* ============================================================ */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b pb-4">
        <div className="flex items-center gap-3" data-tour="tech-detail-header">
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => navigate("/admin/technicians")}
            title={t("admin.maintenance.techDetail.backToList")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                {technician.fullName}
              </h1>
              <Badge
                variant="outline"
                className={
                  technician.enabled
                    ? "bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700"
                    : "bg-rose-100 text-rose-800 border-rose-300 font-semibold dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700"
                }
              >
                {technician.enabled
                  ? t("admin.maintenance.account.active")
                  : t("admin.maintenance.techDetail.paused")}
              </Badge>
              <Badge
                variant="outline"
                className="bg-indigo-100 text-indigo-800 border-indigo-300 font-semibold text-xs dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700"
              >
                {t("admin.maintenance.techFallback", { id: technician.id })}
              </Badge>
              {technician.specialty === "KIOSK" ? (
                <Badge
                  variant="outline"
                  className="bg-sky-100 text-sky-800 border-sky-300 font-semibold text-xs gap-1 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700"
                >
                  <Wrench className="w-3 h-3 text-sky-700 dark:text-sky-300" />
                  {t("admin.maintenance.specialty.kioskHardware")}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="bg-purple-100 text-purple-800 border-purple-300 font-semibold text-xs gap-1 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700"
                >
                  <DroneIcon className="w-3 h-3 text-purple-700 dark:text-purple-300" />
                  {t("admin.maintenance.specialty.drone")}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("admin.maintenance.techDetail.subtitle")}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 text-xs"
            data-tour="tech-detail-refresh"
            onClick={() => {
              refetchPerf();
              refetchReports();
              refetchAllUsers();
              refetchPresences();
              toast.success(t("admin.maintenance.techDetail.refreshed"));
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t("button.refresh")}
          </Button>

          {technician.enabled && penaltyKey !== "SUSPENDED" && (
            <Button
              size="sm"
              className="h-9 gap-1.5 text-xs bg-primary text-primary-foreground shadow-xs"
              data-tour="tech-detail-assign"
              onClick={() => setAssignDialogOpen(true)}
            >
              <Plus className="w-3.5 h-3.5" />
              {t("admin.maintenance.techDetail.assignIncident")}
            </Button>
          )}

          {penaltyKey !== "NORMAL" && (
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
              onClick={handleSendWarning}
              data-tour="tech-detail-warning"
            >
              <Send className="w-3.5 h-3.5" />
              {t("admin.maintenance.techDetail.sendWarning")}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            className={`h-9 gap-1.5 text-xs ${
              technician.enabled
                ? "border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400"
                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400"
            }`}
            onClick={() => (technician.enabled ? setSuspendConfirmOpen(true) : void handleToggleStatus())}
            disabled={isUpdatingStatus}
            data-tour="tech-detail-suspend"
          >
            {technician.enabled ? (
              <>
                <Ban className="w-3.5 h-3.5" />
                {t("admin.maintenance.techDetail.suspendTech")}
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" />
                {t("admin.maintenance.techDetail.reactivate")}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 2. KPI STATS ROW (CLEAN ADMIN CARDS)                         */}
      {/* ============================================================ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4" data-tour="tech-detail-kpis">
        {/* Total Assigned */}
        <Card {...clickableCardProps(() => showTickets("ALL"), activeTab === "tickets" && ticketFilter === "ALL", "border border-border/80 shadow-xs")}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground font-medium">
                {t("admin.maintenance.techDetail.totalAssigned")}
              </p>
              <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-300 text-slate-700 dark:bg-slate-800 dark:text-slate-300 flex items-center justify-center">
                <Boxes className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-1.5">
              {kpi.all}
            </p>
            <p className="text-[11px] text-muted-foreground mt-1">
              {t("admin.maintenance.techDetail.allTime")}
            </p>
          </CardContent>
        </Card>

        {/* In Progress */}
        <Card {...clickableCardProps(() => showTickets("IN_PROGRESS"), activeTab === "tickets" && ticketFilter === "IN_PROGRESS", "border border-border/80 shadow-xs")}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground font-medium">
                {t("admin.maintenance.status.inProgress")}
              </p>
              <div className="w-8 h-8 rounded-md bg-blue-100 border border-blue-300 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-1.5">
              {kpi.inProgress}
            </p>
            <p className="text-[11px] text-blue-700 dark:text-blue-300 font-medium mt-1">
              {kpi.inProgress === 0
                ? t("admin.maintenance.techDetail.idleNow")
                : t("admin.maintenance.techDetail.openCount", {
                    count: kpi.inProgress,
                  })}
            </p>
          </CardContent>
        </Card>

        {/* Resolved */}
        <Card {...clickableCardProps(() => showTickets("RESOLVED"), activeTab === "tickets" && ticketFilter === "RESOLVED", "border border-border/80 shadow-xs")}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground font-medium">
                {t("admin.maintenance.status.resolved")}
              </p>
              <div className="w-8 h-8 rounded-md bg-emerald-100 border border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-1.5">
              {kpi.resolved}
            </p>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium mt-1">
              {t("admin.maintenance.techDetail.completionRate", {
                rate: completionRate,
              })}
            </p>
          </CardContent>
        </Card>

        {/* Overdue SLA */}
        <Card {...clickableCardProps(() => showTickets("OVERDUE"), activeTab === "tickets" && ticketFilter === "OVERDUE", "border border-border/80 shadow-xs")}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground font-medium">
                {t("admin.maintenance.techDetail.overdueSla")}
              </p>
              <div
                className={`w-8 h-8 rounded-md border flex items-center justify-center ${
                  kpi.overdue > 0
                    ? "bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                    : "bg-slate-100 border-slate-300 text-slate-500"
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
            <p
              className={`text-2xl font-bold tracking-tight mt-1.5 ${
                kpi.overdue > 0
                  ? "text-rose-700 dark:text-rose-300"
                  : "text-foreground"
              }`}
            >
              {kpi.overdue}
            </p>
            <p
              className={`text-[11px] mt-1 ${kpi.overdue > 0 ? "text-rose-700 font-medium" : "text-muted-foreground"}`}
            >
              {kpi.overdue > 0
                ? t("admin.maintenance.techDetail.overdueCount", {
                    count: kpi.overdue,
                  })
                : t("admin.maintenance.techDetail.noOverdue")}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ============================================================ */}
      {/* 3. MAIN SECTION: 2 COLUMNS (PROFILE & SLA / TABS CONTENT)   */}
      {/* ============================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN: Profile & SLA Regulation Card */}
        <div className="space-y-6">
          {/* Card: Profile Info */}
          <Card className="border border-border/80 shadow-xs" data-tour="tech-detail-profile">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <User className="w-4 h-4 text-muted-foreground" />
                {t("admin.maintenance.techDetail.profile")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b">
                <Avatar className="h-12 w-12 border border-border/60">
                  {technician.imageUrl && (
                    <AvatarImage
                      src={technician.imageUrl}
                      alt={technician.fullName}
                    />
                  )}
                  <AvatarFallback className="bg-muted font-bold text-foreground text-sm">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h3 className="font-semibold text-sm text-foreground">
                    {technician.fullName}
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <Badge
                      variant="outline"
                      className="bg-muted/50 text-[10px] text-muted-foreground px-1.5 py-0"
                    >
                      {t("admin.maintenance.techDetail.role")}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Contact rows */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground" />{" "}
                    Email:
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="font-medium text-foreground truncate max-w-[160px]">
                      {technician.email || "—"}
                    </span>
                    {technician.email && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() =>
                          handleCopy(technician.email, t("common.email"))
                        }
                        title={t("admin.maintenance.techDetail.copy")}
                      >
                        <Copy className="w-3 h-3 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-muted-foreground" />{" "}
                    {t("admin.maintenance.techDetail.phoneLabel")}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="font-medium text-foreground">
                      {technician.phoneNumber ? (
                        technician.phoneNumber
                      ) : (
                        <span className="text-muted-foreground italic">
                          {t("admin.maintenance.noPhone")}
                        </span>
                      )}
                    </span>
                    {technician.phoneNumber && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() =>
                          handleCopy(technician.phoneNumber!, t("common.phone"))
                        }
                        title={t("admin.maintenance.techDetail.copy")}
                      >
                        <Copy className="w-3 h-3 text-muted-foreground" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                      data-tour="tech-detail-edit-phone"
                      onClick={() => {
                        setPhoneInput(technician.phoneNumber || "");
                        setEditPhoneOpen(true);
                      }}
                      title={t("admin.maintenance.techDetail.editPhone")}
                    >
                      <Pencil className="w-3 h-3" />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />{" "}
                    {t("admin.maintenance.techDetail.joinedAt")}
                  </span>
                  <span className="font-medium text-foreground font-mono">
                    {technician.createdAt
                      ? formatDateOnly(technician.createdAt)
                      : t("admin.maintenance.techDetail.updating")}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-muted-foreground">
                    {t("admin.maintenance.techDetail.currentLoad")}
                  </span>
                  <span className="font-medium text-foreground">
                    {inProgressCount === 0
                      ? t("admin.maintenance.techDetail.readyForWork")
                      : inProgressCount >= 3
                        ? t("admin.maintenance.techDetail.highLoad", {
                            count: inProgressCount,
                          })
                        : t("admin.maintenance.techDetail.normalLoad", {
                            count: inProgressCount,
                          })}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card: Ca làm việc & Vị trí GPS hiện trường */}
          <Card className="border border-border/80 shadow-xs" data-tour="tech-detail-presence">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-sky-600" />
                  {t("admin.maintenance.ui.presence.title")}
                </CardTitle>
                <Badge
                  variant="outline"
                  className={`text-xs font-semibold px-2 py-0.5 ${
                    technicianPresence?.onDuty
                      ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                      technicianPresence?.onDuty
                        ? "bg-emerald-500 animate-pulse"
                        : "bg-slate-400"
                    }`}
                  />
                  {technicianPresence?.onDuty
                    ? t("admin.maintenance.ui.shift.onDuty")
                    : t("admin.maintenance.ui.presence.offDuty")}
                </Badge>
              </div>
              <CardDescription className="text-xs mt-1">
                {t("admin.maintenance.ui.presence.desc")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {/* Shift times */}
              <div className="space-y-2 p-3 rounded-lg bg-muted/40 border border-border/60">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground" />{" "}
                    {t("admin.maintenance.ui.presence.shiftStart")}
                  </span>
                  <span className="font-medium text-foreground">
                    {technicianPresence?.shiftStartedAt
                      ? formatDateTime(technicianPresence.shiftStartedAt)
                      : "—"}
                  </span>
                </div>
                {technicianPresence?.shiftEndedAt && (
                  <div className="flex items-center justify-between pt-1 border-t border-border/40">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-muted-foreground" />{" "}
                      {t("admin.maintenance.ui.presence.shiftEnd")}
                    </span>
                    <span className="font-medium text-foreground">
                      {formatDateTime(technicianPresence.shiftEndedAt)}
                    </span>
                  </div>
                )}
              </div>

              {/* GPS Coordinates & Accuracy */}
              {technicianPresence?.latitude != null &&
              technicianPresence?.longitude != null ? (
                <div className="space-y-2 p-3 rounded-lg bg-sky-50/50 border border-sky-200/60 dark:bg-sky-950/20 dark:border-sky-800/40">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-sky-600" />{" "}
                      {t("admin.maintenance.ui.presence.gps")}
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {technicianPresence.latitude.toFixed(6)},{" "}
                      {technicianPresence.longitude.toFixed(6)}
                    </span>
                  </div>
                  {technicianPresence.accuracyM != null && (
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{t("admin.maintenance.ui.presence.accuracy")}</span>
                      <span className="font-medium text-foreground">
                        {t("admin.maintenance.ui.presence.meters", { value: technicianPresence.accuracyM.toFixed(1) })}
                      </span>
                    </div>
                  )}
                  {technicianPresence.lastLocatedAt && (
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{t("admin.maintenance.ui.presence.updatedAt")}</span>
                      <span className="font-medium text-foreground">
                        {formatDateTime(technicianPresence.lastLocatedAt)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full h-8 text-xs bg-white text-sky-700 border-sky-300 hover:bg-sky-50 gap-1.5 dark:bg-slate-900 dark:text-sky-300 dark:border-sky-800"
                      onClick={() =>
                        openMap({ lat: technicianPresence.latitude!, lng: technicianPresence.longitude! })
                      }
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      {t("admin.maintenance.ui.presence.openMaps")}
                    </Button>
                    {mapDialog}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-dashed text-center text-muted-foreground text-xs space-y-1">
                  <MapPin className="w-5 h-5 mx-auto text-muted-foreground/60" />
                  <p className="font-medium">
                    {technicianPresence?.onDuty
                      ? t("admin.maintenance.ui.presence.waitingGps")
                      : t("admin.maintenance.ui.presence.noGps")}
                  </p>
                  <p className="text-[11px] text-muted-foreground/80">
                    {t("admin.maintenance.ui.presence.hint")}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card: Thiết bị (Kiosk / Drone) phụ trách */}
          <Card className="border border-border/80 shadow-xs" data-tour="tech-detail-devices">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  {technician?.specialty === "DRONE" ? (
                    <>
                      <DroneIcon className="w-4 h-4 text-purple-600" />
                      {t("admin.maintenance.ui.devices.droneTitle")}
                    </>
                  ) : (
                    <>
                      <Boxes className="w-4 h-4 text-primary" />
                      {t("admin.maintenance.ui.devices.kioskTitle")}
                    </>
                  )}
                </CardTitle>
                <Badge
                  variant="outline"
                  className="text-xs font-semibold px-2 py-0.5 bg-muted"
                >
                  {technician?.specialty === "DRONE"
                    ? assignedDrones.length
                    : assignedLockers.length}
                </Badge>
              </div>
              <CardDescription className="text-xs mt-1">
                {technician?.specialty === "DRONE"
                  ? t("admin.maintenance.ui.devices.droneDesc")
                  : t("admin.maintenance.ui.devices.kioskDesc")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {technician?.specialty === "DRONE" ? (
                assignedDrones.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed text-center text-muted-foreground text-xs space-y-1">
                    <DroneIcon className="w-5 h-5 mx-auto text-muted-foreground/60" />
                    <p className="font-medium">{t("admin.maintenance.ui.devices.noDrone")}</p>
                    <p className="text-[11px] text-muted-foreground/80">
                      {t("admin.maintenance.ui.devices.noDroneHint")}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {assignedDrones.map((drone) => (
                      <div
                        key={drone.id}
                        className="p-3 rounded-lg border border-border/70 bg-card hover:bg-muted/40 transition-colors space-y-2 group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-semibold text-foreground">
                            <DroneIcon className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                            <span>{drone.code}</span>
                          </div>
                          <Badge
                            variant="outline"
                            className="text-[10px] font-semibold px-1.5 py-0"
                          >
                            {getDroneStatusLabel(drone.status)}
                          </Badge>
                        </div>
                        <div className="text-[11px] text-muted-foreground space-y-1">
                          {drone.batteryPercent != null && (
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <BatteryCharging className="w-3 h-3 text-emerald-600" />{" "}
                                {t("admin.maintenance.ui.devices.battery")}
                              </span>
                              <span className="font-mono font-medium text-foreground">
                                {drone.batteryPercent}%
                              </span>
                            </div>
                          )}
                          {drone.lockerName && (
                            <div className="flex items-center justify-between">
                              <span>{t("admin.maintenance.ui.devices.homeStation")}</span>
                              <span className="font-medium text-foreground truncate max-w-[150px]">
                                {drone.lockerName}
                              </span>
                            </div>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full h-7 text-xs bg-white hover:bg-sky-50 text-sky-700 border-sky-200 dark:bg-slate-900 dark:text-sky-300 dark:border-sky-800 gap-1"
                          onClick={() => navigate(`/admin/drones/${drone.id}`)}
                        >
                          {t("admin.maintenance.ui.devices.viewDrone")}
                          <ChevronRight className="w-3.5 h-3.5 ml-auto" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )
              ) : assignedLockers.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed text-center text-muted-foreground text-xs space-y-1">
                  <Boxes className="w-5 h-5 mx-auto text-muted-foreground/60" />
                  <p className="font-medium">{t("admin.maintenance.ui.devices.noKiosk")}</p>
                  <p className="text-[11px] text-muted-foreground/80">
                    {t("admin.maintenance.ui.devices.noKioskHint")}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {assignedLockers.map((locker) => (
                    <div
                      key={locker.id}
                      className="p-3 rounded-lg border border-border/70 bg-card hover:bg-muted/40 transition-colors space-y-2 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-foreground truncate">
                          <Boxes className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="truncate">{locker.name}</span>
                        </div>
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold px-1.5 py-0 shrink-0"
                        >
                          {getLockerStatusLabel(locker.status)}
                        </Badge>
                      </div>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {locker.code}
                      </p>
                      {locker.address && (
                        <div className="flex items-start gap-1 text-[11px] text-muted-foreground">
                          <MapPin className="w-3 h-3 text-sky-600 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{locker.address}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                        <span>{t("admin.maintenance.ui.devices.freeBoxes")}</span>
                        <span className="font-medium text-foreground">
                          {locker.availableBoxes ?? 0} /{" "}
                          {locker.totalBoxes ?? 0}
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full h-7 text-xs bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-slate-900 dark:text-indigo-300 dark:border-indigo-800 gap-1"
                        onClick={() => navigate(`/admin/lockers/${locker.id}`)}
                      >
                        {t("admin.maintenance.ui.devices.viewKiosk")}
                        <ChevronRight className="w-3.5 h-3.5 ml-auto" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card: SLA Policy & Penalty Status */}
          <Card className="border border-border/80 shadow-xs" data-tour="tech-detail-sla">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-muted-foreground" />
                  {t("admin.maintenance.techDetail.slaPolicy")}
                </CardTitle>
                <Badge
                  variant="outline"
                  className={`text-xs ${slaConfig.badgeClass}`}
                >
                  <SlaIcon className="w-3 h-3 mr-1" />
                  {t(slaConfig.badgeLabelKey)}
                </Badge>
              </div>
              <CardDescription className="text-xs mt-1">
                {t("admin.maintenance.techDetail.slaPolicyDesc")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {/* Status summary box */}
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1.5">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <SlaIcon className="w-4 h-4 text-muted-foreground" />
                  <span>{t(slaConfig.titleKey)}</span>
                </div>
                <p className="text-muted-foreground">{penaltyDesc}</p>
                <p className="text-muted-foreground pt-1 border-t border-border/40 text-[11px]">
                  <strong className="text-foreground">
                    {t("admin.maintenance.techDetail.appliedPenalty")}
                  </strong>
                  {t(slaConfig.consequenceKey)}
                </p>
              </div>

              {/* 3-tier rules overview */}
              <div className="space-y-2">
                <p className="font-semibold text-foreground text-xs">
                  {t("admin.maintenance.techDetail.penaltyFramework")}
                </p>
                <div className="space-y-1.5 text-[11px]">
                  <div className="p-2 rounded border border-border/60 flex items-start gap-2 bg-card">
                    <span className="font-bold text-muted-foreground shrink-0">
                      {t("admin.maintenance.techDetail.level1")}
                    </span>
                    <span className="text-muted-foreground">
                      <Trans
                        i18nKey="admin.maintenance.techDetail.level1Rule"
                        components={{ b: <strong /> }}
                      />
                    </span>
                  </div>
                  <div className="p-2 rounded border border-border/60 flex items-start gap-2 bg-card">
                    <span className="font-bold text-muted-foreground shrink-0">
                      {t("admin.maintenance.techDetail.level2")}
                    </span>
                    <span className="text-muted-foreground">
                      <Trans
                        i18nKey="admin.maintenance.techDetail.level2Rule"
                        components={{ b: <strong /> }}
                      />
                    </span>
                  </div>
                  <div className="p-2 rounded border border-border/60 flex items-start gap-2 bg-card">
                    <span className="font-bold text-muted-foreground shrink-0">
                      {t("admin.maintenance.techDetail.level3")}
                    </span>
                    <span className="text-muted-foreground">
                      <Trans
                        i18nKey="admin.maintenance.techDetail.level3Rule"
                        components={{ b: <strong /> }}
                      />
                    </span>
                  </div>
                  <p className="text-muted-foreground italic">
                    {t("admin.maintenance.techDetail.thresholdNote")}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Tabs for Tickets, Timeline, CSAT */}
        <div ref={ticketsRef} className="lg:col-span-2 scroll-mt-20">
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            className="space-y-4"
          >
            <div className="border-b pb-2 overflow-x-auto scrollbar-none">
              <TabsList className="h-9 p-1 bg-muted/60 border border-border/50 rounded-lg inline-flex w-auto min-w-full sm:min-w-0">
                <TabsTrigger
                  data-tour="tech-detail-tab-tickets"
                  value="tickets"
                  className="rounded-md gap-1.5 text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs whitespace-nowrap"
                >
                  <Wrench className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  {t("admin.maintenance.techDetail.tabTickets", {
                    count: techReports.length,
                  })}
                </TabsTrigger>
                <TabsTrigger
                  data-tour="tech-detail-tab-timeline"
                  value="timeline"
                  className="rounded-md gap-1.5 text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs whitespace-nowrap"
                >
                  <History className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  {t("admin.maintenance.techDetail.tabTimeline")}
                </TabsTrigger>
                <TabsTrigger
                  data-tour="tech-detail-tab-schedules"
                  value="schedules"
                  className="rounded-md gap-1.5 text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs whitespace-nowrap"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  {technician.specialty === "DRONE"
                    ? t("admin.maintenance.techDetail.tabDroneSchedules")
                    : t("admin.maintenance.techDetail.tabKioskSchedules")}{" "}
                  ({assignedSchedules.length})
                </TabsTrigger>
                <TabsTrigger
                  data-tour="tech-detail-tab-reviews"
                  value="reviews"
                  className="rounded-md gap-1.5 text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs whitespace-nowrap"
                >
                  <Star className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  {t("admin.maintenance.techDetail.tabReviews", {
                    count: perf?.ratingCount ?? 0,
                  })}
                </TabsTrigger>
              </TabsList>
            </div>

            {/* TAB 1: TICKETS LIST */}
            <TabsContent value="tickets" className="space-y-3 pt-1">
              {/* Filter & Search Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-muted/30 border border-border/60 rounded-xl p-2.5">
                {/* Filter Pills with Parentheses Counts */}
                <div className="flex items-center gap-1.5 flex-wrap" data-tour="tech-detail-ticket-filters">
                  {[
                    {
                      key: "ALL" as const,
                      label: t("common.all"),
                      count: ticketCounts.all,
                    },
                    {
                      key: "IN_PROGRESS" as const,
                      label: t("admin.maintenance.metrics.inProgress"),
                      count: ticketCounts.inProgress,
                    },
                    {
                      key: "RESOLVED" as const,
                      label: t("admin.maintenance.metrics.done"),
                      count: ticketCounts.resolved,
                    },
                    {
                      key: "OVERDUE" as const,
                      label: t("admin.maintenance.metrics.slaLate"),
                      count: ticketCounts.overdue,
                    },
                  ].map((f) => {
                    const isSelected = ticketFilter === f.key;
                    const isOverdue = f.key === "OVERDUE";
                    return (
                      <Button
                        key={f.key}
                        variant={isSelected ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => setTicketFilter(f.key)}
                        className={`h-8 px-2.5 text-xs rounded-lg transition-all ${
                          isSelected
                            ? isOverdue && f.count > 0
                              ? "bg-background text-rose-700 dark:text-rose-400 font-semibold shadow-xs border border-rose-300 dark:border-rose-800"
                              : "bg-background text-foreground font-semibold shadow-xs border border-border"
                            : isOverdue && f.count > 0
                            ? "text-rose-600 hover:text-rose-700 dark:text-rose-400"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {f.label} ({f.count})
                      </Button>
                    );
                  })}
                </div>

                {/* Search input */}
                <div className="relative w-full sm:w-60 shrink-0" data-tour="tech-detail-ticket-search">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder={t("admin.maintenance.techDetail.searchPlaceholder")}
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    className="h-8 pl-8 pr-7 text-xs rounded-lg bg-background border-border/80"
                  />
                  {ticketSearch && (
                    <button
                      type="button"
                      onClick={() => setTicketSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground rounded-full"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {filteredReports.length === 0 ? (
                <Card className="border border-border/70 shadow-xs">
                  <CardContent className="py-12 text-center text-muted-foreground space-y-3">
                    <Wrench className="w-8 h-8 mx-auto opacity-40" />
                    <div>
                      <p className="text-sm font-medium">
                        {t("admin.maintenance.techDetail.noTickets")}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {t("admin.maintenance.techDetail.noTicketsDesc")}
                      </p>
                    </div>
                    {(ticketFilter !== "ALL" || ticketSearch.trim()) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setTicketFilter("ALL");
                          setTicketSearch("");
                        }}
                        className="text-xs h-8"
                      >
                        {t("admin.maintenance.techDetail.clearFilter")}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredReports.map((report, index) => {
                    const isDone = report.status === "RESOLVED";
                    // Phiếu bị từ chối (KTV kiểm tra không đúng mô tả) đã đóng như phiếu hoàn tất.
                    const isRejected = report.status === "REJECTED";
                    const isClosed = isDone || isRejected;
                    // Chỉ phiếu OPEN (giao KTV, chưa nhận) mới là "mới tiếp nhận".
                    const isNew = report.status === "OPEN";
                    // Hạn SLA + số giờ gia hạn + cờ quá hạn đều lấy từ server
                    const extHours = report.slaExtendedHours ?? 0;
                    const isExtended = extHours > 0;
                    const isOverdue = checkReportOverdue(report);

                    return (
                      <Card
                        key={report.id}
                        className={`border shadow-xs transition-all ${
                          isNew
                            ? "border-l-4 border-l-amber-500 border-amber-300 bg-amber-50/30 dark:bg-amber-950/20 shadow-xs ring-1 ring-amber-300/60 dark:ring-amber-900/40"
                            : isOverdue
                              ? "border-rose-300 bg-rose-50/10 dark:border-rose-900/50"
                              : isExtended
                                ? "border-amber-300/80 bg-amber-50/15 dark:border-amber-800/40"
                                : "border-border/80 hover:border-border"
                        }`}
                      >
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div
                              className="space-y-1 flex-1 min-w-0"
                              data-tour={index === 0 ? "tech-detail-ticket-summary" : undefined}
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-foreground">
                                  RPT-{report.id} · {report.title}
                                </span>
                                {isNew ? (
                                  <Badge
                                    variant="outline"
                                    className="bg-amber-500 text-white border-amber-600 font-bold text-xs shadow-xs flex items-center gap-1.5 px-2.5 py-0.5 animate-pulse"
                                  >
                                    <span className="relative flex h-2 w-2">
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                                    </span>
                                    {t(
                                      "admin.maintenance.status.newlyReceived",
                                    )}
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className={
                                      isDone
                                        ? "bg-emerald-100 text-emerald-800 border-emerald-300 font-medium text-xs dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700"
                                        : isRejected
                                          ? "bg-slate-100 text-slate-700 border-slate-300 font-medium text-xs dark:bg-slate-900/60 dark:text-slate-300 dark:border-slate-700"
                                          : "bg-blue-100 text-blue-800 border-blue-300 font-medium text-xs dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-700"
                                    }
                                  >
                                    {isDone
                                      ? t("admin.maintenance.status.resolved")
                                      : isRejected
                                        ? t("admin.maintenance.status.rejected")
                                        : t(
                                            "admin.maintenance.status.inProgress",
                                          )}
                                  </Badge>
                                )}
                                {report.scheduleId != null && (
                                  <Link
                                    to={`${report.droneUnitId != null || report.category === "DRONE" ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?tab=schedules&scheduleId=${report.scheduleId}`}
                                    title={t("admin.maintenance.reports.fromScheduleHint", { id: report.scheduleId })}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 hover:border-sky-400 font-semibold text-[11px] transition-colors"
                                  >
                                    <span>
                                      {t("admin.maintenance.reports.fromScheduleCode", { id: report.scheduleId })}
                                    </span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                  </Link>
                                )}
                                <SlaCountdownBadge
                                  slaDueAt={report.slaDueAt}
                                  createdAt={report.createdAt}
                                  slaHours={report.slaHours ?? 4}
                                  status={report.status}
                                />
                                {isOverdue && !isExtended && (
                                  <Badge
                                    variant="outline"
                                    className="bg-rose-100 text-rose-800 border-rose-300 text-xs font-semibold dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700"
                                  >
                                    {t("admin.maintenance.status.overdueSla")}
                                  </Badge>
                                )}
                                {isOverdue && isExtended && (
                                  <Badge
                                    variant="outline"
                                    className="bg-rose-100 text-rose-800 border-rose-300 text-xs font-semibold dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700"
                                  >
                                    {t(
                                      "admin.maintenance.techDetail.overdueAfterExtension",
                                      { hours: extHours },
                                    )}
                                  </Badge>
                                )}
                                {!isOverdue && isExtended && (
                                  <Badge
                                    variant="outline"
                                    className="bg-amber-100 text-amber-800 border-amber-300 text-xs dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700 font-medium"
                                  >
                                    {t(
                                      "admin.maintenance.techDetail.extended",
                                      { hours: extHours },
                                    )}
                                  </Badge>
                                )}
                              </div>
                              {/* User report content */}
                              {report.description && (
                                <div className="space-y-0.5">
                                  <p className="text-[10px] font-semibold text-muted-foreground">
                                    {t(
                                      "admin.maintenance.techDetail.customerContent",
                                    )}
                                  </p>
                                  <p className="text-xs text-foreground bg-muted/30 px-2.5 py-1.5 rounded border border-border/50 leading-relaxed">
                                    {cleanDescription(report.description) ||
                                      report.description}
                                  </p>
                                </div>
                              )}
                              {/* Reporter contact */}
                              {(report.reporterName ||
                                report.reporterPhone) && (
                                <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                  <Phone className="w-3 h-3" />
                                  {t("admin.maintenance.techDetail.reporter", {
                                    info: [
                                      report.reporterName,
                                      report.reporterPhone,
                                    ]
                                      .filter(Boolean)
                                      .join(" · "),
                                  })}
                                </p>
                              )}
                            </div>

                            <div
                              className="flex flex-col items-end gap-1.5 shrink-0"
                              data-tour={index === 0 ? "tech-detail-ticket-actions" : undefined}
                            >
                              <RepairLogDialog
                                reportId={report.id}
                                title={`RPT-${report.id} · ${report.title}`}
                                technicianName={technician.fullName}
                                report={report}
                              />
                              {!isClosed && (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs border-amber-200 text-amber-700 hover:bg-amber-50 shrink-0 dark:border-amber-800 dark:text-amber-400"
                                    onClick={() => setExtendSlaReport(report)}
                                  >
                                    <Clock className="w-3.5 h-3.5 mr-1" />{" "}
                                    {t(
                                      "admin.maintenance.techDetail.extendSla",
                                    )}
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 shrink-0 dark:border-rose-800 dark:text-rose-400"
                                    onClick={() =>
                                      setUnassignTargetId(report.id)
                                    }
                                    disabled={isUnassigning}
                                  >
                                    {t("admin.maintenance.techDetail.reclaim")}
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Location & Time info row */}
                          <div
                            className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-border/60 text-xs text-muted-foreground"
                            data-tour={index === 0 ? "tech-detail-ticket-info" : undefined}
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              <MapPin className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                              <Link
                                to={
                                  isDroneReport(report) && report.droneUnitId
                                    ? `/admin/drones/${report.droneUnitId}`
                                    : `/admin/lockers/${report.lockerId}`
                                }
                                className="truncate hover:underline text-foreground hover:text-primary transition-colors"
                              >
                                {isDroneReport(report)
                                  ? `Drone ${report.droneCode ?? `#${report.droneUnitId}`}`
                                  : (report.lockerName ??
                                    `Kiosk #${report.lockerId}`)}
                                {report.boxNumber
                                  ? ` · ${t("admin.maintenance.boxNumber", { number: report.boxNumber })}`
                                  : ""}
                              </Link>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                              <span>
                                {t("admin.maintenance.techDetail.createdAt", {
                                  time: formatDateTime(report.createdAt),
                                })}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                              <span>
                                {t("admin.maintenance.techDetail.slaDue", {
                                  time: formatDateTime(report.slaDueAt),
                                })}
                              </span>
                            </div>
                          </div>

                          <ReportPhotoGroups
                            report={report}
                            variant="stacked"
                            userNames={photoUserNames}
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* TAB 2: ACTIVITY TIMELINE */}
            <TabsContent value="timeline" className="space-y-4 pt-1">
              {Number.isFinite(techId) && techId > 0 && (
                <ActionLogPanel
                  scope={{ actorUserId: techId }}
                  title={t("admin.auditLogs.panelTitle")}
                />
              )}
              <Card className="border border-border/80 shadow-xs" data-tour="tech-detail-timeline">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <History className="w-4 h-4 text-muted-foreground" />
                    {t("admin.maintenance.techDetail.timelineTitle")}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {t("admin.maintenance.techDetail.timelineDesc")}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {techReports.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-8 text-center">
                      {t("admin.maintenance.techDetail.timelineEmpty")}
                    </p>
                  ) : (
                    <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
                      {techReports.slice(0, 10).map((r, idx) => {
                        const isDone = r.status === "RESOLVED";
                        const isRejected = r.status === "REJECTED";
                        return (
                          <div key={idx} className="relative group">
                            <div
                              className={`absolute -left-6 top-1 w-4 h-4 rounded-full border-2 border-background ${
                                isDone ? "bg-emerald-500" : isRejected ? "bg-slate-400" : "bg-blue-500"
                              }`}
                            />
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-foreground">
                                  {isDone
                                    ? t(
                                        "admin.maintenance.techDetail.timelineResolved",
                                        { id: r.id, title: r.title },
                                      )
                                    : isRejected
                                      ? t(
                                          "admin.maintenance.techDetail.timelineRejected",
                                          { id: r.id, title: r.title },
                                        )
                                      : t(
                                        "admin.maintenance.techDetail.timelineInProgress",
                                        { id: r.id, title: r.title },
                                      )}
                                </span>
                                <span className="text-[11px] text-muted-foreground font-mono">
                                  {formatDateTime(
                                    r.resolvedAt || r.assignedAt || r.createdAt,
                                  )}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {t("admin.maintenance.labels.device")}{" "}
                                <span className="text-foreground font-medium">
                                  {r.lockerName ?? `Kiosk #${r.lockerId}`}
                                </span>
                                {r.boxNumber
                                  ? ` · ${t("admin.maintenance.boxNumber", { number: r.boxNumber })}`
                                  : ""}
                              </p>
                              {r.description && (
                                <p className="text-xs text-muted-foreground bg-muted/40 p-2 rounded-md border border-border/40 mt-1">
                                  {cleanDescription(r.description) ||
                                    r.description}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 3: REVIEWS & CSAT */}
            <TabsContent value="reviews" className="space-y-4 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="border border-border/80 shadow-xs md:col-span-1" data-tour="tech-detail-csat">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      {t("admin.maintenance.techDetail.csat")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-center py-4 space-y-2">
                    {perf && perf.ratingCount > 0 ? (
                      <>
                        <div className="text-3xl font-bold tracking-tight text-foreground">
                          {perf.averageRating.toFixed(1)}{" "}
                          <span className="text-sm font-normal text-muted-foreground">
                            / 5.0
                          </span>
                        </div>
                        <div className="flex items-center justify-center gap-1 text-amber-500">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-4 h-4 ${
                                star <= Math.round(perf.averageRating)
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-muted-foreground/30"
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t("admin.maintenance.techDetail.basedOnRatings", {
                            count: perf.ratingCount,
                          })}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="text-3xl font-bold tracking-tight text-muted-foreground">
                          —
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {isLoadingPerf
                            ? t("admin.maintenance.techDetail.loadingRatings")
                            : t("admin.maintenance.techDetail.noRatingsTech")}
                        </p>
                      </>
                    )}
                  </CardContent>
                </Card>

                <Card className="border border-border/80 shadow-xs md:col-span-2" data-tour="tech-detail-ratings">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      {t("admin.maintenance.techDetail.recentRatings")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {perf?.ratings && perf.ratings.length > 0 ? (
                      perf.ratings.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1 text-amber-500">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3 h-3 ${
                                    s <= item.rating
                                      ? "fill-amber-400 text-amber-400"
                                      : "text-muted-foreground/30"
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="text-[11px] text-muted-foreground font-mono">
                              {formatDateTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-foreground font-medium">
                            {item.comment || (
                              <span className="italic text-muted-foreground font-normal">
                                {t("admin.maintenance.techDetail.noComment")}
                              </span>
                            )}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
                        {isLoadingPerf
                          ? t("admin.maintenance.techDetail.loadingRatings")
                          : t("admin.maintenance.techDetail.noRatingsCustomer")}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* TAB 4: PREVENTIVE SCHEDULES ASSIGNED TO THIS TECHNICIAN */}
            <TabsContent value="schedules" className="space-y-4 pt-1">
              {/* Card 1: Thiết bị (Kiosk / Drone) phụ trách định kỳ */}
              <Card className="border border-border/70 shadow-xs" data-tour="tech-detail-schedules">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <CalendarClock className="w-4 h-4 text-orange-600" />
                        {technician.specialty === "DRONE"
                          ? t("admin.maintenance.techDetail.assignedDrones")
                          : t(
                              "admin.maintenance.techDetail.assignedKiosks",
                            )}{" "}
                        ({assignedSchedules.length})
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {t("admin.maintenance.techDetail.assignedDesc")}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {assignedSchedules.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
                      {t("admin.maintenance.techDetail.noSchedules")}
                    </div>
                  ) : (
                    <div className="divide-y divide-border/60">
                      {assignedSchedules.map((s) => {
                        const diffDays = vnCalendarDaysUntil(s.nextDueAt);
                        const overdueDays =
                          s.overdue && (s.overdueDays ?? 0) > 0
                            ? s.overdueDays!
                            : diffDays !== null && diffDays < 0
                              ? Math.abs(diffDays)
                              : 0;
                        const isOverdue = overdueDays > 0;
                        const isDue =
                          !isOverdue &&
                          (Boolean(s.dueToday) ||
                            diffDays === 0 ||
                            Boolean(s.due));

                        return (
                          <div
                            key={s.id}
                            className="py-3 flex items-center justify-between gap-3 flex-wrap"
                          >
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <Link
                                  to={`${s.droneUnitId != null ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?tab=schedules&scheduleId=${s.id}`}
                                  className="font-semibold text-sm text-foreground hover:text-primary hover:underline inline-flex items-center gap-1.5"
                                >
                                  <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
                                    SCH-{s.id}
                                  </span>
                                  {s.title}
                                  <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                </Link>
                                {isOverdue ? (
                                  <Badge className="bg-rose-50 text-rose-700 border-rose-200 text-[10px] font-bold">
                                    {t(
                                      "admin.maintenance.techDetail.overdueDays",
                                      { count: overdueDays },
                                    )}
                                  </Badge>
                                ) : isDue ? (
                                  <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-bold">
                                    {t("admin.maintenance.techDetail.dueToday")}
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] text-blue-600 border-blue-200"
                                  >
                                    {t(
                                      "admin.maintenance.techDetail.daysLeft",
                                      { days: diffDays ?? "" },
                                    )}
                                  </Badge>
                                )}
                                {s.pendingReportId != null && (
                                  <Link
                                    to={`${s.droneUnitId != null ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${s.pendingReportId}`}
                                  >
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-rose-50 text-rose-700 border-rose-200 font-semibold hover:bg-rose-100 cursor-pointer"
                                    >
                                      {t(
                                        "admin.maintenance.techDetail.pendingReport",
                                        { id: s.pendingReportId },
                                      )}
                                    </Badge>
                                  </Link>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
                                {s.droneUnitId != null ? (
                                  <Link
                                    to={`/admin/drones/${s.droneUnitId}`}
                                    className="font-medium text-foreground hover:text-primary hover:underline inline-flex items-center gap-1"
                                  >
                                    Drone {s.droneCode ?? `#${s.droneUnitId}`}
                                    <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                  </Link>
                                ) : (
                                  <Link
                                    to={`/admin/lockers/${s.lockerId}`}
                                    className="font-medium text-foreground hover:text-primary hover:underline inline-flex items-center gap-1"
                                  >
                                    {s.lockerName ?? `Kiosk #${s.lockerId}`}
                                    {s.lockerCode ? ` (${s.lockerCode})` : ""}
                                    <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                  </Link>
                                )}
                                {s.address && <span>· {s.address}</span>}
                                <span>·</span>
                                <span>
                                  <Trans
                                    i18nKey="admin.maintenance.techDetail.interval"
                                    values={{ count: s.intervalDays }}
                                    components={{ b: <strong /> }}
                                  />
                                </span>
                                <span>·</span>
                                <span>
                                  {t("admin.maintenance.techDetail.dueAt")}{" "}
                                  <span className="font-mono text-foreground font-medium">
                                    {s.nextDueAt
                                      ? formatDateTime(s.nextDueAt)
                                      : "—"}
                                  </span>
                                </span>
                              </p>
                              {(s.checklistItems?.length ?? 0) > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {s.checklistItems!.map((chk, i) => (
                                    <span
                                      key={i}
                                      className="text-[10px] px-1.5 py-0.5 rounded bg-muted/60 text-foreground font-medium"
                                    >
                                      ✓ {chk}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Card 2: Lịch Sử Các Đợt Kiểm Tra Đã Hoàn Tất Của KTV */}
              <Card className="border border-border/70 shadow-xs" data-tour="tech-detail-inspections">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <History className="w-4 h-4 text-emerald-600" />
                    {t("admin.maintenance.techDetail.inspectionHistory", {
                      count: technicianInspectionLogs.length,
                    })}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {t("admin.maintenance.techDetail.inspectionHistoryDesc")}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {technicianInspectionLogs.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
                      {t("admin.maintenance.techDetail.noInspections")}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {technicianInspectionLogs.map((log) => (
                        <div
                          key={log.id}
                          className="p-3.5 rounded-xl border border-border/80 bg-background space-y-2"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                              {log.droneUnitId != null ? (
                                <Link
                                  to={`/admin/drones/${log.droneUnitId}`}
                                  className="font-bold text-xs text-foreground hover:text-primary hover:underline inline-flex items-center gap-1"
                                >
                                  Drone {log.droneCode ?? `#${log.droneUnitId}`}
                                  <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                </Link>
                              ) : (
                                <Link
                                  to={`/admin/lockers/${log.lockerId}`}
                                  className="font-bold text-xs text-foreground hover:text-primary hover:underline inline-flex items-center gap-1"
                                >
                                  {log.lockerName ?? `Kiosk #${log.lockerId}`}
                                  <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                </Link>
                              )}
                              {log.createdReportId && (
                                <Link
                                  to={`${log.droneUnitId != null ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${log.createdReportId}`}
                                >
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] text-rose-600 border-rose-200 hover:bg-rose-50 cursor-pointer"
                                  >
                                    {t(
                                      "admin.maintenance.techDetail.incidentReport",
                                      { id: log.createdReportId },
                                    )}
                                  </Badge>
                                </Link>
                              )}
                              {log.scheduleId != null && (
                                <Link
                                  to={`${log.droneUnitId != null ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?tab=schedules&scheduleId=${log.scheduleId}`}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                >
                                  {t("admin.lockers.maintenanceHistory.openInScheduleTab")}
                                  <ExternalLink className="w-3 h-3" />
                                </Link>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-muted-foreground font-medium">
                              {formatDateTime(log.createdAt)}
                            </span>
                          </div>

                          {log.note && (
                            <p className="text-xs text-foreground bg-muted/30 p-2 rounded-md">
                              {log.note}
                            </p>
                          )}

                          <InspectionChecklistResults
                            raw={log.checklistResults}
                          />

                          {log.photoUrls && log.photoUrls.length > 0 && (
                            <div className="flex items-center gap-2 flex-wrap pt-1">
                              {log.photoUrls.map((url, i) => (
                                <div
                                  key={i}
                                  className="w-16 h-16 rounded border overflow-hidden bg-muted cursor-pointer"
                                  onClick={() =>
                                    window.open(
                                      url,
                                      "_blank",
                                      "noopener,noreferrer",
                                    )
                                  }
                                >
                                  <img
                                    src={url}
                                    alt={t("common.photoNumber", {
                                      index: i + 1,
                                    })}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 4. MODALS & DIALOGS (LIGHTBOX, UNASSIGN CONFIRM, ASSIGN)      */}
      {/* ============================================================ */}

      {/* Unassign Confirmation Alert Dialog */}
      <AlertDialog
        open={!!unassignTargetId}
        onOpenChange={(open) => !open && setUnassignTargetId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold">
              {t("admin.maintenance.techDetail.unassignTitle", {
                id: unassignTargetId,
              })}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              {t("admin.maintenance.techDetail.unassignDesc", {
                name: technician.fullName,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">
              {t("button.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmUnassign}
              disabled={isUnassigning}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs"
            >
              {isUnassigning ? (
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
              ) : null}
              {t("admin.maintenance.techDetail.confirmReclaim")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Assign Ticket Dialog for this Technician */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {t("admin.maintenance.techDetail.assignTitle")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              <Trans
                i18nKey="admin.maintenance.techDetail.assignDesc"
                values={{
                  type: technician.specialty === "DRONE" ? "Drone" : "Kiosk",
                  name: technician.fullName,
                  id: technician.id,
                }}
                components={{ b: <strong /> }}
              />
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2" data-tour="tech-detail-assign-list">
            <p className="text-xs text-muted-foreground">
              {t("admin.maintenance.techDetail.assignPick")}
            </p>
            {unassignedReports.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground border rounded-lg bg-muted/20">
                {t("admin.maintenance.techDetail.noUnassigned", {
                  type: technician.specialty === "DRONE" ? "Drone" : "Kiosk",
                })}
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {unassignedReports.map((item) => {
                  const isSelected = selectedReportToAssign === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedReportToAssign(item.id)}
                      className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border hover:border-foreground/30 bg-card"
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold text-foreground">
                        <span>
                          #{item.id} · {item.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground font-mono">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-0.5">
                        {item.description}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-muted-foreground">
                        <MapPin className="w-3 h-3 text-muted-foreground" />
                        <span>
                          {item.lockerName ?? `Kiosk #${item.lockerId}`}
                        </span>
                        {item.boxNumber
                          ? ` · ${t("admin.maintenance.boxNumber", { number: item.boxNumber })}`
                          : ""}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2" data-tour="tech-detail-assign-actions">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAssignDialogOpen(false)}
              className="text-xs"
            >
              {t("button.cancel")}
            </Button>
            <Button
              size="sm"
              onClick={handleAssignSelectedTicket}
              disabled={!selectedReportToAssign || isAssigning}
              className="text-xs bg-primary text-primary-foreground"
            >
              {isAssigning && (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              )}
              {t("admin.maintenance.assign.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Chỉnh sửa số điện thoại KTV */}
      {technician && (
        <Dialog open={editPhoneOpen} onOpenChange={setEditPhoneOpen}>
          <DialogContent className="max-w-sm rounded-xl p-5">
            <DialogHeader className="pb-3 border-b">
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Phone className="w-4 h-4 text-indigo-600" />
                {t("admin.maintenance.techDetail.phoneDialogTitle")}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {technician.fullName} (#{technician.id})
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  {t("admin.maintenance.techDetail.phoneContact")}
                </label>
                <Input
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder={t(
                    "admin.maintenance.techDetail.phonePlaceholder",
                  )}
                  className="h-9 text-xs"
                  autoFocus
                />
                <p className="text-[11px] text-muted-foreground">
                  {t("admin.maintenance.techDetail.phoneHint")}
                </p>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditPhoneOpen(false)}
                className="text-xs"
              >
                {t("button.cancel")}
              </Button>
              <Button
                size="sm"
                onClick={handleSavePhone}
                disabled={isUpdatingUser || !phoneInput.trim()}
                className="text-xs bg-primary text-primary-foreground"
              >
                {isUpdatingUser ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : null}
                {t("common.saveChanges")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* SLA Extension Dialog */}
      {extendSlaReport && (
        <ExtendSlaDialog
          report={extendSlaReport}
          open={!!extendSlaReport}
          onOpenChange={(o) => {
            if (!o) setExtendSlaReport(null);
          }}
          onSuccess={() => {
            refetchReports();
            refetchPerf();
          }}
        />
      )}

      <ConfirmActionDialog
        open={suspendConfirmOpen}
        onOpenChange={setSuspendConfirmOpen}
        title={t("admin.maintenance.techTab.suspendConfirmTitle")}
        description={<p>{t("admin.maintenance.techTab.suspendConfirmDesc", { name: technician.fullName })}</p>}
        actionLabel={t("admin.maintenance.techDetail.suspendTech")}
        destructive
        loading={isUpdatingStatus}
        onConfirm={() => void handleToggleStatus().finally(() => setSuspendConfirmOpen(false))}
      />
    </div>
  );
}
