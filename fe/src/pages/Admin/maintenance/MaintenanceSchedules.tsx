import { useState, useMemo, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { getDroneStatusLabel } from "~/lib/drone-status";
import { AppLoading } from "~/components/ui/app-loading";
import { useTranslation, Trans } from "react-i18next";
import type { TFunction } from "i18next";
import {
  CalendarClock,
  Check,
  Plus,
  Trash2,
  Boxes,
  Plane,
  Info,
  Clock,
  UserCheck,
  CheckCircle2,
  ShieldCheck,
  Hourglass,
  Image as ImageIcon,
  ExternalLink,
  Calendar,
  AlertTriangle,
  Search,
  Filter,
  CheckSquare,
  Wrench,
  Sparkles,
  ClipboardList,
  UserPlus,
  MapPin,
  Building2,
  Navigation,
  DoorOpen,
  Luggage,
  Pencil,
} from "lucide-react";
import { formatDateTime, parseBackendDateTime } from "~/lib/datetime";
import {
  isXlCell,
  isDroneCell,
  isDoorOpen,
  getCellTypeLabel,
  getCellStatusLabel,
  getStatusDotColor,
} from "~/lib/lockerLayoutHelper";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Input } from "~/components/ui/input";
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
import { Textarea } from "~/components/ui/textarea";
import {
  useGetMaintenanceSchedulesQuery,
  useGetLockerStatsQuery,
  useGetLockerLayoutQuery,
  useCreateMaintenanceScheduleMutation,
  useUpdateMaintenanceScheduleMutation,
  useAssignTechnicianToScheduleMutation,
  useCompleteMaintenanceScheduleMutation,
  useDeleteMaintenanceScheduleMutation,
  useGetScheduleInspectionLogsQuery,
  useGetDroneMaintenanceHistoryQuery,
  type MaintenanceScheduleResponse,
  type MaintenanceInspectionLogResponse,
  type CompleteScheduleRequest,
  type InspectionItemVerdict,
} from "~/stores/apis/admin/lockerOps";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import { useGetAllLockersQuery } from "~/stores/apis/admin/lockers";
import { useMapPointDialog } from "~/components/shared/map/MapPointView";
import { useGetDronesQuery } from "~/stores/apis/admin/drones";
import {
  INSPECTION_ITEM_META,
  INSPECTION_STATUS_META,
  backendToVnWallClock,
  vnWallClockToBackendUtc,
} from "./maintenancePhotos";
import { InspectionChecklistResults } from "./InspectionChecklistResults";
import { DeleteReasonDialog } from "~/components/shared/data-table";

/** Checklist soạn mỗi dòng một mục; server tách theo dòng hoặc ';' nên không cho dùng ';' trong mục. */
const parseChecklistLines = (text: string) =>
  Array.from(new Set(text.split("\n").map((line) => line.trim()).filter(Boolean)));

const DAY_MS = 1000 * 60 * 60 * 24;

/** Số ngày (làm tròn lên) từ bây giờ tới mốc backend (UTC); null khi không có/không hợp lệ. */
const daysUntil = (value?: string | null): number | null => {
  const target = parseBackendDateTime(value);
  return target ? Math.ceil((target.getTime() - Date.now()) / DAY_MS) : null;
};

// `value` gửi lên API (giữ nguyên); `labelKey` là khoá i18n, dịch lúc render
const TIME_SLOT_OPTIONS = [
  { value: "08:00 - 11:30", labelKey: "admin.maintenance.schedules.timeSlot.morning" },
  { value: "13:30 - 17:00", labelKey: "admin.maintenance.schedules.timeSlot.afternoon" },
  { value: "18:00 - 21:00", labelKey: "admin.maintenance.schedules.timeSlot.evening" },
  { value: "08:00 - 17:00", labelKey: "admin.maintenance.schedules.timeSlot.office" },
  { value: "Khung giờ linh hoạt", labelKey: "admin.maintenance.schedules.timeSlot.flexible" },
];

const INSPECTION_VERDICTS: InspectionItemVerdict[] = ["PASS", "FAIL", "NA"];

// Nhãn trạng thái ô khi chọn ô hỏng trong biên bản KHÔNG ĐẠT (khoá i18n, dịch lúc render)
const CELL_STATUS_LABEL_KEYS: Record<string, string> = {
  AVAILABLE: "admin.lockers.detail.boxStatus.available",
  RESERVED: "admin.lockers.cell.reserved",
  OCCUPIED: "admin.lockers.detail.boxStatus.occupied",
  FAULT: "admin.lockers.boxStatus.fault",
  OUT_OF_SERVICE: "admin.lockers.boxStatus.outOfService",
  CLEANING: "admin.maintenance.ui.cellStatus.cleaning",
};

// Checklist mẫu điền sẵn vào ô soạn theo ngôn ngữ đang dùng; lưu lên API đúng chữ admin để lại.
const defaultChecklist = (t: TFunction, kind: "kiosk" | "drone"): string[] =>
  t(`admin.maintenance.schedules.defaultChecklist.${kind}`).split("\n");

export function MaintenanceSchedules() {
  const { t } = useTranslation();
  const noAddress = t("admin.maintenance.schedules.noAddress");
  // "Khung giờ linh hoạt" được lưu nguyên văn lên API — chỉ dịch lúc hiển thị
  const displayTimeSlot = (slot: string) =>
    slot === "Khung giờ linh hoạt" ? t("admin.maintenance.schedules.timeSlot.flexible") : slot;
  const { data, isLoading } = useGetMaintenanceSchedulesQuery();
  const { data: statsData } = useGetLockerStatsQuery();
  const { data: allLockersData } = useGetAllLockersQuery({ page: 0, size: 200 });
  const { data: usersData } = useGetAllUsersQuery({ page: 0, size: 1000 });
  const [createSchedule, { isLoading: creating }] = useCreateMaintenanceScheduleMutation();
  const [updateSchedule, { isLoading: updatingSchedule }] = useUpdateMaintenanceScheduleMutation();
  const [completeSchedule, { isLoading: completing }] = useCompleteMaintenanceScheduleMutation();
  const [assignTechnician, { isLoading: isAssigningTech }] = useAssignTechnicianToScheduleMutation();
  const [deleteSchedule] = useDeleteMaintenanceScheduleMutation();

  const [assigningSchedule, setAssigningSchedule] = useState<MaintenanceScheduleResponse | null>(null);
  const [selectedTechToAssign, setSelectedTechToAssign] = useState<number | "">("");

  const schedules = data?.data ?? [];
  const lockers = statsData?.data ?? [];
  const allLockers: any[] = useMemo(() => {
    const raw = allLockersData?.data as any;
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.content)) return raw.content;
    return [];
  }, [allLockersData]);

  const lockerMap = useMemo(() => {
    const map = new Map<number | string, any>();
    for (const l of allLockers) {
      if (l.id != null) map.set(l.id, l);
      if (l.code) map.set(l.code, l);
      if (l.lockerId != null) map.set(l.lockerId, l);
    }
    for (const l of lockers) {
      if (l.lockerId != null && !map.has(l.lockerId)) map.set(l.lockerId, l);
      if (l.code && !map.has(l.code)) map.set(l.code, l);
    }
    return map;
  }, [allLockers, lockers]);

  const { openMap, dialog: mapDialog } = useMapPointDialog();

  /** Bản đồ trong web: có toạ độ tủ thì ghim đúng chỗ, không thì tra theo địa chỉ. */
  const openScheduleMap = (schedule: MaintenanceScheduleResponse) => {
    const locker = lockerMap.get(schedule.lockerId);
    const title = schedule.lockerName || undefined;
    if (typeof locker?.latitude === "number" && typeof locker?.longitude === "number") {
      openMap({ lat: locker.latitude, lng: locker.longitude, title });
    } else {
      openMap({ address: schedule.address || locker?.address || "", title });
    }
  };

  // Danh sách KTV Kiosk (chỉ lọc KTV phụ trách Kiosk, không lấy KTV bảo dưỡng Drone)
  const technicians = useMemo(() => {
    const raw = usersData?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : (raw as { content?: any[] })?.content ?? [];
    return list.filter((u) => {
      const roles: string[] = u.roles ?? [];
      return (
        roles.includes("LOCKER_TECHNICIAN") ||
        roles.includes("ROLE_LOCKER_TECHNICIAN")
      );
    });
  }, [usersData]);

  // Lịch Drone chỉ được giao cho KTV Drone; không dùng chung danh sách KTV tủ.
  const droneTechnicians = useMemo(() => {
    const raw = usersData?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : (raw as { content?: any[] })?.content ?? [];
    return list.filter((u) => {
      const roles: string[] = u.roles ?? [];
      return roles.includes("DRONE_TECHNICIAN") || roles.includes("ROLE_DRONE_TECHNICIAN");
    });
  }, [usersData]);

  const [searchParams] = useSearchParams();
  const subTabParam = searchParams.get("subTab");
  const [subTab, setSubTab] = useState<"kiosk" | "drone">(
    subTabParam === "drone" ? "drone" : "kiosk",
  );
  useEffect(() => {
    if (subTabParam === "kiosk" || subTabParam === "drone") {
      setSubTab(subTabParam);
    }
  }, [subTabParam]);

  // Bộ lọc tìm kiếm & trạng thái
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<"ALL" | "DUE" | "OVERDUE" | "UPCOMING">("ALL");
  const [filterTechnician, setFilterTechnician] = useState<number | "ALL">("ALL");

  // Kiosk Form State mở rộng: bổ sung địa điểm cụ thể và thời gian chi tiết
  const [lockerId, setLockerId] = useState<number | "">("");
  const [title, setTitle] = useState("");
  const [intervalDays, setIntervalDays] = useState(30);
  const [assignedTechnicianId, setAssignedTechnicianId] = useState<number | "">("");
  const [priority, setPriority] = useState<"NORMAL" | "HIGH" | "URGENT">("NORMAL");
  const [firstDueDate, setFirstDueDate] = useState("");
  const [firstDueTime, setFirstDueTime] = useState("09:00");
  const [locationNote, setLocationNote] = useState("");
  const [scheduledTimeSlot, setScheduledTimeSlot] = useState("08:00 - 11:30");
  const [description, setDescription] = useState("");
  const [checklistText, setChecklistText] = useState(() => defaultChecklist(t, "kiosk").join("\n"));
  const checklistLines = useMemo(() => parseChecklistLines(checklistText), [checklistText]);

  // Drone form state
  const [selectedDroneId, setSelectedDroneId] = useState("");
  const { data: dronesData } = useGetDronesQuery();
  const drones = useMemo(() => dronesData?.data ?? [], [dronesData]);
  const [droneTitle, setDroneTitle] = useState("");
  const [droneIntervalDays, setDroneIntervalDays] = useState(14);
  const [droneAssignedTechnicianId, setDroneAssignedTechnicianId] = useState<number | "">("");
  const [dronePriority, setDronePriority] = useState<"NORMAL" | "HIGH" | "URGENT">("NORMAL");
  const [droneFirstDueDate, setDroneFirstDueDate] = useState("");
  const [droneFirstDueTime, setDroneFirstDueTime] = useState("09:00");
  const [droneLocationNote, setDroneLocationNote] = useState("");
  const [droneScheduledTimeSlot, setDroneScheduledTimeSlot] = useState("08:00 - 11:30");
  const [droneDescription, setDroneDescription] = useState("");
  const [droneChecklistText, setDroneChecklistText] = useState(() => defaultChecklist(t, "drone").join("\n"));
  const droneChecklistLines = useMemo(() => parseChecklistLines(droneChecklistText), [droneChecklistText]);

  // Modal states
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: number; title: string } | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<MaintenanceScheduleResponse | null>(null);
  const [inspectingSchedule, setInspectingSchedule] = useState<MaintenanceScheduleResponse | null>(null);
  const [enlargedPhoto, setEnlargedPhoto] = useState<string | null>(null);

  // Sửa lịch (PUT /api/admin/lockers/schedules/{id}); đổi KTV dùng hộp thoại phân công riêng
  const [editingSchedule, setEditingSchedule] = useState<MaintenanceScheduleResponse | null>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    intervalDays: 30,
    priority: "NORMAL",
    description: "",
    checklistText: "",
    locationNote: "",
    scheduledTimeSlot: "",
    dueDate: "",
    dueTime: "",
  });
  const [editOriginalDue, setEditOriginalDue] = useState<{ date: string; time: string } | null>(null);

  // Modal Nghiệm thu Form State
  const [inspectTechId, setInspectTechId] = useState<number | "">("");
  const [inspectNote, setInspectNote] = useState("");
  const [inspectPhotos, setInspectPhotos] = useState<string>("");
  // Lịch có checklist: chấm từng mục PASS/FAIL/NA (mặc định chưa chọn)
  const [inspectItems, setInspectItems] = useState<Record<string, { result: InspectionItemVerdict | null; note: string }>>({});
  // Lịch không có checklist: chọn thẳng Đạt / Không đạt
  const [inspectVerdict, setInspectVerdict] = useState<"PASSED" | "FAILED" | null>(null);
  const [faultBoxId, setFaultBoxId] = useState<number | "">("");
  const [faultReason, setFaultReason] = useState("");

  // Query logs cho schedule đang được xem chi tiết
  const { data: inspectionLogsData, isLoading: isLoadingLogs } = useGetScheduleInspectionLogsQuery(
    selectedSchedule?.id ?? 0,
    { skip: !selectedSchedule }
  );
  const inspectionLogs = inspectionLogsData?.data ?? [];
  const { data: droneHistoryData, isLoading: isLoadingDroneHistory } = useGetDroneMaintenanceHistoryQuery(
    selectedSchedule?.droneUnitId ?? 0,
    { skip: !selectedSchedule?.droneUnitId }
  );
  const droneHistory = droneHistoryData?.data;

  // Lịch drone gắn droneUnitId. Lịch drone cũ từng bị lưu kèm lockerId với tiêu đề "[DRONE-xx] …".
  const isDroneSchedule = (s: { title?: string; lockerId?: number | null; droneUnitId?: number | null }) =>
    s.droneUnitId != null || s.lockerId == null || /^\[DRONE-/i.test(s.title || "");

  // Hạn, vị trí, ca và KTV lấy thẳng từ server; chỉ bổ sung địa chỉ/cửa hàng từ danh sách tủ
  const effectiveSchedules = useMemo(() => {
    return schedules.map((s) => {
      // Fallback cho backend cũ: danh sách Drone đã có lockerId/lockerName từ drone_units.
      // Nhờ vậy vị trí bãi đáp vẫn hiển thị trước khi locker-service được reload.
      const droneInfo = s.droneUnitId != null
        ? drones.find((d) => d.id === s.droneUnitId || d.code === s.droneCode)
        : null;
      const linkedLockerId = s.lockerId ?? droneInfo?.lockerId ?? null;
      const lockerInfo = linkedLockerId
        ? lockerMap.get(linkedLockerId)
        : (s.lockerCode ? lockerMap.get(s.lockerCode) : null);

      // Không tự điền địa chỉ: tủ chưa có địa chỉ thì hiển thị "Chưa có địa chỉ"
      const resolvedAddress = s.address || lockerInfo?.address || null;
      // Chỉ hiện tên cửa hàng khi danh sách tủ thực sự trả về
      const resolvedStoreName: string | null = lockerInfo?.storeName || null;

      return {
        ...s,
        lockerId: linkedLockerId ?? s.lockerId,
        lockerName: s.lockerName ?? droneInfo?.lockerName ?? lockerInfo?.name ?? null,
        lockerCode: s.lockerCode ?? lockerInfo?.code ?? null,
        address: resolvedAddress,
        storeName: resolvedStoreName,
      };
    });
  }, [schedules, lockerMap, drones]);

  // ---- Biên bản kiểm tra đang mở ----
  const inspectChecklist = inspectingSchedule?.checklistItems ?? [];
  const inspectHasChecklist = inspectChecklist.length > 0;
  const inspectUnanswered = inspectChecklist.filter((label) => !inspectItems[label]?.result).length;
  // Một mục FAIL ⇒ KHÔNG ĐẠT (server cũng suy như vậy); còn mục chưa chấm ⇒ chưa có kết luận
  const inspectOutcome: "PASSED" | "FAILED" | null = inspectHasChecklist
    ? inspectChecklist.some((label) => inspectItems[label]?.result === "FAIL")
      ? "FAILED"
      : inspectUnanswered === 0
        ? "PASSED"
        : null
    : inspectVerdict;
  // Chỉ lịch của tủ mới mở phiếu + báo ô hỏng khi KHÔNG ĐẠT
  const inspectLockerId =
    inspectingSchedule && !isDroneSchedule(inspectingSchedule) ? inspectingSchedule.lockerId : null;
  const { data: inspectLayoutData } = useGetLockerLayoutQuery(inspectLockerId ?? 0, {
    skip: !inspectLockerId || inspectOutcome !== "FAILED",
  });
  const inspectCells = inspectLayoutData?.data?.cells ?? [];

  const kioskSchedules = useMemo(
    () =>
      effectiveSchedules
        .filter((s) => !isDroneSchedule(s))
        .sort((a, b) => {
          // Phiếu bảo trì đột xuất (intervalDays === 0) mới tạo hiển thị trước để Admin/KTV thấy ngay
          const adHocA = (a.intervalDays ?? 0) <= 0 ? 1 : 0;
          const adHocB = (b.intervalDays ?? 0) <= 0 ? 1 : 0;
          if (adHocA !== adHocB) return adHocB - adHocA;
          if (adHocA === 1) {
            const createdA = parseBackendDateTime(a.createdAt)?.getTime() ?? 0;
            const createdB = parseBackendDateTime(b.createdAt)?.getTime() ?? 0;
            return createdB - createdA;
          }
          return 0;
        }),
    [effectiveSchedules]
  );

  const droneSchedules = useMemo(
    () => effectiveSchedules
      .filter((s) => isDroneSchedule(s))
      .sort((a, b) => {
        // Hoạt động gần nhất đứng trước: ưu tiên lần hoàn tất gần nhất,
        // sau đó đến thời điểm cập nhật hồ sơ lịch.
        const activityAt = (schedule: MaintenanceScheduleResponse) => {
          const lastDone = parseBackendDateTime(schedule.lastDoneAt)?.getTime() ?? 0;
          const created = parseBackendDateTime(schedule.createdAt)?.getTime() ?? 0;
          return lastDone || created;
        };
        return activityAt(b) - activityAt(a);
      }),
    [effectiveSchedules]
  );

  // Thống kê KPIs cho Kiosk
  const kioskStats = useMemo(() => {
    let dueCount = 0;
    let overdueCount = 0;
    let healthyCount = 0;

    kioskSchedules.forEach((s) => {
      const diffDays = daysUntil(s.nextDueAt);
      if (diffDays === null) return;
      if (diffDays < 0) {
        overdueCount++;
      } else if (diffDays <= 1 || s.due) {
        dueCount++;
      } else {
        healthyCount++;
      }
    });

    const total = kioskSchedules.length;
    const complianceRate = total > 0 ? Math.round(((total - overdueCount) / total) * 100) : 100;

    return { total, dueCount, overdueCount, healthyCount, complianceRate };
  }, [kioskSchedules]);

  const droneStats = useMemo(() => {
    let dueCount = 0;
    let overdueCount = 0;
    let healthyCount = 0;

    droneSchedules.forEach((s) => {
      const diffDays = daysUntil(s.nextDueAt);
      if (diffDays === null) return;
      if (diffDays < 0) overdueCount++;
      else if (diffDays <= 1 || s.due) dueCount++;
      else healthyCount++;
    });

    const total = droneSchedules.length;
    const complianceRate = total > 0 ? Math.round(((total - overdueCount) / total) * 100) : 100;
    return { total, dueCount, overdueCount, healthyCount, complianceRate };
  }, [droneSchedules]);

  // Bộ lọc danh sách kế hoạch Kiosk
  const filteredKioskSchedules = useMemo(() => {
    return kioskSchedules.filter((s) => {
      // 1. Tìm kiếm từ khóa: hỗ trợ tìm theo tên kế hoạch, tên Kiosk, mã tủ, KTV, địa chỉ, cửa hàng, vị trí đặt tủ
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = s.title.toLowerCase().includes(q);
        const matchLockerName = (s.lockerName || "").toLowerCase().includes(q);
        const matchLockerCode = (s.lockerCode || "").toLowerCase().includes(q);
        const matchTech = (s.assignedTechnicianName || "").toLowerCase().includes(q);
        const matchAddress = (s.address || "").toLowerCase().includes(q);
        const matchStore = (s.storeName || "").toLowerCase().includes(q);
        const matchLocNote = (s.locationNote || "").toLowerCase().includes(q);
        if (!matchTitle && !matchLockerName && !matchLockerCode && !matchTech && !matchAddress && !matchStore && !matchLocNote) return false;
      }

      // 2. Lọc theo KTV
      if (filterTechnician !== "ALL") {
        if (s.assignedTechnicianId !== filterTechnician) return false;
      }

      // 3. Lọc theo trạng thái
      const diffDays = filterStatus !== "ALL" ? daysUntil(s.nextDueAt) : null;
      if (diffDays !== null) {
        if (filterStatus === "OVERDUE") {
          return diffDays < 0;
        } else if (filterStatus === "DUE") {
          return diffDays >= 0 && (diffDays <= 1 || s.due === true);
        } else if (filterStatus === "UPCOMING") {
          return diffDays > 1;
        }
      }

      return true;
    });
  }, [kioskSchedules, searchQuery, filterTechnician, filterStatus]);

  const activeSchedules = subTab === "kiosk" ? filteredKioskSchedules : droneSchedules;

  // Bấm mục mẫu ⇒ thêm/bỏ đúng một dòng trong checklist đang soạn
  const toggleChecklist = (item: string) => {
    setChecklistText((prev) => {
      const lines = parseChecklistLines(prev);
      return (lines.includes(item) ? lines.filter((i) => i !== item) : [...lines, item]).join("\n");
    });
  };

  const toggleDroneChecklist = (item: string) => {
    setDroneChecklistText((prev) => {
      const lines = parseChecklistLines(prev);
      return (lines.includes(item) ? lines.filter((i) => i !== item) : [...lines, item]).join("\n");
    });
  };

  const create = async () => {
    if (subTab === "kiosk") {
      if (!lockerId || !title.trim()) {
        toast.error(t("admin.maintenance.schedules.toast.missingKioskInfo"), {
          description: t("admin.maintenance.schedules.toast.missingKioskInfoDesc"),
        });
        return;
      }

      if (checklistLines.some((line) => line.includes(";"))) {
        toast.error(t("admin.maintenance.schedules.toast.invalidChecklist"), {
          description: t("admin.maintenance.schedules.toast.invalidChecklistDesc"),
        });
        return;
      }

      // Admin chọn giờ VN; backend so nextDueAt với now() UTC ⇒ đổi sang UTC trước khi gửi
      const finalFirstDueDate = firstDueDate ? vnWallClockToBackendUtc(firstDueDate, firstDueTime) : undefined;

      const createdResp = await act(
        () =>
          createSchedule({
            lockerId: Number(lockerId),
            title: title.trim(),
            intervalDays,
            assignedTechnicianId: assignedTechnicianId ? Number(assignedTechnicianId) : undefined,
            priority,
            description: description.trim() || undefined,
            checklist: checklistLines.length > 0 ? checklistLines.join("\n") : undefined,
            firstDueDate: finalFirstDueDate,
            locationNote: locationNote.trim() || undefined,
            scheduledTimeSlot: scheduledTimeSlot || undefined,
          }).unwrap(),
        {
          title: t("admin.maintenance.schedules.toast.createKioskSuccess"),
          desc: t("admin.maintenance.schedules.toast.createKioskSuccessDesc", { days: intervalDays }),
        },
        {
          title: t("admin.maintenance.schedules.toast.createKioskFailed"),
          desc: t("admin.maintenance.schedules.toast.checkInfoRetry"),
        },
      );
      // Lỗi ⇒ giữ nguyên form để sửa và gửi lại
      if (!createdResp) return;

      setTitle("");
      setLockerId("");
      setIntervalDays(30);
      setAssignedTechnicianId("");
      setPriority("NORMAL");
      setDescription("");
      setLocationNote("");
      setScheduledTimeSlot("08:00 - 11:30");
      setFirstDueDate("");
      setFirstDueTime("09:00");
      setChecklistText(defaultChecklist(t, "kiosk").join("\n"));
    } else {
      const drone = drones.find((d) => String(d.id) === selectedDroneId);
      if (!drone || !droneTitle.trim()) {
        toast.error(t("admin.maintenance.schedules.toast.missingDroneInfo"), {
          description: t("admin.maintenance.schedules.toast.missingDroneInfoDesc"),
        });
        return;
      }
      if (droneChecklistLines.some((line) => line.includes(";"))) {
        toast.error(t("admin.maintenance.schedules.toast.invalidChecklist"), {
          description: t("admin.maintenance.schedules.toast.invalidChecklistDesc"),
        });
        return;
      }
      const createdDrone = await act(
        () =>
          createSchedule({
            droneUnitId: drone.id,
            title: droneTitle.trim(),
            intervalDays: droneIntervalDays,
            assignedTechnicianId: droneAssignedTechnicianId === "" ? undefined : Number(droneAssignedTechnicianId),
            priority: dronePriority,
            description: droneDescription.trim() || undefined,
            checklist: droneChecklistLines.length > 0 ? droneChecklistLines.join("\n") : undefined,
            firstDueDate: droneFirstDueDate ? vnWallClockToBackendUtc(droneFirstDueDate, droneFirstDueTime) : undefined,
            locationNote: droneLocationNote.trim() || undefined,
            scheduledTimeSlot: droneScheduledTimeSlot || undefined,
          }).unwrap(),
        {
          title: t("admin.maintenance.schedules.toast.createDroneSuccess"),
          desc: t("admin.maintenance.schedules.toast.createDroneSuccessDesc", { days: droneIntervalDays, code: drone.code }),
        },
        {
          title: t("admin.maintenance.schedules.toast.createDroneFailed"),
          desc: t("admin.maintenance.schedules.toast.checkInfo"),
        },
      );
      // Lỗi ⇒ giữ nguyên form để sửa và gửi lại
      if (!createdDrone) return;

      setDroneTitle("");
      setDroneIntervalDays(14);
      setDroneAssignedTechnicianId("");
      setDronePriority("NORMAL");
      setDroneFirstDueDate("");
      setDroneFirstDueTime("09:00");
      setDroneLocationNote("");
      setDroneScheduledTimeSlot("08:00 - 11:30");
      setDroneDescription("");
      setDroneChecklistText(defaultChecklist(t, "drone").join("\n"));
    }
  };

  const openInspectionModal = (s: MaintenanceScheduleResponse) => {
    setInspectingSchedule(s);
    setInspectTechId(s.assignedTechnicianId || "");
    setInspectNote("");
    setInspectPhotos("");
    setInspectItems({});
    setInspectVerdict(null);
    setFaultBoxId("");
    setFaultReason("");
  };

  const setInspectItem = (label: string, patch: Partial<{ result: InspectionItemVerdict | null; note: string }>) =>
    setInspectItems((prev) => ({
      ...prev,
      [label]: { result: prev[label]?.result ?? null, note: prev[label]?.note ?? "", ...patch },
    }));

  const submitInspection = async () => {
    if (!inspectingSchedule) return;
    if (inspectHasChecklist && inspectUnanswered > 0) {
      toast.error(t("admin.maintenance.schedules.toast.checklistIncomplete"), {
        description: t("admin.maintenance.schedules.toast.checklistIncompleteDesc", { count: inspectUnanswered }),
      });
      return;
    }
    if (!inspectOutcome) {
      toast.error(t("admin.maintenance.schedules.toast.noOutcome"), { description: t("admin.maintenance.schedules.toast.noOutcomeDesc") });
      return;
    }
    const photoList = inspectPhotos
      .split("\n")
      .map((p) => p.trim())
      .filter((p) => p.startsWith("http"));
    const failed = inspectOutcome === "FAILED";

    const payload: CompleteScheduleRequest = {
      technicianId: inspectTechId ? Number(inspectTechId) : undefined,
      technicianName: inspectTechId
        ? [...technicians, ...droneTechnicians].find((tech) => tech.id === Number(inspectTechId))?.fullName
        : undefined,
      // Có checklist ⇒ gửi từng mục, server tự suy kết quả; không có ⇒ gửi status cũ
      ...(inspectHasChecklist
        ? {
            items: inspectChecklist.map((label) => ({
              label,
              result: inspectItems[label].result as InspectionItemVerdict,
              note: inspectItems[label].note.trim() || undefined,
            })),
          }
        : { status: inspectOutcome }),
      note: inspectNote.trim() || undefined,
      photoUrls: photoList.length > 0 ? photoList : undefined,
      faultBoxId: failed && faultBoxId !== "" ? Number(faultBoxId) : undefined,
      faultReason: failed ? faultReason.trim() || undefined : undefined,
    };

    try {
      const res = await completeSchedule({ id: inspectingSchedule.id, data: payload }).unwrap();
      const updated = res.data;
      if (updated?.lastResult === "FAILED" && updated.pendingReportId) {
        toast.warning(t("admin.maintenance.schedules.toast.recordedFailed", { title: inspectingSchedule.title }), {
          // Ô đã có phiếu mở ⇒ server gộp vào phiếu đó thay vì mở phiếu mới
          description: t("admin.maintenance.schedules.toast.recordedFailedPendingDesc", { id: updated.pendingReportId }),
        });
      } else {
        toast.success(
          updated?.lastResult === "FAILED"
            ? t("admin.maintenance.schedules.toast.recordedFailed", { title: inspectingSchedule.title })
            : t("admin.maintenance.schedules.toast.recordedPassed", { title: inspectingSchedule.title }),
          { description: t("admin.maintenance.schedules.toast.nextDueDesc", { date: formatDateTime(updated?.nextDueAt) }) },
        );
      }
      setInspectingSchedule(null);
    } catch (err: any) {
      // Giữ hộp thoại để sửa (CHECKLIST_INCOMPLETE, FAULT_BOX_NOT_IN_LOCKER, SCHEDULE_PENDING_REPORT…)
      toast.error(t("admin.maintenance.schedules.toast.saveInspectionFailed"), {
        description: err?.data?.message || err?.message || t("admin.maintenance.schedules.toast.checkInfo"),
      });
    }
  };

  const handleOpenAssignModal = (s: MaintenanceScheduleResponse) => {
    setAssigningSchedule(s);
    setSelectedTechToAssign(s.assignedTechnicianId ?? "");
  };

  const handleSaveTechnicianAssignment = async () => {
    if (!assigningSchedule) return;
    const techId = selectedTechToAssign === "" ? null : Number(selectedTechToAssign);
    const techName = techId
      ? [...technicians, ...droneTechnicians].find((tech) => tech.id === techId)?.fullName ??
        t("admin.maintenance.schedules.labels.techNumber", { id: techId })
      : null;

    try {
      await assignTechnician({
        id: assigningSchedule.id,
        technicianId: techId,
      }).unwrap();
      toast.success(
        techId === null
          ? t("admin.maintenance.schedules.toast.unassigned")
          : t("admin.maintenance.schedules.toast.assigned", { name: techName })
      );
      setAssigningSchedule(null);
    } catch (err: any) {
      // Giữ hộp thoại mở để chọn lại (VD TECHNICIAN_ROLE_REQUIRED: lịch drone cần KTV drone)
      toast.error(t("admin.maintenance.schedules.toast.assignFailed"), {
        description: err?.data?.message || err?.message || t("common.pleaseRetry"),
      });
    }
  };

  const openEditModal = (s: MaintenanceScheduleResponse) => {
    const due = backendToVnWallClock(s.nextDueAt);
    setEditOriginalDue(due);
    setEditForm({
      title: s.title ?? "",
      intervalDays: s.intervalDays ?? 30,
      priority: s.priority || "NORMAL",
      description: s.description ?? "",
      checklistText: (s.checklistItems ?? []).join("\n"),
      locationNote: s.locationNote ?? "",
      scheduledTimeSlot: s.scheduledTimeSlot ?? "",
      dueDate: due?.date ?? "",
      dueTime: due?.time ?? "09:00",
    });
    setEditingSchedule(s);
  };

  const submitEdit = async () => {
    if (!editingSchedule) return;
    const title = editForm.title.trim();
    if (!title) {
      toast.error(t("admin.maintenance.schedules.toast.planNameRequired"));
      return;
    }
    if (!Number.isInteger(editForm.intervalDays) || editForm.intervalDays < 0 || editForm.intervalDays > 365) {
      toast.error(t("admin.maintenance.schedules.toast.intervalRange"));
      return;
    }
    const lines = parseChecklistLines(editForm.checklistText);
    if (lines.some((line) => line.includes(";"))) {
      toast.error(t("admin.maintenance.schedules.toast.invalidChecklist"), {
        description: t("admin.maintenance.schedules.toast.invalidChecklistDesc"),
      });
      return;
    }
    // Chỉ gửi hạn mới khi admin đổi ngày/giờ — gửi lại sẽ reset nhắc hạn phía server
    const dueChanged =
      editForm.dueDate !== "" &&
      (editForm.dueDate !== editOriginalDue?.date || editForm.dueTime !== editOriginalDue?.time);
    const firstDueDate = dueChanged ? vnWallClockToBackendUtc(editForm.dueDate, editForm.dueTime) : undefined;
    if (dueChanged && !firstDueDate) {
      toast.error(t("admin.maintenance.schedules.toast.invalidNextDue"));
      return;
    }

    try {
      await updateSchedule({
        id: editingSchedule.id,
        data: {
          title,
          intervalDays: editForm.intervalDays,
          priority: editForm.priority,
          description: editForm.description.trim(),
          checklist: lines.join("\n"),
          locationNote: editForm.locationNote.trim(),
          scheduledTimeSlot: editForm.scheduledTimeSlot,
          ...(firstDueDate ? { firstDueDate } : {}),
        },
      }).unwrap();
      toast.success(t("admin.maintenance.schedules.toast.updated"), { description: t("admin.maintenance.schedules.toast.updatedDesc", { title }) });
      setEditingSchedule(null);
    } catch (err: any) {
      // Giữ hộp thoại để sửa lại
      toast.error(t("admin.maintenance.schedules.toast.updateFailed"), {
        description: err?.data?.message || err?.message || t("admin.maintenance.schedules.toast.checkInfo"),
      });
    }
  };

  const act = async (
    fn: () => Promise<unknown>,
    ok: { title: string; desc?: string },
    fail: { title: string; desc?: string },
  ) => {
    try {
      const res = await fn();
      toast.success(ok.title, { description: ok.desc });
      return res;
    } catch (err: any) {
      toast.error(fail.title, {
        description: err?.data?.message || err?.message || fail.desc || t("admin.maintenance.schedules.toast.actionFailed"),
      });
      return null;
    }
  };

  const getRemainingDaysInfo = (nextDueAtStr?: string | null) => {
    const diffDays = daysUntil(nextDueAtStr);
    if (diffDays === null) return null;

    if (diffDays < 0) {
      return {
        text: t("admin.maintenance.schedules.remaining.overdueDays", { days: Math.abs(diffDays) }),
        isOverdue: true,
        days: diffDays,
      };
    } else if (diffDays === 0) {
      return {
        text: t("admin.maintenance.schedules.remaining.dueToday"),
        isOverdue: true,
        days: 0,
      };
    } else if (diffDays === 1) {
      return {
        text: t("admin.maintenance.schedules.remaining.oneDayLeft"),
        isOverdue: false,
        days: 1,
      };
    } else {
      return {
        text: t("admin.maintenance.schedules.remaining.daysLeft", { days: diffDays }),
        isOverdue: false,
        days: diffDays,
      };
    }
  };

  const getPriorityBadge = (p?: string | null) => {
    switch (p) {
      case "URGENT":
        return <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[10px]">{t("admin.maintenance.schedules.priority.urgent")}</Badge>;
      case "HIGH":
        return <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px]">{t("admin.maintenance.schedules.priority.high")}</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.priority.normal")}</Badge>;
    }
  };

  const getStatusBadge = (status?: string | null) => {
    switch (status) {
      case "PASSED":
        return (
          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs font-semibold">
            {t("admin.maintenance.ui.inspection.passed")}
          </Badge>
        );
      case "ATTENTION":
        return (
          <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-xs font-semibold">
            {t("admin.maintenance.ui.inspection.attention")}
          </Badge>
        );
      case "DEFECT_DETECTED":
        return (
          <Badge className="bg-rose-50 text-rose-700 border-rose-200 text-xs font-semibold">
            {t("admin.maintenance.ui.inspection.defect")}
          </Badge>
        );
      case "FAILED":
        return (
          <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-xs font-semibold">
            {t("admin.maintenance.ui.inspection.failed")}
          </Badge>
        );
      default:
        return <Badge variant="outline" className="text-xs">{t("admin.maintenance.ui.inspection.recorded")}</Badge>;
    }
  };

  return (
    <Card className="border border-border/80 shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-emerald-600" />
              {t("admin.maintenance.schedules.header.title")}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              {t("admin.maintenance.schedules.header.description")}
            </CardDescription>
          </div>

          {/* Sub-Tabs Phân tách Kiosk và Drone */}
          <div className="flex items-center gap-1.5 p-1 bg-muted rounded-lg border border-border/60" data-tour="maintenance-sched-subtabs">
            <button
              type="button"
              onClick={() => setSubTab("kiosk")}
              data-tour="maintenance-sched-subtab-kiosk"
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                subTab === "kiosk"
                  ? "bg-background text-foreground shadow-xs border border-border/80"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Boxes className="w-3.5 h-3.5 text-orange-500" />
              <span>{t("admin.maintenance.schedules.header.kioskTab", { count: kioskSchedules.length })}</span>
              <Badge variant="outline" className="text-[9px] px-1 py-0 bg-orange-50 text-orange-700 border-orange-200">
                {t("admin.maintenance.schedules.header.kioskTabBadge")}
              </Badge>
            </button>
            <button
              type="button"
              onClick={() => setSubTab("drone")}
              data-tour="maintenance-sched-subtab-drone"
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                subTab === "drone"
                  ? "bg-background text-foreground shadow-xs border border-border/80"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Plane className="w-3.5 h-3.5 text-blue-500" />
              <span>{t("admin.maintenance.schedules.header.droneTab", { count: droneSchedules.length })}</span>
              <Badge variant="outline" className="text-[9px] px-1 py-0 bg-blue-50 text-blue-700 border-blue-200">
                {t("admin.maintenance.schedules.header.droneTabBadge")}
              </Badge>
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* THANH KPI THỐNG KÊ KIỂM TRA ĐỊNH KỲ KIOSK */}
        {subTab === "kiosk" && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-muted/30 border border-border/60 text-xs" data-tour="maintenance-sched-kpis">
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-muted-foreground block font-medium">{t("admin.maintenance.schedules.kpi.kioskTotal")}</span>
              <span className="text-lg font-bold text-foreground mt-0.5 block">{kioskStats.total}</span>
              <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.kioskTotalHint")}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-muted-foreground block font-medium flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" /> {t("admin.maintenance.schedules.kpi.dueToday")}
              </span>
              <span className="text-lg font-bold text-amber-600 mt-0.5 block">{kioskStats.dueCount}</span>
              <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.kioskDueHint")}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-muted-foreground block font-medium flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> {t("admin.maintenance.schedules.kpi.overdue")}
              </span>
              <span className="text-lg font-bold text-rose-600 mt-0.5 block">{kioskStats.overdueCount}</span>
              <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.kioskOverdueHint")}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-muted-foreground block font-medium flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> {t("admin.maintenance.schedules.kpi.onTimeRate")}
              </span>
              <span className="text-lg font-bold text-emerald-600 mt-0.5 block">{kioskStats.complianceRate}%</span>
              <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.kioskOnTimeHint")}</span>
            </div>
          </div>
        )}

        {/* SUBTAB 1: PHẦN KIOSK - FORM TẠO LỊCH MỞ RỘNG */}
        {subTab === "kiosk" && (
          <div className="p-3.5 rounded-xl bg-orange-50/40 border border-orange-200/70 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-orange-950 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-orange-600" /> {t("admin.maintenance.schedules.form.kioskTitle")}
              </span>
              <span className="text-[11px] text-orange-800">{t("admin.maintenance.schedules.form.recommendedInterval")}</span>
            </div>

            {/* Preview thông tin địa chỉ Kiosk khi được chọn */}
            {lockerId && (
              (() => {
                const targetLocker = lockerMap.get(Number(lockerId));
                return (
                  <div className="p-2.5 rounded-lg bg-emerald-50/90 border border-emerald-200 text-xs flex items-center justify-between gap-2 text-emerald-950 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="font-semibold">{t("admin.maintenance.schedules.form.selectedAddress")}</span>
                      <span className="text-emerald-900 font-medium">
                        {targetLocker?.address || noAddress}
                      </span>
                      {targetLocker?.storeName && (
                        <Badge variant="outline" className="text-[10px] bg-white text-emerald-800 border-emerald-300">
                          🏢 {targetLocker.storeName}
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-emerald-700 italic">
                      {t("admin.maintenance.schedules.form.addressAttachNote")}
                    </span>
                  </div>
                );
              })()
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" data-tour="maintenance-sched-form">
              {/* Chọn Kiosk */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t("admin.maintenance.schedules.form.kioskDevice")} <span className="text-rose-500">*</span>
                </label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80 font-medium"
                  value={lockerId}
                  onChange={(e) => setLockerId(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">{t("admin.maintenance.schedules.form.selectKiosk")}</option>
                  {(allLockers.length > 0 ? allLockers : lockers).map((l: any) => {
                    const id = l.id ?? l.lockerId;
                    const addr = l.address || "";
                    return (
                      <option key={id} value={id}>
                        {l.name} ({l.code}){addr ? ` — 📍 ${addr}` : ""}
                      </option>
                    );
                  })}
                </select>
                {lockerId && lockerMap.get(Number(lockerId)) && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-teal-50 border border-teal-200 text-xs text-teal-900 mt-0.5">
                    <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>
                      <strong>{t("admin.maintenance.schedules.labels.baseLocation")}</strong>{" "}
                      {lockerMap.get(Number(lockerId))?.address || noAddress}
                      {lockerMap.get(Number(lockerId))?.storeName ? ` · ${lockerMap.get(Number(lockerId))?.storeName}` : ""}
                    </span>
                  </div>
                )}
              </div>

              {/* Tên Kế hoạch */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t("admin.maintenance.schedules.form.planName")} <span className="text-rose-500">*</span>
                </label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("admin.maintenance.schedules.form.kioskPlanPlaceholder")}
                  className="h-9 text-xs"
                />
              </div>

              {/* KTV Phụ Trách */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t("admin.maintenance.schedules.form.technician")}
                </label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={assignedTechnicianId}
                  onChange={(e) => setAssignedTechnicianId(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">{t("admin.maintenance.schedules.form.unassignedWaiting")}</option>
                  {technicians.map((tech) => (
                    <option key={tech.id} value={tech.id}>
                      {tech.fullName} ({t("admin.maintenance.schedules.labels.techNumber", { id: tech.id })})
                    </option>
                  ))}
                </select>
              </div>

              {/* Chu kỳ ngày */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold">
                  {t("admin.maintenance.schedules.form.intervalDays")} <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(Number(e.target.value) || 1)}
                  className="h-9 text-xs"
                />
              </div>

              {/* Mức độ ưu tiên */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold">{t("admin.maintenance.schedules.form.priority")}</label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                >
                  <option value="NORMAL">{t("admin.maintenance.schedules.form.priorityNormalStation")}</option>
                  <option value="HIGH">{t("admin.maintenance.schedules.form.priorityHighStation")}</option>
                  <option value="URGENT">{t("admin.maintenance.schedules.form.priorityUrgentStation")}</option>
                </select>
              </div>

              {/* Vị trí đặt tủ cụ thể (Floor / Zone / Spot) */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-emerald-600" />
                  {t("admin.maintenance.schedules.form.locationInBuilding")}
                </label>
                <Input
                  value={locationNote}
                  onChange={(e) => setLocationNote(e.target.value)}
                  placeholder={t("admin.maintenance.schedules.form.locationPlaceholder")}
                  className="h-9 text-xs"
                />
              </div>

              {/* Ngày bắt đầu kiểm tra đầu tiên */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-blue-600" />
                  {t("admin.maintenance.schedules.form.firstDueDate")}
                </label>
                <Input
                  type="date"
                  value={firstDueDate}
                  onChange={(e) => setFirstDueDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              {/* Giờ bắt đầu cụ thể */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1">
                  <Clock className="w-3 h-3 text-blue-600" />
                  {t("admin.maintenance.schedules.form.firstDueTime")}
                </label>
                <Input
                  type="time"
                  value={firstDueTime}
                  onChange={(e) => setFirstDueTime(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              {/* Khung giờ / Ca kiểm tra khuyến nghị */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1">
                  <Hourglass className="w-3 h-3 text-amber-600" />
                  {t("admin.maintenance.schedules.form.timeSlot")}
                </label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={scheduledTimeSlot}
                  onChange={(e) => setScheduledTimeSlot(e.target.value)}
                >
                  <option value="08:00 - 11:30">{t("admin.maintenance.schedules.timeSlot.morningOffPeak")}</option>
                  <option value="13:30 - 17:00">{t("admin.maintenance.schedules.timeSlot.afternoon")}</option>
                  <option value="18:00 - 21:00">{t("admin.maintenance.schedules.timeSlot.evening")}</option>
                  <option value="08:00 - 17:00">{t("admin.maintenance.schedules.timeSlot.office")}</option>
                  <option value="Khung giờ linh hoạt">{t("admin.maintenance.schedules.timeSlot.flexible")}</option>
                </select>
              </div>
            </div>

            {/* Checklist: mỗi dòng một mục, KTV chấm Đạt / Không đạt / Không áp dụng từng mục */}
            <div className="space-y-1.5 pt-1" data-tour="maintenance-sched-checklist">
              <label className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1">
                <CheckSquare className="w-3.5 h-3.5 text-orange-600" />
                {t("admin.maintenance.schedules.form.checklistLabel", { count: checklistLines.length })}
              </label>
              <Textarea
                rows={Math.min(8, Math.max(3, checklistLines.length + 1))}
                value={checklistText}
                onChange={(e) => setChecklistText(e.target.value)}
                placeholder={t("admin.maintenance.schedules.form.checklistPlaceholder")}
                className="text-xs bg-background"
              />
              <p className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.form.quickToggle")}</p>
              <div className="flex flex-wrap gap-1.5">
                {defaultChecklist(t, "kiosk").map((item) => {
                  const isChecked = checklistLines.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleChecklist(item)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                        isChecked
                          ? "bg-orange-100 text-orange-900 border-orange-300 font-semibold"
                          : "bg-background text-muted-foreground border-border/80 hover:border-orange-300"
                      }`}
                    >
                      {isChecked ? "✓ " : "+ "}
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hướng dẫn chi tiết SOP */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-muted-foreground font-semibold">
                {t("admin.maintenance.schedules.form.sopLabel")}
              </label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("admin.maintenance.schedules.form.sopPlaceholder")}
                className="h-9 text-xs"
              />
            </div>

            <div className="flex justify-end pt-1">
              <Button
                onClick={create}
                disabled={creating}
                data-tour="maintenance-sched-create"
                className="h-9 text-xs bg-orange-600 hover:bg-orange-700 text-white gap-1.5"
              >
                <Plus className="w-4 h-4" /> {creating ? t("admin.maintenance.schedules.form.creating") : t("admin.maintenance.schedules.form.createKiosk")}
              </Button>
            </div>
          </div>
        )}

        {/* SUBTAB 2: PHẦN DRONE */}
        {subTab === "drone" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-blue-50/40 border border-blue-200/80 text-xs" data-tour="maintenance-sched-drone-kpis">
              <div className="p-2.5 rounded-lg bg-background border border-blue-200/80">
                <span className="text-blue-900/70 block font-medium">{t("admin.maintenance.schedules.kpi.droneTotal")}</span>
                <span className="text-lg font-bold text-blue-950 mt-0.5 block">{droneStats.total}</span>
                <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.droneTotalHint")}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-background border border-blue-200/80">
                <span className="text-blue-900/70 block font-medium flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-blue-600" /> {t("admin.maintenance.schedules.kpi.dueToday")}
                </span>
                <span className="text-lg font-bold text-blue-600 mt-0.5 block">{droneStats.dueCount}</span>
                <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.droneDueHint")}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-background border border-blue-200/80">
                <span className="text-blue-900/70 block font-medium flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> {t("admin.maintenance.schedules.kpi.overdue")}
                </span>
                <span className="text-lg font-bold text-rose-600 mt-0.5 block">{droneStats.overdueCount}</span>
                <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.droneOverdueHint")}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-background border border-blue-200/80">
                <span className="text-blue-900/70 block font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> {t("admin.maintenance.schedules.kpi.onTimeRate")}
                </span>
                <span className="text-lg font-bold text-emerald-600 mt-0.5 block">{droneStats.complianceRate}%</span>
                <span className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.kpi.droneOnTimeHint")}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2 p-3 rounded-lg bg-blue-50/40 border border-blue-200/80" data-tour="maintenance-sched-drone-form">
              <div className="w-full flex items-center justify-between gap-3 pb-1 border-b border-blue-200/80">
                <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                  <Plane className="w-4 h-4 text-blue-600" /> {t("admin.maintenance.schedules.form.droneTitle")}
                </span>
                <span className="text-[11px] text-blue-800">{t("admin.maintenance.schedules.form.recommendedInterval")}</span>
              </div>
              <div className="w-full p-2 rounded-md bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-start gap-1.5 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  <Trans i18nKey="admin.maintenance.schedules.form.droneWarning" components={{ b: <strong /> }} />
                </span>
              </div>
              <div className="flex flex-col gap-1 w-36">
                <label className="text-xs text-blue-950 font-medium">{t("admin.maintenance.schedules.form.droneDevice")} <span className="text-rose-500">*</span></label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={selectedDroneId}
                  onChange={(e) => setSelectedDroneId(e.target.value)}
                >
                  <option value="">{t("admin.maintenance.schedules.form.selectDrone")}</option>
                  {drones.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.code} ({getDroneStatusLabel(d.status)}) - 📍 {d.lockerName ?? t("admin.maintenance.schedules.labels.lockerNumber", { id: d.lockerId ?? t("admin.maintenance.schedules.form.notAssigned") })}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1 flex-1 min-w-48">
                <label className="text-xs text-blue-950 font-medium">{t("admin.maintenance.schedules.form.planName")} <span className="text-rose-500">*</span></label>
                <Input
                  value={droneTitle}
                  onChange={(e) => setDroneTitle(e.target.value)}
                  placeholder={t("admin.maintenance.schedules.form.dronePlanPlaceholder")}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1 w-36">
                <label className="text-xs text-blue-950 font-medium">{t("admin.maintenance.schedules.form.intervalDays")} <span className="text-rose-500">*</span></label>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={droneIntervalDays}
                  onChange={(e) => setDroneIntervalDays(Number(e.target.value) || 1)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1 min-w-44">
                <label className="text-xs text-blue-950 font-medium">{t("admin.maintenance.schedules.form.technician")}</label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={droneAssignedTechnicianId}
                  onChange={(e) => setDroneAssignedTechnicianId(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">{t("common.unassigned")}</option>
                  {droneTechnicians.map((tech: any) => (
                    <option key={tech.id} value={tech.id}>{tech.fullName || tech.name || t("admin.maintenance.schedules.labels.droneTechNumber", { id: tech.id })}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1 w-36">
                <label className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.schedules.form.priority")}</label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={dronePriority}
                  onChange={(e) => setDronePriority(e.target.value as "NORMAL" | "HIGH" | "URGENT")}
                >
                  <option value="NORMAL">{t("admin.maintenance.schedules.priority.normal")}</option>
                  <option value="HIGH">{t("admin.maintenance.schedules.priority.high")}</option>
                  <option value="URGENT">{t("admin.maintenance.schedules.priority.urgent")}</option>
                </select>
              </div>
              <div className="flex flex-col gap-1 w-36">
                <label className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-blue-600" /> {t("admin.maintenance.schedules.form.firstDueDate")}
                </label>
                <Input
                  type="date"
                  value={droneFirstDueDate}
                  onChange={(e) => setDroneFirstDueDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1 w-32">
                <label className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                  <Clock className="w-3 h-3 text-blue-600" /> {t("admin.maintenance.schedules.form.startTime")}
                </label>
                <Input
                  type="time"
                  value={droneFirstDueTime}
                  onChange={(e) => setDroneFirstDueTime(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1 flex-1 min-w-52">
                <label className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-blue-600" /> {t("admin.maintenance.schedules.form.droneLocation")}
                </label>
                <Input
                  value={droneLocationNote}
                  onChange={(e) => setDroneLocationNote(e.target.value)}
                  placeholder={t("admin.maintenance.schedules.form.droneLocationPlaceholder")}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1 w-44">
                <label className="text-xs text-muted-foreground font-medium">{t("admin.maintenance.schedules.form.droneTimeSlot")}</label>
                <select
                  className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                  value={droneScheduledTimeSlot}
                  onChange={(e) => setDroneScheduledTimeSlot(e.target.value)}
                >
                  <option value="08:00 - 11:30">{t("admin.maintenance.schedules.timeSlot.morning")}</option>
                  <option value="13:30 - 17:00">{t("admin.maintenance.schedules.timeSlot.afternoon")}</option>
                  <option value="18:00 - 21:00">{t("admin.maintenance.schedules.timeSlot.evening")}</option>
                  <option value="08:00 - 17:00">{t("admin.maintenance.schedules.timeSlot.office")}</option>
                  <option value="Khung giờ linh hoạt">{t("admin.maintenance.schedules.timeSlot.flexible")}</option>
                </select>
              </div>
              <div className="w-full flex flex-col gap-1">
                <label className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                  {t("admin.maintenance.schedules.form.droneChecklist", { count: droneChecklistLines.length })}
                </label>
                <textarea
                  rows={5}
                  value={droneChecklistText}
                  onChange={(e) => setDroneChecklistText(e.target.value)}
                  className="w-full rounded-md border px-2.5 py-2 text-xs bg-background border-border/80 resize-y"
                  placeholder={t("admin.maintenance.schedules.form.droneChecklistPlaceholder")}
                />
                <p className="text-[10px] text-muted-foreground">{t("admin.maintenance.schedules.form.quickToggle")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {defaultChecklist(t, "drone").map((item) => {
                    const isChecked = droneChecklistLines.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleDroneChecklist(item)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          isChecked
                            ? "bg-blue-100 text-blue-800 border-blue-300"
                            : "bg-background text-muted-foreground border-border/80 hover:bg-blue-50 hover:text-blue-700"
                        }`}
                      >
                        {isChecked ? "✓ " : "+ "}{item}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="w-full flex flex-col gap-1">
                <label className="text-xs text-muted-foreground font-medium">
                  {t("admin.maintenance.schedules.form.droneSop")}
                </label>
                <Input
                  value={droneDescription}
                  onChange={(e) => setDroneDescription(e.target.value)}
                  placeholder={t("admin.maintenance.schedules.form.droneSopPlaceholder")}
                  className="h-9 text-xs"
                />
              </div>
              <Button onClick={create} disabled={creating} data-tour="maintenance-sched-drone-create" className="ml-auto h-9 text-xs bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
                <Plus className="w-4 h-4" /> {creating ? t("admin.maintenance.schedules.form.creating") : t("admin.maintenance.schedules.form.createDrone")}
              </Button>
            </div>
          </div>
        )}

        {/* BỘ LỌC VÀ TÌM KIẾM CHO PHẦN KIOSK */}
        {subTab === "kiosk" && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-2 rounded-lg bg-muted/20 border border-border/60" data-tour="maintenance-sched-filters">
            <div className="flex items-center gap-2 flex-1 min-w-64">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("admin.maintenance.schedules.filter.searchPlaceholder")}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>
              {searchQuery && (
                <Button variant="ghost" size="sm" onClick={() => setSearchQuery("")} className="h-8 text-xs px-2">
                  {t("admin.maintenance.schedules.filter.clear")}
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Lọc theo KTV */}
              <div className="flex items-center gap-1 text-xs">
                <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                <select
                  value={filterTechnician}
                  onChange={(e) => setFilterTechnician(e.target.value === "ALL" ? "ALL" : Number(e.target.value))}
                  className="h-8 rounded-md border px-2 text-xs bg-background border-border/80"
                >
                  <option value="ALL">{t("admin.maintenance.schedules.filter.allTechnicians")}</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Lọc theo Trạng thái */}
              <div className="flex items-center gap-1 text-xs">
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value as any)}
                  className="h-8 rounded-md border px-2 text-xs bg-background border-border/80"
                >
                  <option value="ALL">{t("admin.maintenance.schedules.filter.allStatuses")}</option>
                  <option value="OVERDUE">{t("admin.maintenance.schedules.filter.overdue")}</option>
                  <option value="DUE">{t("admin.maintenance.schedules.filter.due")}</option>
                  <option value="UPCOMING">{t("admin.maintenance.schedules.filter.upcoming")}</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* DANH SÁCH CÁC KẾ HOẠCH BẢO TRÌ */}
        {isLoading ? (
          <AppLoading size={80} message={t("admin.maintenance.schedules.list.loading")} className="py-6" />
        ) : activeSchedules.length === 0 ? (
          <div className="py-8 text-center space-y-1.5">
            <CalendarClock className="w-8 h-8 text-muted-foreground/40 mx-auto" />
            <p className="text-sm font-medium text-foreground">
              {subTab === "kiosk"
                ? t("admin.maintenance.schedules.list.emptyKiosk")
                : t("admin.maintenance.schedules.list.emptyDrone")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("admin.maintenance.schedules.list.emptyHint")}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {activeSchedules.map((s, index) => {
              const remInfo = getRemainingDaysInfo(s.nextDueAt);
              return (
                <div
                  key={s.id}
                  className="py-3 flex items-center justify-between gap-3 flex-wrap hover:bg-muted/20 px-2 rounded-lg transition-colors"
                >
                  <div className="flex-1 min-w-[280px]" data-tour={index === 0 ? "maintenance-sched-first" : undefined}>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p
                        className="font-semibold text-sm text-foreground hover:text-primary cursor-pointer transition-colors"
                        onClick={() => setSelectedSchedule(s)}
                      >
                        {s.title}
                      </p>

                      {s.priority && getPriorityBadge(s.priority)}

                      {s.due && (
                        <Badge className="bg-rose-50 text-rose-700 border-rose-200 text-xs font-semibold" variant="outline">
                          {t("admin.maintenance.schedules.list.dueBadge")}
                        </Badge>
                      )}
                      {remInfo && (
                        <Badge
                          className={`text-[11px] font-semibold flex items-center gap-1 ${
                            remInfo.isOverdue
                              ? "bg-rose-50 text-rose-700 border-rose-200 font-bold"
                              : "bg-blue-50 text-blue-700 border-blue-200"
                          }`}
                          variant="outline"
                        >
                          <Hourglass className="w-3 h-3" />
                          <span>{remInfo.text}</span>
                        </Badge>
                      )}
                      {isDroneSchedule(s) ? (
                        <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-medium" variant="outline">
                          {t("admin.maintenance.schedules.labels.droneFleet")}
                        </Badge>
                      ) : (
                        <Badge className="bg-orange-50 text-orange-700 border-orange-200 text-[10px] font-medium" variant="outline">
                          {t("admin.maintenance.schedules.labels.kioskStation")}
                        </Badge>
                      )}
                      {s.lastResult && (
                        <Badge variant="outline" className={`text-[10px] font-semibold ${INSPECTION_STATUS_META[s.lastResult]?.cls ?? ""}`}>
                          {t("admin.maintenance.schedules.list.lastResult", { result: INSPECTION_STATUS_META[s.lastResult]?.label ?? s.lastResult })}
                        </Badge>
                      )}
                      {s.pendingReportId != null && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-200"
                          title={t("admin.maintenance.schedules.list.pendingReportTooltip")}
                        >
                          {t("admin.maintenance.schedules.list.pendingReport", { id: s.pendingReportId })}
                        </Badge>
                      )}
                    </div>

                    {/* HÀNG 2: THÔNG TIN THIẾT BỊ, ĐỊA ĐIỂM CƠ SỞ & VỊ TRÍ ĐẶT TRẠM */}
                    <div className="flex items-center gap-2 text-xs mt-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                        <Boxes className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        {isDroneSchedule(s)
                          ? (s.droneCode ? `Drone ${s.droneCode}` : t("admin.maintenance.schedules.labels.droneDevice"))
                          : `${s.lockerName ?? `Kiosk #${s.lockerId}`}${s.lockerCode ? ` (${s.lockerCode})` : ""}`}
                      </span>

                      {isDroneSchedule(s) && (s.lockerName || s.lockerCode || s.address) && (
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded border border-indigo-300"
                          title={t("admin.maintenance.schedules.list.landingPadTooltip")}
                        >
                          <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className="text-indigo-700">{t("admin.maintenance.schedules.list.landingPad")}</span>
                          <strong>
                            {s.lockerName ?? t("admin.maintenance.schedules.labels.lockerNumber", { id: s.lockerId })}
                            {s.lockerCode ? ` (${s.lockerCode})` : ""}
                          </strong>
                        </span>
                      )}

                      {/* Địa điểm cơ sở: lấy từ địa chỉ tủ; chưa có thì ghi rõ */}
                      {(!isDroneSchedule(s) || Boolean(s.address)) && (
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-900 bg-teal-50 px-2.5 py-1 rounded border border-teal-300 shadow-sm"
                          title={t("admin.maintenance.schedules.list.baseLocationTooltip", { address: s.address || noAddress })}
                        >
                          <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span className="text-teal-700 font-medium">{t("admin.maintenance.schedules.list.location")}</span>
                          <strong className={s.address ? "" : "italic font-medium text-muted-foreground"}>{s.address || noAddress}</strong>
                        </span>
                      )}

                      {s.storeName && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          <Building2 className="w-3 h-3 text-slate-600 shrink-0" />
                          {s.storeName}
                        </span>
                      )}

                      {s.locationNote && (
                        <span className="text-xs font-medium text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded border border-indigo-200 flex items-center gap-1.5" title={s.locationNote}>
                          <Navigation className="w-3 h-3 text-indigo-600 shrink-0" />
                          <span className="text-indigo-700">{t("admin.maintenance.schedules.list.position")}</span>
                          <strong>{s.locationNote}</strong>
                        </span>
                      )}
                    </div>

                    {/* HÀNG 3: THỜI GIAN CỤ THỂ, KHUNG GIỜ VÀ PHÂN CÔNG KTV */}
                    <div className="text-xs text-muted-foreground mt-1.5 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-medium text-blue-950 bg-blue-50/80 px-2 py-0.5 rounded border border-blue-200">
                        <Clock className="w-3 h-3 text-blue-600 shrink-0" />
                        <span>{t("admin.maintenance.schedules.list.dueAt")}</span>
                        <span className="font-mono font-bold text-foreground">
                          {formatDateTime(s.nextDueAt)}
                        </span>
                      </span>

                      {s.scheduledTimeSlot && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-300">
                          <span>{t("admin.maintenance.schedules.list.shift")}</span>
                          <strong>{displayTimeSlot(s.scheduledTimeSlot)}</strong>
                        </span>
                      )}

                      <span>·</span>
                      <span>
                        {(s.intervalDays ?? 0) <= 0 ? (
                          <strong>{t("admin.lockers.maintenanceDialog.oneTimeOption")}</strong>
                        ) : (
                          <Trans i18nKey="admin.maintenance.schedules.list.interval" values={{ days: s.intervalDays }} components={{ b: <strong /> }} />
                        )}
                      </span>

                      <span>·</span>
                      <span className="inline-flex items-center gap-1.5">
                        {t("admin.maintenance.schedules.list.technician")}{" "}
                        {s.assignedTechnicianId ? (
                          <button
                            type="button"
                            onClick={() => handleOpenAssignModal(s)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 cursor-pointer transition-colors"
                            title={t("admin.maintenance.schedules.list.changeTechTooltip")}
                          >
                            <UserCheck className="w-3 h-3 text-blue-600" />
                            {s.assignedTechnicianName ?? t("admin.maintenance.schedules.labels.techNumber", { id: s.assignedTechnicianId })}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenAssignModal(s)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 cursor-pointer transition-colors animate-pulse"
                            title={t("admin.maintenance.schedules.list.unassignedTooltip")}
                          >
                            <UserPlus className="w-3 h-3 text-amber-600" />
                            {t("admin.maintenance.schedules.list.assignNow")}
                          </button>
                        )}
                      </span>

                      {isDroneSchedule(s) && !s.lastDoneAt && (
                        <>
                          <span>·</span>
                          <span className="text-[11px]">
                            {t("admin.maintenance.schedules.list.lastDone")} <span className="font-medium text-muted-foreground">{t("admin.maintenance.schedules.list.notInspected")}</span>
                          </span>
                        </>
                      )}
                      {isDroneSchedule(s) && s.createdAt && (
                        <>
                          <span>·</span>
                          <span className="text-[11px]">
                            {t("common.createdAtTime")}: <span className="font-mono">{formatDateTime(s.createdAt)}</span>
                          </span>
                        </>
                      )}
                      {s.lastDoneAt && (
                        <>
                          <span>·</span>
                          <span className="text-[11px]">
                            {t("admin.maintenance.schedules.list.lastDone")} <span className="font-mono">{formatDateTime(s.lastDoneAt)}</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2" data-tour={index === 0 ? "maintenance-sched-first-actions" : undefined}>
                    <Button
                      size="sm"
                      variant="outline"
                      className={`h-8 text-xs gap-1 cursor-pointer font-medium ${
                        !s.assignedTechnicianId
                          ? "border-amber-300 text-amber-800 bg-amber-50/70 hover:bg-amber-100"
                          : "border-border text-foreground hover:bg-muted/80"
                      }`}
                      onClick={() => handleOpenAssignModal(s)}
                      data-tour={index === 0 ? "maintenance-sched-first-assign" : undefined}
                      title={s.assignedTechnicianId ? t("admin.maintenance.schedules.list.changeTechTitle") : t("admin.maintenance.schedules.list.assignTechTitle")}
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-0.5 text-amber-600" />
                      {s.assignedTechnicianId ? t("admin.maintenance.schedules.labels.changeTech") : t("admin.maintenance.schedules.labels.assignTech")}
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="border-border text-foreground hover:bg-muted/80 h-8 text-xs gap-1 cursor-pointer"
                      onClick={() => setSelectedSchedule(s)}
                      data-tour={index === 0 ? "maintenance-sched-first-detail" : undefined}
                    >
                      <Info className="w-3.5 h-3.5 mr-0.5 text-blue-600" /> {t("admin.maintenance.schedules.list.detailHistory")}
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 h-8 text-xs gap-1 cursor-pointer font-medium"
                      onClick={() => openInspectionModal(s)}
                      data-tour={index === 0 ? "maintenance-sched-first-inspect" : undefined}
                      disabled={s.pendingReportId != null}
                      title={
                        s.pendingReportId != null
                          ? t("admin.maintenance.schedules.list.pendingInspectTooltip", { id: s.pendingReportId })
                          : undefined
                      }
                    >
                      <Check className="w-3.5 h-3.5 mr-1" /> {t("admin.maintenance.schedules.list.recordInspection")}
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs border-border text-foreground hover:bg-muted/80 cursor-pointer"
                      onClick={() => openEditModal(s)}
                      data-tour={index === 0 ? "maintenance-sched-first-edit" : undefined}
                      title={t("admin.maintenance.schedules.list.editTooltip")}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 cursor-pointer"
                      onClick={() => setDeleteConfirm({ id: s.id, title: s.title })}
                      title={t("admin.maintenance.schedules.list.deleteTooltip")}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      {/* MODAL 1: GHI NHẬN / NGHIỆM THU KIỂM TRA ĐỊNH KỲ */}
      <Dialog open={!!inspectingSchedule} onOpenChange={(open) => !open && setInspectingSchedule(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          {inspectingSchedule && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 mb-1">
                  <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs">
                    {t("admin.maintenance.schedules.inspect.badge")}
                  </Badge>
                  {(inspectingSchedule.lockerName || inspectingSchedule.droneCode) && (
                    <Badge variant="outline" className="text-xs">
                      {isDroneSchedule(inspectingSchedule)
                        ? (inspectingSchedule.droneCode ?? `Drone #${inspectingSchedule.droneUnitId}`)
                        : inspectingSchedule.lockerName}
                    </Badge>
                  )}
                </div>
                <DialogTitle className="text-base font-bold text-foreground">
                  {t("admin.maintenance.schedules.inspect.title")}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {(inspectingSchedule.intervalDays ?? 0) <= 0
                    ? `${inspectingSchedule.title} · ${t("admin.lockers.maintenanceDialog.oneTimeOption")}`
                    : t("admin.maintenance.schedules.inspect.description", { title: inspectingSchedule.title, days: inspectingSchedule.intervalDays })}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3.5 my-2 text-xs">
                {/* Khối Địa điểm và Thời điểm ca kiểm tra */}
                <div className="p-3 rounded-lg bg-muted/40 border border-border/70 space-y-1.5" data-tour="sched-inspect-place">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground font-medium flex items-center gap-1">
                      {isDroneSchedule(inspectingSchedule) ? (
                        <Plane className="w-3.5 h-3.5 text-blue-600" />
                      ) : (
                        <Boxes className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      {isDroneSchedule(inspectingSchedule) ? t("admin.maintenance.schedules.inspect.droneDevice") : t("admin.maintenance.schedules.inspect.kioskDevice")}
                    </span>
                    <span className="font-semibold text-foreground text-right">
                      {isDroneSchedule(inspectingSchedule)
                        ? (inspectingSchedule.droneCode ?? `Drone #${inspectingSchedule.droneUnitId}`)
                        : `${inspectingSchedule.lockerName ?? `Kiosk #${inspectingSchedule.lockerId}`}${inspectingSchedule.lockerCode ? ` (${inspectingSchedule.lockerCode})` : ""}`}
                    </span>
                  </div>

                  {!isDroneSchedule(inspectingSchedule) && <div className="flex items-center justify-between">
                    <span className="text-muted-foreground font-medium flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-teal-600" />
                      {t("admin.maintenance.schedules.labels.baseLocation")}
                    </span>
                    <span className="font-bold text-teal-900 text-right">
                      {inspectingSchedule.address || noAddress}
                    </span>
                  </div>}

                  {isDroneSchedule(inspectingSchedule) &&
                    (inspectingSchedule.lockerName || inspectingSchedule.lockerCode || inspectingSchedule.address) && (
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground font-medium flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                          {t("admin.maintenance.schedules.inspect.dronePosition")}
                        </span>
                        <span className="font-bold text-indigo-900 text-right">
                          {inspectingSchedule.lockerName ?? t("admin.maintenance.schedules.labels.lockerNumber", { id: inspectingSchedule.lockerId })}
                          {inspectingSchedule.lockerCode ? ` (${inspectingSchedule.lockerCode})` : ""}
                          {inspectingSchedule.address ? ` · ${inspectingSchedule.address}` : ""}
                        </span>
                      </div>
                    )}

                  {inspectingSchedule.locationNote && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground font-medium flex items-center gap-1">
                        <Navigation className="w-3.5 h-3.5 text-indigo-600" />
                        {t("admin.maintenance.schedules.inspect.positionInBuilding")}
                      </span>
                      <span className="font-semibold text-foreground text-right">
                        {inspectingSchedule.locationNote}
                      </span>
                    </div>
                  )}

                  {inspectingSchedule.scheduledTimeSlot && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground font-medium flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        {t("admin.maintenance.schedules.inspect.timeSlot")}
                      </span>
                      <span className="font-semibold text-amber-900 text-right">
                        {displayTimeSlot(inspectingSchedule.scheduledTimeSlot)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 border-t border-border/60 text-[11px]">
                    <span className="text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3 text-blue-600" />
                      {t("admin.maintenance.schedules.inspect.inspectedAt")}
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {formatDateTime(new Date())}
                    </span>
                  </div>
                </div>

                {/* Chọn KTV thực hiện */}
                <div className="flex flex-col gap-1" data-tour="sched-inspect-tech">
                  <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.inspect.technician")}</label>
                  <select
                    className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                    value={inspectTechId}
                    onChange={(e) => setInspectTechId(e.target.value ? Number(e.target.value) : "")}
                  >
                    <option value="">{t("admin.maintenance.schedules.inspect.selectTech")}</option>
                    {(isDroneSchedule(inspectingSchedule) ? droneTechnicians : technicians).map((tech) => (
                      <option key={tech.id} value={tech.id}>
                        {tech.fullName} ({t("admin.maintenance.schedules.labels.techNumber", { id: tech.id })})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Kết quả: chấm từng mục checklist; lịch không có checklist thì chọn Đạt / Không đạt */}
                {inspectHasChecklist ? (
                  <div className="space-y-1.5 p-3 rounded-lg bg-muted/30 border border-border/60" data-tour="sched-inspect-result">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-semibold text-foreground">
                        {t("admin.maintenance.schedules.inspect.checklistProgress", {
                          done: inspectChecklist.length - inspectUnanswered,
                          total: inspectChecklist.length,
                        })}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {t("admin.maintenance.schedules.inspect.oneFailRule")}
                      </span>
                    </div>
                    <div className="divide-y divide-border/50">
                      {inspectChecklist.map((label) => {
                        const current = inspectItems[label];
                        return (
                          <div key={label} className="py-2 space-y-1.5">
                            <div
                              className={`flex items-start gap-2 ${
                                inspectingSchedule && isDroneSchedule(inspectingSchedule)
                                  ? "flex-col"
                                  : "justify-between flex-wrap"
                              }`}
                            >
                              <span className={current?.result ? "text-foreground font-medium" : "text-muted-foreground"}>
                                {label}
                              </span>
                              <div className="flex gap-1 shrink-0 justify-start">
                                {INSPECTION_VERDICTS.map((verdict) => (
                                  <button
                                    key={verdict}
                                    type="button"
                                    onClick={() => setInspectItem(label, { result: verdict })}
                                    className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-all cursor-pointer ${
                                      current?.result === verdict
                                        ? `${INSPECTION_ITEM_META[verdict].cls} shadow-xs`
                                        : "bg-background text-muted-foreground border-border/80 hover:border-foreground/30"
                                    }`}
                                  >
                                    {INSPECTION_ITEM_META[verdict].label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <Input
                              value={current?.note ?? ""}
                              onChange={(e) => setInspectItem(label, { note: e.target.value })}
                              placeholder={t("admin.maintenance.schedules.inspect.itemNotePlaceholder")}
                              className="h-7 text-[11px] bg-background"
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border/60">
                      <span className="font-semibold text-foreground">{t("admin.maintenance.schedules.inspect.conclusion")}</span>
                      {inspectOutcome ? (
                        <Badge variant="outline" className={`text-xs font-semibold ${INSPECTION_STATUS_META[inspectOutcome].cls}`}>
                          {INSPECTION_STATUS_META[inspectOutcome].label}
                        </Badge>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          {t("admin.maintenance.schedules.inspect.unansweredLeft", { count: inspectUnanswered })}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1" data-tour="sched-inspect-result">
                    <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.inspect.result")}</label>
                    <p className="text-[11px] text-muted-foreground">{t("admin.maintenance.schedules.inspect.noChecklist")}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectVerdict("PASSED")}
                        className={`p-2 rounded-lg border text-center font-semibold transition-all cursor-pointer ${
                          inspectVerdict === "PASSED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-300 ring-1 ring-emerald-300"
                            : "bg-background text-muted-foreground hover:border-border"
                        }`}
                      >
                        {t("admin.maintenance.schedules.inspect.pass")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectVerdict("FAILED")}
                        className={`p-2 rounded-lg border text-center font-semibold transition-all cursor-pointer ${
                          inspectVerdict === "FAILED"
                            ? "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-300"
                            : "bg-background text-muted-foreground hover:border-border"
                        }`}
                      >
                        {t("admin.maintenance.schedules.inspect.fail")}
                      </button>
                    </div>
                  </div>
                )}

                {/* Ghi chú biên bản */}
                <div className="flex flex-col gap-1" data-tour="sched-inspect-note">
                  <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.inspect.note")}</label>
                  <textarea
                    rows={3}
                    value={inspectNote}
                    onChange={(e) => setInspectNote(e.target.value)}
                    placeholder={t("admin.maintenance.schedules.inspect.notePlaceholder")}
                    className="w-full rounded-md border p-2 text-xs bg-background border-border/80 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                {/* Ảnh chụp hiện trường */}
                <div className="flex flex-col gap-1" data-tour="sched-inspect-photos">
                  <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.inspect.photoUrls")}</label>
                  <textarea
                    rows={2}
                    value={inspectPhotos}
                    onChange={(e) => setInspectPhotos(e.target.value)}
                    placeholder="https://example.com/photo1.jpg&#10;https://example.com/photo2.jpg"
                    className="w-full rounded-md border p-2 text-xs bg-background border-border/80 font-mono text-[11px]"
                  />
                </div>

                {/* KHÔNG ĐẠT: lịch tủ ⇒ server mở phiếu tủ; lịch drone ⇒ drone chuyển Lỗi + phiếu Drone.
                    Lịch drone vẫn có lockerId (tủ/bãi đáp liên kết) nên phải xét theo loại lịch, không theo lockerId. */}
                {inspectOutcome === "FAILED" && (
                  <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900 space-y-2" data-tour="sched-inspect-fail">
                    <p className="text-rose-900 dark:text-rose-200 font-semibold">
                      {isDroneSchedule(inspectingSchedule)
                        ? t("admin.maintenance.schedules.inspect.droneFailNotice")
                        : t("admin.maintenance.schedules.inspect.kioskFailNotice")}
                    </p>
                    <p className="text-[11px] text-rose-700 dark:text-rose-300">
                      {isDroneSchedule(inspectingSchedule)
                        ? t("admin.maintenance.schedules.inspect.droneRouting")
                        : inspectTechId
                          ? t("admin.maintenance.schedules.inspect.routeSelectedTech")
                          : inspectingSchedule.assignedTechnicianId
                            ? t("admin.maintenance.schedules.inspect.routeScheduleTech", {
                                name:
                                  inspectingSchedule.assignedTechnicianName ??
                                  t("admin.maintenance.schedules.labels.techNumber", { id: inspectingSchedule.assignedTechnicianId }),
                              })
                            : t("admin.maintenance.schedules.inspect.routeDefault")}
                    </p>
                    {inspectLockerId != null && (
                      <div className="flex flex-col gap-2 pt-1">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-rose-900 dark:text-rose-200">
                            {t("admin.maintenance.schedules.inspect.selectFaultBox")}
                          </label>
                          {faultBoxId !== "" && (
                            <button
                              type="button"
                              onClick={() => setFaultBoxId("")}
                              className="text-[10px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                            >
                              {t("admin.maintenance.schedules.inspect.clearFaultBox")}
                            </button>
                          )}
                        </div>

                        {/* Lưới chọn ô trực quan đồng bộ Mobile */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2 rounded-lg bg-background border border-border/80 max-h-48 overflow-y-auto">
                          <button
                            type="button"
                            onClick={() => setFaultBoxId("")}
                            className={`p-2 rounded-md border text-left text-xs transition-all flex flex-col justify-between cursor-pointer ${
                              faultBoxId === ""
                                ? "bg-rose-50 border-rose-400 text-rose-950 font-semibold ring-1 ring-rose-400/50"
                                : "bg-muted/30 border-border hover:bg-muted/60 text-muted-foreground"
                            }`}
                          >
                            <span className="text-[11px] font-bold">{t("admin.maintenance.schedules.inspect.wholeKiosk")}</span>
                            <span className="text-[9px] mt-1 text-muted-foreground">{t("admin.maintenance.schedules.inspect.noSpecificBox")}</span>
                          </button>

                          {inspectCells.map((c) => {
                            const isSel = faultBoxId === c.id;
                            const isXl = isXlCell(c);
                            const isDrone = isDroneCell(c);
                            const doorOpen = isDoorOpen(c);
                            const statusLabel = getCellStatusLabel(c);
                            const dotColor = getStatusDotColor(c.status);

                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setFaultBoxId(c.id)}
                                className={`p-2 rounded-md border text-left text-xs transition-all relative flex flex-col justify-between cursor-pointer ${
                                  isSel
                                    ? "bg-rose-50 border-rose-500 text-rose-950 font-bold ring-2 ring-rose-400 shadow-xs"
                                    : doorOpen
                                    ? "border-amber-400 bg-amber-50/40 hover:bg-amber-50/70 text-foreground"
                                    : "border-border bg-card hover:bg-muted/40 text-foreground"
                                }`}
                              >
                                <div className="flex items-center justify-between w-full">
                                  <span className="font-bold text-xs flex items-center gap-1">
                                    <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                                    #{c.boxNumber}
                                  </span>
                                  {isDrone && (
                                    <Badge className="bg-indigo-600 text-white border-0 text-[8px] font-bold px-1 py-0 h-3.5">
                                      Drone
                                    </Badge>
                                  )}
                                  {isXl && (
                                    <Badge className="bg-cyan-600 text-white border-0 text-[8px] font-bold px-1 py-0 h-3.5">
                                      XL
                                    </Badge>
                                  )}
                                </div>

                                <div className="flex items-center justify-between w-full mt-1.5 text-[9px]">
                                  <span className="truncate text-muted-foreground">{statusLabel}</span>
                                  {doorOpen ? (
                                    <span className="text-amber-700 font-bold flex items-center gap-0.5">
                                      <DoorOpen className="w-2.5 h-2.5 animate-pulse" /> {t("admin.maintenance.schedules.inspect.doorOpen")}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">{t("admin.maintenance.schedules.inspect.doorClosed")}</span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Note để KTV / Admin nhìn vô biết ngay ô nào */}
                        {faultBoxId !== "" ? (
                          (() => {
                            const selectedCell = inspectCells.find((c) => c.id === faultBoxId);
                            if (!selectedCell) return null;
                            return (
                              <div className="p-2 rounded-md bg-rose-50/90 border border-rose-200 text-rose-900 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-200 text-[11px] space-y-0.5">
                                <p className="font-semibold flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                                  {t("admin.maintenance.schedules.inspect.selectedBox", {
                                    number: selectedCell.boxNumber,
                                    type: getCellTypeLabel(selectedCell),
                                    status: getCellStatusLabel(selectedCell),
                                  })}
                                  {isDoorOpen(selectedCell) && ` · ${t("admin.maintenance.schedules.inspect.doorOpenNow")}`}
                                </p>
                                <p className="text-[10px] text-rose-700 dark:text-rose-300">
                                  {t("admin.maintenance.schedules.inspect.selectedBoxNotice", { number: selectedCell.boxNumber })}
                                </p>
                              </div>
                            );
                          })()
                        ) : (
                          <p className="text-[10px] text-rose-700 dark:text-rose-300">
                            {t("admin.maintenance.schedules.inspect.boxHint")}
                          </p>
                        )}
                      </div>
                    )}
                    {/* Server dùng faultReason cho cả phiếu tủ lẫn lý do lỗi của Drone */}
                    <Input
                      value={faultReason}
                      onChange={(e) => setFaultReason(e.target.value)}
                      placeholder={t("admin.maintenance.schedules.inspect.faultReasonPlaceholder")}
                      className="h-8 text-xs bg-background"
                    />
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2 sm:gap-0 mt-3 pt-3 border-t border-border">
                <Button variant="outline" size="sm" onClick={() => setInspectingSchedule(null)} className="text-xs">
                  {t("common.cancelAction")}
                </Button>
                <Button
                  size="sm"
                  onClick={submitInspection}
                  data-tour="sched-inspect-save"
                  disabled={completing || !inspectOutcome || (inspectHasChecklist && inspectUnanswered > 0)}
                  className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  {completing ? t("common.saving") : t("admin.maintenance.schedules.inspect.save")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 2: CHI TIẾT KẾ HOẠCH & DANH SÁCH LỊCH SỬ KIỂM ĐỊNH THẬT TỪ BACKEND */}
      <Dialog open={!!selectedSchedule} onOpenChange={(open) => !open && setSelectedSchedule(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedSchedule && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  {selectedSchedule.due && (
                    <Badge className="bg-rose-50 text-rose-700 border-rose-200 text-xs font-semibold" variant="outline">
                      {t("admin.maintenance.schedules.detail.dueBadge")}
                    </Badge>
                  )}
                  {selectedSchedule.priority && getPriorityBadge(selectedSchedule.priority)}
                  {isDroneSchedule(selectedSchedule) ? (
                    <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs font-semibold" variant="outline">
                      {t("admin.maintenance.schedules.labels.droneFleet")}
                    </Badge>
                  ) : (
                    <Badge className="bg-orange-50 text-orange-700 border-orange-200 text-xs font-semibold" variant="outline">
                      {t("admin.maintenance.schedules.labels.kioskStation")}
                    </Badge>
                  )}
                  {getRemainingDaysInfo(selectedSchedule.nextDueAt) && (
                    <Badge
                      className={`text-xs font-semibold ${
                        getRemainingDaysInfo(selectedSchedule.nextDueAt)!.isOverdue
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-blue-50 text-blue-700 border-blue-200"
                      }`}
                      variant="outline"
                    >
                      {getRemainingDaysInfo(selectedSchedule.nextDueAt)!.text}
                    </Badge>
                  )}
                </div>
                <DialogTitle className="text-lg font-bold text-foreground">
                  {selectedSchedule.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t("admin.maintenance.schedules.detail.description")}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 my-2">
                {/* 4 THÔNG SỐ CỐT LÕI CỦA KẾ HOẠCH */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-muted/40 border border-border/70 text-xs" data-tour="sched-detail-params">
                  <div>
                    <span className="text-muted-foreground block font-medium">{t("admin.maintenance.schedules.detail.device")}</span>
                    <span className="font-bold text-foreground mt-0.5 block truncate">
                      {isDroneSchedule(selectedSchedule)
                        ? (selectedSchedule.droneCode ?? t("admin.maintenance.schedules.labels.droneDevice"))
                        : (selectedSchedule.lockerName ?? `Kiosk #${selectedSchedule.lockerId}`)}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {isDroneSchedule(selectedSchedule)
                        ? t("admin.maintenance.schedules.detail.codeDroneFleet")
                        : (selectedSchedule.lockerCode ? t("admin.maintenance.schedules.detail.code", { code: selectedSchedule.lockerCode }) : "")}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block font-medium">{t("admin.maintenance.schedules.detail.interval")}</span>
                    <span className="font-bold text-foreground mt-0.5 block">
                      {(selectedSchedule.intervalDays ?? 0) <= 0
                        ? t("admin.lockers.maintenanceDialog.oneTimeOption")
                        : t("admin.maintenance.schedules.labels.everyDays", { days: selectedSchedule.intervalDays })}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {(selectedSchedule.intervalDays ?? 0) <= 0
                        ? t("admin.lockers.maintenanceDialog.oneTimeOption")
                        : t("admin.maintenance.schedules.detail.autoRepeat")}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block font-medium">{t("admin.maintenance.schedules.detail.nextDue")}</span>
                    <span className="font-bold text-foreground mt-0.5 block font-mono text-[11px]">
                      {formatDateTime(selectedSchedule.nextDueAt)}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {getRemainingDaysInfo(selectedSchedule.nextDueAt)?.text ?? ""}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground block font-medium">{t("admin.maintenance.schedules.detail.technician")}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const target = selectedSchedule;
                          setSelectedSchedule(null);
                          handleOpenAssignModal(target);
                        }}
                        className="text-[10px] text-blue-600 hover:underline cursor-pointer font-medium"
                      >
                        {selectedSchedule.assignedTechnicianId ? t("admin.maintenance.schedules.labels.changeTech") : `+ ${t("admin.maintenance.schedules.labels.assignTech")}`}
                      </button>
                    </div>
                    <span className="font-bold text-foreground mt-0.5 block truncate">
                      {selectedSchedule.assignedTechnicianName ??
                        (selectedSchedule.assignedTechnicianId
                          ? t("admin.maintenance.schedules.labels.techNumber", { id: selectedSchedule.assignedTechnicianId })
                          : t("common.unassigned"))}
                    </span>
                    <span className={`text-[10px] font-medium ${selectedSchedule.assignedTechnicianId ? "text-emerald-600" : "text-amber-600"}`}>
                      {selectedSchedule.assignedTechnicianId ? t("admin.maintenance.schedules.detail.official") : t("admin.maintenance.schedules.detail.needsAssignment")}
                    </span>
                  </div>
                </div>

                {/* THẺ ĐỊA ĐIỂM & VỊ TRÍ ĐẶT TRẠM CHI TIẾT */}
                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/70 text-xs space-y-2.5" data-tour="sched-detail-location">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="font-bold text-foreground flex items-center gap-1.5 text-xs">
                      <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                      {t("admin.maintenance.schedules.detail.locationTitle")}
                    </span>
                    {(selectedSchedule.address || lockerMap.get(selectedSchedule.lockerId)?.address) && (
                      <button
                        type="button"
                        onClick={() => openScheduleMap(selectedSchedule)}
                        className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline cursor-pointer"
                      >
                        <MapPin className="w-3 h-3" /> {t("admin.maintenance.schedules.detail.viewOnMap")}
                      </button>
                    )}
                    {mapDialog}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-background border border-border/60 space-y-1">
                      <span className="text-muted-foreground text-[11px] font-medium flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        {isDroneSchedule(selectedSchedule) ? t("admin.maintenance.schedules.detail.droneLinkedLocker") : t("admin.maintenance.schedules.detail.kioskAddress")}
                      </span>
                      <span className="font-semibold text-foreground block text-xs">
                        {selectedSchedule.address || lockerMap.get(selectedSchedule.lockerId)?.address || noAddress}
                      </span>
                      {lockerMap.get(selectedSchedule.lockerId)?.storeName && (
                        <span className="text-[11px] text-muted-foreground block">
                          {t("admin.maintenance.schedules.detail.buildingStore")} <strong>{lockerMap.get(selectedSchedule.lockerId)?.storeName}</strong>
                        </span>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-background border border-border/60 space-y-1">
                      <span className="text-muted-foreground text-[11px] font-medium flex items-center gap-1">
                        <Navigation className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        {isDroneSchedule(selectedSchedule) ? t("admin.maintenance.schedules.detail.droneLandingFromLocker") : t("admin.maintenance.schedules.detail.lockerPositionInBuilding")}
                      </span>
                      <span className="font-semibold text-foreground block text-xs">
                        {isDroneSchedule(selectedSchedule)
                          ? (selectedSchedule.lockerName
                            ? `${selectedSchedule.lockerName}${selectedSchedule.lockerCode ? ` (${selectedSchedule.lockerCode})` : ""}`
                            : t("admin.maintenance.schedules.detail.noLinkedLocker"))
                          : (selectedSchedule.locationNote || t("admin.maintenance.schedules.detail.noLocationNote"))}
                      </span>
                      {selectedSchedule.scheduledTimeSlot && (
                        <div className="pt-0.5">
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-300 font-medium">
                            <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                            {t("admin.maintenance.schedules.detail.recommendedSlot")} <strong>{displayTimeSlot(selectedSchedule.scheduledTimeSlot)}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* HƯỚNG DẪN & CHECKLIST TIÊU CHUẨN NẾU CÓ */}
                {(selectedSchedule.description || (selectedSchedule.checklistItems?.length ?? 0) > 0) && (
                  <div className="p-3 rounded-xl bg-muted/20 border border-border/60 text-xs space-y-2" data-tour="sched-detail-checklist">
                    {selectedSchedule.description && (
                      <div>
                        <span className="text-muted-foreground font-semibold block text-[11px]">
                          {t("admin.maintenance.schedules.detail.sop")}
                        </span>
                        <p className="text-foreground mt-0.5">{selectedSchedule.description}</p>
                      </div>
                    )}
                    {(selectedSchedule.checklistItems?.length ?? 0) > 0 && (
                      <div>
                        <span className="text-muted-foreground font-semibold block text-[11px] mb-1">
                          {t("admin.maintenance.schedules.detail.checklistItems")}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {selectedSchedule.checklistItems!.map((chk, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-md bg-background border border-border/70 text-[11px] text-foreground"
                            >
                              ✓ {chk}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* BẢNG LỊCH SỬ CÁC LẦN KIỂM ĐỊNH THỰC TẾ TRONG QUÁ KHỨ */}
                <div className="space-y-2 pt-1" data-tour="sched-detail-history">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-600" />
                      {t("admin.maintenance.schedules.detail.historyTitle", { count: inspectionLogs.length })}
                    </h4>
                    {inspectionLogs.length > 0 && (
                      <span className="text-[10px] text-muted-foreground">
                        {t("admin.maintenance.schedules.detail.lastAt", { date: formatDateTime(inspectionLogs[0].createdAt) })}
                      </span>
                    )}
                  </div>

                  {isLoadingLogs ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      {t("admin.maintenance.schedules.detail.loadingLogs")}
                    </div>
                  ) : inspectionLogs.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl bg-muted/10">
                      {t("admin.maintenance.schedules.detail.noLogs")}
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                      {inspectionLogs.map((log) => {
                        const statusMeta = INSPECTION_STATUS_META[log.status];
                        return (
                          <div
                            key={log.id}
                            className="p-3 rounded-xl border border-border/70 bg-card hover:border-border transition-colors space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className={`font-semibold ${statusMeta?.cls ?? ""}`}>
                                  {statusMeta?.label ?? log.status}
                                </Badge>
                                <span className="font-semibold text-foreground">
                                  {log.technicianName ??
                                    (log.technicianId
                                      ? t("admin.maintenance.schedules.labels.techNumber", { id: log.technicianId })
                                      : t("admin.maintenance.schedules.detail.unknownTech"))}
                                </span>
                              </div>
                              <span className="text-[11px] font-mono text-muted-foreground">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>

                            {log.note && (
                              <p className="text-muted-foreground bg-muted/30 p-2 rounded-lg text-[11px] leading-relaxed">
                                {log.note}
                              </p>
                            )}

                            <InspectionChecklistResults raw={log.checklistResults} />

                            {log.createdReportId && (
                              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center justify-between">
                                <span>{t("admin.maintenance.schedules.detail.autoReportOpened")} <strong>RPT-{log.createdReportId}</strong></span>
                              </div>
                            )}

                            {log.photoUrls && log.photoUrls.length > 0 && (
                              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                                {log.photoUrls.map((photo, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setEnlargedPhoto(photo)}
                                    className="relative w-12 h-12 rounded-lg overflow-hidden border border-border/70 group hover:opacity-90 cursor-pointer"
                                  >
                                    <img
                                      src={photo}
                                      alt={t("common.photoNumber", { index: idx + 1 })}
                                      className="w-full h-full object-cover"
                                    />
                                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                      <ExternalLink className="w-3 h-3 text-white" />
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {isDroneSchedule(selectedSchedule) && (
                  <div className="space-y-2 pt-2 border-t border-border/60">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-blue-600" />
                        {t("admin.maintenance.schedules.detail.droneIncidents", { count: droneHistory?.resolvedIncidents.length ?? 0 })}
                      </h4>
                    </div>
                    {isLoadingDroneHistory ? (
                      <div className="py-5 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                        {t("admin.maintenance.schedules.detail.loadingDroneHistory")}
                      </div>
                    ) : !droneHistory?.resolvedIncidents.length ? (
                      <div className="py-5 text-center text-xs text-muted-foreground border border-dashed rounded-xl bg-muted/10">
                        {t("admin.maintenance.schedules.detail.noDroneIncidents")}
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {droneHistory.resolvedIncidents.map((report) => (
                          <div key={report.id} className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 space-y-1.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className="font-semibold text-foreground">RPT-{report.id} · {report.title}</span>
                                <Badge variant="outline" className="ml-2 text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                                  {t("admin.maintenance.schedules.detail.resolved")}
                                </Badge>
                              </div>
                              <span className="text-[11px] font-mono text-muted-foreground">
                                {formatDateTime(report.resolvedAt ?? report.updatedAt ?? report.createdAt)}
                              </span>
                            </div>
                            {report.description && (
                              <p className="text-muted-foreground leading-relaxed">{report.description}</p>
                            )}
                            <p className="text-[11px] text-muted-foreground">
                              {t("admin.maintenance.schedules.detail.resolvedBy")} <strong className="text-foreground">
                                {report.assignedToUserId
                                  ? t("admin.maintenance.schedules.labels.techNumber", { id: report.assignedToUserId })
                                  : t("admin.maintenance.schedules.detail.undetermined")}
                              </strong>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter className="pt-2 border-t">
                <div className="flex items-center justify-between w-full" data-tour="sched-detail-actions">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs text-rose-600 hover:bg-rose-50 border-rose-200"
                    onClick={() => {
                      setDeleteConfirm({ id: selectedSchedule.id, title: selectedSchedule.title });
                      setSelectedSchedule(null);
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" /> {t("admin.maintenance.schedules.detail.deleteSchedule")}
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => setSelectedSchedule(null)}>
                      {t("button.close")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs gap-1 cursor-pointer"
                      onClick={() => {
                        const target = selectedSchedule;
                        setSelectedSchedule(null);
                        openEditModal(target);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5 mr-1" /> {t("admin.maintenance.schedules.detail.editSchedule")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 text-xs gap-1 cursor-pointer"
                      onClick={() => {
                        const target = selectedSchedule;
                        setSelectedSchedule(null);
                        handleOpenAssignModal(target);
                      }}
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-1 text-amber-600" />
                      {selectedSchedule.assignedTechnicianId ? t("admin.maintenance.schedules.labels.changeTech") : t("admin.maintenance.schedules.labels.assignTech")}
                    </Button>
                    <Button
                      size="sm"
                      className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                      onClick={() => {
                        const target = selectedSchedule;
                        setSelectedSchedule(null);
                        openInspectionModal(target);
                      }}
                      disabled={selectedSchedule.pendingReportId != null}
                      title={
                        selectedSchedule.pendingReportId != null
                          ? t("admin.maintenance.schedules.list.pendingInspectTooltip", { id: selectedSchedule.pendingReportId })
                          : undefined
                      }
                    >
                      <Check className="w-3.5 h-3.5 mr-1" /> {t("admin.maintenance.schedules.detail.inspectButton")}
                    </Button>
                  </div>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG PHÂN CÔNG KỸ THUẬT VIÊN KIỂM TRA ĐỊNH KỲ */}
      <Dialog open={!!assigningSchedule} onOpenChange={(open) => !open && setAssigningSchedule(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-amber-600" />
              {assigningSchedule && isDroneSchedule(assigningSchedule)
                ? t("admin.maintenance.schedules.assign.droneTitle")
                : t("admin.maintenance.schedules.assign.kioskTitle")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {assigningSchedule && isDroneSchedule(assigningSchedule)
                ? t("admin.maintenance.schedules.assign.droneDesc")
                : t("admin.maintenance.schedules.assign.kioskDesc")}
            </DialogDescription>
          </DialogHeader>

          {assigningSchedule && (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-3 rounded-lg bg-muted/40 border border-border/70 space-y-1.5" data-tour="sched-assign-summary">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">{t("admin.maintenance.schedules.assign.plan")}</span>
                  <span className="font-semibold text-foreground text-right">{assigningSchedule.title}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">
                    {isDroneSchedule(assigningSchedule) ? t("admin.maintenance.schedules.assign.droneDevice") : t("admin.maintenance.schedules.assign.kioskStation")}
                  </span>
                  <span className="font-semibold text-foreground">
                    {isDroneSchedule(assigningSchedule)
                      ? (assigningSchedule.droneCode ?? `Drone #${assigningSchedule.droneUnitId}`)
                      : `${assigningSchedule.lockerName ?? `Kiosk #${assigningSchedule.lockerId}`}${assigningSchedule.lockerCode ? ` (${assigningSchedule.lockerCode})` : ""}`}
                  </span>
                </div>
                {(assigningSchedule.address || lockerMap.get(assigningSchedule.lockerId)?.address) && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-muted-foreground font-medium shrink-0 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-emerald-600" /> {t("admin.maintenance.schedules.assign.workAddress")}
                    </span>
                    <span className="text-foreground text-right font-medium text-[11px]">
                      {assigningSchedule.address || lockerMap.get(assigningSchedule.lockerId)?.address}
                    </span>
                  </div>
                )}
                {assigningSchedule.locationNote && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground font-medium">{t("admin.maintenance.schedules.assign.lockerPosition")}</span>
                    <span className="font-semibold text-indigo-700 text-right">📌 {assigningSchedule.locationNote}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium flex items-center gap-1">
                    <Clock className="w-3 h-3 text-blue-600" /> {t("admin.maintenance.schedules.assign.dueAndShift")}
                  </span>
                  <span className="text-foreground font-medium">
                    {formatDateTime(assigningSchedule.nextDueAt)}
                    {assigningSchedule.scheduledTimeSlot
                      ? ` ${t("admin.maintenance.schedules.assign.shiftInline", { slot: displayTimeSlot(assigningSchedule.scheduledTimeSlot) })}`
                      : ""}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/60">
                  <span>{t("admin.maintenance.schedules.assign.interval")}</span>
                  <span>
                    {(assigningSchedule.intervalDays ?? 0) <= 0
                      ? t("admin.lockers.maintenanceDialog.oneTimeOption")
                      : t("admin.maintenance.schedules.labels.everyDays", { days: assigningSchedule.intervalDays })}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5" data-tour="sched-assign-tech">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-orange-600" />
                  {t("admin.maintenance.schedules.assign.selectTech")}
                </label>
                <select
                  className="w-full h-9 rounded-md border border-border/80 px-3 text-xs bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-amber-500"
                  value={selectedTechToAssign}
                  onChange={(e) => setSelectedTechToAssign(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">{t("admin.maintenance.schedules.assign.unassignOption")}</option>
                  {(isDroneSchedule(assigningSchedule) ? droneTechnicians : technicians).map((tech: any) => (
                    <option key={tech.id} value={tech.id}>
                      {tech.fullName || tech.name || t("admin.maintenance.schedules.labels.techNumber", { id: tech.id })} (
                      {isDroneSchedule(assigningSchedule)
                        ? t("admin.maintenance.schedules.labels.droneTech")
                        : t("admin.maintenance.schedules.labels.techNumber", { id: tech.id })}
                      ) {tech.phoneNumber ? `· ${tech.phoneNumber}` : ""}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground italic">
                  {t("admin.maintenance.schedules.assign.syncNote")}
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setAssigningSchedule(null)}
              disabled={isAssigningTech}
            >
              {t("button.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-medium"
              onClick={handleSaveTechnicianAssignment}
              data-tour="sched-assign-save"
              disabled={isAssigningTech}
            >
              {isAssigningTech ? t("common.saving") : t("admin.maintenance.schedules.assign.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG SỬA KẾ HOẠCH KIỂM TRA ĐỊNH KỲ */}
      <Dialog open={!!editingSchedule} onOpenChange={(open) => !open && !updatingSchedule && setEditingSchedule(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <Pencil className="w-4 h-4 text-blue-600" />
              {t("admin.maintenance.schedules.edit.title")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingSchedule && (isDroneSchedule(editingSchedule)
                ? `Drone ${editingSchedule.droneCode ?? `#${editingSchedule.droneUnitId}`}`
                : `${editingSchedule.lockerName ?? `Kiosk #${editingSchedule.lockerId}`}${editingSchedule.lockerCode ? ` (${editingSchedule.lockerCode})` : ""}`)}
              {` · ${t("admin.maintenance.schedules.edit.changeTechHint")}`}
            </DialogDescription>
          </DialogHeader>

          {editingSchedule && (
            <div className="space-y-3 py-1 text-xs" data-tour="sched-edit-fields">
              <div className="flex flex-col gap-1">
                <label className="font-semibold text-foreground">
                  {t("admin.maintenance.schedules.edit.planName")} <span className="text-rose-500">*</span>
                </label>
                <Input
                  value={editForm.title}
                  onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                  className="h-9 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-foreground">
                    {t("admin.maintenance.schedules.edit.intervalDays")} <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={365}
                    value={editForm.intervalDays}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setEditForm((f) => ({ ...f, intervalDays: Number.isFinite(val) ? val : 0 }));
                    }}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.form.priority")}</label>
                  <select
                    className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                    value={editForm.priority}
                    onChange={(e) => setEditForm((f) => ({ ...f, priority: e.target.value }))}
                  >
                    {!["NORMAL", "HIGH", "URGENT"].includes(editForm.priority) && (
                      <option value={editForm.priority}>{editForm.priority}</option>
                    )}
                    <option value="NORMAL">{t("admin.maintenance.schedules.priority.normal")}</option>
                    <option value="HIGH">{t("admin.maintenance.schedules.priority.high")}</option>
                    <option value="URGENT">{t("admin.maintenance.schedules.priority.urgent")}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-blue-600" /> {t("admin.maintenance.schedules.edit.nextDue")}
                  </label>
                  <Input
                    type="date"
                    value={editForm.dueDate}
                    onChange={(e) => setEditForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3 text-blue-600" /> {t("admin.maintenance.schedules.edit.timeVn")}
                  </label>
                  <Input
                    type="time"
                    value={editForm.dueTime}
                    onChange={(e) => setEditForm((f) => ({ ...f, dueTime: e.target.value }))}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.form.timeSlot")}</label>
                  <select
                    className="h-9 rounded-md border px-2 text-xs bg-background border-border/80"
                    value={editForm.scheduledTimeSlot}
                    onChange={(e) => setEditForm((f) => ({ ...f, scheduledTimeSlot: e.target.value }))}
                  >
                    <option value="">{t("admin.maintenance.schedules.timeSlot.none")}</option>
                    {editForm.scheduledTimeSlot &&
                      !TIME_SLOT_OPTIONS.some((o) => o.value === editForm.scheduledTimeSlot) && (
                        <option value={editForm.scheduledTimeSlot}>{editForm.scheduledTimeSlot}</option>
                      )}
                    {TIME_SLOT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{t(o.labelKey)}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-foreground">
                    {isDroneSchedule(editingSchedule) ? t("admin.maintenance.schedules.form.droneLocation") : t("admin.maintenance.schedules.edit.lockerPosition")}
                  </label>
                  <Input
                    value={editForm.locationNote}
                    onChange={(e) => setEditForm((f) => ({ ...f, locationNote: e.target.value }))}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
              {editingSchedule.pendingReportId != null && (
                <p className="text-[11px] text-amber-700">
                  {t("admin.maintenance.schedules.edit.pendingNote", { id: editingSchedule.pendingReportId })}
                </p>
              )}

              <div className="flex flex-col gap-1" data-tour="sched-edit-checklist">
                <label className="font-semibold text-foreground">
                  {t("admin.maintenance.schedules.edit.checklist", { count: parseChecklistLines(editForm.checklistText).length })}
                </label>
                <Textarea
                  rows={5}
                  value={editForm.checklistText}
                  onChange={(e) => setEditForm((f) => ({ ...f, checklistText: e.target.value }))}
                  className="text-xs bg-background"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-semibold text-foreground">{t("admin.maintenance.schedules.edit.sop")}</label>
                <Textarea
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                  className="text-xs bg-background"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setEditingSchedule(null)}
              disabled={updatingSchedule}
            >
              {t("button.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs bg-blue-600 hover:bg-blue-700 text-white font-medium"
              onClick={submitEdit}
              data-tour="sched-edit-save"
              disabled={updatingSchedule || !editForm.title.trim()}
            >
              {updatingSchedule ? t("common.saving") : t("common.saveChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG XEM PHÓNG TO ẢNH MINH CHỨNG */}
      <Dialog open={!!enlargedPhoto} onOpenChange={(open) => !open && setEnlargedPhoto(null)}>
        <DialogContent className="max-w-3xl p-2 bg-black/90 border-zinc-800 text-white">
          <DialogHeader className="p-2">
            <DialogTitle className="text-sm font-medium text-zinc-300">
              {t("admin.maintenance.schedules.photo.title")}
            </DialogTitle>
          </DialogHeader>
          {enlargedPhoto && (
            <div className="flex items-center justify-center max-h-[75vh] overflow-hidden rounded-lg">
              <img src={enlargedPhoto} alt={t("admin.maintenance.schedules.photo.enlargedAlt")} className="max-h-[75vh] w-auto object-contain rounded-md" />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Xoá mềm lịch kiểm tra: bắt buộc lý do (ADR-0009) */}
      <DeleteReasonDialog
        open={!!deleteConfirm}
        onOpenChange={(open) => !open && setDeleteConfirm(null)}
        title={t("admin.maintenance.schedules.delete.title")}
        description={t("admin.maintenance.schedules.delete.description", { title: deleteConfirm?.title ?? "" })}
        actionLabel={t("admin.maintenance.schedules.delete.confirm")}
        onConfirm={async (reason) => {
          if (!deleteConfirm) return;
          await act(
            () => deleteSchedule({ id: deleteConfirm.id, reason }).unwrap(),
            {
              title: t("admin.maintenance.schedules.toast.deleted"),
              desc: t("admin.maintenance.schedules.toast.deletedDesc", { title: deleteConfirm.title }),
            },
            {
              title: t("admin.maintenance.schedules.toast.deleteFailed"),
              desc: t("admin.maintenance.schedules.toast.deleteFailedDesc"),
            },
          );
          setDeleteConfirm(null);
        }}
      />
    </Card>
  );
}
