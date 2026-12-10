import { useState, useMemo, useEffect, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getDroneStatusLabel } from "~/lib/drone-status";
import { AppLoading } from "~/components/ui/app-loading";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  CalendarClock,
  Check,
  Plus,
  Trash2,
  Boxes,
  Drone as DroneIcon,
  Info,
  Clock,
  UserCheck,
  CheckCircle2,
  ShieldCheck,
  Hourglass,
  ExternalLink,
  Calendar,
  AlertTriangle,
  Search,
  Filter,
  CheckSquare,
  Wrench,
  UserPlus,
  MapPin,
  Navigation,
  DoorOpen,
  Pencil,
  X,
  FileWarning,
  ClipboardCheck,
  Sparkles,
} from "lucide-react";
import {
  formatDateTime,
  parseBackendDateTime,
  vnCalendarDaysUntil,
} from "~/lib/datetime";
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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "~/components/ui/dialog";
import {
  useGetMaintenanceSchedulesQuery,
  useGetPagedMaintenanceSchedulesQuery,
  useGetDroneStationAllocationQuery,
  useGetLockerStatsQuery,
  useGetLockerLayoutQuery,
  useCreateMaintenanceScheduleMutation,
  useUpdateMaintenanceScheduleMutation,
  useAssignTechnicianToScheduleMutation,
  useCompleteMaintenanceScheduleMutation,
  useDeleteMaintenanceScheduleMutation,
  useGetScheduleInspectionLogsQuery,
  useGetReportLogsQuery,
  useGetAllAdminReportsQuery,
  useGetAdminReportAttachmentsQuery,
  useGetTechnicianPresencesQuery,
  type MaintenanceScheduleResponse,
  type CompleteScheduleRequest,
  type InspectionItemVerdict,
  type InspectionItemResult,
  type AdminRejectionRoundEntry,
} from "~/stores/apis/admin/lockerOps";
import { RepairLogDialog } from "./RepairLogDialog";
import { TechnicianCandidatePicker } from "./TechnicianCandidatePicker";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import { useGetAllLockersQuery } from "~/stores/apis/admin/lockers";
import { useMapPointDialog } from "~/components/shared/map/MapPointView";
import { useGetDronesQuery } from "~/stores/apis/admin/drones";
import {
  INSPECTION_ITEM_META,
  backendToVnWallClock,
  vnWallClockToBackendUtc,
  parseChecklistResults,
  normalizeViCriteria,
} from "./maintenancePhotos";
import { InspectionChecklistResults } from "./InspectionChecklistResults";
import { KioskStationPicker, type KioskStationOption } from "./KioskStationPicker";
import { DeleteReasonDialog } from "~/components/shared/data-table";
import { StandalonePagination } from "~/components/shared/data-table/DataTablePagination";
import { PhotoPicker } from "~/components/shared/media";
import { isHandledUploadError, useImageUpload } from "~/hooks/useImageUpload";
import { getMediaErrorMessage } from "~/lib/media";

const DAY_MS = 1000 * 60 * 60 * 24;

const isRecentSchedule = (s: {
  createdAt?: string | null;
  lastDoneAt?: string | null;
}): boolean => {
  if (s.lastDoneAt) return false;
  const created = parseBackendDateTime(s.createdAt);
  if (!created) return false;
  const age = Date.now() - created.getTime();
  return age >= 0 && age <= DAY_MS;
};

const TRUNCATED_SELECT_ITEM_CLASS =
  "text-xs [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1 [&>span:last-child]:truncate";

const MAX_ADMIN_REJECTIONS = 2;

const parseAdminRejectionHistory = (
  raw?: string | null,
): AdminRejectionRoundEntry[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AdminRejectionRoundEntry[]) : [];
  } catch {
    return [];
  }
};

const daysUntil = (value?: string | null): number | null =>
  vnCalendarDaysUntil(value);

const formatDateOnly = (value?: string | null): string => {
  const wall = backendToVnWallClock(value);
  if (!wall?.date) return "—";
  const [y, m, d] = wall.date.split("-");
  return `${d}/${m}/${y}`;
};

const formatIsoDateVn = (isoDate?: string | null, short = false): string => {
  if (!isoDate) return "—";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return short
    ? `${parts[2]}/${parts[1]}`
    : `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const isReportClosed = (status?: string | null) =>
  status === "RESOLVED" || status === "REJECTED" || status === "CLOSED";

// Chỉ chấm Đạt / Không đạt — đã bỏ "Không áp dụng" (biên bản cũ có NA vẫn hiển thị nhãn qua INSPECTION_ITEM_META).
const INSPECTION_VERDICTS: InspectionItemVerdict[] = ["PASS", "FAIL"];

const defaultChecklist = (t: TFunction, kind: "kiosk" | "drone"): string[] =>
  t(`admin.maintenance.schedules.defaultChecklist.${kind}`)
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

type LifecycleFilter =
  | "AWAITING_REVIEW"
  | "DUE_OVERDUE"
  | "ONGOING"
  | "UPCOMING"
  | "ENDED"
  | "ALL";

const isDroneSchedule = (s: {
  title?: string;
  lockerId?: number | null;
  droneUnitId?: number | null;
}) =>
  s.droneUnitId != null ||
  s.lockerId == null ||
  /^\[DRONE-/i.test(s.title || "");

const getLifecycleBadge = (status?: string | null, deleted?: boolean | null) => {
  if (deleted) {
    return (
      <Badge
        variant="outline"
        className="bg-rose-50 text-rose-700 border-rose-300 text-[11px] font-semibold gap-1"
      >
        <Trash2 className="w-3 h-3" />
        Đã xoá lịch
      </Badge>
    );
  }
  switch (status) {
    case "ONGOING":
      return (
        <Badge
          variant="outline"
          className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[11px] font-semibold"
        >
          Đang hiệu lực
        </Badge>
      );
    case "ENDED":
      return (
        <Badge
          variant="outline"
          className="bg-slate-100 text-slate-600 border-slate-300 text-[11px] font-semibold"
        >
          Đã kết thúc
        </Badge>
      );
    default:
      return (
        <Badge
          variant="outline"
          className="bg-blue-50 text-blue-700 border-blue-200 text-[11px] font-semibold"
        >
          Chưa bắt đầu
        </Badge>
      );
  }
};

/** Dải thông báo lịch đã bị Admin xoá: thời điểm, người xoá và lý do (hiện ở nhóm "Đã kết thúc"). */
function DeletedScheduleNotice({
  schedule,
  className = "",
}: {
  schedule: MaintenanceScheduleResponse;
  className?: string;
}) {
  if (!schedule.deleted) return null;
  return (
    <div
      className={`flex items-start gap-1.5 text-[11px] text-rose-800 bg-rose-50/80 border-rose-200 ${className}`}
    >
      <Trash2 className="w-3.5 h-3.5 shrink-0 mt-px text-rose-600" />
      <span>
        Lịch đã bị xoá
        {schedule.deletedAt ? (
          <>
            {" "}
            lúc <strong>{formatDateTime(schedule.deletedAt)}</strong>
          </>
        ) : null}
        {schedule.deletedByName ? (
          <>
            {" "}
            bởi <strong>{schedule.deletedByName}</strong>
          </>
        ) : null}
        . Lý do: <strong>{schedule.deletedReason || "—"}</strong>. KTV không
        còn được nhắc kiểm tra lịch này; lịch sử kiểm tra trước thời điểm xoá
        vẫn được giữ.
      </span>
    </div>
  );
}

/** Thẻ thông tin chung của lịch kiểm tra — dùng đồng bộ cho cả Modal "Ghi nhận kiểm tra" và Modal "Chi tiết & Lịch sử". */
function ScheduleGeneralInfoCard({
  schedule,
  noAddress,
  fallbackAddress,
  onNavigateClose,
  onOpenMap,
}: {
  schedule: MaintenanceScheduleResponse;
  noAddress: string;
  fallbackAddress?: string | null;
  onNavigateClose?: () => void;
  onOpenMap?: () => void;
}) {
  const { t } = useTranslation();
  const isDrone = isDroneSchedule(schedule);
  const resolvedAddress = schedule.address || fallbackAddress || null;

  return (
    <div
      className="p-3.5 rounded-xl bg-muted/40 border border-border/80 space-y-2 text-xs"
      data-tour="sched-inspect-place"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
        <span className="font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
          {isDrone ? (
            <DroneIcon className="w-3.5 h-3.5 text-blue-600" />
          ) : (
            <Boxes className="w-3.5 h-3.5 text-emerald-600" />
          )}
          Thông tin chung kế hoạch
          <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
            SCH-{schedule.id}
          </span>
        </span>
        {getLifecycleBadge(schedule.lifecycleStatus, schedule.deleted)}
      </div>

      <DeletedScheduleNotice
        schedule={schedule}
        className="px-2.5 py-2 rounded-lg border"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
        {/* Thiết bị (link trực tiếp) */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0">
            {isDrone ? "Thiết bị Drone" : "Trạm Kiosk"}:
          </span>
          {isDrone ? (
            <Link
              to="/admin/drones"
              onClick={onNavigateClose}
              className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 text-right"
            >
              {schedule.droneCode ?? `Drone #${schedule.droneUnitId}`}
              <ExternalLink className="w-3 h-3 shrink-0" />
            </Link>
          ) : schedule.lockerId ? (
            <Link
              to={`/admin/lockers/${schedule.lockerId}`}
              onClick={onNavigateClose}
              className="font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 text-right"
            >
              {schedule.lockerName ?? `Kiosk #${schedule.lockerId}`}
              {schedule.lockerCode ? ` (${schedule.lockerCode})` : ""}
              <ExternalLink className="w-3 h-3 shrink-0" />
            </Link>
          ) : (
            <span className="font-semibold text-foreground text-right">
              {schedule.lockerName ?? "—"}
            </span>
          )}
        </div>

        {/* KTV thực hiện / phụ trách (gộp trong ô thông tin chung, có link chi tiết KTV) */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0 flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-blue-600" />
            KTV phụ trách:
          </span>
          {schedule.assignedTechnicianId ? (
            <Link
              to={`/admin/technicians/${schedule.assignedTechnicianId}`}
              onClick={onNavigateClose}
              className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 text-right"
            >
              {schedule.assignedTechnicianName ??
                t("admin.maintenance.schedules.labels.techNumber", {
                  id: schedule.assignedTechnicianId,
                })}
              <ExternalLink className="w-3 h-3 shrink-0" />
            </Link>
          ) : (
            <span className="font-semibold text-foreground text-right">
              {t("common.unassigned")}
            </span>
          )}
        </div>

        {/* Chu kỳ */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0">
            Chu kỳ lặp:
          </span>
          <span className="font-semibold text-foreground text-right">
            {(schedule.intervalDays ?? 0) <= 0
              ? t("admin.lockers.maintenanceDialog.oneTimeOption")
              : t("admin.maintenance.schedules.labels.everyDays", {
                  days: schedule.intervalDays,
                })}
          </span>
        </div>

        {/* Thời gian hiệu lực (Ngày bắt đầu -> Ngày kết thúc) */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0">
            Ngày bắt đầu:
          </span>
          <span className="font-mono font-semibold text-foreground text-right">
            {formatDateOnly(schedule.startDate ?? schedule.nextDueAt)}
          </span>
        </div>

        {/* Ngày kết thúc lịch */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0">
            Ngày kết thúc:
          </span>
          <span className="font-mono font-semibold text-foreground text-right">
            {schedule.endDate
              ? formatDateOnly(schedule.endDate)
              : "Không giới hạn"}
          </span>
        </div>

        {/* Hạn kỳ kiểm tra kế tiếp */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0">
            Kỳ kiểm tra tiếp theo:
          </span>
          <span className="font-mono font-semibold text-foreground text-right">
            {schedule.deleted
              ? "Đã dừng (lịch bị xoá)"
              : schedule.lifecycleStatus === "ENDED"
                ? "Không lặp thêm"
                : formatDateOnly(schedule.nextDueAt)}
          </span>
        </div>

        {/* Lần gần nhất */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0">
            Lần gần nhất:
          </span>
          <span className="font-mono font-medium text-foreground text-right">
            {schedule.lastDoneAt
              ? formatDateTime(schedule.lastDoneAt)
              : "Chưa kiểm tra"}
          </span>
        </div>
      </div>

      {/* Địa chỉ & vị trí cụ thể */}
      <div className="pt-2 border-t border-border/60 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-muted-foreground font-medium shrink-0 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            {isDrone ? "Trạm đáp / Cơ sở:" : "Địa chỉ cơ sở:"}
          </span>
          <div className="text-right">
            <span className="font-medium text-foreground">
              {isDrone && schedule.lockerName
                ? `${schedule.lockerName}${schedule.lockerCode ? ` (${schedule.lockerCode})` : ""}${resolvedAddress ? ` · ${resolvedAddress}` : ""}`
                : resolvedAddress || noAddress}
            </span>
            {resolvedAddress && onOpenMap && (
              <button
                type="button"
                onClick={onOpenMap}
                className="ml-2 inline-flex items-center gap-0.5 text-[11px] text-blue-600 hover:underline cursor-pointer"
              >
                <MapPin className="w-3 h-3" />{" "}
                {t("admin.maintenance.schedules.detail.viewOnMap")}
              </button>
            )}
          </div>
        </div>

        {schedule.locationNote && (
          <div className="flex items-start justify-between gap-2">
            <span className="text-muted-foreground font-medium shrink-0 flex items-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              Vị trí cụ thể:
            </span>
            <span className="font-semibold text-indigo-800 text-right">
              {schedule.locationNote}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Trình chỉnh sửa bộ tiêu chí từng dòng riêng + nút "Thêm tiêu chí" + validate không rỗng & không trùng/chứa (có/không dấu, hoa/thường). */
function ChecklistCriteriaEditor({
  kind,
  items,
  onChange,
}: {
  kind: "kiosk" | "drone";
  items: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const presets = useMemo(() => defaultChecklist(t, kind), [t, kind]);
  const [addingOpen, setAddingOpen] = useState(false);
  const [newCriteria, setNewCriteria] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Giữ tất cả tiêu chí cơ bản + các tiêu chí tuỳ chỉnh đã thêm để hiển thị thành từng dòng riêng
  const displayRows = useMemo(() => {
    const rows: { label: string; isPreset: boolean; checked: boolean }[] = [];
    const selectedSet = new Set(items);
    const presetNorms = new Set(presets.map(normalizeViCriteria));

    for (const p of presets) {
      rows.push({ label: p, isPreset: true, checked: selectedSet.has(p) });
    }
    for (const it of items) {
      if (!presetNorms.has(normalizeViCriteria(it))) {
        rows.push({ label: it, isPreset: false, checked: true });
      }
    }
    return rows;
  }, [presets, items]);

  const togglePreset = (label: string) => {
    if (items.includes(label)) {
      onChange(items.filter((i) => i !== label));
    } else {
      onChange([...items, label]);
    }
  };

  const removeCustom = (label: string) => {
    onChange(items.filter((i) => i !== label));
  };

  const handleAdd = () => {
    const trimmed = newCriteria.trim();
    if (!trimmed) {
      setErrorMsg("Vui lòng nhập nội dung tiêu chí (không được để trống).");
      return;
    }
    if (trimmed.includes(";")) {
      setErrorMsg("Tiêu chí không được chứa dấu chấm phẩy (;).");
      return;
    }
    const normNew = normalizeViCriteria(trimmed);
    const allExisting = Array.from(new Set([...presets, ...items]));
    const conflict = allExisting.find((ex) => {
      const normEx = normalizeViCriteria(ex);
      return normEx.includes(normNew) || normNew.includes(normEx);
    });
    if (conflict) {
      setErrorMsg(
        `Tiêu chí bị trùng hoặc chứa nội dung tiêu chí đã có: "${conflict}".`,
      );
      return;
    }
    onChange([...items, trimmed]);
    setNewCriteria("");
    setErrorMsg(null);
    setAddingOpen(false);
  };

  return (
    <div className="space-y-2.5" data-tour="maintenance-sched-checklist">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <CheckSquare className="w-3.5 h-3.5 text-orange-600" />
          Bộ tiêu chí kiểm tra ({items.length} tiêu chí được chọn){" "}
          <span className="text-rose-500">*</span>
        </label>
      </div>

      {/* Danh sách từng tiêu chí trên từng dòng riêng */}
      <div className="rounded-lg border border-border/80 bg-background divide-y divide-border/60 max-h-[290px] overflow-y-auto">
        {displayRows.map((row) => (
          <div
            key={row.label}
            className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
              row.checked
                ? "bg-emerald-50/35"
                : "bg-muted/20 text-muted-foreground"
            }`}
          >
            <label className="flex items-center gap-2.5 flex-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={row.checked}
                onChange={() =>
                  row.isPreset
                    ? togglePreset(row.label)
                    : removeCustom(row.label)
                }
                className="h-3.5 w-3.5 rounded accent-emerald-600 cursor-pointer"
              />
              <span
                className={
                  row.checked
                    ? "text-foreground font-medium"
                    : "line-through text-muted-foreground"
                }
              >
                {row.label}
              </span>
            </label>
            {!row.isPreset && (
              <button
                type="button"
                onClick={() => removeCustom(row.label)}
                className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                title="Xoá tiêu chí này"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Hàng thêm tiêu chí ở phía dưới: bấm để hiện ô nhập cùng hàng với nút Thêm tiêu chí */}
      {!addingOpen ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setAddingOpen(true);
            setErrorMsg(null);
          }}
          className="w-full h-8 text-xs gap-1.5 border-dashed border-primary/50 text-primary hover:bg-primary/5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Thêm tiêu chí
        </Button>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Input
              autoFocus
              value={newCriteria}
              onChange={(e) => {
                setNewCriteria(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAdd();
                } else if (e.key === "Escape") {
                  setAddingOpen(false);
                  setNewCriteria("");
                  setErrorMsg(null);
                }
              }}
              placeholder="Nhập nội dung tiêu chí mới..."
              className={`h-8 text-xs bg-background flex-1 ${
                errorMsg ? "border-rose-500 focus-visible:ring-rose-500" : ""
              }`}
            />
            <Button
              type="button"
              size="sm"
              onClick={handleAdd}
              className="h-8 text-xs px-2.5 gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm tiêu chí
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => {
                setAddingOpen(false);
                setNewCriteria("");
                setErrorMsg(null);
              }}
              title="Đóng ô nhập"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
          {errorMsg && (
            <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {errorMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

interface PlanFormState {
  mode: "create" | "edit";
  kind: "kiosk" | "drone";
  scheduleId?: number;
  stationLockerId: number | "";
  lockerId: number | "";
  droneUnitId: number | "";
  title: string;
  intervalDays: number | "";
  assignedTechnicianId: number | "";
  priority: "NORMAL" | "HIGH" | "URGENT" | "";
  firstDueDate: string;
  endDate: string;
  locationNote: string;
  checklistItems: string[];
  originalDueDate?: string;
}

type PlanFormErrorKey =
  | "device"
  | "title"
  | "intervalDays"
  | "priority"
  | "firstDueDate"
  | "endDate"
  | "assignedTechnicianId"
  | "checklistItems";

type PlanFormErrors = Partial<Record<PlanFormErrorKey, string>>;

const getTodayVnDateStr = (): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts;
};

/** Số ngày tối đa cho chu kỳ lặp = (ngày kết thúc - ngày bắt đầu) + 1. */
const calcMaxIntervalDays = (
  startDateStr: string,
  endDateStr: string,
): number | null => {
  if (!startDateStr || !endDateStr) return null;
  const s = new Date(`${startDateStr}T00:00:00Z`).getTime();
  const e = new Date(`${endDateStr}T00:00:00Z`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  return Math.round((e - s) / DAY_MS) + 1;
};

const PLAN_FIELD_LABELS: Record<
  PlanFormErrorKey,
  (kind: "kiosk" | "drone") => string
> = {
  device: (kind) => (kind === "kiosk" ? "Trạm Kiosk" : "Thiết bị Drone"),
  title: () => "Tên kế hoạch kiểm tra",
  intervalDays: () => "Chu kỳ lặp (ngày)",
  priority: () => "Mức độ ưu tiên",
  firstDueDate: () => "Ngày bắt đầu kiểm tra",
  endDate: () => "Ngày kết thúc lịch",
  assignedTechnicianId: () => "KTV phụ trách",
  checklistItems: () => "Bộ tiêu chí kiểm tra",
};

export function MaintenanceSchedules({
  lockedKind,
}: {
  lockedKind?: "kiosk" | "drone";
} = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const noAddress = t("admin.maintenance.schedules.noAddress");

  const [searchParams, setSearchParams] = useSearchParams();
  const subTabParam = searchParams.get("subTab");
  const scheduleIdParam = Number(searchParams.get("scheduleId")) || null;
  const statusParam = searchParams.get("status");
  const actionParam = searchParams.get("action");
  const [subTab, setSubTab] = useState<"kiosk" | "drone">(
    lockedKind ?? (subTabParam === "drone" ? "drone" : "kiosk"),
  );
  useEffect(() => {
    if (lockedKind) {
      setSubTab((prev) => {
        if (prev !== lockedKind) {
          setFilterTechnician("ALL");
          setFilterStation("ALL");
          setFilterDevice("ALL");
          setPage(0);
        }
        return lockedKind;
      });
      return;
    }
    if (subTabParam === "kiosk" || subTabParam === "drone") {
      setSubTab(subTabParam);
    }
  }, [lockedKind, subTabParam]);

  // Bộ lọc & phân trang (đồng bộ BE + FE cho cả Kiosk và Drone; mặc định mở danh sách "Cần ghi nhận")
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<LifecycleFilter>(() => {
    if (
      statusParam === "AWAITING_REVIEW" ||
      statusParam === "DUE_OVERDUE" ||
      statusParam === "ONGOING" ||
      statusParam === "UPCOMING" ||
      statusParam === "ENDED" ||
      statusParam === "ALL"
    ) {
      return statusParam;
    }
    return "AWAITING_REVIEW";
  });
  const [filterTechnician, setFilterTechnician] = useState<number | "ALL">(
    "ALL",
  );
  const [filterStation, setFilterStation] = useState<number | "ALL">("ALL");
  const [filterDevice, setFilterDevice] = useState<number | "ALL">("ALL");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  // Chỉ tải toàn bộ lịch khi có ?scheduleId=... (từ thông báo, nhật ký thao tác, lịch sử tủ/drone...) để tìm đúng lịch bất kể phân trang
  const {
    data: deepLinkSchedulesData,
    isLoading: isLoadingDeepLink,
    isFetching: isFetchingDeepLink,
  } = useGetMaintenanceSchedulesQuery(undefined, {
    skip: !scheduleIdParam,
  });
  const handledDeepLinkKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Reset bộ lọc trang khi đổi tab Kiosk / Drone (mặc định về "Cần ghi nhận")
  const handleSwitchSubTab = (next: "kiosk" | "drone") => {
    if (lockedKind) return;
    setSubTab(next);
    setFilterTechnician("ALL");
    setFilterStation("ALL");
    setFilterDevice("ALL");
    setFilterStatus("AWAITING_REVIEW");
    setPage(0);
  };

  const targetParam: "LOCKER" | "DRONE" =
    subTab === "kiosk" ? "LOCKER" : "DRONE";
  // Bộ lọc chung (trừ trạng thái + trang) cho danh sách và cho phần đếm kế hoạch mới
  const scheduleFilterArgs = {
    target: targetParam,
    technicianId: filterTechnician === "ALL" ? undefined : filterTechnician,
    lockerId:
      subTab === "kiosk"
        ? filterDevice !== "ALL"
          ? filterDevice
          : undefined
        : filterStation !== "ALL"
          ? filterStation
          : undefined,
    droneUnitId:
      subTab === "drone" && filterDevice !== "ALL" ? filterDevice : undefined,
    search: debouncedSearch || undefined,
  };
  const {
    data: pagedData,
    isLoading,
    isFetching,
  } = useGetPagedMaintenanceSchedulesQuery({
    ...scheduleFilterArgs,
    status: filterStatus,
    page,
    size: pageSize,
  });

  // Dòng nhắc ở "Cần ghi nhận": đếm kế hoạch mới tạo ≤ 24 giờ chưa có lượt kiểm tra (cùng điều kiện nhãn "Mới").
  // Server sắp theo hạn gần nhất và giới hạn 100 dòng/trang nên lấy 1 trang lớn rồi đếm ở client.
  const { data: newCheckData } = useGetPagedMaintenanceSchedulesQuery(
    { ...scheduleFilterArgs, status: "ALL", page: 0, size: 100 },
    { skip: filterStatus !== "AWAITING_REVIEW" },
  );

  // Đếm nhanh cho 2 tab header (bỏ qua query không cần thiết khi đã tách riêng trang Kiosk / Drone)
  const { data: kioskCountData } = useGetPagedMaintenanceSchedulesQuery(
    {
      target: "LOCKER",
      status: "ALL",
      page: 0,
      size: 1,
    },
    { skip: lockedKind === "drone" },
  );
  const { data: droneCountData } = useGetPagedMaintenanceSchedulesQuery(
    {
      target: "DRONE",
      status: "ALL",
      page: 0,
      size: 1,
    },
    { skip: lockedKind === "kiosk" },
  );

  const { data: statsData } = useGetLockerStatsQuery();
  const { data: allLockersData } = useGetAllLockersQuery({
    page: 0,
    size: 200,
  });
  const { data: usersData } = useGetAllUsersQuery({ page: 0, size: 1000 });
  const { data: dronesData } = useGetDronesQuery();

  const [createSchedule, { isLoading: creating }] =
    useCreateMaintenanceScheduleMutation();
  const [updateSchedule, { isLoading: updatingSchedule }] =
    useUpdateMaintenanceScheduleMutation();
  const [completeSchedule, { isLoading: completing }] =
    useCompleteMaintenanceScheduleMutation();
  const [assignTechnician, { isLoading: isAssigningTech }] =
    useAssignTechnicianToScheduleMutation();
  const [deleteSchedule] = useDeleteMaintenanceScheduleMutation();

  const drones = useMemo(() => dronesData?.data ?? [], [dronesData]);
  const lockers = statsData?.data ?? [];
  const allLockers: any[] = useMemo(() => {
    const raw = allLockersData?.data as any;
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.content)) return raw.content;
    return [];
  }, [allLockersData]);

  /** Nhóm đội bay Drone theo từng trạm (lockerId) để phân bổ bảo trì theo trạm. */
  const droneStations = useMemo(() => {
    const groups = new Map<
      number,
      {
        lockerId: number;
        name: string;
        code: string | null;
        drones: typeof drones;
      }
    >();
    for (const d of drones) {
      if (d.lockerId == null) continue;
      const existing = groups.get(d.lockerId);
      if (existing) {
        existing.drones.push(d);
      } else {
        const lk =
          allLockers.find((l: any) => (l.id ?? l.lockerId) === d.lockerId) ??
          lockers.find((l) => l.lockerId === d.lockerId);
        groups.set(d.lockerId, {
          lockerId: d.lockerId,
          name: d.lockerName ?? lk?.name ?? `Trạm #${d.lockerId}`,
          code: lk?.code ?? null,
          drones: [d],
        });
      }
    }
    return Array.from(groups.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "vi"),
    );
  }, [drones, allLockers, lockers]);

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
    const locker =
      schedule.lockerId != null ? lockerMap.get(schedule.lockerId) : undefined;
    const title = schedule.lockerName || undefined;
    if (
      typeof locker?.latitude === "number" &&
      typeof locker?.longitude === "number"
    ) {
      openMap({ lat: locker.latitude, lng: locker.longitude, title });
    } else {
      openMap({ address: schedule.address || locker?.address || "", title });
    }
  };

  const technicians = useMemo(() => {
    const raw = usersData?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : ((raw as { content?: any[] })?.content ?? []);
    return list.filter((u) => {
      const roles: string[] = u.roles ?? [];
      return (
        roles.includes("LOCKER_TECHNICIAN") ||
        roles.includes("ROLE_LOCKER_TECHNICIAN")
      );
    });
  }, [usersData]);

  const droneTechnicians = useMemo(() => {
    const raw = usersData?.data as unknown;
    const list: any[] = Array.isArray(raw)
      ? raw
      : ((raw as { content?: any[] })?.content ?? []);
    return list.filter((u) => {
      const roles: string[] = u.roles ?? [];
      return (
        roles.includes("DRONE_TECHNICIAN") ||
        roles.includes("ROLE_DRONE_TECHNICIAN")
      );
    });
  }, [usersData]);

  const paged = pagedData?.data;
  const rawPageItems = paged?.content ?? [];

  const activeSchedules = useMemo(() => {
    return rawPageItems.map((s) => {
      const droneInfo =
        s.droneUnitId != null
          ? drones.find((d) => d.id === s.droneUnitId || d.code === s.droneCode)
          : null;
      const linkedLockerId = s.lockerId ?? droneInfo?.lockerId ?? null;
      const lockerInfo = linkedLockerId
        ? lockerMap.get(linkedLockerId)
        : s.lockerCode
          ? lockerMap.get(s.lockerCode)
          : null;
      return {
        ...s,
        lockerId: linkedLockerId ?? s.lockerId,
        lockerName:
          s.lockerName ?? droneInfo?.lockerName ?? lockerInfo?.name ?? null,
        lockerCode: s.lockerCode ?? lockerInfo?.code ?? null,
        address: s.address || lockerInfo?.address || null,
        storeName: lockerInfo?.storeName || null,
      };
    });
  }, [rawPageItems, lockerMap, drones]);

  // ---- Modal states ----
  const [planModal, setPlanModal] = useState<PlanFormState | null>(null);
  const [planErrors, setPlanErrors] = useState<PlanFormErrors>({});

  // Kiểm tra phân bổ bảo trì Drone theo trạm theo thời gian thực khi mở modal Tạo/Sửa kế hoạch Drone
  const droneAllocationEnabled = Boolean(
    planModal && planModal.kind === "drone" && planModal.droneUnitId !== "",
  );
  const { data: droneAllocationData, isFetching: isCheckingAllocation } =
    useGetDroneStationAllocationQuery(
      {
        droneUnitId: Number(planModal?.droneUnitId || 0),
        startDate: planModal?.firstDueDate || undefined,
        endDate: planModal?.endDate || undefined,
        intervalDays:
          planModal && planModal.intervalDays !== ""
            ? Number(planModal.intervalDays)
            : undefined,
        excludeScheduleId:
          planModal?.mode === "edit" ? planModal.scheduleId : undefined,
      },
      { skip: !droneAllocationEnabled },
    );
  const droneAllocation = droneAllocationEnabled
    ? (droneAllocationData?.data ?? null)
    : null;

  // Kiểm tra trùng lịch kiểm tra (nội dung tiêu chí / tên kế hoạch + khoảng thời gian) cho cùng thiết bị
  const deviceOverlapQueryEnabled = Boolean(
    planModal &&
      (planModal.kind === "kiosk"
        ? planModal.lockerId !== ""
        : planModal.droneUnitId !== ""),
  );
  const { data: deviceSchedulesData, isFetching: isCheckingDeviceOverlap } =
    useGetMaintenanceSchedulesQuery(
      planModal?.kind === "kiosk"
        ? {
            target: "LOCKER",
            lockerId: Number(planModal.lockerId),
          }
        : {
            target: "DRONE",
            droneUnitId: Number(planModal?.droneUnitId || 0),
          },
      { skip: !deviceOverlapQueryEnabled },
    );

  const scheduleOverlapWarnings = useMemo(() => {
    if (!planModal || !deviceOverlapQueryEnabled) return [];
    const existingList = deviceSchedulesData?.data ?? [];
    if (existingList.length === 0) return [];

    const newStart = planModal.firstDueDate || null;
    const newEnd = planModal.endDate || null;
    // Bỏ qua khi người dùng đang nhập khoảng ngày không hợp lệ (đã báo lỗi ở ô ngày)
    if (newStart && newEnd && newEnd < newStart) return [];

    const hasDateFilter = Boolean(newStart || newEnd);
    const formStart = newStart ?? "0000-01-01";
    const formEnd = newEnd ?? "9999-12-31";

    const formCriteria = planModal.checklistItems
      .map((raw) => ({ raw, norm: normalizeViCriteria(raw) }))
      .filter((c) => c.norm.length > 0);
    const formTitleNorm = normalizeViCriteria(planModal.title);

    const warnings: Array<{
      schedule: MaintenanceScheduleResponse;
      existingStart: string | null;
      existingEnd: string | null;
      overlapStart: string | null;
      overlapEnd: string | null;
      hasDateFilter: boolean;
      overlappingCriteria: string[];
      titleMatched: boolean;
    }> = [];

    for (const s of existingList) {
      if (planModal.mode === "edit" && s.id === planModal.scheduleId) continue;
      if (s.active === false || s.lifecycleStatus === "ENDED") continue;
      if (planModal.kind === "kiosk") {
        if (
          s.droneUnitId != null ||
          s.lockerId !== Number(planModal.lockerId)
        ) {
          continue;
        }
      } else {
        if (s.droneUnitId !== Number(planModal.droneUnitId)) continue;
      }

      const rawExStart =
        backendToVnWallClock(s.startDate)?.date ??
        backendToVnWallClock(s.nextDueAt)?.date ??
        backendToVnWallClock(s.createdAt)?.date ??
        null;
      const rawExEnd = backendToVnWallClock(s.endDate)?.date ?? null;
      const exStart =
        rawExStart && rawExEnd && rawExStart > rawExEnd ? rawExEnd : rawExStart;
      const exEnd = rawExEnd;

      const sStart = exStart ?? "0000-01-01";
      const sEnd = exEnd ?? "9999-12-31";

      // Kiểm tra giao nhau về khoảng thời gian
      const oStart = formStart > sStart ? formStart : sStart;
      const oEnd = formEnd < sEnd ? formEnd : sEnd;
      if (oStart > oEnd) continue;

      // Đối chiếu tiêu chí kiểm định (không phân biệt dấu & hoa/thường)
      const existingCriteriaNorms = (s.checklistItems ?? [])
        .map((item) => normalizeViCriteria(item))
        .filter((n) => n.length > 0);

      const overlappingCriteria: string[] = [];
      for (const fc of formCriteria) {
        const matched = existingCriteriaNorms.some(
          (ec) =>
            fc.norm === ec ||
            (fc.norm.length >= 8 &&
              ec.length >= 8 &&
              (fc.norm.includes(ec) || ec.includes(fc.norm))),
        );
        if (matched) overlappingCriteria.push(fc.raw);
      }

      // Đối chiếu tên kế hoạch trùng / tương tự
      const exTitleNorm = normalizeViCriteria(s.title ?? "");
      const titleMatched = Boolean(
        formTitleNorm.length >= 4 &&
          exTitleNorm.length >= 4 &&
          (formTitleNorm === exTitleNorm ||
            (formTitleNorm.length >= 6 &&
              exTitleNorm.length >= 6 &&
              (formTitleNorm.includes(exTitleNorm) ||
                exTitleNorm.includes(formTitleNorm)))),
      );

      if (overlappingCriteria.length === 0 && !titleMatched) continue;

      warnings.push({
        schedule: s,
        existingStart: exStart,
        existingEnd: exEnd,
        overlapStart: hasDateFilter && oStart !== "0000-01-01" ? oStart : null,
        overlapEnd: hasDateFilter && oEnd !== "9999-12-31" ? oEnd : null,
        hasDateFilter,
        overlappingCriteria,
        titleMatched,
      });
    }

    return warnings;
  }, [planModal, deviceOverlapQueryEnabled, deviceSchedulesData]);

  const allOverlappingCriteriaSet = useMemo(() => {
    const set = new Set<string>();
    for (const w of scheduleOverlapWarnings) {
      for (const c of w.overlappingCriteria) {
        set.add(c);
      }
    }
    return set;
  }, [scheduleOverlapWarnings]);

  // Tự động tra cứu KTV đang phụ trách thiết bị (Kiosk / Drone) khi tạo kế hoạch mới
  const selectedDeviceTechnician = useMemo(() => {
    if (!planModal || planModal.mode !== "create") return null;
    if (planModal.kind === "kiosk") {
      if (planModal.lockerId === "") return null;
      const lockerIdNum = Number(planModal.lockerId);
      const lk =
        allLockers.find((l: any) => (l.id ?? l.lockerId) === lockerIdNum) ??
        lockerMap.get(lockerIdNum);
      const techId = lk?.assignedTechnicianId ?? null;
      if (techId == null) {
        return {
          hasDevice: true as const,
          technicianId: null as number | null,
          name: null as string | null,
          phoneNumber: null as string | null,
          email: null as string | null,
        };
      }
      const techUser = technicians.find((u: any) => u.id === Number(techId));
      return {
        hasDevice: true as const,
        technicianId: Number(techId),
        name:
          lk?.assignedTechnicianName ||
          techUser?.fullName ||
          techUser?.name ||
          `KTV #${techId}`,
        phoneNumber: techUser?.phoneNumber ?? null,
        email: techUser?.email ?? null,
      };
    }

    if (planModal.droneUnitId === "") return null;
    const droneIdNum = Number(planModal.droneUnitId);
    const dr = drones.find((d) => d.id === droneIdNum);
    const techId = dr?.assignedTechnicianId ?? null;
    if (techId == null) {
      return {
        hasDevice: true as const,
        technicianId: null as number | null,
        name: null as string | null,
        phoneNumber: null as string | null,
        email: null as string | null,
      };
    }
    const techUser = droneTechnicians.find((u: any) => u.id === Number(techId));
    return {
      hasDevice: true as const,
      technicianId: Number(techId),
      name:
        dr?.assignedTechnicianName ||
        techUser?.fullName ||
        techUser?.name ||
        `KTV #${techId}`,
      phoneNumber: techUser?.phoneNumber ?? null,
      email: techUser?.email ?? null,
    };
  }, [planModal, allLockers, lockerMap, drones, technicians, droneTechnicians]);

  // Đồng bộ tự động assignedTechnicianId khi chọn thiết bị hoặc khi danh sách tủ/drone vừa tải xong
  useEffect(() => {
    if (!planModal || planModal.mode !== "create") return;
    if (selectedDeviceTechnician?.technicianId != null) {
      if (
        planModal.assignedTechnicianId !== selectedDeviceTechnician.technicianId
      ) {
        clearPlanError("assignedTechnicianId");
        setPlanModal((p) =>
          p
            ? {
                ...p,
                assignedTechnicianId: selectedDeviceTechnician.technicianId!,
              }
            : p,
        );
      }
    }
  }, [
    planModal?.mode,
    planModal?.kind,
    planModal?.lockerId,
    planModal?.droneUnitId,
    planModal?.assignedTechnicianId,
    selectedDeviceTechnician?.technicianId,
  ]);

  const clearPlanError = (key: PlanFormErrorKey) =>
    setPlanErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  const [deleteConfirm, setDeleteConfirm] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const [selectedSchedule, setSelectedSchedule] =
    useState<MaintenanceScheduleResponse | null>(null);
  const [inspectingSchedule, setInspectingSchedule] =
    useState<MaintenanceScheduleResponse | null>(null);
  const [assigningSchedule, setAssigningSchedule] =
    useState<MaintenanceScheduleResponse | null>(null);
  const [selectedTechToAssign, setSelectedTechToAssign] = useState<number | "">(
    "",
  );
  const [assignReason, setAssignReason] = useState("");
  const [enlargedPhoto, setEnlargedPhoto] = useState<string | null>(null);

  // ---- Modal Nghiệm thu (Admin xác nhận biên bản KTV) ----
  const [inspectNote, setInspectNote] = useState("");
  const [inspectPhotoFiles, setInspectPhotoFiles] = useState<File[]>([]);
  const {
    upload: uploadInspectPhotos,
    items: inspectUploadItems,
    isUploading: isUploadingInspectPhotos,
    reset: resetInspectUpload,
  } = useImageUpload("REPORT_EVIDENCE");
  const [inspectItems, setInspectItems] = useState<
    Record<string, { result: InspectionItemVerdict | null; note: string }>
  >({});
  const [inspectVerdict, setInspectVerdict] = useState<
    "PASSED" | "FAILED" | null
  >(null);
  const [faultBoxId, setFaultBoxId] = useState<number | "">("");
  const [faultReason, setFaultReason] = useState("");
  const [inspectReassignTechId, setInspectReassignTechId] = useState<
    number | ""
  >("");

  // Query logs cho schedule đang xem chi tiết HOẶC đang ghi nhận kiểm tra (để hiện kết quả KTV)
  const activeLogScheduleId =
    selectedSchedule?.id ?? inspectingSchedule?.id ?? 0;
  const { data: inspectionLogsData, isLoading: isLoadingLogs } =
    useGetScheduleInspectionLogsQuery(activeLogScheduleId, {
      skip: activeLogScheduleId === 0,
    });
  const inspectionLogs = inspectionLogsData?.data ?? [];

  // Biên bản gần nhất của KTV (chưa được Admin duyệt, hoặc bản ghi mới nhất)
  const latestKtvLog = useMemo(() => {
    if (!inspectingSchedule) return null;
    return (
      inspectionLogs.find((l) => !l.adminReviewedAt) ??
      inspectionLogs[0] ??
      null
    );
  }, [inspectingSchedule, inspectionLogs]);

  // Phiếu sự cố & nhật ký xử lý KTV liên quan tới lần kiểm tra đang nghiệm thu
  // (ưu tiên phiếu khắc phục gần nhất do QTV mở ở vòng 1 nếu có, sau đó tới phiếu KTV tạo ban đầu)
  const inspectLinkedReportId =
    inspectingSchedule != null
      ? (latestKtvLog?.adminCreatedReportId ??
        latestKtvLog?.createdReportId ??
        inspectingSchedule.pendingReportId ??
        null)
      : null;
  const { data: inspectReportLogsData, isLoading: isLoadingInspectReportLogs } =
    useGetReportLogsQuery(inspectLinkedReportId ?? 0, {
      skip: !inspectLinkedReportId,
    });
  const { data: inspectAllReportsData } = useGetAllAdminReportsQuery(
    undefined,
    {
      skip: !inspectLinkedReportId,
    },
  );
  const { data: inspectReportAttachmentsData } =
    useGetAdminReportAttachmentsQuery(inspectLinkedReportId ?? 0, {
      skip: !inspectLinkedReportId,
    });
  const inspectLinkedReport = useMemo(
    () =>
      inspectLinkedReportId != null
        ? (inspectAllReportsData?.data?.find(
            (r) => r.id === inspectLinkedReportId,
          ) ?? null)
        : null,
    [inspectAllReportsData, inspectLinkedReportId],
  );
  const inspectRepairLogs = inspectReportLogsData?.data ?? [];
  const inspectReportAttachments = inspectReportAttachmentsData?.data ?? [];
  const previousInspectLogs = useMemo(
    () => inspectionLogs.filter((l) => l.id !== latestKtvLog?.id),
    [inspectionLogs, latestKtvLog],
  );

  const ktvChecklistMap = useMemo(() => {
    const map = new Map<string, InspectionItemResult>();
    const parsed = parseChecklistResults(latestKtvLog?.checklistResults);
    if (parsed?.kind === "items") {
      for (const item of parsed.items) {
        map.set(item.label, item);
      }
    }
    return map;
  }, [latestKtvLog]);

  // Biên bản kiểm tra Admin đang chấm
  const inspectChecklist = inspectingSchedule?.checklistItems ?? [];
  const inspectHasChecklist = inspectChecklist.length > 0;
  const inspectUnanswered = inspectChecklist.filter(
    (label) => !inspectItems[label]?.result,
  ).length;
  const inspectOutcome: "PASSED" | "FAILED" | null = inspectHasChecklist
    ? inspectChecklist.some((label) => inspectItems[label]?.result === "FAIL")
      ? "FAILED"
      : inspectUnanswered === 0
        ? "PASSED"
        : null
    : inspectVerdict;

  const inspectLockerId =
    inspectingSchedule && !isDroneSchedule(inspectingSchedule)
      ? inspectingSchedule.lockerId
      : null;
  const { data: inspectLayoutData } = useGetLockerLayoutQuery(
    inspectLockerId ?? 0,
    {
      skip: !inspectLockerId || inspectOutcome !== "FAILED",
    },
  );
  const inspectCells = inspectLayoutData?.data?.cells ?? [];

  // Trạng thái ca trực & vị trí GPS KTV (phục vụ modal Đổi KTV kỳ quá hạn & giao phiếu khi QTV chấm Không đạt)
  const needTechPresence = Boolean(
    assigningSchedule || (inspectingSchedule && inspectOutcome === "FAILED"),
  );
  const {
    data: techPresencesData,
    isFetching: isFetchingTechPresences,
  } = useGetTechnicianPresencesQuery(
    { all: true },
    {
      skip: !needTechPresence,
      pollingInterval: needTechPresence ? 15000 : 0,
    },
  );
  const techPresences = techPresencesData?.data ?? [];

  const resolveScheduleCoords = (
    schedule?: MaintenanceScheduleResponse | null,
  ): { lat: number; lng: number } | null => {
    if (!schedule) return null;
    const linkedLockerId =
      schedule.lockerId ??
      (schedule.droneUnitId != null
        ? drones.find(
            (d) => d.id === schedule.droneUnitId || d.code === schedule.droneCode,
          )?.lockerId
        : null);
    const lk =
      linkedLockerId != null ? lockerMap.get(linkedLockerId) : undefined;
    if (typeof lk?.latitude === "number" && typeof lk?.longitude === "number") {
      return { lat: lk.latitude, lng: lk.longitude };
    }
    return null;
  };

  const priorAdminRejections = latestKtvLog?.adminRejectionCount ?? 0;
  const isFinalEscalationRound =
    priorAdminRejections >= MAX_ADMIN_REJECTIONS - 1;
  const priorRejectionRounds = useMemo(
    () => parseAdminRejectionHistory(latestKtvLog?.adminRejectionHistory),
    [latestKtvLog?.adminRejectionHistory],
  );

  const isScheduleLocked = (s: MaintenanceScheduleResponse) =>
    Boolean(
      s.inspectionInProgress ||
      s.awaitingAdminReview ||
      (s.pendingReportId != null && !isReportClosed(s.pendingReportStatus)),
    );

  // ---- Mở Modal Thiết lập kế hoạch mới / Sửa kế hoạch (đồng bộ UI & logic) ----
  const openCreateModal = () => {
    const kind = subTab;
    setPlanErrors({});
    setPlanModal({
      mode: "create",
      kind,
      stationLockerId:
        kind === "drone" && filterStation !== "ALL" ? filterStation : "",
      lockerId: "",
      droneUnitId: "",
      title: "",
      intervalDays: kind === "kiosk" ? 30 : 14,
      assignedTechnicianId: "",
      priority: "NORMAL",
      firstDueDate: "",
      endDate: "",
      locationNote: "",
      checklistItems: defaultChecklist(t, kind),
    });
  };

  const openEditModal = (s: MaintenanceScheduleResponse) => {
    const kind = isDroneSchedule(s) ? "drone" : "kiosk";
    const dueWall = backendToVnWallClock(s.nextDueAt);
    const endWall = backendToVnWallClock(s.endDate);
    setPlanErrors({});
    setPlanModal({
      mode: "edit",
      kind,
      scheduleId: s.id,
      stationLockerId: s.lockerId ?? "",
      lockerId: s.lockerId ?? "",
      droneUnitId: s.droneUnitId ?? "",
      title: s.title ?? "",
      intervalDays: s.intervalDays ?? (kind === "kiosk" ? 30 : 14),
      assignedTechnicianId: s.assignedTechnicianId ?? "",
      priority: (s.priority as "NORMAL" | "HIGH" | "URGENT") || "NORMAL",
      firstDueDate: dueWall?.date ?? "",
      endDate: endWall?.date ?? "",
      locationNote: s.locationNote ?? "",
      checklistItems:
        s.checklistItems && s.checklistItems.length > 0
          ? [...s.checklistItems]
          : [],
      originalDueDate: dueWall?.date ?? "",
    });
  };

  /** Kiểm tra tức thời quan hệ giữa Ngày bắt đầu, Ngày kết thúc và Chu kỳ lặp ngay lúc người dùng nhập. */
  const syncDateAndIntervalErrors = (nextForm: PlanFormState) => {
    const todayStr = getTodayVnDateStr();
    const minInterval = nextForm.mode === "create" ? 1 : 0;
    const maxRange = calcMaxIntervalDays(
      nextForm.firstDueDate,
      nextForm.endDate,
    );

    setPlanErrors((prev) => {
      const next: PlanFormErrors = { ...prev };

      // 1. Ngày bắt đầu
      if (
        nextForm.mode === "create" &&
        nextForm.firstDueDate &&
        nextForm.firstDueDate < todayStr
      ) {
        next.firstDueDate = "Ngày bắt đầu không được nhỏ hơn ngày hôm nay.";
      } else if (nextForm.firstDueDate) {
        delete next.firstDueDate;
      }

      // 2. Ngày kết thúc
      if (
        nextForm.firstDueDate &&
        nextForm.endDate &&
        nextForm.endDate < nextForm.firstDueDate
      ) {
        next.endDate =
          "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu kiểm tra.";
      } else if (nextForm.endDate) {
        delete next.endDate;
      }

      // 3. Chu kỳ lặp so với khoảng (ngày kết thúc - ngày bắt đầu + 1)
      if (nextForm.intervalDays !== "") {
        const val = Number(nextForm.intervalDays);
        if (!Number.isInteger(val) || val < minInterval || val > 365) {
          next.intervalDays =
            nextForm.mode === "create"
              ? "Chu kỳ lặp phải là số nguyên từ 1 đến 365 ngày."
              : "Chu kỳ lặp phải là số nguyên từ 0 đến 365 ngày.";
        } else if (maxRange !== null && val > maxRange) {
          next.intervalDays = `Chu kỳ lặp tối đa ${maxRange} ngày (theo khoảng ngày bắt đầu – ngày kết thúc đã chọn).`;
        } else {
          delete next.intervalDays;
        }
      }

      return next;
    });
  };

  const validatePlanModal = (form: PlanFormState): PlanFormErrors => {
    const errors: PlanFormErrors = {};
    const todayStr = getTodayVnDateStr();

    if (form.mode === "create") {
      const hasDeviceSelected =
        form.kind === "kiosk"
          ? Boolean(form.lockerId)
          : Boolean(form.droneUnitId);
      if (form.kind === "kiosk" && !form.lockerId) {
        errors.device = "Vui lòng chọn trạm Kiosk cần thiết lập lịch.";
      } else if (form.kind === "drone" && !form.droneUnitId) {
        errors.device = "Vui lòng chọn thiết bị Drone cần thiết lập lịch.";
      }
      if (hasDeviceSelected && !form.assignedTechnicianId) {
        errors.assignedTechnicianId =
          "Thiết bị chưa có KTV phụ trách mặc định — vui lòng chọn kỹ thuật viên cho lịch này.";
      }
    }

    if (!form.title.trim()) {
      errors.title = "Vui lòng nhập tên kế hoạch kiểm tra.";
    }

    if (!form.priority) {
      errors.priority = "Vui lòng chọn mức độ ưu tiên.";
    }

    if (!form.firstDueDate) {
      errors.firstDueDate =
        form.mode === "create"
          ? "Vui lòng chọn ngày bắt đầu kiểm tra."
          : "Vui lòng chọn ngày đến hạn kế tiếp.";
    } else if (form.mode === "create" && form.firstDueDate < todayStr) {
      errors.firstDueDate = "Ngày bắt đầu không được nhỏ hơn ngày hôm nay.";
    }

    if (!form.endDate) {
      errors.endDate = "Vui lòng chọn ngày kết thúc lịch.";
    } else if (form.firstDueDate && form.endDate < form.firstDueDate) {
      errors.endDate =
        "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu kiểm tra.";
    }

    const minInterval = form.mode === "create" ? 1 : 0;
    const maxRange = calcMaxIntervalDays(form.firstDueDate, form.endDate);
    if (
      form.intervalDays === "" ||
      !Number.isInteger(form.intervalDays) ||
      form.intervalDays < minInterval ||
      form.intervalDays > 365
    ) {
      errors.intervalDays =
        form.mode === "create"
          ? "Chu kỳ lặp phải là số nguyên từ 1 đến 365 ngày."
          : "Chu kỳ lặp phải là số nguyên từ 0 đến 365 ngày.";
    } else if (maxRange !== null && form.intervalDays > maxRange) {
      errors.intervalDays = `Chu kỳ lặp tối đa ${maxRange} ngày (theo khoảng ngày bắt đầu – ngày kết thúc đã chọn).`;
    }

    if (form.checklistItems.length === 0) {
      errors.checklistItems =
        "Vui lòng chọn hoặc thêm ít nhất 1 tiêu chí kiểm tra.";
    }

    return errors;
  };

  const submitPlanModal = async () => {
    if (!planModal) return;
    const errors = validatePlanModal(planModal);
    setPlanErrors(errors);
    const errorKeys = Object.keys(errors) as PlanFormErrorKey[];
    if (errorKeys.length > 0) {
      if (errorKeys.length === 1) {
        toast.error(errors[errorKeys[0]]);
      } else {
        const fieldNames = errorKeys
          .map((k) => PLAN_FIELD_LABELS[k](planModal.kind))
          .join(", ");
        toast.error(`Vui lòng nhập/kiểm tra lại: ${fieldNames}.`, {
          description: errors[errorKeys[0]],
        });
      }
      return;
    }

    if (
      planModal.kind === "drone" &&
      droneAllocation &&
      droneAllocation.totalActiveDrones >= 2 &&
      droneAllocation.blocked
    ) {
      toast.error(
        "Không thể lưu lịch do xung đột bảo trì toàn bộ Drone tại trạm",
        {
          description:
            droneAllocation.warningMessage ||
            "Vui lòng chọn ngày bắt đầu hoặc chu kỳ khác để luôn còn ít nhất 1 Drone sẵn sàng hoạt động tại trạm.",
        },
      );
      return;
    }

    const trimmedTitle = planModal.title.trim();
    const intervalVal = Number(planModal.intervalDays);
    const firstDueUtc = vnWallClockToBackendUtc(
      planModal.firstDueDate,
      "00:00",
    );
    const endDateUtc = vnWallClockToBackendUtc(planModal.endDate, "23:59");

    try {
      if (planModal.mode === "create") {
        await createSchedule({
          ...(planModal.kind === "kiosk"
            ? { lockerId: Number(planModal.lockerId) }
            : { droneUnitId: Number(planModal.droneUnitId) }),
          title: trimmedTitle,
          intervalDays: intervalVal,
          assignedTechnicianId: Number(planModal.assignedTechnicianId),
          priority: planModal.priority || "NORMAL",
          checklist: planModal.checklistItems.join("\n"),
          firstDueDate: firstDueUtc,
          endDate: endDateUtc,
          locationNote: planModal.locationNote.trim() || undefined,
        }).unwrap();
        toast.success("Đã thiết lập kế hoạch kiểm tra định kỳ thành công.");
      } else if (planModal.scheduleId) {
        const dueChanged =
          planModal.firstDueDate !== "" &&
          planModal.firstDueDate !== planModal.originalDueDate;
        await updateSchedule({
          id: planModal.scheduleId,
          data: {
            title: trimmedTitle,
            intervalDays: intervalVal,
            priority: planModal.priority || "NORMAL",
            checklist: planModal.checklistItems.join("\n"),
            locationNote: planModal.locationNote.trim(),
            ...(dueChanged && firstDueUtc ? { firstDueDate: firstDueUtc } : {}),
            ...(endDateUtc ? { endDate: endDateUtc } : {}),
          },
        }).unwrap();
        toast.success(t("admin.maintenance.schedules.toast.updated"), {
          description: t("admin.maintenance.schedules.toast.updatedDesc", {
            title: trimmedTitle,
          }),
        });
      }
      setPlanErrors({});
      setPlanModal(null);
    } catch (err: any) {
      toast.error(
        planModal.mode === "create"
          ? "Không thể tạo kế hoạch kiểm tra"
          : "Không thể cập nhật kế hoạch",
        {
          description:
            err?.data?.message ||
            err?.message ||
            "Vui lòng kiểm tra lại thông tin.",
        },
      );
    }
  };

  // ---- Mở Modal Ghi nhận kiểm tra (Admin xác minh kết quả KTV) ----
  const openInspectionModal = (s: MaintenanceScheduleResponse) => {
    setInspectingSchedule(s);
    setInspectNote("");
    setInspectPhotoFiles([]);
    resetInspectUpload();
    setInspectItems({});
    setInspectVerdict(null);
    setFaultBoxId("");
    setFaultReason("");
    setInspectReassignTechId("");
  };

  // Điều hướng từ thông báo chuông Admin, Nhật ký thao tác, Lịch sử bảo trì tủ/drone (?tab=schedules&scheduleId=...&action=inspect)
  useEffect(() => {
    if (!scheduleIdParam) {
      handledDeepLinkKeyRef.current = null;
      return;
    }
    const key = `${scheduleIdParam}:${statusParam ?? ""}:${actionParam ?? ""}:${lockedKind ?? "all"}`;
    if (handledDeepLinkKeyRef.current === key) return;

    const candidates = [
      ...activeSchedules,
      ...(deepLinkSchedulesData?.data ?? []),
    ];
    const targetRaw = candidates.find((s) => s.id === scheduleIdParam);
    if (!targetRaw) {
      if (
        !isLoadingDeepLink &&
        !isFetchingDeepLink &&
        deepLinkSchedulesData !== undefined
      ) {
        handledDeepLinkKeyRef.current = key;
        toast.warning(
          `Lịch bảo trì #${scheduleIdParam} không còn tồn tại hoặc đã bị xoá.`,
        );
        const cleaned = new URLSearchParams(searchParams);
        cleaned.set("tab", "schedules");
        cleaned.delete("scheduleId");
        cleaned.delete("action");
        cleaned.delete("status");
        setSearchParams(cleaned, { replace: true });
      }
      return;
    }

    const nextSubTab: "kiosk" | "drone" = isDroneSchedule(targetRaw)
      ? "drone"
      : "kiosk";
    // Nếu mở link lịch Drone trên trang Kiosk (hoặc ngược lại), chuyển sang đúng trang bảo trì và giữ scheduleId để mở modal ngay
    if (lockedKind && lockedKind !== nextSubTab) {
      const next = new URLSearchParams(searchParams);
      next.set("tab", "schedules");
      next.set("scheduleId", String(targetRaw.id));
      next.delete("subTab");
      const basePath =
        nextSubTab === "drone"
          ? "/admin/drone-maintenance"
          : "/admin/kiosk-maintenance";
      navigate(`${basePath}?${next.toString()}`, { replace: true });
      return;
    }

    handledDeepLinkKeyRef.current = key;
    const droneInfo =
      targetRaw.droneUnitId != null
        ? drones.find(
            (d) =>
              d.id === targetRaw.droneUnitId || d.code === targetRaw.droneCode,
          )
        : null;
    const linkedLockerId = targetRaw.lockerId ?? droneInfo?.lockerId ?? null;
    const lockerInfo = linkedLockerId
      ? lockerMap.get(linkedLockerId)
      : targetRaw.lockerCode
        ? lockerMap.get(targetRaw.lockerCode)
        : null;
    const enriched: MaintenanceScheduleResponse = {
      ...targetRaw,
      lockerId: linkedLockerId ?? targetRaw.lockerId,
      lockerName:
        targetRaw.lockerName ??
        droneInfo?.lockerName ??
        lockerInfo?.name ??
        null,
      lockerCode: targetRaw.lockerCode ?? lockerInfo?.code ?? null,
      address: targetRaw.address || lockerInfo?.address || null,
    };

    if (!lockedKind) {
      setSubTab(nextSubTab);
    }
    setFilterStation("ALL");
    setFilterDevice("ALL");
    setFilterTechnician("ALL");
    setSearchQuery("");
    setPage(0);

    if (actionParam === "inspect" && enriched.awaitingAdminReview) {
      setFilterStatus("AWAITING_REVIEW");
      openInspectionModal(enriched);
    } else {
      if (
        statusParam === "AWAITING_REVIEW" ||
      statusParam === "DUE_OVERDUE" ||
        statusParam === "ONGOING" ||
        statusParam === "UPCOMING" ||
        statusParam === "ENDED" ||
        statusParam === "ALL"
      ) {
        setFilterStatus(statusParam);
      } else if (enriched.awaitingAdminReview) {
        setFilterStatus("AWAITING_REVIEW");
      } else {
        setFilterStatus("ALL");
      }
      setSelectedSchedule(enriched);
    }

    // Xoá scheduleId/action khỏi URL sau khi mở modal để đóng modal không tự bật lại
    const cleaned = new URLSearchParams(searchParams);
    cleaned.set("tab", "schedules");
    if (lockedKind) {
      cleaned.delete("subTab");
    } else {
      cleaned.set("subTab", nextSubTab);
    }
    cleaned.delete("scheduleId");
    cleaned.delete("action");
    cleaned.delete("status");
    setSearchParams(cleaned, { replace: true });
  }, [
    scheduleIdParam,
    statusParam,
    actionParam,
    lockedKind,
    activeSchedules,
    deepLinkSchedulesData,
    isLoadingDeepLink,
    isFetchingDeepLink,
    drones,
    lockerMap,
    searchParams,
    setSearchParams,
    navigate,
  ]);

  const setInspectItem = (
    label: string,
    patch: Partial<{ result: InspectionItemVerdict | null; note: string }>,
  ) =>
    setInspectItems((prev) => ({
      ...prev,
      [label]: {
        result: prev[label]?.result ?? null,
        note: prev[label]?.note ?? "",
        ...patch,
      },
    }));

  const submitInspection = async () => {
    if (!inspectingSchedule) return;
    if (inspectHasChecklist && inspectUnanswered > 0) {
      toast.error(t("admin.maintenance.schedules.toast.checklistIncomplete"), {
        description: t(
          "admin.maintenance.schedules.toast.checklistIncompleteDesc",
          { count: inspectUnanswered },
        ),
      });
      return;
    }
    if (!inspectOutcome) {
      toast.error(t("admin.maintenance.schedules.toast.noOutcome"), {
        description: t("admin.maintenance.schedules.toast.noOutcomeDesc"),
      });
      return;
    }

    const failed = inspectOutcome === "FAILED";
    if (failed) {
      const hasFailItemNote =
        inspectHasChecklist &&
        inspectChecklist.some(
          (label) =>
            inspectItems[label]?.result === "FAIL" &&
            Boolean(inspectItems[label]?.note?.trim()),
        );
      if (!hasFailItemNote && !inspectNote.trim() && !faultReason.trim()) {
        toast.error("Vui lòng nhập lý do cụ thể khi đánh giá không đạt", {
          description:
            "Nhập ghi chú ở tiêu chí không đạt, mô tả lỗi hoặc nhận xét chung trước khi xác nhận.",
        });
        return;
      }
    }

    let uploadedUrls: string[] = [];
    if (inspectPhotoFiles.length > 0) {
      try {
        const uploaded = await uploadInspectPhotos(inspectPhotoFiles);
        uploadedUrls = uploaded
          .map((a) => a.secureUrl)
          .filter((u): u is string => Boolean(u));
      } catch (err) {
        if (!isHandledUploadError(err)) {
          toast.error("Tải ảnh lên thất bại", {
            description: getMediaErrorMessage(err, "Vui lòng thử lại."),
          });
        }
        return;
      }
    }

    const payload: CompleteScheduleRequest = {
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
      photoUrls: uploadedUrls.length > 0 ? uploadedUrls : undefined,
      faultBoxId: failed && faultBoxId !== "" ? Number(faultBoxId) : undefined,
      faultReason: failed ? faultReason.trim() || undefined : undefined,
      reassignTechnicianId:
        failed && inspectReassignTechId !== ""
          ? Number(inspectReassignTechId)
          : undefined,
    };

    try {
      const res = await completeSchedule({
        id: inspectingSchedule.id,
        data: payload,
      }).unwrap();
      const updated = res.data;
      if (failed && isFinalEscalationRound) {
        toast.warning(
          `Đã leo thang sự cố khẩn cấp (đạt giới hạn ${MAX_ADMIN_REJECTIONS}/${MAX_ADMIN_REJECTIONS} lần từ chối)`,
          {
            description:
              "Thiết bị đã được đưa vào bảo trì chuyên sâu bằng phiếu sự cố khẩn cấp độc lập và tách khỏi vòng lặp lịch định kỳ.",
          },
        );
      } else if (updated?.lastResult === "FAILED" && updated.pendingReportId) {
        toast.warning(
          t("admin.maintenance.schedules.toast.recordedFailed", {
            title: inspectingSchedule.title,
          }),
          {
            description: t(
              "admin.maintenance.schedules.toast.recordedFailedPendingDesc",
              {
                id: updated.pendingReportId,
              },
            ),
          },
        );
      } else {
        toast.success("Đã ghi nhận kết quả nghiệm thu kiểm tra định kỳ.");
      }
      setInspectingSchedule(null);
      setInspectPhotoFiles([]);
      setInspectReassignTechId("");
      resetInspectUpload();
    } catch (err: any) {
      toast.error(t("admin.maintenance.schedules.toast.saveInspectionFailed"), {
        description:
          err?.data?.message ||
          err?.message ||
          t("admin.maintenance.schedules.toast.checkInfo"),
      });
    }
  };

  // KTV phụ trách lịch = KTV phụ trách thiết bị. Admin chỉ được đổi KTV cho RIÊNG kỳ đang quá hạn,
  // và chỉ thao tác ở card "Đến hạn hôm nay / Quá hạn".
  const canSubstitute = (s: MaintenanceScheduleResponse) =>
    filterStatus === "DUE_OVERDUE" && Boolean(s.overdue) && !isScheduleLocked(s);

  const handleOpenAssignModal = (s: MaintenanceScheduleResponse) => {
    if (!s.overdue || isScheduleLocked(s)) {
      toast.warning(
        "Chỉ được đổi KTV khi kỳ kiểm tra đã quá hạn mà KTV phụ trách chưa thực hiện.",
      );
      return;
    }
    setAssigningSchedule(s);
    setSelectedTechToAssign("");
    setAssignReason("");
  };

  const handleSaveTechnicianAssignment = async () => {
    if (!assigningSchedule) return;
    const techId =
      selectedTechToAssign === "" ? null : Number(selectedTechToAssign);
    const techName = techId
      ? ([...technicians, ...droneTechnicians].find(
          (tech) => tech.id === techId,
        )?.fullName ??
        t("admin.maintenance.schedules.labels.techNumber", { id: techId }))
      : null;

    if (techId === null) {
      toast.warning("Vui lòng chọn KTV thực hiện kỳ kiểm tra quá hạn.");
      return;
    }
    const backToPrimary = techId === assigningSchedule.assignedTechnicianId;

    try {
      await assignTechnician({
        id: assigningSchedule.id,
        technicianId: techId,
        reason: assignReason.trim() || null,
      }).unwrap();
      toast.success(
        backToPrimary
          ? `Đã trả kỳ kiểm tra này về cho KTV phụ trách thiết bị ${techName}.`
          : `Đã giao kỳ kiểm tra quá hạn cho KTV ${techName}. Các kỳ sau vẫn do KTV phụ trách thiết bị thực hiện.`,
      );
      setAssigningSchedule(null);
    } catch (err: any) {
      toast.error(t("admin.maintenance.schedules.toast.assignFailed"), {
        description:
          err?.data?.message || err?.message || t("common.pleaseRetry"),
      });
    }
  };

  const getRemainingDaysInfo = (s: MaintenanceScheduleResponse) => {
    if (s.lifecycleStatus === "ENDED") return null;
    if (s.lifecycleStatus === "UPCOMING") {
      const startDiff = daysUntil(s.startDate ?? s.nextDueAt);
      if (startDiff === null || startDiff <= 0) return null;
      return {
        text:
          startDiff === 1
            ? "Bắt đầu vào ngày mai"
            : `Bắt đầu sau ${startDiff} ngày`,
        isOverdue: false,
      };
    }
    if (s.overdue && (s.overdueDays ?? 0) > 0) {
      return {
        text: t("admin.maintenance.schedules.remaining.overdueDays", {
          days: s.overdueDays!,
        }),
        isOverdue: true,
      };
    }
    if (s.dueToday) {
      return { text: "Đến hạn kiểm tra hôm nay", isOverdue: true };
    }
    const diffDays = daysUntil(s.nextDueAt);
    if (diffDays === null) return null;
    if (diffDays < 0) {
      return {
        text: t("admin.maintenance.schedules.remaining.overdueDays", {
          days: Math.abs(diffDays),
        }),
        isOverdue: true,
      };
    }
    if (diffDays === 0) {
      return { text: "Đến hạn kiểm tra hôm nay", isOverdue: true };
    }
    if (diffDays === 1) {
      return { text: "Kỳ kiểm tra tiếp theo: còn 1 ngày", isOverdue: false };
    }
    return {
      text: `Kỳ kiểm tra tiếp theo: còn ${diffDays} ngày`,
      isOverdue: false,
    };
  };

  const getPriorityBadge = (p?: string | null) => {
    switch (p) {
      case "URGENT":
        return (
          <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[10px]">
            {t("admin.maintenance.schedules.priority.urgent")}
          </Badge>
        );
      case "HIGH":
        return (
          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px]">
            {t("admin.maintenance.schedules.priority.high")}
          </Badge>
        );
      default:
        return (
          <Badge
            variant="outline"
            className="text-[10px] text-muted-foreground"
          >
            {t("admin.maintenance.schedules.priority.normal")}
          </Badge>
        );
    }
  };

  const totalKioskCount = kioskCountData?.data?.totalElements ?? 0;
  const totalDroneCount = droneCountData?.data?.totalElements ?? 0;
  const awaitingReviewCount = paged?.awaitingReviewCount ?? 0;
  const dueOrOverdueCount = paged?.dueOrOverdueCount ?? 0;
  const overdueCount = paged?.overdueCount ?? 0;
  const ongoingCount = paged?.ongoingCount ?? 0;
  const upcomingCount = paged?.upcomingCount ?? 0;
  let newOngoingCount = 0;
  let newUpcomingCount = 0;
  for (const s of newCheckData?.data?.content ?? []) {
    if (!isRecentSchedule(s)) continue;
    if (s.lifecycleStatus === "ONGOING") newOngoingCount += 1;
    else if (s.lifecycleStatus === "UPCOMING") newUpcomingCount += 1;
  }
  const newCreatedCount = newOngoingCount + newUpcomingCount;
  const endedCount = paged?.endedCount ?? 0;
  const deletedCount = paged?.deletedCount ?? 0;
  const totalFilteredAll = ongoingCount + upcomingCount + endedCount;
  const deviceCounts = paged?.deviceCounts ?? {};
  const technicianCounts = paged?.technicianCounts ?? {};
  const deviceTotalCount = paged?.deviceTotalCount ?? totalFilteredAll;
  const technicianTotalCount = paged?.technicianTotalCount ?? totalFilteredAll;

  return (
    <Card className="border border-border/80 shadow-xs">
      <CardHeader className="pb-3 border-b border-border/60">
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

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Sub-Tabs Phân tách Kiosk và Drone (chỉ hiện khi không khoá theo từng trang riêng) */}
            {!lockedKind && (
              <div
                className="flex items-center gap-1.5 p-1 bg-muted rounded-lg border border-border/60"
                data-tour="maintenance-sched-subtabs"
              >
                <button
                  type="button"
                  onClick={() => handleSwitchSubTab("kiosk")}
                  data-tour="maintenance-sched-subtab-kiosk"
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                    subTab === "kiosk"
                      ? "bg-background text-foreground shadow-xs border border-border/80"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Boxes className="w-3.5 h-3.5 text-orange-500" />
                  <span>Kiosk ({totalKioskCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchSubTab("drone")}
                  data-tour="maintenance-sched-subtab-drone"
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                    subTab === "drone"
                      ? "bg-background text-foreground shadow-xs border border-border/80"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <DroneIcon className="w-3.5 h-3.5 text-blue-500" />
                  <span>Drone ({totalDroneCount})</span>
                </button>
              </div>
            )}

            {/* Nút mở Modal Thiết lập kế hoạch mới */}
            <Button
              size="sm"
              onClick={openCreateModal}
              data-tour={
                subTab === "kiosk"
                  ? "maintenance-sched-create"
                  : "maintenance-sched-drone-create"
              }
              className={`h-9 text-xs gap-1.5 text-white cursor-pointer shadow-xs ${
                subTab === "kiosk"
                  ? "bg-orange-600 hover:bg-orange-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              <Plus className="w-4 h-4" />
              Thiết lập kế hoạch mới
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {/* THANH THỐNG KÊ THEO TRẠNG THÁI (MẶC ĐỊNH: CẦN GHI NHẬN; TẤT CẢ KẾ HOẠCH Ở CUỐI) */}
        <div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs"
          data-tour={
            subTab === "kiosk"
              ? "maintenance-sched-kpis"
              : "maintenance-sched-drone-kpis"
          }
        >
          <button
            type="button"
            onClick={() => {
              setFilterStatus("AWAITING_REVIEW");
              setPage(0);
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              filterStatus === "AWAITING_REVIEW"
                ? "bg-amber-50 border-amber-400 ring-1 ring-amber-300"
                : "bg-card border-border/70 hover:border-amber-300"
            }`}
          >
            <span className="text-amber-800 font-medium flex items-center gap-1">
              <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" /> Cần ghi
              nhận
            </span>
            <span className="text-lg font-bold text-amber-700 mt-0.5 block">
              {awaitingReviewCount}
            </span>
          </button>

          {/* Kỳ kiểm tra đến hạn hôm nay hoặc đã quá hạn mà chưa ai làm — chỉ lịch QUÁ HẠN mới được đổi KTV */}
          <button
            type="button"
            data-tour={
              subTab === "kiosk"
                ? "maintenance-sched-due-overdue"
                : "maintenance-sched-drone-due-overdue"
            }
            onClick={() => {
              setFilterStatus("DUE_OVERDUE");
              setPage(0);
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              filterStatus === "DUE_OVERDUE"
                ? "bg-rose-50 border-rose-400 ring-1 ring-rose-300"
                : "bg-card border-border/70 hover:border-rose-300"
            }`}
          >
            <span className="text-rose-800 font-medium flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> Đến hạn
              hôm nay / Quá hạn
            </span>
            <span className="text-lg font-bold text-rose-700 mt-0.5 flex items-baseline gap-1.5">
              {dueOrOverdueCount}
              {overdueCount > 0 && (
                <span className="text-[11px] font-semibold text-rose-600">
                  ({overdueCount} quá hạn)
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterStatus("ONGOING");
              setPage(0);
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              filterStatus === "ONGOING"
                ? "bg-emerald-50 border-emerald-400 ring-1 ring-emerald-300"
                : "bg-card border-border/70 hover:border-emerald-300"
            }`}
          >
            <span className="text-emerald-800 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Đang
              hiệu lực
            </span>
            <span className="text-lg font-bold text-emerald-700 mt-0.5 block">
              {ongoingCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterStatus("UPCOMING");
              setPage(0);
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              filterStatus === "UPCOMING"
                ? "bg-blue-50 border-blue-400 ring-1 ring-blue-300"
                : "bg-card border-border/70 hover:border-blue-300"
            }`}
          >
            <span className="text-blue-800 font-medium flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" /> Chưa bắt đầu
            </span>
            <span className="text-lg font-bold text-blue-700 mt-0.5 block">
              {upcomingCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterStatus("ENDED");
              setPage(0);
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              filterStatus === "ENDED"
                ? "bg-slate-100 border-slate-400 ring-1 ring-slate-300"
                : "bg-card border-border/70 hover:border-slate-300"
            }`}
          >
            <span className="text-slate-700 font-medium flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500" /> Đã kết thúc
            </span>
            <span className="text-lg font-bold text-slate-700 mt-0.5 block">
              {endedCount}
            </span>
            {endedCount > 0 && (
              <span className="text-[10px] text-muted-foreground block leading-tight">
                {endedCount - deletedCount} hết hạn ·{" "}
                <span className={deletedCount > 0 ? "text-rose-600 font-semibold" : ""}>
                  {deletedCount} đã xoá
                </span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterStatus("ALL");
              setPage(0);
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              filterStatus === "ALL"
                ? "bg-primary/5 border-primary/50 ring-1 ring-primary/30"
                : "bg-card border-border/70 hover:border-border"
            }`}
          >
            <span className="text-muted-foreground font-medium block">
              Tất cả kế hoạch
            </span>
            <span className="text-lg font-bold text-foreground mt-0.5 block">
              {totalFilteredAll}
            </span>
          </button>
        </div>

        {/* BỘ LỌC TÌM KIẾM, THIẾT BỊ, KTV VÀ TRẠNG THÁI (ÁP DỤNG CHO CẢ KIOSK VÀ DRONE) */}
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-xl bg-muted/30 border border-border/70"
          data-tour="maintenance-sched-filters"
        >
          <div className="flex items-center gap-2 flex-1 min-w-56">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  subTab === "kiosk"
                    ? "Tìm mã phiếu (SCH-1), tên kế hoạch, mã tủ, địa chỉ, KTV..."
                    : "Tìm mã phiếu (SCH-1), tên kế hoạch, mã Drone, trạm đáp, KTV..."
                }
                className="h-8 pl-8 text-xs bg-background"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs">
              <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              {subTab === "drone" && (
                <Select
                  value={String(filterStation)}
                  onValueChange={(val) => {
                    setFilterStation(val === "ALL" ? "ALL" : Number(val));
                    setFilterDevice("ALL");
                    setPage(0);
                  }}
                >
                  <SelectTrigger
                    aria-label="Lọc lịch Drone theo trạm gốc"
                    className="h-8 w-[220px] rounded-md px-2.5 text-xs bg-background border-border/80"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent matchTriggerWidth className="max-h-72">
                    <SelectItem
                      value="ALL"
                      title={`Tất cả trạm (${droneStations.length} trạm)`}
                      className={TRUNCATED_SELECT_ITEM_CLASS}
                    >
                      Tất cả trạm ({droneStations.length} trạm)
                    </SelectItem>
                    {droneStations.map((st) => {
                      const label = `${st.name} (${st.drones.length} Drone)`;
                      return (
                        <SelectItem
                          key={st.lockerId}
                          value={String(st.lockerId)}
                          title={label}
                          className={TRUNCATED_SELECT_ITEM_CLASS}
                        >
                          {label}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              <Select
                value={String(filterDevice)}
                onValueChange={(val) => {
                  setFilterDevice(val === "ALL" ? "ALL" : Number(val));
                  setPage(0);
                }}
              >
                <SelectTrigger
                  aria-label={
                    subTab === "kiosk"
                      ? "Lọc theo trạm Kiosk"
                      : "Lọc theo thiết bị Drone"
                  }
                  className="h-8 w-[240px] rounded-md px-2.5 text-xs bg-background border-border/80"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent matchTriggerWidth className="max-h-72">
                  {subTab === "kiosk" ? (
                    <>
                      <SelectItem
                        value="ALL"
                        title={`Tất cả trạm Kiosk (${deviceTotalCount})`}
                        className={TRUNCATED_SELECT_ITEM_CLASS}
                      >
                        Tất cả trạm Kiosk ({deviceTotalCount})
                      </SelectItem>
                      {(allLockers.length > 0 ? allLockers : lockers).map(
                        (l: any) => {
                          const id = l.id ?? l.lockerId;
                          if (id == null) return null;
                          const count = deviceCounts[String(id)] ?? 0;
                          const label = `${l.name}${l.code ? ` · ${l.code}` : ""} (${count})`;
                          return (
                            <SelectItem
                              key={id}
                              value={String(id)}
                              title={label}
                              className={TRUNCATED_SELECT_ITEM_CLASS}
                            >
                              {label}
                            </SelectItem>
                          );
                        },
                      )}
                    </>
                  ) : (
                    <>
                      <SelectItem
                        value="ALL"
                        title={`Tất cả thiết bị Drone (${deviceTotalCount})`}
                        className={TRUNCATED_SELECT_ITEM_CLASS}
                      >
                        Tất cả thiết bị Drone ({deviceTotalCount})
                      </SelectItem>
                      {(filterStation === "ALL"
                        ? drones
                        : drones.filter((d) => d.lockerId === filterStation)
                      ).map((d) => {
                        const count = deviceCounts[String(d.id)] ?? 0;
                        const label = `${d.code}${d.lockerName ? ` · ${d.lockerName}` : ""} (${count})`;
                        return (
                          <SelectItem
                            key={d.id}
                            value={String(d.id)}
                            title={label}
                            className={TRUNCATED_SELECT_ITEM_CLASS}
                          >
                            {label}
                          </SelectItem>
                        );
                      })}
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            <Select
              value={String(filterTechnician)}
              onValueChange={(val) => {
                setFilterTechnician(val === "ALL" ? "ALL" : Number(val));
                setPage(0);
              }}
            >
              <SelectTrigger
                aria-label="Lọc theo KTV phụ trách"
                className="h-8 w-[210px] rounded-md px-2.5 text-xs bg-background border-border/80"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent matchTriggerWidth className="max-h-72">
                <SelectItem
                  value="ALL"
                  title={`Tất cả KTV phụ trách (${technicianTotalCount})`}
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Tất cả KTV phụ trách ({technicianTotalCount})
                </SelectItem>
                {(subTab === "kiosk" ? technicians : droneTechnicians).map(
                  (tech: any) => {
                    const count = technicianCounts[String(tech.id)] ?? 0;
                    const label = `${tech.fullName || tech.name || `KTV #${tech.id}`} (${count})`;
                    return (
                      <SelectItem
                        key={tech.id}
                        value={String(tech.id)}
                        title={label}
                        className={TRUNCATED_SELECT_ITEM_CLASS}
                      >
                        {label}
                      </SelectItem>
                    );
                  },
                )}
              </SelectContent>
            </Select>

            <Select
              value={filterStatus}
              onValueChange={(val) => {
                setFilterStatus(val as LifecycleFilter);
                setPage(0);
              }}
            >
              <SelectTrigger
                aria-label="Lọc theo trạng thái lịch"
                className="h-8 w-[180px] rounded-md px-2.5 text-xs bg-background border-border/80 font-medium"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent matchTriggerWidth className="max-h-72">
                <SelectItem
                  value="AWAITING_REVIEW"
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Cần ghi nhận ({awaitingReviewCount})
                </SelectItem>
                <SelectItem
                  value="DUE_OVERDUE"
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Đến hạn hôm nay / Quá hạn ({dueOrOverdueCount})
                </SelectItem>
                <SelectItem
                  value="ONGOING"
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Đang hiệu lực ({ongoingCount})
                </SelectItem>
                <SelectItem
                  value="UPCOMING"
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Chưa bắt đầu ({upcomingCount})
                </SelectItem>
                <SelectItem
                  value="ENDED"
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Đã kết thúc ({endedCount})
                </SelectItem>
                <SelectItem
                  value="ALL"
                  className={TRUNCATED_SELECT_ITEM_CLASS}
                >
                  Tất cả trạng thái ({totalFilteredAll})
                </SelectItem>
              </SelectContent>
            </Select>

            {(searchQuery ||
              filterStation !== "ALL" ||
              filterDevice !== "ALL" ||
              filterTechnician !== "ALL" ||
              filterStatus !== "ALL") && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setFilterStation("ALL");
                  setFilterDevice("ALL");
                  setFilterTechnician("ALL");
                  setFilterStatus("ALL");
                  setPage(0);
                }}
                className="h-8 text-xs px-2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5 mr-1" /> Đặt lại
              </Button>
            )}
          </div>
        </div>

        {filterStatus === "AWAITING_REVIEW" && newCreatedCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900">
            <span className="flex items-center gap-1.5 font-medium">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              {t("admin.maintenance.schedules.newCreatedBanner", {
                count: newCreatedCount,
              })}
            </span>
            <div className="flex items-center gap-1.5">
              {newOngoingCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px] bg-white border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
                  onClick={() => {
                    setFilterStatus("ONGOING");
                    setPage(0);
                  }}
                >
                  {t("admin.maintenance.schedules.viewNewOngoing", {
                    count: newOngoingCount,
                  })}
                </Button>
              )}
              {newUpcomingCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px] bg-white border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
                  onClick={() => {
                    setFilterStatus("UPCOMING");
                    setPage(0);
                  }}
                >
                  {t("admin.maintenance.schedules.viewNewUpcoming", {
                    count: newUpcomingCount,
                  })}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* DANH SÁCH CÁC KẾ HOẠCH BẢO TRÌ (CARD RÕ RÀNG, PHÂN CHIA SẮC NÉT) */}
        {isLoading ? (
          <AppLoading
            size={80}
            message={t("admin.maintenance.schedules.list.loading")}
            className="py-8"
          />
        ) : activeSchedules.length === 0 ? (
          <div className="py-10 text-center space-y-2 rounded-xl border border-dashed border-border/80 bg-muted/10">
            <CalendarClock className="w-9 h-9 text-muted-foreground/40 mx-auto" />
            <p className="text-sm font-semibold text-foreground">
              {filterStatus === "AWAITING_REVIEW"
                ? `Hiện không có kế hoạch kiểm tra ${subTab === "kiosk" ? "Kiosk" : "Drone"} nào chờ ghi nhận`
                : subTab === "kiosk"
                  ? "Không có kế hoạch kiểm tra Kiosk nào phù hợp"
                  : "Không có kế hoạch kiểm tra Drone nào phù hợp"}
            </p>
            <p className="text-xs text-muted-foreground">
              {filterStatus === "AWAITING_REVIEW"
                ? "Khi kỹ thuật viên hoàn tất kiểm tra định kỳ, lịch sẽ xuất hiện tại đây để quản trị viên xác nhận và ghi nhận."
                : 'Thử thay đổi bộ lọc trạng thái hoặc nhấn "Thiết lập kế hoạch mới" để tạo lịch.'}
            </p>
            {filterStatus === "AWAITING_REVIEW" && totalFilteredAll > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs cursor-pointer mt-1"
                onClick={() => {
                  setFilterStatus("ALL");
                  setPage(0);
                }}
              >
                Xem tất cả kế hoạch ({totalFilteredAll})
              </Button>
            )}
          </div>
        ) : (
          <div
            className={`space-y-3 transition-opacity ${isFetching ? "opacity-70" : "opacity-100"}`}
          >
            {activeSchedules.map((s, index, list) => {
              // Neo hướng dẫn đặt ở kế hoạch ĐẦU TIÊN có nút đó (nút Phân công / Sửa ẩn ở kế hoạch đang khoá / đã kết thúc).
              const firstAssignable = list.find((x) => canSubstitute(x));
              const firstEditable = list.find(
                (x) => x.lifecycleStatus !== "ENDED",
              );
              const remInfo = getRemainingDaysInfo(s);
              const isDrone = isDroneSchedule(s);
              const locked = isScheduleLocked(s);
              const canAdminRecord = Boolean(s.awaitingAdminReview);
              const pendingClosed = isReportClosed(s.pendingReportStatus);

              const canDelete = !locked && s.lifecycleStatus !== "ENDED";
              const accentBorder = s.deleted
                ? "border-l-rose-300"
                : s.lifecycleStatus === "ENDED"
                  ? "border-l-slate-300"
                  : s.lifecycleStatus === "UPCOMING"
                    ? "border-l-blue-500"
                    : canAdminRecord
                      ? "border-l-emerald-500"
                      : remInfo?.isOverdue ||
                          (s.pendingReportId != null && !pendingClosed)
                        ? "border-l-rose-500"
                        : "border-l-emerald-500";

              const isAltRow = index % 2 === 1;
              const altCardTone = isDrone
                ? "bg-sky-50/55 border-sky-200/80 dark:bg-slate-800/45 dark:border-slate-700/80"
                : "bg-orange-50/60 border-orange-200/85 dark:bg-orange-950/25 dark:border-orange-900/50";
              const altFooterTone = isDrone
                ? "bg-sky-100/45 border-sky-200/70 dark:bg-slate-800/70 dark:border-slate-700/70"
                : "bg-orange-100/45 border-orange-200/70 dark:bg-orange-950/40 dark:border-orange-900/50";

              return (
                <div
                  key={s.id}
                  data-tour={
                    index === 0 ? "maintenance-sched-first" : undefined
                  }
                  className={`rounded-xl border border-l-[3.5px] ${accentBorder} ${
                    isAltRow
                      ? altCardTone
                      : "bg-white border-slate-200/90 dark:bg-card dark:border-border/80"
                  } shadow-2xs hover:shadow-sm hover:border-border transition-all overflow-hidden`}
                >
                  {/* HÀNG TRÊN: TIÊU ĐỀ + THIẾT BỊ/ĐỊA CHỈ + NHÓM NÚT HÀNH ĐỘNG */}
                  <div className="px-4 py-3 flex items-start justify-between gap-4 flex-wrap">
                    <div className="space-y-1.5 min-w-[260px] flex-1">
                      {/* Dòng 1: Mã phiếu + Tên kế hoạch + trạng thái hiệu lực + ưu tiên (chỉ nổi bật khi Cao/Khẩn cấp) */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 shrink-0">
                          SCH-{s.id}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedSchedule(s)}
                          className="font-bold text-[15px] leading-snug text-foreground hover:text-primary cursor-pointer text-left transition-colors"
                        >
                          {s.title}
                        </button>
                        {getLifecycleBadge(s.lifecycleStatus, s.deleted)}
                        {isRecentSchedule(s) && !s.deleted && (
                          <Badge className="bg-amber-500 text-white border-amber-500 text-[10px] font-bold px-1.5 py-0 gap-1">
                            <Sparkles className="w-2.5 h-2.5" />
                            {t("admin.maintenance.schedules.newBadge")}
                          </Badge>
                        )}
                        {s.priority &&
                          s.priority !== "NORMAL" &&
                          getPriorityBadge(s.priority)}
                        {canAdminRecord && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            <ClipboardCheck className="w-3 h-3" />
                            Chờ QTV ghi nhận
                          </span>
                        )}
                      </div>

                      {/* Dòng 2: Thiết bị (link) & Địa chỉ rộng rãi không bị cắt ngắn */}
                      <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                        {isDrone ? (
                          <Link
                            to="/admin/drones"
                            className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline shrink-0"
                          >
                            <DroneIcon className="w-3.5 h-3.5" />
                            {s.droneCode ?? `Drone #${s.droneUnitId}`}
                          </Link>
                        ) : s.lockerId ? (
                          <Link
                            to={`/admin/lockers/${s.lockerId}`}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline shrink-0"
                          >
                            <Boxes className="w-3.5 h-3.5" />
                            {s.lockerName ?? `Kiosk #${s.lockerId}`}
                            {s.lockerCode ? ` (${s.lockerCode})` : ""}
                          </Link>
                        ) : (
                          <span className="font-semibold text-foreground">
                            {s.lockerName ?? "—"}
                          </span>
                        )}
                        <span className="text-border">•</span>
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span className="truncate">
                            {s.address || noAddress}
                            {s.locationNote ? ` · ${s.locationNote}` : ""}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* NHÓM HÀNH ĐỘNG (chỉ hiển thị các nút có hiệu lực) */}
                    <div
                      className="flex items-center gap-1.5 shrink-0 self-center"
                      data-tour={
                        index === 0
                          ? "maintenance-sched-first-actions"
                          : undefined
                      }
                    >
                      {canAdminRecord ? (
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs gap-1.5 cursor-pointer font-semibold shadow-2xs"
                          onClick={() => openInspectionModal(s)}
                          data-tour={
                            index === 0
                              ? "maintenance-sched-first-inspect"
                              : undefined
                          }
                        >
                          <Check className="w-3.5 h-3.5" /> Ghi nhận kiểm tra
                        </Button>
                      ) : (
                        s.pendingReportId != null &&
                        !pendingClosed && (
                          <Link
                            to={`${isDrone ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${s.pendingReportId}`}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold"
                            title="KTV cần xử lý xong phiếu sự cố trước khi QTV ghi nhận kết quả cuối cùng"
                          >
                            <FileWarning className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Chờ xử lý RPT-{s.pendingReportId}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </Link>
                        )
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        className="border-border/90 text-foreground hover:bg-muted/70 h-8 text-xs gap-1.5 cursor-pointer"
                        onClick={() => setSelectedSchedule(s)}
                        data-tour={
                          index === 0
                            ? "maintenance-sched-first-detail"
                            : undefined
                        }
                      >
                        <Info className="w-3.5 h-3.5 text-blue-600" /> Chi tiết
                        & Lịch sử
                      </Button>

                      {canSubstitute(s) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5 font-medium cursor-pointer border-rose-300 text-rose-800 bg-rose-50/70 hover:bg-rose-100"
                          onClick={() => handleOpenAssignModal(s)}
                          data-tour={
                            s === firstAssignable
                              ? "maintenance-sched-first-assign"
                              : undefined
                          }
                          title="Giao KTV khác thực hiện riêng kỳ kiểm tra đã quá hạn này"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-rose-600" />
                          Đổi KTV
                        </Button>
                      )}

                      {s.lifecycleStatus !== "ENDED" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 w-8 p-0 text-xs border-border/90 text-muted-foreground hover:text-foreground hover:bg-muted/70 cursor-pointer"
                          onClick={() => openEditModal(s)}
                          data-tour={
                            s === firstEditable
                              ? "maintenance-sched-first-edit"
                              : undefined
                          }
                          title="Chỉnh sửa kế hoạch"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                      )}

                      {canDelete && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 w-8 p-0 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 cursor-pointer"
                          onClick={() =>
                            setDeleteConfirm({ id: s.id, title: s.title })
                          }
                          title="Xoá kế hoạch"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <DeletedScheduleNotice
                    schedule={s}
                    className="px-4 py-2 border-t"
                  />

                  {/* Cảnh báo cho Admin: kỳ quá hạn có thể đổi KTV (chỉ ở card Đến hạn hôm nay / Quá hạn) */}
                  {canSubstitute(s) && (
                    <div className="px-4 py-2 border-t border-rose-200 bg-rose-50/80 text-[11px] text-rose-800 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px text-rose-600" />
                      <span>
                        Quá hạn{" "}
                        <strong>{s.overdueDays ?? 0} ngày</strong> mà{" "}
                        {s.substituteTechnicianId ? (
                          <>
                            KTV thay thế{" "}
                            <Link
                              to={`/admin/technicians/${s.substituteTechnicianId}`}
                              className="font-semibold text-rose-800 hover:underline inline-flex items-center gap-0.5"
                            >
                              {s.substituteTechnicianName ??
                                `KTV #${s.substituteTechnicianId}`}
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </Link>
                          </>
                        ) : (
                          "KTV phụ trách"
                        )}{" "}
                        chưa thực hiện. Nếu KTV không làm, bạn có thể bấm{" "}
                        <strong>Đổi KTV</strong> để giao riêng kỳ này cho KTV
                        khác — các kỳ sau vẫn do KTV phụ trách thiết bị thực
                        hiện.
                      </span>
                    </div>
                  )}
                  {filterStatus === "DUE_OVERDUE" && s.dueToday && (
                    <div className="px-4 py-2 border-t border-amber-200 bg-amber-50/80 text-[11px] text-amber-800 flex items-start gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 shrink-0 mt-px text-amber-600" />
                      <span>
                        Đến hạn hôm nay. Chỉ đổi được KTV khi kỳ này đã quá hạn.
                      </span>
                    </div>
                  )}
                  {filterStatus === "DUE_OVERDUE" &&
                    s.overdue &&
                    s.pendingReportId != null &&
                    !pendingClosed && (
                      <div className="px-4 py-2 border-t border-amber-200 bg-amber-50/80 text-[11px] text-amber-900 flex items-start gap-1.5">
                        <FileWarning className="w-3.5 h-3.5 shrink-0 mt-px text-amber-600" />
                        <span>
                          Kỳ kiểm tra đã quá hạn{" "}
                          <strong>{s.overdueDays ?? 0} ngày</strong> và đang chờ
                          xử lý phiếu sự cố{" "}
                          <Link
                            to={`${isDrone ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${s.pendingReportId}`}
                            className="font-semibold text-amber-900 underline hover:text-amber-700 inline-flex items-center gap-0.5"
                          >
                            RPT-{s.pendingReportId}
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </Link>
                          .
                        </span>
                      </div>
                    )}

                  {/* HÀNG DƯỚI: 4 CỘT THÔNG SỐ CÂN ĐỐI (12-COL GRID) */}
                  <div
                    className={`px-4 py-2.5 border-t grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs ${
                      isAltRow
                        ? altFooterTone
                        : "bg-slate-50/75 border-border/60 dark:bg-muted/25"
                    }`}
                  >
                    {/* Cột 1 (4/12): Thời gian hiệu lực & chu kỳ */}
                    <div className="lg:col-span-4 space-y-0.5">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                        Thời gian hiệu lực
                      </span>
                      <p className="font-semibold text-foreground tabular-nums">
                        {formatDateOnly(s.startDate ?? s.nextDueAt)}
                        <span className="mx-1.5 text-muted-foreground font-normal">
                          →
                        </span>
                        {s.endDate
                          ? formatDateOnly(s.endDate)
                          : "Không giới hạn"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {(s.intervalDays ?? 0) <= 0
                          ? "Kiểm tra 1 lần"
                          : `Chu kỳ ${s.intervalDays} ngày/lần`}
                        {" · "}
                        {s.checklistItems?.length ?? 0} tiêu chí
                      </p>
                    </div>

                    {/* Cột 2 (3/12): Kỳ kiểm tra tiếp theo / Hạn */}
                    <div className="lg:col-span-3 space-y-0.5 lg:border-l lg:border-border/60 lg:pl-3">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                        Kỳ kiểm tra tiếp theo
                      </span>
                      {s.lifecycleStatus === "ENDED" ? (
                        <p
                          className={
                            s.deleted
                              ? "text-rose-700 font-medium"
                              : "text-muted-foreground font-medium"
                          }
                        >
                          {s.deleted ? "Đã dừng (lịch bị xoá)" : "Không lặp thêm"}
                        </p>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-foreground tabular-nums">
                              {formatDateOnly(s.nextDueAt)}
                            </span>
                            {remInfo && (
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  remInfo.isOverdue
                                    ? "bg-rose-50 text-rose-700 border border-rose-200"
                                    : "bg-sky-50 text-sky-700 border border-sky-200"
                                }`}
                              >
                                <Hourglass className="w-2.5 h-2.5" />
                                {remInfo.text}
                              </span>
                            )}
                          </div>
                          {s.pendingReportId != null && (
                            <Link
                              to={`${isDrone ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${s.pendingReportId}`}
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold hover:underline mt-0.5 ${
                                pendingClosed
                                  ? "text-emerald-700"
                                  : "text-rose-700"
                              }`}
                            >
                              <FileWarning className="w-3 h-3" />
                              {pendingClosed
                                ? `RPT-${s.pendingReportId} (Đã xử lý)`
                                : `Phiếu sự cố RPT-${s.pendingReportId}`}
                              <ExternalLink className="w-2.5 h-2.5" />
                            </Link>
                          )}
                        </>
                      )}
                    </div>

                    {/* Cột 3 (2/12): KTV phụ trách */}
                    <div className="lg:col-span-2 space-y-1 lg:border-l lg:border-border/60 lg:pl-3">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                        KTV phụ trách
                      </span>
                      {s.assignedTechnicianId ? (
                        <Link
                          to={`/admin/technicians/${s.assignedTechnicianId}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline max-w-full"
                          title="Xem thông tin chi tiết KTV"
                        >
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {s.assignedTechnicianName ??
                              `KTV #${s.assignedTechnicianId}`}
                          </span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                        </Link>
                      ) : !canSubstitute(s) ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          Chưa phân công
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenAssignModal(s)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5 shrink-0" />
                          Chưa phân công
                        </button>
                      )}
                      {s.substituteTechnicianId && (
                        <p
                          className="text-[11px] text-rose-700 leading-snug"
                          title={s.substituteReason ?? undefined}
                        >
                          Kỳ này giao thay:{" "}
                          <Link
                            to={`/admin/technicians/${s.substituteTechnicianId}`}
                            className="font-semibold hover:underline"
                          >
                            {s.substituteTechnicianName ??
                              `KTV #${s.substituteTechnicianId}`}
                          </Link>
                        </p>
                      )}
                    </div>

                    {/* Cột 4 (3/12): Lần kiểm tra gần nhất */}
                    <div className="lg:col-span-3 space-y-0.5 lg:border-l lg:border-border/60 lg:pl-3">
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold block">
                        Lần gần nhất
                      </span>
                      {s.lastDoneAt ? (
                        <span className="font-medium text-foreground tabular-nums block">
                          {formatDateTime(s.lastDoneAt)}
                        </span>
                      ) : (
                        <p className="text-muted-foreground">Chưa kiểm tra</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* PHÂN TRANG BACKEND */}
        {paged && paged.totalElements > 0 && (
          <StandalonePagination
            pageIndex={paged.page}
            pageSize={paged.size}
            pageCount={Math.max(1, paged.totalPages)}
            totalRows={paged.totalElements}
            onPageChange={(nextPage) => setPage(nextPage)}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(0);
            }}
            className="border-t border-border/60 pt-3 pb-0 px-0"
          />
        )}
      </CardContent>

      {/* ========================================================================
          MODAL 0: THIẾT LẬP KẾ HOẠCH MỚI & CHỈNH SỬA KẾ HOẠCH (ĐỒNG BỘ 100%)
         ======================================================================== */}
      <Dialog
        open={!!planModal}
        onOpenChange={(open) =>
          !open && !creating && !updatingSchedule && setPlanModal(null)
        }
      >
        <DialogContent className="w-[95vw] max-w-5xl p-5 gap-3 max-h-[92vh] overflow-y-auto">
          {planModal && (
            <>
              <DialogHeader className="space-y-0.5 pb-2 border-b border-border/60">
                <DialogTitle className="text-base font-bold flex items-center gap-2">
                  {planModal.kind === "kiosk" ? (
                    <Boxes className="w-4 h-4 text-orange-600" />
                  ) : (
                    <DroneIcon className="w-4 h-4 text-blue-600" />
                  )}
                  {planModal.mode === "create"
                    ? planModal.kind === "kiosk"
                      ? "Thiết lập kế hoạch kiểm tra Kiosk mới"
                      : "Thiết lập kế hoạch bảo trì Drone mới"
                    : "Chỉnh sửa kế hoạch kiểm tra định kỳ"}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {planModal.mode === "create"
                    ? "Cấu hình thiết bị, chu kỳ, ngày kết thúc và bộ tiêu chí kiểm định."
                    : "Cập nhật thông số kế hoạch và bộ tiêu chí. KTV phụ trách lịch theo KTV phụ trách thiết bị."}
                </DialogDescription>
              </DialogHeader>

              <div
                className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start py-1 text-xs"
                data-tour={
                  planModal.mode === "create"
                    ? "maintenance-sched-form"
                    : "sched-edit-fields"
                }
              >
                {/* CỘT TRÁI (7/12): THÔNG TIN KẾ HOẠCH */}
                <div className="lg:col-span-7 min-w-0 space-y-3">
                  {/* Chọn thiết bị (chỉ khi tạo mới) */}
                  {planModal.mode === "create" && (
                    <div className="space-y-1 min-w-0">
                      {planModal.kind === "kiosk" ? (
                        <>
                          <label className="font-semibold text-foreground block">
                            Trạm Kiosk <span className="text-rose-500">*</span>
                          </label>
                          <KioskStationPicker
                            value={planModal.lockerId}
                            invalid={!!planErrors.device}
                            placeholder="-- Chọn trạm Kiosk --"
                            stations={(allLockers.length > 0 ? allLockers : lockers)
                              .map((l: any) => ({
                                id: l.id ?? l.lockerId,
                                name: l.name,
                                code: l.code,
                                address: l.address,
                              }))
                              .filter((l: KioskStationOption) => l.id != null)}
                            onChange={(nextLockerId) => {
                              clearPlanError("device");
                              clearPlanError("assignedTechnicianId");
                              const pickedLocker =
                                allLockers.find(
                                  (l: any) => (l.id ?? l.lockerId) === nextLockerId,
                                ) ?? lockerMap.get(nextLockerId);
                              const deviceTechId =
                                pickedLocker?.assignedTechnicianId ?? "";
                              setPlanModal((p) =>
                                p
                                  ? {
                                      ...p,
                                      lockerId: nextLockerId,
                                      assignedTechnicianId: deviceTechId,
                                    }
                                  : p,
                              );
                            }}
                          />
                          {planModal.lockerId &&
                            lockerMap.get(Number(planModal.lockerId)) && (
                              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                                <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span className="truncate">
                                  <strong>Địa chỉ:</strong>{" "}
                                  {lockerMap.get(Number(planModal.lockerId))
                                    ?.address || noAddress}
                                </span>
                              </div>
                            )}
                        </>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1 min-w-0">
                            <label className="font-semibold text-foreground block">
                              Trạm hoạt động (phân bổ theo trạm)
                            </label>
                            <Select
                              value={
                                planModal.stationLockerId === ""
                                  ? "__ALL__"
                                  : String(planModal.stationLockerId)
                              }
                              onValueChange={(val) => {
                                const nextStation =
                                  val === "__ALL__" ? "" : Number(val);
                                clearPlanError("device");
                                clearPlanError("assignedTechnicianId");
                                setPlanModal((p) => {
                                  if (!p) return p;
                                  const selectedDrone = drones.find(
                                    (d) => d.id === Number(p.droneUnitId),
                                  );
                                  const keepDrone =
                                    nextStation === "" ||
                                    selectedDrone?.lockerId === nextStation;
                                  return {
                                    ...p,
                                    stationLockerId: nextStation,
                                    droneUnitId: keepDrone ? p.droneUnitId : "",
                                    assignedTechnicianId: keepDrone
                                      ? p.assignedTechnicianId
                                      : "",
                                  };
                                });
                              }}
                            >
                              <SelectTrigger className="w-full h-9 rounded-md border-border/80 px-2.5 text-xs bg-background font-medium">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent
                                matchTriggerWidth
                                className="z-[60] max-h-72"
                              >
                                <SelectItem
                                  value="__ALL__"
                                  title={`-- Tất cả trạm (${droneStations.length} trạm) --`}
                                  className={TRUNCATED_SELECT_ITEM_CLASS}
                                >
                                  -- Tất cả trạm ({droneStations.length} trạm)
                                  --
                                </SelectItem>
                                {droneStations.map((st) => {
                                  const label = `${st.name} (${st.drones.length} Drone)`;
                                  return (
                                    <SelectItem
                                      key={st.lockerId}
                                      value={String(st.lockerId)}
                                      title={label}
                                      className={TRUNCATED_SELECT_ITEM_CLASS}
                                    >
                                      {label}
                                    </SelectItem>
                                  );
                                })}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1 min-w-0">
                            <label className="font-semibold text-foreground block">
                              Thiết bị Drone{" "}
                              <span className="text-rose-500">*</span>
                            </label>
                            <Select
                              value={
                                planModal.droneUnitId === ""
                                  ? undefined
                                  : String(planModal.droneUnitId)
                              }
                              onValueChange={(val) => {
                                clearPlanError("device");
                                clearPlanError("assignedTechnicianId");
                                const nextId = val ? Number(val) : "";
                                const picked =
                                  nextId !== ""
                                    ? drones.find((d) => d.id === nextId)
                                    : undefined;
                                setPlanModal((p) =>
                                  p
                                    ? {
                                        ...p,
                                        droneUnitId: nextId,
                                        stationLockerId:
                                          picked?.lockerId ?? p.stationLockerId,
                                        assignedTechnicianId:
                                          picked?.assignedTechnicianId ?? "",
                                      }
                                    : p,
                                );
                              }}
                            >
                              <SelectTrigger
                                className={`w-full h-9 rounded-md px-2.5 text-xs bg-background font-medium ${
                                  planErrors.device
                                    ? "border-rose-500 ring-1 ring-rose-500/40"
                                    : "border-border/80"
                                }`}
                              >
                                <SelectValue placeholder="-- Chọn thiết bị Drone --" />
                              </SelectTrigger>
                              <SelectContent
                                matchTriggerWidth
                                className="z-[60] max-h-72"
                              >
                                {planModal.stationLockerId !== ""
                                  ? drones
                                      .filter(
                                        (d) =>
                                          d.lockerId ===
                                          Number(planModal.stationLockerId),
                                      )
                                      .map((d) => {
                                        const label = `${d.code} (${getDroneStatusLabel(d.status)})`;
                                        return (
                                          <SelectItem
                                            key={d.id}
                                            value={String(d.id)}
                                            title={label}
                                            className={
                                              TRUNCATED_SELECT_ITEM_CLASS
                                            }
                                          >
                                            {label}
                                          </SelectItem>
                                        );
                                      })
                                  : droneStations.map((st) => (
                                      <SelectGroup key={st.lockerId}>
                                        <SelectLabel
                                          title={`${st.name} (${st.drones.length} Drone)`}
                                          className="text-[11px] text-muted-foreground"
                                        >
                                          {st.name} ({st.drones.length} Drone)
                                        </SelectLabel>
                                        {st.drones.map((d) => {
                                          const label = `${d.code} (${getDroneStatusLabel(d.status)})`;
                                          return (
                                            <SelectItem
                                              key={d.id}
                                              value={String(d.id)}
                                              title={label}
                                              className={
                                                TRUNCATED_SELECT_ITEM_CLASS
                                              }
                                            >
                                              {label}
                                            </SelectItem>
                                          );
                                        })}
                                      </SelectGroup>
                                    ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      )}
                      {planErrors.device && (
                        <p className="text-[11px] text-rose-600 font-medium">
                          {planErrors.device}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Tên kế hoạch */}
                  <div className="space-y-1">
                    <label className="font-semibold text-foreground block">
                      Tên kế hoạch kiểm tra{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <Input
                      value={planModal.title}
                      onChange={(e) => {
                        clearPlanError("title");
                        setPlanModal((p) =>
                          p ? { ...p, title: e.target.value } : p,
                        );
                      }}
                      placeholder={
                        planModal.kind === "kiosk"
                          ? "VD: Kiểm tra định kỳ tủ Kiosk tháng"
                          : "VD: Bảo dưỡng định kỳ Drone 14 ngày"
                      }
                      className={`h-9 text-xs ${
                        planErrors.title
                          ? "border-rose-500 focus-visible:ring-rose-500"
                          : ""
                      }`}
                    />
                    {planErrors.title && (
                      <p className="text-[11px] text-rose-600 font-medium">
                        {planErrors.title}
                      </p>
                    )}
                  </div>

                  {/* Lưới thông số chính: 2 cột gọn gàng */}
                  {(() => {
                    const maxRangeDays = calcMaxIntervalDays(
                      planModal.firstDueDate,
                      planModal.endDate,
                    );
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="font-semibold text-foreground block">
                            Chu kỳ lặp (ngày){" "}
                            <span className="text-rose-500">*</span>
                          </label>
                          <Input
                            type="number"
                            min={planModal.mode === "create" ? 1 : 0}
                            max={
                              maxRangeDays != null
                                ? Math.min(365, maxRangeDays)
                                : 365
                            }
                            value={planModal.intervalDays}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const nextForm: PlanFormState = {
                                ...planModal,
                                intervalDays: raw === "" ? "" : Number(raw),
                              };
                              setPlanModal(nextForm);
                              if (raw === "") {
                                setPlanErrors((prev) => ({
                                  ...prev,
                                  intervalDays:
                                    "Vui lòng nhập chu kỳ lặp (ngày).",
                                }));
                              } else {
                                syncDateAndIntervalErrors(nextForm);
                              }
                            }}
                            className={`h-9 text-xs ${
                              planErrors.intervalDays
                                ? "border-rose-500 focus-visible:ring-rose-500"
                                : ""
                            }`}
                          />
                          {planErrors.intervalDays ? (
                            <p className="text-[11px] text-rose-600 font-medium">
                              {planErrors.intervalDays}
                            </p>
                          ) : maxRangeDays != null ? (
                            <p className="text-[11px] text-muted-foreground">
                              Chu kỳ lặp tối đa{" "}
                              <strong className="text-foreground">
                                {maxRangeDays} ngày
                              </strong>{" "}
                              theo khoảng thời gian đã chọn.
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1 min-w-0">
                          <label className="font-semibold text-foreground block">
                            Mức độ ưu tiên{" "}
                            <span className="text-rose-500">*</span>
                          </label>
                          <Select
                            value={
                              planModal.priority === ""
                                ? undefined
                                : planModal.priority
                            }
                            onValueChange={(val) => {
                              clearPlanError("priority");
                              setPlanModal((p) =>
                                p
                                  ? {
                                      ...p,
                                      priority: val as
                                        | "NORMAL"
                                        | "HIGH"
                                        | "URGENT",
                                    }
                                  : p,
                              );
                            }}
                          >
                            <SelectTrigger
                              className={`w-full h-9 rounded-md px-2.5 text-xs bg-background ${
                                planErrors.priority
                                  ? "border-rose-500 ring-1 ring-rose-500/40"
                                  : "border-border/80"
                              }`}
                            >
                              <SelectValue placeholder="-- Chọn mức ưu tiên --" />
                            </SelectTrigger>
                            <SelectContent
                              matchTriggerWidth
                              className="z-[60] max-h-72"
                            >
                              <SelectItem
                                value="NORMAL"
                                className={TRUNCATED_SELECT_ITEM_CLASS}
                              >
                                Bình thường
                              </SelectItem>
                              <SelectItem
                                value="HIGH"
                                className={TRUNCATED_SELECT_ITEM_CLASS}
                              >
                                Cao
                              </SelectItem>
                              <SelectItem
                                value="URGENT"
                                className={TRUNCATED_SELECT_ITEM_CLASS}
                              >
                                Khẩn cấp
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          {planErrors.priority && (
                            <p className="text-[11px] text-rose-600 font-medium">
                              {planErrors.priority}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <label className="font-semibold text-foreground flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-blue-600" />
                            {planModal.mode === "create"
                              ? "Ngày bắt đầu kiểm tra"
                              : "Ngày đến hạn kế tiếp"}{" "}
                            <span className="text-rose-500">*</span>
                          </label>
                          <Input
                            type="date"
                            min={
                              planModal.mode === "create"
                                ? getTodayVnDateStr()
                                : undefined
                            }
                            value={planModal.firstDueDate}
                            onChange={(e) => {
                              const nextForm: PlanFormState = {
                                ...planModal,
                                firstDueDate: e.target.value,
                              };
                              setPlanModal(nextForm);
                              syncDateAndIntervalErrors(nextForm);
                            }}
                            className={`h-9 text-xs ${
                              planErrors.firstDueDate
                                ? "border-rose-500 focus-visible:ring-rose-500"
                                : ""
                            }`}
                          />
                          {planErrors.firstDueDate && (
                            <p className="text-[11px] text-rose-600 font-medium">
                              {planErrors.firstDueDate}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <label className="font-semibold text-foreground flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-rose-600" />
                            Ngày kết thúc lịch{" "}
                            <span className="text-rose-500">*</span>
                          </label>
                          <Input
                            type="date"
                            min={planModal.firstDueDate || getTodayVnDateStr()}
                            value={planModal.endDate}
                            onChange={(e) => {
                              const nextForm: PlanFormState = {
                                ...planModal,
                                endDate: e.target.value,
                              };
                              setPlanModal(nextForm);
                              syncDateAndIntervalErrors(nextForm);
                            }}
                            className={`h-9 text-xs ${
                              planErrors.endDate
                                ? "border-rose-500 focus-visible:ring-rose-500"
                                : ""
                            }`}
                          />
                          {planErrors.endDate && (
                            <p className="text-[11px] text-rose-600 font-medium">
                              {planErrors.endDate}
                            </p>
                          )}
                        </div>

                        {planModal.mode === "create" ? (
                          <div className="space-y-1 min-w-0">
                            <label className="font-semibold text-foreground block">
                              KTV phụ trách thiết bị{" "}
                              <span className="text-rose-500">*</span>
                            </label>
                            {!selectedDeviceTechnician ? (
                              <div className="h-9 px-2.5 rounded-md border border-dashed border-border/80 bg-muted/25 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <UserCheck className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                <span className="truncate">
                                  {planModal.kind === "kiosk"
                                    ? "Chọn trạm Kiosk để tự động lấy KTV phụ trách"
                                    : "Chọn thiết bị Drone để tự động lấy KTV phụ trách"}
                                </span>
                              </div>
                            ) : selectedDeviceTechnician.technicianId !=
                              null ? (
                              <div className="space-y-1">
                                <div className="rounded-md border border-blue-200/90 bg-blue-50/50 px-2.5 py-2 space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <Link
                                      to={`/admin/technicians/${selectedDeviceTechnician.technicianId}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline min-w-0"
                                    >
                                      <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">
                                        {selectedDeviceTechnician.name}
                                      </span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </Link>
                                    <Badge
                                      variant="outline"
                                      className="shrink-0 bg-blue-100/80 text-blue-800 border-blue-200 text-[10px] font-semibold px-1.5 py-0"
                                    >
                                      Theo thiết bị
                                    </Badge>
                                  </div>
                                  {(selectedDeviceTechnician.phoneNumber ||
                                    selectedDeviceTechnician.email) && (
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {[
                                        selectedDeviceTechnician.phoneNumber,
                                        selectedDeviceTechnician.email,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </p>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                  Lịch luôn do KTV phụ trách thiết bị thực hiện.
                                  Chỉ khi một kỳ{" "}
                                  <strong className="text-foreground">
                                    quá hạn
                                  </strong>{" "}
                                  mới đổi được KTV cho riêng kỳ đó (card Đến hạn
                                  hôm nay / Quá hạn).
                                </p>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>
                                    Thiết bị này chưa có KTV phụ trách mặc định.
                                    Vui lòng chọn KTV cho lịch bảo trì.
                                  </span>
                                </div>
                                <Select
                                  value={
                                    planModal.assignedTechnicianId === ""
                                      ? undefined
                                      : String(planModal.assignedTechnicianId)
                                  }
                                  onValueChange={(val) => {
                                    clearPlanError("assignedTechnicianId");
                                    setPlanModal((p) =>
                                      p
                                        ? {
                                            ...p,
                                            assignedTechnicianId: val
                                              ? Number(val)
                                              : "",
                                          }
                                        : p,
                                    );
                                  }}
                                >
                                  <SelectTrigger
                                    className={`w-full h-9 rounded-md px-2.5 text-xs bg-background ${
                                      planErrors.assignedTechnicianId
                                        ? "border-rose-500 ring-1 ring-rose-500/40"
                                        : "border-border/80"
                                    }`}
                                  >
                                    <SelectValue placeholder="-- Chọn kỹ thuật viên phụ trách --" />
                                  </SelectTrigger>
                                  <SelectContent
                                    matchTriggerWidth
                                    className="z-[60] max-h-72"
                                  >
                                    {(planModal.kind === "kiosk"
                                      ? technicians
                                      : droneTechnicians
                                    ).map((tech: any) => {
                                      const label = `${
                                        tech.fullName ||
                                        tech.name ||
                                        `KTV #${tech.id}`
                                      }${
                                        tech.phoneNumber
                                          ? ` · ${tech.phoneNumber}`
                                          : ""
                                      }`;
                                      return (
                                        <SelectItem
                                          key={tech.id}
                                          value={String(tech.id)}
                                          title={label}
                                          className={
                                            TRUNCATED_SELECT_ITEM_CLASS
                                          }
                                        >
                                          {label}
                                        </SelectItem>
                                      );
                                    })}
                                  </SelectContent>
                                </Select>
                                {planModal.assignedTechnicianId !== "" && (
                                  <Link
                                    to={`/admin/technicians/${planModal.assignedTechnicianId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline pt-0.5"
                                  >
                                    Xem hồ sơ KTV{" "}
                                    <ExternalLink className="w-3 h-3" />
                                  </Link>
                                )}
                              </div>
                            )}
                            {planErrors.assignedTechnicianId && (
                              <p className="text-[11px] text-rose-600 font-medium">
                                {planErrors.assignedTechnicianId}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <label className="font-semibold text-foreground block">
                              KTV phụ trách hiện tại
                            </label>
                            <div className="h-9 px-2.5 rounded-md border border-border/70 bg-muted/30 flex items-center justify-between text-xs">
                              {planModal.assignedTechnicianId !== "" ? (
                                <Link
                                  to={`/admin/technicians/${planModal.assignedTechnicianId}`}
                                  onClick={() => setPlanModal(null)}
                                  className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline truncate"
                                >
                                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {(planModal.kind === "kiosk"
                                      ? technicians
                                      : droneTechnicians
                                    ).find(
                                      (tech: any) =>
                                        tech.id ===
                                        Number(planModal.assignedTechnicianId),
                                    )?.fullName ||
                                      `KTV #${planModal.assignedTechnicianId}`}
                                  </span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </Link>
                              ) : (
                                <span className="text-muted-foreground">
                                  Chưa phân công
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="font-semibold text-foreground flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                            <span>
                              {planModal.kind === "kiosk"
                                ? "Vị trí đặt tủ cụ thể "
                                : "Vị trí bãi đáp / Khu vực "}
                              <span className="text-amber-600 font-semibold">(tuỳ chọn)</span>
                            </span>
                          </label>
                          <Input
                            value={planModal.locationNote}
                            onChange={(e) =>
                              setPlanModal((p) =>
                                p ? { ...p, locationNote: e.target.value } : p,
                              )
                            }
                            placeholder={
                              planModal.kind === "kiosk"
                                ? "VD: Tầng trệt sảnh A, cạnh thang máy"
                                : "VD: Sân thượng khu B, bệ đáp số 2"
                            }
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* CỘT PHẢI (5/12): BỘ TIÊU CHÍ KIỂM ĐỊNH */}
                <div
                  className="lg:col-span-5 p-3.5 rounded-xl bg-muted/25 border border-border/70 space-y-2"
                  data-tour="sched-edit-checklist"
                >
                  <ChecklistCriteriaEditor
                    kind={planModal.kind}
                    items={planModal.checklistItems}
                    onChange={(next) => {
                      if (next.length > 0) clearPlanError("checklistItems");
                      setPlanModal((p) =>
                        p ? { ...p, checklistItems: next } : p,
                      );
                    }}
                  />
                  {planErrors.checklistItems && (
                    <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {planErrors.checklistItems}
                    </p>
                  )}
                </div>
              </div>

              {/* CẢNH BÁO TRÙNG LỊCH KIỂM TRA (NỘI DUNG TIÊU CHÍ / TÊN KẾ HOẠCH + THỜI GIAN) CHO CÙNG THIẾT BỊ */}
              {deviceOverlapQueryEnabled &&
                scheduleOverlapWarnings.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50/80 text-xs space-y-2.5">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="flex items-start gap-2 min-w-0">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-bold text-amber-950">
                            {planModal.firstDueDate || planModal.endDate
                              ? `Cảnh báo trùng nội dung & thời gian (${scheduleOverlapWarnings.length} lịch đang trùng)`
                              : `Thiết bị này đã có ${scheduleOverlapWarnings.length} lịch kiểm tra hiệu lực có tiêu chí tương tự`}
                          </p>
                          <p className="text-[11px] text-amber-900/90 leading-relaxed">
                            {planModal.firstDueDate || planModal.endDate
                              ? "Một số tiêu chí hoặc tên kế hoạch bạn chọn đã nằm trong lịch kiểm tra khác của cùng thiết bị trong khoảng thời gian này. Bấm vào từng lịch để xem chi tiết hoặc gỡ các tiêu chí trùng."
                              : "Chọn ngày bắt đầu và ngày kết thúc để đối chiếu chính xác khoảng thời gian trùng, hoặc bấm vào từng lịch bên dưới để xem chi tiết."}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isCheckingDeviceOverlap && (
                          <span className="text-[11px] text-amber-800/80">
                            Đang đối chiếu...
                          </span>
                        )}
                        {allOverlappingCriteriaSet.size > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px] bg-white border-amber-300 text-amber-900 hover:bg-amber-100/70 font-semibold cursor-pointer"
                            onClick={() => {
                              const removedCount =
                                allOverlappingCriteriaSet.size;
                              setPlanModal((p) => {
                                if (!p) return p;
                                const remaining = p.checklistItems.filter(
                                  (item) =>
                                    !allOverlappingCriteriaSet.has(item),
                                );
                                return { ...p, checklistItems: remaining };
                              });
                              toast.info(
                                `Đã gỡ ${removedCount} tiêu chí bị trùng khỏi kế hoạch đang tạo.`,
                              );
                            }}
                          >
                            Gỡ {allOverlappingCriteriaSet.size} tiêu chí bị trùng
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {scheduleOverlapWarnings.map((w) => {
                        const s = w.schedule;
                        const scheduleHref = `${
                          isDroneSchedule(s)
                            ? "/admin/drone-maintenance"
                            : "/admin/kiosk-maintenance"
                        }?tab=schedules&scheduleId=${s.id}`;
                        const existingRangeLabel =
                          w.existingStart && w.existingEnd
                            ? `${formatIsoDateVn(w.existingStart)} – ${formatIsoDateVn(w.existingEnd)}`
                            : w.existingStart
                              ? `Từ ${formatIsoDateVn(w.existingStart)} (chưa có ngày kết thúc)`
                              : w.existingEnd
                                ? `Đến ${formatIsoDateVn(w.existingEnd)}`
                                : "Đang hiệu lực";
                        const overlapRangeLabel =
                          w.overlapStart && w.overlapEnd
                            ? w.overlapStart === w.overlapEnd
                              ? formatIsoDateVn(w.overlapStart)
                              : `${formatIsoDateVn(w.overlapStart)} – ${formatIsoDateVn(w.overlapEnd)}`
                            : w.overlapStart
                              ? `Từ ${formatIsoDateVn(w.overlapStart)}`
                              : w.overlapEnd
                                ? `Đến ${formatIsoDateVn(w.overlapEnd)}`
                                : null;

                        return (
                          <div
                            key={s.id}
                            className="p-2.5 rounded-lg bg-white/90 border border-amber-200/90 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <Link
                                to={scheduleHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-bold text-blue-700 hover:underline min-w-0 max-w-full"
                              >
                                <span className="truncate">{s.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </Link>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Badge
                                  variant="outline"
                                  className="text-[10px] font-semibold bg-amber-50 text-amber-900 border-amber-200"
                                >
                                  {s.lifecycleStatus === "UPCOMING"
                                    ? "Chưa bắt đầu"
                                    : "Đang hiệu lực"}
                                </Badge>
                                {s.intervalDays > 0 && (
                                  <span className="text-[10px] text-muted-foreground">
                                    Mỗi {s.intervalDays} ngày
                                  </span>
                                )}
                                {s.assignedTechnicianName && (
                                  <span className="text-[10px] text-muted-foreground">
                                    · KTV: {s.assignedTechnicianName}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap text-[11px]">
                              <span className="inline-flex items-center gap-1 text-muted-foreground">
                                <Calendar className="w-3 h-3 text-amber-600 shrink-0" />
                                Hiệu lực:{" "}
                                <strong className="text-foreground font-mono">
                                  {existingRangeLabel}
                                </strong>
                              </span>
                              {w.hasDateFilter && overlapRangeLabel && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 font-semibold font-mono text-[10px]">
                                  Trùng thời gian: {overlapRangeLabel}
                                </span>
                              )}
                              {w.titleMatched && (
                                <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-900 font-semibold text-[10px]">
                                  Trùng tên kế hoạch
                                </span>
                              )}
                            </div>

                            {w.overlappingCriteria.length > 0 && (
                              <div className="flex items-start gap-1.5 flex-wrap pt-0.5">
                                <span className="text-[11px] font-semibold text-amber-950 shrink-0">
                                  Tiêu chí trùng ({w.overlappingCriteria.length}
                                  ):
                                </span>
                                {w.overlappingCriteria.map((criterion) => (
                                  <span
                                    key={criterion}
                                    className="px-1.5 py-0.5 rounded bg-amber-100/80 border border-amber-200 text-amber-950 text-[10px] font-medium"
                                  >
                                    {criterion}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* BẢNG PHÂN BỔ BẢO TRÌ DRONE THEO TRẠM & CẢNH BÁO XUNG ĐỘT CÙNG NGÀY (CHỈ ÁP DỤNG CHO TRẠM >= 2 DRONE) */}
              {planModal.kind === "drone" &&
                planModal.droneUnitId !== "" &&
                droneAllocation &&
                droneAllocation.totalActiveDrones >= 2 && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                      droneAllocation.blocked
                        ? "bg-rose-50/75 border-rose-300"
                        : "bg-sky-50/50 border-sky-200/90"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-blue-600" />
                          Phân bổ bảo trì theo trạm:{" "}
                          {droneAllocation.lockerName}
                        </span>
                        <Badge
                          variant="outline"
                          className="bg-background text-[10px] font-semibold"
                        >
                          {droneAllocation.totalActiveDrones} Drone hoạt động
                        </Badge>
                        <Badge
                          variant="outline"
                          className="bg-blue-50 text-blue-800 border-blue-200 text-[10px] font-semibold"
                        >
                          Quy tắc: Tối đa{" "}
                          {droneAllocation.maxConcurrentMaintenance}/
                          {droneAllocation.totalActiveDrones} Drone bảo trì cùng
                          ngày
                        </Badge>
                      </div>
                      {isCheckingAllocation && (
                        <span className="text-[11px] text-muted-foreground">
                          Đang kiểm tra lịch trạm...
                        </span>
                      )}
                    </div>

                    {/* Danh sách các Drone thuộc cùng trạm & các ngày bảo trì đã lên lịch */}
                    {droneAllocation && droneAllocation.drones.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {droneAllocation.drones.map((d) => {
                          const isCurrent =
                            d.droneUnitId === Number(planModal.droneUnitId);
                          const conflictSet = new Set(
                            droneAllocation.conflictDays.map((c) => c.date),
                          );
                          return (
                            <div
                              key={d.droneUnitId}
                              className={`p-2 rounded-lg border text-[11px] space-y-1 ${
                                isCurrent
                                  ? "bg-blue-50/80 border-blue-300 ring-1 ring-blue-200"
                                  : "bg-background border-border/70"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="font-bold text-foreground flex items-center gap-1">
                                  <DroneIcon className="w-3 h-3 text-blue-600 shrink-0" />
                                  {d.droneCode}
                                </span>
                                {isCurrent ? (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-semibold">
                                    Đang thiết lập
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground">
                                    {d.scheduledDates.length > 0
                                      ? `Các ngày bảo trì sắp tới`
                                      : "Chưa có lịch"}
                                  </span>
                                )}
                              </div>
                              {d.scheduledDates.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {d.scheduledDates.slice(0, 6).map((dt) => {
                                    const isConflict =
                                      !isCurrent && conflictSet.has(dt);
                                    return (
                                      <span
                                        key={dt}
                                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                                          isConflict
                                            ? "bg-rose-100 text-rose-800 border-rose-300 font-bold"
                                            : "bg-muted/50 text-foreground border-border/60"
                                        }`}
                                      >
                                        {formatIsoDateVn(dt, true)}
                                      </span>
                                    );
                                  })}
                                  {d.scheduledDates.length > 6 && (
                                    <span className="text-[10px] text-muted-foreground self-center">
                                      +{d.scheduledDates.length - 6}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <p className="text-[10px] text-muted-foreground italic">
                                  {isCurrent
                                    ? "Lịch mới đang cấu hình"
                                    : "Sẵn sàng nhận đơn giao hàng"}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Cảnh báo chặn tạo khi 100% Drone của trạm bảo trì cùng ngày */}
                    {droneAllocation?.blocked && (
                      <div className="p-2.5 rounded-lg bg-rose-100/80 border border-rose-300 text-rose-900 space-y-2">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div className="space-y-1 flex-1">
                            <p className="font-bold text-xs">
                              Cảnh báo: Không thể để toàn bộ Drone tại trạm bảo
                              trì cùng 1 ngày
                            </p>
                            <p className="text-[11px] leading-relaxed">
                              {droneAllocation.warningMessage}
                            </p>
                          </div>
                        </div>
                        {droneAllocation.suggestedStartDate && (
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rose-200 flex-wrap">
                            <span className="text-[11px] font-medium text-rose-900">
                              Ngày bắt đầu gần nhất không trùng lịch toàn trạm:{" "}
                              <strong className="font-mono">
                                {formatIsoDateVn(
                                  droneAllocation.suggestedStartDate,
                                )}
                              </strong>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] bg-white border-rose-300 text-rose-800 hover:bg-rose-50 font-semibold cursor-pointer"
                              onClick={() => {
                                const suggested =
                                  droneAllocation.suggestedStartDate!;
                                setPlanModal((prev) => {
                                  if (!prev) return prev;
                                  const nextEnd =
                                    prev.endDate && prev.endDate < suggested
                                      ? suggested
                                      : prev.endDate;
                                  const nextForm: PlanFormState = {
                                    ...prev,
                                    firstDueDate: suggested,
                                    endDate: nextEnd,
                                  };
                                  syncDateAndIntervalErrors(nextForm);
                                  return nextForm;
                                });
                              }}
                            >
                              Dùng ngày gợi ý (
                              {formatIsoDateVn(
                                droneAllocation.suggestedStartDate,
                              )}
                              )
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Xác nhận an toàn khi phân bổ hợp lý */}
                    {!droneAllocation.blocked && planModal.firstDueDate && (
                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Phân bổ hợp lý — luôn còn ít nhất 1/
                          {droneAllocation.totalActiveDrones} Drone hoạt động
                          nhận đơn tại trạm {droneAllocation.lockerName} trong
                          các ngày bảo trì.
                        </span>
                      </div>
                    )}
                  </div>
                )}

              <DialogFooter className="gap-2 sm:gap-0 pt-3 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-xs cursor-pointer"
                  onClick={() => setPlanModal(null)}
                  disabled={creating || updatingSchedule}
                >
                  Huỷ
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={submitPlanModal}
                  data-tour="sched-edit-save"
                  disabled={
                    creating ||
                    updatingSchedule ||
                    Boolean(
                      planModal.kind === "drone" &&
                      droneAllocation &&
                      droneAllocation.totalActiveDrones >= 2 &&
                      droneAllocation.blocked,
                    )
                  }
                  className={`text-xs text-white gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    planModal.kind === "kiosk"
                      ? "bg-orange-600 hover:bg-orange-700"
                      : "bg-blue-600 hover:bg-blue-700"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {creating || updatingSchedule
                    ? "Đang lưu..."
                    : planModal.mode === "create"
                      ? "Tạo kế hoạch"
                      : "Lưu thay đổi"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================
          MODAL 1: GHI NHẬN KIỂM TRA (ADMIN XÁC MINH LẠI KẾT QUẢ KTV ĐÃ THỰC HIỆN)
         ======================================================================== */}
      <Dialog
        open={!!inspectingSchedule}
        onOpenChange={(open) =>
          !open &&
          !completing &&
          !isUploadingInspectPhotos &&
          setInspectingSchedule(null)
        }
      >
        <DialogContent className="w-[95vw] max-w-5xl max-h-[90vh] overflow-y-auto p-6">
          {inspectingSchedule && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <Badge
                    variant="outline"
                    className="font-mono font-bold text-xs bg-slate-100 text-slate-700 border-slate-300"
                  >
                    SCH-{inspectingSchedule.id}
                  </Badge>
                  <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs">
                    Nghiệm thu kiểm tra định kỳ
                  </Badge>
                </div>
                <DialogTitle className="text-lg font-bold text-foreground">
                  Ghi nhận kiểm tra: SCH-{inspectingSchedule.id} ·{" "}
                  {inspectingSchedule.title}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Đối chiếu kết quả kỹ thuật viên đã thực hiện và xác nhận lại
                  từng tiêu chí kiểm định.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 my-2 text-xs">
                {/* BANNER CẢNH BÁO KHI ĐANG NGHIỆM THU LẠI (ĐÃ TỪ CHỐI VÒNG 1) */}
                {priorAdminRejections > 0 && (
                  <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50/85 text-amber-950 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold flex items-center gap-1.5 text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        Nghiệm thu lại (đã từ chối {priorAdminRejections}/
                        {MAX_ADMIN_REJECTIONS} lần trước đó)
                      </span>
                      <Badge
                        variant="outline"
                        className="bg-rose-50 text-rose-700 border-rose-200 text-[10px] font-semibold"
                      >
                        Lần từ chối tiếp theo sẽ leo thang khẩn cấp
                      </Badge>
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-900/95">
                      KTV đã hoàn tất phiếu khắc phục từ lần từ chối trước. Nếu
                      bạn tiếp tục đánh giá <strong>Không đạt</strong> (chạm
                      ngưỡng {MAX_ADMIN_REJECTIONS}/{MAX_ADMIN_REJECTIONS}), hệ
                      thống sẽ <strong>leo thang sự cố khẩn cấp</strong> (khoá
                      thiết bị bảo trì chuyên sâu, tách khỏi vòng lặp kiểm tra
                      định kỳ để tránh lặp vô hạn).
                    </p>
                    {priorRejectionRounds.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-amber-200/80">
                        {priorRejectionRounds.map((r) => (
                          <div
                            key={r.round}
                            className="text-[11px] flex items-center justify-between gap-2 flex-wrap bg-white/80 rounded-md px-2.5 py-1.5 border border-amber-200/70"
                          >
                            <span className="min-w-0">
                              <strong>Vòng {r.round}:</strong>{" "}
                              {r.reason || "Không đạt"}
                              {r.reassignedTechnicianName && (
                                <span className="text-blue-700">
                                  {" "}
                                  · Giao lại:{" "}
                                  {r.reassignedTechnicianId ? (
                                    <Link
                                      to={`/admin/technicians/${r.reassignedTechnicianId}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-semibold hover:underline inline-flex items-center gap-0.5"
                                    >
                                      {r.reassignedTechnicianName}
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </Link>
                                  ) : (
                                    r.reassignedTechnicianName
                                  )}
                                </span>
                              )}
                            </span>
                            {r.reportId != null && (
                              <Link
                                to={`${isDroneSchedule(inspectingSchedule) ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${r.reportId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline shrink-0"
                              >
                                RPT-{r.reportId}
                                <ExternalLink className="w-2.5 h-2.5" />
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* HÀNG TRÊN: THÔNG TIN CHUNG (7/12) + TÓM TẮT KẾT QUẢ KTV (5/12) SONG SONG */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div
                    className={
                      latestKtvLog ? "lg:col-span-7" : "lg:col-span-12"
                    }
                  >
                    <ScheduleGeneralInfoCard
                      schedule={inspectingSchedule}
                      noAddress={noAddress}
                      fallbackAddress={
                        inspectingSchedule.lockerId != null
                          ? lockerMap.get(inspectingSchedule.lockerId)?.address
                          : undefined
                      }
                      onNavigateClose={() => setInspectingSchedule(null)}
                      onOpenMap={() => openScheduleMap(inspectingSchedule)}
                    />
                  </div>

                  {/* Tóm tắt biên bản KTV vừa nộp (ghi chú chung, lý do khắc phục & ảnh chung KTV chụp) */}
                  {latestKtvLog && (
                    <div className="lg:col-span-5 p-3.5 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-semibold text-blue-950 flex items-center gap-1.5 flex-wrap">
                          <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>KTV kiểm tra:</span>
                          {latestKtvLog.technicianId ? (
                            <Link
                              to={`/admin/technicians/${latestKtvLog.technicianId}`}
                              onClick={() => setInspectingSchedule(null)}
                              className="text-blue-700 hover:underline inline-flex items-center gap-1"
                            >
                              {latestKtvLog.technicianName ??
                                `KTV #${latestKtvLog.technicianId}`}
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </Link>
                          ) : (
                            <span>{latestKtvLog.technicianName ?? "KTV"}</span>
                          )}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {formatDateTime(latestKtvLog.createdAt)}
                        </span>
                      </div>
                      {latestKtvLog.remediationReason && (
                        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-semibold text-[11px] flex items-center gap-1 text-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              Đã xử lý xong phiếu sự cố liên quan
                            </span>
                            {latestKtvLog.remediatedAt && (
                              <span className="text-[10px] font-mono text-emerald-700">
                                {formatDateTime(latestKtvLog.remediatedAt)}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] leading-relaxed">
                            <strong>Lý do:</strong>{" "}
                            {latestKtvLog.remediationReason}
                          </p>
                        </div>
                      )}
                      {latestKtvLog.note ? (
                        <p className="text-[11px] text-blue-900 bg-white/80 rounded-md px-2.5 py-1.5 border border-blue-100 leading-relaxed">
                          <strong>Ghi chú KTV:</strong> {latestKtvLog.note}
                        </p>
                      ) : (
                        <p className="text-[11px] text-blue-900/70 italic">
                          KTV không để lại ghi chú chung.
                        </p>
                      )}
                      {latestKtvLog.photoUrls &&
                        latestKtvLog.photoUrls.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-blue-900">
                              Ảnh hiện trường KTV đã gửi:
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {latestKtvLog.photoUrls.map((photo, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setEnlargedPhoto(photo)}
                                  className="relative w-12 h-12 rounded-lg overflow-hidden border border-blue-200 group cursor-pointer"
                                >
                                  <img
                                    src={photo}
                                    alt={`Ảnh KTV ${idx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <ExternalLink className="w-3 h-3 text-white" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* PHIẾU XỬ LÝ SỰ CỐ CỦA KTV (HIỂN THỊ TRỰC TIẾP TRONG MODAL NGHIỆM THU) */}
                {inspectLinkedReportId != null && (
                  <div className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Wrench className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span className="font-semibold text-foreground">
                          Phiếu xử lý sự cố của KTV · RPT-
                          {inspectLinkedReportId}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-semibold ${
                            isReportClosed(
                              inspectLinkedReport?.status ??
                                latestKtvLog?.createdReportStatus,
                            )
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {isReportClosed(
                            inspectLinkedReport?.status ??
                              latestKtvLog?.createdReportStatus,
                          )
                            ? "Đã xử lý xong"
                            : (inspectLinkedReport?.status ??
                              latestKtvLog?.createdReportStatus ??
                              "Đang xử lý")}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <RepairLogDialog
                          reportId={inspectLinkedReportId}
                          title={`RPT-${inspectLinkedReportId}${inspectLinkedReport?.title ? ` · ${inspectLinkedReport.title}` : ""}`}
                          technicianName={
                            latestKtvLog?.technicianName ?? undefined
                          }
                          report={inspectLinkedReport ?? undefined}
                        />
                        <Link
                          to={`${isDroneSchedule(inspectingSchedule) ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${inspectLinkedReportId}`}
                          onClick={() => setInspectingSchedule(null)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          Mở phiếu sự cố
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>

                    {inspectLinkedReport && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] bg-background/80 p-2.5 rounded-lg border border-border/60">
                        <div>
                          <span className="text-muted-foreground">
                            Nội dung phiếu:{" "}
                          </span>
                          <span className="font-medium text-foreground">
                            {inspectLinkedReport.title}
                          </span>
                        </div>
                        <div className="sm:text-right">
                          <span className="text-muted-foreground">
                            KTV xử lý:{" "}
                          </span>
                          {inspectLinkedReport.assignedToUserId ? (
                            <Link
                              to={`/admin/technicians/${inspectLinkedReport.assignedToUserId}`}
                              onClick={() => setInspectingSchedule(null)}
                              className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-0.5"
                            >
                              {latestKtvLog?.technicianName ??
                                `KTV #${inspectLinkedReport.assignedToUserId}`}
                              <ExternalLink className="w-2.5 h-2.5" />
                            </Link>
                          ) : (
                            <span className="font-medium text-foreground">
                              {latestKtvLog?.technicianName ?? "—"}
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="text-muted-foreground">
                            Tạo lúc:{" "}
                          </span>
                          <span className="font-mono text-foreground">
                            {formatDateTime(inspectLinkedReport.createdAt)}
                          </span>
                        </div>
                        {inspectLinkedReport.resolvedAt && (
                          <div className="sm:text-right">
                            <span className="text-muted-foreground">
                              Hoàn tất lúc:{" "}
                            </span>
                            <span className="font-mono font-semibold text-emerald-700">
                              {formatDateTime(inspectLinkedReport.resolvedAt)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Nhật ký xử lý phiếu của KTV */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-foreground block">
                        Nhật ký xử lý phiếu của KTV ({inspectRepairLogs.length}
                        ):
                      </span>
                      {isLoadingInspectReportLogs ? (
                        <p className="text-[11px] text-muted-foreground italic">
                          Đang tải nhật ký xử lý phiếu...
                        </p>
                      ) : inspectRepairLogs.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground italic">
                          Chưa có ghi chú xử lý chi tiết.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {inspectRepairLogs.map((rLog) => (
                            <div
                              key={rLog.id}
                              className="p-2 rounded-lg bg-background border border-border/60 text-[11px] flex items-start justify-between gap-2"
                            >
                              <p className="text-foreground leading-relaxed whitespace-pre-line">
                                {rLog.note}
                              </p>
                              <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                {formatDateTime(rLog.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Ảnh minh chứng xử lý phiếu */}
                    {inspectReportAttachments.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-foreground block">
                          Ảnh minh chứng phiếu xử lý (
                          {inspectReportAttachments.length}):
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {inspectReportAttachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => setEnlargedPhoto(att.url)}
                              className="relative w-12 h-12 rounded-lg overflow-hidden border border-border group cursor-pointer"
                              title={att.stage}
                            >
                              <img
                                src={att.thumbnailUrl || att.url}
                                alt={`Ảnh phiếu ${att.id}`}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <ExternalLink className="w-3 h-3 text-white" />
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Đối chiếu từng mục: hiển thị kết quả KTV + Admin check lại từng mục */}
                {inspectHasChecklist ? (
                  <div
                    className="space-y-2 p-3 rounded-xl bg-muted/30 border border-border/70"
                    data-tour="sched-inspect-result"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-semibold text-foreground">
                        Kiểm tra lại từng tiêu chí (
                        {inspectChecklist.length - inspectUnanswered}/
                        {inspectChecklist.length})
                      </span>
                      <div className="flex items-center gap-2 flex-wrap">
                        {inspectUnanswered > 0 ? (
                          <span className="text-[11px] text-amber-700 font-medium">
                            Còn {inspectUnanswered} tiêu chí chưa chọn
                          </span>
                        ) : (
                          <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Đã xác nhận
                            đủ tất cả tiêu chí
                          </span>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px] gap-1 cursor-pointer border-emerald-300 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100"
                          disabled={inspectChecklist.every(
                            (label) => inspectItems[label]?.result === "PASS",
                          )}
                          onClick={() =>
                            setInspectItems((prev) => {
                              const next = { ...prev };
                              for (const label of inspectChecklist) {
                                next[label] = {
                                  result: "PASS",
                                  note: prev[label]?.note ?? "",
                                };
                              }
                              return next;
                            })
                          }
                          data-tour="sched-inspect-all-pass"
                          title="Chọn Đạt cho tất cả tiêu chí (có thể đổi lại từng mục)"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Tất cả đạt
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {inspectChecklist.map((label) => {
                        const current = inspectItems[label];
                        const ktvItem = ktvChecklistMap.get(label);
                        const ktvMeta = ktvItem
                          ? INSPECTION_ITEM_META[ktvItem.result]
                          : null;
                        return (
                          <div
                            key={label}
                            className="p-2.5 rounded-lg bg-background border border-border/70 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="space-y-1 flex-1 min-w-[180px]">
                                <p className="font-semibold text-foreground">
                                  {label}
                                </p>
                                {ktvItem && (
                                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                    <span className="text-muted-foreground">
                                      KTV đánh giá:
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] font-semibold ${ktvMeta?.cls ?? ""}`}
                                    >
                                      {ktvMeta?.label ?? ktvItem.result}
                                    </Badge>
                                    {ktvItem.note && (
                                      <span className="text-muted-foreground italic">
                                        — "{ktvItem.note}"
                                      </span>
                                    )}
                                  </div>
                                )}
                                {ktvItem?.photoUrls &&
                                  ktvItem.photoUrls.length > 0 && (
                                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                                      {ktvItem.photoUrls.map((url, pIdx) => (
                                        <button
                                          key={pIdx}
                                          type="button"
                                          onClick={() => setEnlargedPhoto(url)}
                                          className="relative w-10 h-10 rounded-md overflow-hidden border border-border group cursor-pointer"
                                        >
                                          <img
                                            src={url}
                                            alt={`Ảnh mục ${pIdx + 1}`}
                                            className="w-full h-full object-cover"
                                          />
                                          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                            <ExternalLink className="w-2.5 h-2.5 text-white" />
                                          </div>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                              </div>

                              {/* Admin đánh giá lại */}
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className="text-[10px] text-muted-foreground font-medium">
                                  Quản trị viên xác nhận:
                                </span>
                                <div className="flex gap-1">
                                  {INSPECTION_VERDICTS.map((verdict) => (
                                    <button
                                      key={verdict}
                                      type="button"
                                      onClick={() =>
                                        setInspectItem(label, {
                                          result: verdict,
                                        })
                                      }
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
                            </div>

                            <Input
                              value={current?.note ?? ""}
                              onChange={(e) =>
                                setInspectItem(label, { note: e.target.value })
                              }
                              placeholder="Ghi chú xác nhận của quản trị viên (tuỳ chọn)..."
                              className="h-7 text-[11px] bg-muted/20"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5" data-tour="sched-inspect-result">
                    <label className="font-semibold text-foreground">
                      Kết luận của quản trị viên
                    </label>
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
                        Đạt yêu cầu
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
                        Không đạt
                      </button>
                    </div>
                  </div>
                )}

                {/* HÀNG DƯỚI: GHI CHÚ & ẢNH MINH CHỨNG SONG SONG 2 CỘT */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {/* Ghi chú tổng quát của Admin */}
                  <div className="space-y-1" data-tour="sched-inspect-note">
                    <label className="font-semibold text-foreground block">
                      Ghi chú nghiệm thu của quản trị viên{" "}
                      <span className="text-amber-600 font-semibold">(tuỳ chọn)</span>
                    </label>
                    <textarea
                      rows={3}
                      value={inspectNote}
                      onChange={(e) => setInspectNote(e.target.value)}
                      placeholder="Nhập nhận xét hoặc lưu ý khi nghiệm thu (tuỳ chọn)..."
                      className="w-full rounded-md border p-2.5 text-xs bg-background border-border/80 focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  {/* Upload ảnh minh chứng (dùng PhotoPicker chuẩn của hệ thống) */}
                  <div className="space-y-1.5" data-tour="sched-inspect-photos">
                    <label className="font-semibold text-foreground block">
                      Ảnh minh chứng nghiệm thu{" "}
                      <span className="text-amber-600 font-semibold">(tuỳ chọn)</span>
                    </label>
                    <PhotoPicker
                      value={inspectPhotoFiles}
                      onChange={setInspectPhotoFiles}
                      uploadItems={inspectUploadItems}
                      maxFiles={6}
                      disabled={completing || isUploadingInspectPhotos}
                      hint="Tải ảnh trực tiếp lên hệ thống (tối đa 6 ảnh)."
                    />
                  </div>
                </div>

                {/* Nếu Admin kết luận KHÔNG ĐẠT: phân biệt Vòng 1 (mở phiếu mới) vs Vòng 2 (leo thang khẩn cấp) */}
                {inspectOutcome === "FAILED" && (
                  <div
                    className={`p-3.5 rounded-xl border space-y-3 ${
                      isFinalEscalationRound
                        ? "bg-rose-50/90 border-rose-300"
                        : "bg-amber-50/60 border-amber-300/90"
                    }`}
                    data-tour="sched-inspect-fail"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isFinalEscalationRound
                            ? "text-rose-600"
                            : "text-amber-600"
                        }`}
                      />
                      <div className="space-y-1 flex-1">
                        <p
                          className={`font-bold text-xs ${
                            isFinalEscalationRound
                              ? "text-rose-950"
                              : "text-amber-950"
                          }`}
                        >
                          {isFinalEscalationRound
                            ? `Cảnh báo leo thang sự cố khẩn cấp (lần từ chối ${MAX_ADMIN_REJECTIONS}/${MAX_ADMIN_REJECTIONS})`
                            : `Từ chối nghiệm thu lần ${priorAdminRejections + 1}/${MAX_ADMIN_REJECTIONS} — Mở phiếu khắc phục mới`}
                        </p>
                        <p
                          className={`text-[11px] leading-relaxed ${
                            isFinalEscalationRound
                              ? "text-rose-900"
                              : "text-amber-900"
                          }`}
                        >
                          {isFinalEscalationRound
                            ? "Lượt kiểm tra đã đạt giới hạn số lần từ chối. Hệ thống sẽ mở phiếu sự cố khẩn cấp độc lập ([KHẨN CẤP - LEO THANG]), khoá thiết bị sang bảo trì chuyên sâu và tách khỏi vòng lặp lịch định kỳ."
                            : latestKtvLog?.createdReportId
                              ? `Phiếu RPT-${latestKtvLog.createdReportId} của KTV đã đóng. Hệ thống sẽ mở một phiếu sự cố MỚI dẫn chiếu lại lỗi chưa đạt và giữ nguyên hạn kiểm tra cho đến khi khắc phục xong.`
                              : "Hệ thống sẽ tự động mở phiếu sự cố mới theo các tiêu chí không đạt và giữ hạn kiểm tra cho đến khi KTV xử lý xong."}
                        </p>
                      </div>
                    </div>

                    {inspectLockerId != null && !isFinalEscalationRound && (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-foreground block">
                          Chọn ô bị lỗi (
                          <span className="text-amber-600 font-semibold">
                            tuỳ chọn
                          </span>{" "}
                          — bỏ trống nếu sự cố toàn tủ):
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2 rounded-lg bg-background border border-border/80 max-h-40 overflow-y-auto">
                          <button
                            type="button"
                            onClick={() => setFaultBoxId("")}
                            className={`p-2 rounded-md border text-left text-xs cursor-pointer ${
                              faultBoxId === ""
                                ? "bg-rose-50 border-rose-400 text-rose-950 font-semibold"
                                : "bg-muted/30 border-border text-muted-foreground"
                            }`}
                          >
                            Toàn bộ tủ
                          </button>
                          {inspectCells.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setFaultBoxId(c.id)}
                              className={`p-2 rounded-md border text-left text-xs cursor-pointer ${
                                faultBoxId === c.id
                                  ? "bg-rose-50 border-rose-500 text-rose-950 font-bold ring-1 ring-rose-400"
                                  : "border-border bg-card hover:bg-muted/40"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold flex items-center gap-1">
                                  <span
                                    className={`w-2 h-2 rounded-full ${getStatusDotColor(c.status)}`}
                                  />
                                  #{c.boxNumber}
                                </span>
                                {isDroneCell(c) && (
                                  <Badge className="bg-indigo-600 text-white border-0 text-[8px] px-1 py-0 h-3.5">
                                    Drone
                                  </Badge>
                                )}
                                {isXlCell(c) && (
                                  <Badge className="bg-cyan-600 text-white border-0 text-[8px] px-1 py-0 h-3.5">
                                    XL
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[9px] text-muted-foreground mt-1 flex items-center justify-between">
                                <span>{getCellStatusLabel(c)}</span>
                                {isDoorOpen(c) && (
                                  <DoorOpen className="w-2.5 h-2.5 text-amber-600" />
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                        {faultBoxId !== "" &&
                          (() => {
                            const selectedCell = inspectCells.find(
                              (c) => c.id === faultBoxId,
                            );
                            return selectedCell ? (
                              <p className="text-[11px] text-rose-800 font-medium">
                                Ô #{selectedCell.boxNumber} (
                                {getCellTypeLabel(selectedCell)}) sẽ chuyển sang
                                trạng thái FAULT.
                              </p>
                            ) : null;
                          })()}
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-foreground block">
                        Lý do đánh giá không đạt / yêu cầu khắc phục{" "}
                        <span className="text-rose-500">*</span>
                      </label>
                      <Input
                        value={faultReason}
                        onChange={(e) => setFaultReason(e.target.value)}
                        placeholder={
                          isFinalEscalationRound
                            ? "Ghi rõ tình trạng hư hỏng cần bảo trì chuyên sâu (bắt buộc)..."
                            : "Mô tả rõ điểm chưa đạt để KTV khắc phục đúng yêu cầu (bắt buộc nếu chưa ghi chú ở từng tiêu chí)..."
                        }
                        className="h-8 text-xs bg-background"
                      />
                    </div>

                    {/* Tuỳ chọn giao phiếu khắc phục / leo thang cho KTV khác (hiện ca trực + khoảng cách gần nhất) */}
                    <div className="space-y-1.5 pt-2 border-t border-border/60">
                      <label className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-orange-600" />
                        {isFinalEscalationRound
                          ? "Giao phiếu leo thang khẩn cấp cho KTV (tuỳ chọn đổi người)"
                          : "Giao phiếu khắc phục mới cho KTV (tuỳ chọn đổi người)"}
                      </label>
                      <TechnicianCandidatePicker
                        technicians={(isDroneSchedule(inspectingSchedule)
                          ? droneTechnicians
                          : technicians
                        ).filter(
                          (tech: any) =>
                            tech.id !==
                            (latestKtvLog?.technicianId ??
                              inspectingSchedule.assignedTechnicianId),
                        )}
                        presences={techPresences}
                        isLoadingPresences={isFetchingTechPresences}
                        deviceCoords={resolveScheduleCoords(inspectingSchedule)}
                        selectedId={inspectReassignTechId}
                        onSelect={setInspectReassignTechId}
                        allowKeepDefault
                        defaultTechnicianLabel={
                          latestKtvLog?.technicianName ??
                          inspectingSchedule.assignedTechnicianName ??
                          null
                        }
                        accent={isFinalEscalationRound ? "rose" : "blue"}
                      />
                    </div>
                  </div>
                )}

                {/* LỊCH SỬ CÁC LẦN KIỂM TRA TRƯỚC CỦA KẾ HOẠCH (GIÚP ADMIN ĐỐI CHIẾU NGAY TRONG MODAL NGHIỆM THU) */}
                <div className="p-3.5 rounded-xl bg-muted/25 border border-border/70 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-600" />
                      Lịch sử các lần kiểm tra trước (
                      {previousInspectLogs.length})
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      Tổng {inspectionLogs.length} lần kiểm tra đã ghi nhận
                    </span>
                  </div>
                  {isLoadingLogs ? (
                    <p className="text-[11px] text-muted-foreground italic">
                      Đang tải lịch sử kiểm tra...
                    </p>
                  ) : previousInspectLogs.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic">
                      Đây là lần kiểm tra định kỳ đầu tiên của kế hoạch này.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {previousInspectLogs.map((pLog) => (
                        <div
                          key={pLog.id}
                          className="p-2.5 rounded-lg bg-background border border-border/70 space-y-1.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-semibold text-muted-foreground">
                                {formatDateTime(pLog.createdAt)}
                              </span>
                              <span>·</span>
                              {pLog.technicianId ? (
                                <Link
                                  to={`/admin/technicians/${pLog.technicianId}`}
                                  onClick={() => setInspectingSchedule(null)}
                                  className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-0.5"
                                >
                                  {pLog.technicianName ??
                                    `KTV #${pLog.technicianId}`}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </Link>
                              ) : (
                                <span className="font-semibold text-foreground">
                                  {pLog.technicianName ?? "KTV"}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {pLog.adminReviewedAt && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200"
                                >
                                  Đã nghiệm thu
                                </Badge>
                              )}
                              {pLog.createdReportId != null && (
                                <Link
                                  to={`${isDroneSchedule(inspectingSchedule) ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${pLog.createdReportId}`}
                                  onClick={() => setInspectingSchedule(null)}
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 hover:underline"
                                >
                                  RPT-{pLog.createdReportId}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </Link>
                              )}
                            </div>
                          </div>
                          {pLog.remediationReason && (
                            <p className="text-[11px] text-emerald-800 bg-emerald-50/80 border border-emerald-200 rounded px-2 py-1">
                              <strong>Đã khắc phục:</strong>{" "}
                              {pLog.remediationReason}
                            </p>
                          )}
                          {pLog.note && (
                            <p className="text-muted-foreground">
                              <strong className="text-foreground">
                                Ghi chú KTV:
                              </strong>{" "}
                              {pLog.note}
                            </p>
                          )}
                          {pLog.adminNote && (
                            <p className="text-muted-foreground">
                              <strong className="text-foreground">
                                Nhận xét QTV:
                              </strong>{" "}
                              {pLog.adminNote}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter className="gap-2 sm:gap-0 mt-3 pt-3 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setInspectingSchedule(null)}
                  disabled={completing || isUploadingInspectPhotos}
                  className="text-xs cursor-pointer"
                >
                  Huỷ
                </Button>
                <Button
                  size="sm"
                  onClick={submitInspection}
                  data-tour="sched-inspect-save"
                  disabled={
                    completing ||
                    isUploadingInspectPhotos ||
                    !inspectOutcome ||
                    (inspectHasChecklist && inspectUnanswered > 0)
                  }
                  className={`text-xs text-white gap-1.5 cursor-pointer ${
                    inspectOutcome === "FAILED"
                      ? isFinalEscalationRound
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-amber-600 hover:bg-amber-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {inspectOutcome === "FAILED" ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  {completing || isUploadingInspectPhotos
                    ? "Đang lưu..."
                    : inspectOutcome === "FAILED"
                      ? isFinalEscalationRound
                        ? "Xác nhận leo thang sự cố khẩn cấp"
                        : `Từ chối nghiệm thu (${priorAdminRejections + 1}/${MAX_ADMIN_REJECTIONS}) & mở phiếu`
                      : "Xác nhận ghi nhận kiểm tra"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================
          MODAL 2: CHI TIẾT KẾ HOẠCH & LỊCH SỬ NGHIỆM THU
          - Thông tin chung dùng chung UI với "Ghi nhận kiểm tra"
          - Lịch sử hiển thị cả KTV + Admin (hoặc chưa ghi nhận từ Admin)
          - Dòng FAIL hiện link "Đã mở phiếu sự cố RPT-..." ngay bên phải
          - BỎ nút "Ghi nhận kiểm tra" và BỎ phần "Sự cố Drone đã xử lý"
         ======================================================================== */}
      <Dialog
        open={!!selectedSchedule}
        onOpenChange={(open) => !open && setSelectedSchedule(null)}
      >
        <DialogContent className="w-[95vw] max-w-5xl max-h-[90vh] overflow-y-auto p-6">
          {selectedSchedule && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <Badge
                    variant="outline"
                    className="font-mono font-bold text-xs bg-slate-100 text-slate-700 border-slate-300"
                  >
                    SCH-{selectedSchedule.id}
                  </Badge>
                  {getLifecycleBadge(selectedSchedule.lifecycleStatus)}
                  {selectedSchedule.priority &&
                    getPriorityBadge(selectedSchedule.priority)}
                  {getRemainingDaysInfo(selectedSchedule) && (
                    <Badge
                      variant="outline"
                      className={`text-xs font-semibold ${
                        getRemainingDaysInfo(selectedSchedule)!.isOverdue
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-sky-50 text-sky-700 border-sky-200"
                      }`}
                    >
                      {getRemainingDaysInfo(selectedSchedule)!.text}
                    </Badge>
                  )}
                </div>
                <DialogTitle className="text-lg font-bold text-foreground">
                  SCH-{selectedSchedule.id} · {selectedSchedule.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Thông tin tổng quan kế hoạch và lịch sử nghiệm thu kiểm tra
                  định kỳ.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 my-2">
                {/* HÀNG TRÊN: THÔNG TIN CHUNG (7/12) + BỘ TIÊU CHÍ KIỂM TRA (5/12) SONG SONG */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div
                    data-tour="sched-detail-params"
                    className={
                      (selectedSchedule.checklistItems?.length ?? 0) > 0
                        ? "lg:col-span-7"
                        : "lg:col-span-12"
                    }
                  >
                    <ScheduleGeneralInfoCard
                      schedule={selectedSchedule}
                      noAddress={noAddress}
                      fallbackAddress={
                        selectedSchedule.lockerId != null
                          ? lockerMap.get(selectedSchedule.lockerId)?.address
                          : undefined
                      }
                      onNavigateClose={() => setSelectedSchedule(null)}
                      onOpenMap={() => openScheduleMap(selectedSchedule)}
                    />
                  </div>

                  {/* BỘ TIÊU CHÍ KIỂM ĐỊNH */}
                  {(selectedSchedule.checklistItems?.length ?? 0) > 0 && (
                    <div
                      className="lg:col-span-5 p-3.5 rounded-xl bg-muted/20 border border-border/70 text-xs space-y-2"
                      data-tour="sched-detail-checklist"
                    >
                      <span className="font-semibold text-foreground block">
                        Bộ tiêu chí kiểm tra (
                        {selectedSchedule.checklistItems!.length})
                      </span>
                      <div className="space-y-1.5">
                        {selectedSchedule.checklistItems!.map((chk, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-background border border-border/60 text-xs"
                          >
                            <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-foreground font-medium">
                              {chk}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* LỊCH SỬ NGHIỆM THU: HIỂN THỊ SONG SONG KẾT QUẢ KTV & KẾT QUẢ QUẢN TRỊ VIÊN */}
                <div
                  className="space-y-2.5 pt-1"
                  data-tour="sched-detail-history"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <ClipboardCheck className="w-4 h-4 text-blue-600" />
                      Lịch sử nghiệm thu ({inspectionLogs.length} lượt)
                    </h4>
                    {inspectionLogs.length > 0 && (
                      <span className="text-[11px] text-muted-foreground">
                        Gần nhất: {formatDateTime(inspectionLogs[0].createdAt)}
                      </span>
                    )}
                  </div>

                  {isLoadingLogs ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      Đang tải lịch sử nghiệm thu...
                    </div>
                  ) : inspectionLogs.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl bg-muted/10">
                      Chưa có biên bản kiểm tra nào cho kế hoạch này.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {inspectionLogs.map((log, idx) => {
                        const reportClosed = isReportClosed(
                          log.createdReportStatus,
                        );

                        return (
                          <div
                            key={log.id}
                            className="rounded-xl border border-border/80 bg-card overflow-hidden text-xs shadow-2xs"
                          >
                            {/* Header lượt kiểm tra */}
                            <div className="px-4 py-2 bg-muted/40 border-b border-border/60 flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-foreground">
                                Lần kiểm tra #{inspectionLogs.length - idx}
                              </span>
                              <span className="text-[11px] font-mono text-muted-foreground">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>

                            <div className="p-4 space-y-3">
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                                {/* CỘT TRÁI: KẾT QUẢ KTV THỰC HIỆN */}
                                <div className="space-y-2">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                    <span className="font-semibold text-foreground">
                                      KTV kiểm tra:
                                    </span>
                                    {log.technicianId ? (
                                      <Link
                                        to={`/admin/technicians/${log.technicianId}`}
                                        onClick={() =>
                                          setSelectedSchedule(null)
                                        }
                                        className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                                      >
                                        {log.technicianName ??
                                          `KTV #${log.technicianId}`}
                                        <ExternalLink className="w-3 h-3 shrink-0" />
                                      </Link>
                                    ) : (
                                      <span className="font-semibold text-foreground">
                                        {log.technicianName ??
                                          "Không xác định"}
                                      </span>
                                    )}
                                    {log.bySubstitute && (
                                      <Badge
                                        variant="outline"
                                        className="bg-rose-50 text-rose-700 border-rose-200 text-[10px] font-semibold px-1.5 py-0"
                                      >
                                        KTV thay thế kỳ quá hạn
                                      </Badge>
                                    )}
                                  </div>

                                  {log.remediationReason && (
                                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1 text-[11px]">
                                      <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="font-semibold flex items-center gap-1 text-emerald-800">
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                          Đã xử lý xong phiếu sự cố liên quan
                                        </span>
                                        {log.remediatedAt && (
                                          <span className="text-[10px] font-mono text-emerald-700">
                                            {formatDateTime(log.remediatedAt)}
                                          </span>
                                        )}
                                      </div>
                                      <p className="leading-relaxed">
                                        <strong>Lý do:</strong>{" "}
                                        {log.remediationReason}
                                      </p>
                                    </div>
                                  )}

                                  <InspectionChecklistResults
                                    raw={log.checklistResults}
                                    createdReportId={log.createdReportId}
                                    createdReportStatus={
                                      log.createdReportStatus
                                    }
                                    reportBasePath={
                                      isDroneSchedule(selectedSchedule)
                                        ? "/admin/drone-maintenance"
                                        : "/admin/kiosk-maintenance"
                                    }
                                    onPhotoClick={(url) =>
                                      setEnlargedPhoto(url)
                                    }
                                    onNavigateReport={() =>
                                      setSelectedSchedule(null)
                                    }
                                  />

                                  {log.note && (
                                    <p className="text-muted-foreground bg-muted/30 p-2 rounded-lg text-[11px] leading-relaxed">
                                      <strong className="text-foreground">
                                        Ghi chú KTV:
                                      </strong>{" "}
                                      {log.note}
                                    </p>
                                  )}

                                  {log.photoUrls &&
                                    log.photoUrls.length > 0 && (
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {log.photoUrls.map((photo, pIdx) => (
                                          <button
                                            key={pIdx}
                                            type="button"
                                            onClick={() =>
                                              setEnlargedPhoto(photo)
                                            }
                                            className="relative w-12 h-12 rounded-lg overflow-hidden border border-border/70 group cursor-pointer"
                                          >
                                            <img
                                              src={photo}
                                              alt={`Ảnh KTV ${pIdx + 1}`}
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

                                {/* CỘT PHẢI: KẾT QUẢ ĐÁNH GIÁ CỦA QUẢN TRỊ VIÊN */}
                                <div className="pt-3 border-t border-border/70 lg:pt-0 lg:border-t-0 lg:border-l lg:border-border/70 lg:pl-4 space-y-2">
                                  {(() => {
                                    const adminReportId =
                                      log.escalatedReportId ??
                                      log.adminCreatedReportId ??
                                      null;
                                    const adminReportStatus =
                                      log.escalatedReportId != null
                                        ? log.escalatedReportStatus
                                        : log.adminCreatedReportStatus;
                                    const rejectionRounds =
                                      parseAdminRejectionHistory(
                                        log.adminRejectionHistory,
                                      );
                                    const reportBasePath = isDroneSchedule(
                                      selectedSchedule,
                                    )
                                      ? "/admin/drone-maintenance"
                                      : "/admin/kiosk-maintenance";

                                    return (
                                      <>
                                        {log.adminReviewedAt ? (
                                          <>
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <ShieldCheck
                                                  className={`w-3.5 h-3.5 ${
                                                    log.escalated
                                                      ? "text-rose-600"
                                                      : "text-emerald-600"
                                                  }`}
                                                />
                                                <span className="font-semibold text-foreground">
                                                  Quản trị viên nghiệm thu:{" "}
                                                  {log.adminReviewerName ??
                                                    (log.adminReviewerId
                                                      ? `Admin #${log.adminReviewerId}`
                                                      : "Quản trị viên")}
                                                </span>
                                              </div>
                                              <span className="text-[11px] font-mono text-muted-foreground">
                                                {formatDateTime(
                                                  log.adminReviewedAt,
                                                )}
                                              </span>
                                            </div>

                                            {log.escalated && (
                                              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-950 space-y-1 text-[11px]">
                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                  <span className="font-bold flex items-center gap-1 text-rose-800">
                                                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                                    Đã leo thang sự cố khẩn cấp
                                                    (đạt giới hạn{" "}
                                                    {log.adminRejectionCount ??
                                                      MAX_ADMIN_REJECTIONS}
                                                    /{MAX_ADMIN_REJECTIONS} lần
                                                    từ chối)
                                                  </span>
                                                  {log.escalatedReportId !=
                                                    null && (
                                                    <Link
                                                      to={`${reportBasePath}?reportId=${log.escalatedReportId}`}
                                                      onClick={() =>
                                                        setSelectedSchedule(
                                                          null,
                                                        )
                                                      }
                                                      className="inline-flex items-center gap-0.5 font-semibold text-rose-700 hover:underline"
                                                    >
                                                      RPT-
                                                      {log.escalatedReportId}
                                                      {isReportClosed(
                                                        log.escalatedReportStatus,
                                                      )
                                                        ? " (Đã xử lý)"
                                                        : " (Đang xử lý)"}
                                                      <ExternalLink className="w-3 h-3" />
                                                    </Link>
                                                  )}
                                                </div>
                                                <p className="text-rose-900/90 leading-relaxed">
                                                  Thiết bị đã được chuyển sang
                                                  phiếu bảo trì chuyên sâu độc
                                                  lập để tránh lặp vô hạn trên
                                                  lịch định kỳ.
                                                </p>
                                              </div>
                                            )}

                                            <InspectionChecklistResults
                                              raw={log.adminChecklistResults}
                                              createdReportId={adminReportId}
                                              createdReportStatus={
                                                adminReportStatus
                                              }
                                              reportBasePath={reportBasePath}
                                              onPhotoClick={(url) =>
                                                setEnlargedPhoto(url)
                                              }
                                              onNavigateReport={() =>
                                                setSelectedSchedule(null)
                                              }
                                            />

                                            {log.adminNote && (
                                              <p className="text-muted-foreground bg-emerald-50/40 border border-emerald-200/70 p-2 rounded-lg text-[11px] leading-relaxed">
                                                <strong className="text-emerald-900">
                                                  Nhận xét QTV:
                                                </strong>{" "}
                                                {log.adminNote}
                                              </p>
                                            )}

                                            {log.adminPhotoUrls &&
                                              log.adminPhotoUrls.length > 0 && (
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  {log.adminPhotoUrls.map(
                                                    (photo, pIdx) => (
                                                      <button
                                                        key={pIdx}
                                                        type="button"
                                                        onClick={() =>
                                                          setEnlargedPhoto(
                                                            photo,
                                                          )
                                                        }
                                                        className="relative w-12 h-12 rounded-lg overflow-hidden border border-emerald-200 group cursor-pointer"
                                                      >
                                                        <img
                                                          src={photo}
                                                          alt={`Ảnh QTV ${pIdx + 1}`}
                                                          className="w-full h-full object-cover"
                                                        />
                                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                                          <ExternalLink className="w-3 h-3 text-white" />
                                                        </div>
                                                      </button>
                                                    ),
                                                  )}
                                                </div>
                                              )}
                                          </>
                                        ) : (
                                          <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-800 text-[11px] font-medium">
                                            <span className="flex items-center gap-2">
                                              <Hourglass className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                                              {(log.adminRejectionCount ?? 0) >
                                              0
                                                ? `KTV đã khắc phục sau lần từ chối ${log.adminRejectionCount}/${MAX_ADMIN_REJECTIONS} — đang chờ QTV nghiệm thu lại.`
                                                : "Kết quả chưa được ghi nhận từ quản trị viên."}
                                            </span>
                                            {/* Ghi nhận ngay trong chi tiết: chỉ lượt mới nhất và chỉ khi lịch đang chờ QTV
                                                (cùng điều kiện nút "Ghi nhận kiểm tra" ở danh sách). */}
                                            {idx === 0 &&
                                              selectedSchedule.awaitingAdminReview && (
                                                <Button
                                                  size="sm"
                                                  className="bg-emerald-600 hover:bg-emerald-700 text-white h-7 text-xs gap-1.5 cursor-pointer font-semibold shadow-2xs"
                                                  data-tour="sched-detail-inspect"
                                                  onClick={() => {
                                                    const target = selectedSchedule;
                                                    setSelectedSchedule(null);
                                                    openInspectionModal(target);
                                                  }}
                                                >
                                                  <Check className="w-3.5 h-3.5" /> Ghi nhận
                                                  kiểm tra
                                                </Button>
                                              )}
                                          </div>
                                        )}

                                        {/* Dòng thời gian các vòng từ chối của QTV (nếu có) */}
                                        {rejectionRounds.length > 0 && (
                                          <div className="p-2.5 rounded-lg bg-amber-50/50 border border-amber-200/80 space-y-1.5 text-[11px]">
                                            <span className="font-semibold text-amber-950 block">
                                              Lịch sử từ chối nghiệm thu (
                                              {rejectionRounds.length}/
                                              {MAX_ADMIN_REJECTIONS}):
                                            </span>
                                            <div className="space-y-1">
                                              {rejectionRounds.map((r) => (
                                                <div
                                                  key={r.round}
                                                  className="p-1.5 rounded bg-white/90 border border-amber-200/70 space-y-0.5"
                                                >
                                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                                    <span className="font-semibold text-foreground">
                                                      Vòng {r.round}
                                                      {r.escalated
                                                        ? " · Leo thang khẩn cấp"
                                                        : " · Mở phiếu khắc phục"}
                                                    </span>
                                                    {r.reportId != null && (
                                                      <Link
                                                        to={`${reportBasePath}?reportId=${r.reportId}`}
                                                        onClick={() =>
                                                          setSelectedSchedule(
                                                            null,
                                                          )
                                                        }
                                                        className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline"
                                                      >
                                                        RPT-{r.reportId}
                                                        <ExternalLink className="w-2.5 h-2.5" />
                                                      </Link>
                                                    )}
                                                  </div>
                                                  {r.reason && (
                                                    <p className="text-muted-foreground leading-snug">
                                                      {r.reason}
                                                    </p>
                                                  )}
                                                  {r.reassignedTechnicianName && (
                                                    <p className="text-[10px] text-blue-700 font-medium">
                                                      Giao cho KTV:{" "}
                                                      {r.reassignedTechnicianId ? (
                                                        <Link
                                                          to={`/admin/technicians/${r.reassignedTechnicianId}`}
                                                          onClick={() =>
                                                            setSelectedSchedule(
                                                              null,
                                                            )
                                                          }
                                                          className="font-semibold hover:underline inline-flex items-center gap-0.5"
                                                        >
                                                          {
                                                            r.reassignedTechnicianName
                                                          }
                                                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                                        </Link>
                                                      ) : (
                                                        r.reassignedTechnicianName
                                                      )}
                                                    </p>
                                                  )}
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>
                              </div>

                              {/* Fallback link phiếu sự cố nếu bản ghi cũ không có JSON checklist */}
                              {log.createdReportId != null &&
                                !parseChecklistResults(
                                  log.checklistResults,
                                ) && (
                                  <Link
                                    to={`${isDroneSchedule(selectedSchedule) ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?reportId=${log.createdReportId}`}
                                    onClick={() => setSelectedSchedule(null)}
                                    className={`p-2 rounded-lg border text-[11px] flex items-center justify-between font-semibold ${
                                      reportClosed
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                        : "bg-rose-50 border-rose-200 text-rose-800"
                                    }`}
                                  >
                                    <span>
                                      {reportClosed
                                        ? `Phiếu sự cố RPT-${log.createdReportId} (Đã xử lý)`
                                        : `Đã mở phiếu sự cố RPT-${log.createdReportId}`}
                                    </span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </Link>
                                )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Modal chi tiết: chỉ hiển thị các nút đang có hiệu lực */}
              <DialogFooter className="pt-2 border-t">
                <div
                  className="flex items-center justify-between w-full gap-2 flex-wrap"
                  data-tour="sched-detail-actions"
                >
                  <div>
                    {!isScheduleLocked(selectedSchedule) &&
                      selectedSchedule.lifecycleStatus !== "ENDED" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs text-rose-600 hover:bg-rose-50 border-rose-200 cursor-pointer"
                        onClick={() => {
                          setDeleteConfirm({
                            id: selectedSchedule.id,
                            title: selectedSchedule.title,
                          });
                          setSelectedSchedule(null);
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5 mr-1" /> Xoá lịch
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs cursor-pointer"
                      onClick={() => setSelectedSchedule(null)}
                    >
                      Đóng
                    </Button>
                    {selectedSchedule.lifecycleStatus !== "ENDED" && (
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
                        <Pencil className="w-3.5 h-3.5 mr-0.5" /> Sửa lịch
                      </Button>
                    )}
                    {canSubstitute(selectedSchedule) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-rose-300 text-rose-800 bg-rose-50 hover:bg-rose-100 text-xs gap-1 cursor-pointer"
                          onClick={() => {
                            const target = selectedSchedule;
                            setSelectedSchedule(null);
                            handleOpenAssignModal(target);
                          }}
                        >
                          <UserCheck className="w-3.5 h-3.5 mr-0.5 text-rose-600" />
                          Đổi KTV kỳ quá hạn
                        </Button>
                      )}
                  </div>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG ĐỔI KTV CHO RIÊNG KỲ KIỂM TRA QUÁ HẠN */}
      <Dialog
        open={!!assigningSchedule}
        onOpenChange={(open) => !open && setAssigningSchedule(null)}
      >
        <DialogContent className="w-[95vw] max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-rose-600" />
              Đổi KTV cho kỳ kiểm tra quá hạn
            </DialogTitle>
            <DialogDescription className="text-xs">
              KTV phụ trách lịch luôn là KTV phụ trách thiết bị. Ở đây chỉ giao
              KTV khác thực hiện riêng kỳ đang quá hạn.
            </DialogDescription>
          </DialogHeader>

          {assigningSchedule && (
            <div className="space-y-4 py-2 text-xs">
              <div
                className="p-3 rounded-lg border border-rose-200 bg-rose-50/80 text-rose-900 space-y-1"
                data-tour="sched-assign-warning"
              >
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                  Kỳ kiểm tra đã quá hạn{" "}
                  {assigningSchedule.overdueDays
                    ? `${assigningSchedule.overdueDays} ngày`
                    : ""}{" "}
                  mà chưa được thực hiện
                </p>
                <p className="leading-relaxed">
                  Nếu KTV phụ trách không làm (nghỉ phép, không phản hồi…), bạn có
                  thể giao kỳ này cho KTV khác. KTV mới{" "}
                  <strong>chỉ phụ trách 1 lần này</strong>, chỉ xem được lượt
                  kiểm tra gần nhất và các lượt do chính họ làm. KTV phụ trách
                  thiết bị được báo kỳ này đã giao cho ai và vẫn phụ trách các kỳ
                  sau.
                </p>
              </div>

              <div
                className="p-3 rounded-lg bg-muted/40 border border-border/70 space-y-1.5"
                data-tour="sched-assign-summary"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium">
                    Kế hoạch:
                  </span>
                  <span className="font-semibold text-foreground text-right">
                    {assigningSchedule.title}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium">
                    Thiết bị:
                  </span>
                  <span className="font-semibold text-foreground">
                    {isDroneSchedule(assigningSchedule)
                      ? (assigningSchedule.droneCode ??
                        `Drone #${assigningSchedule.droneUnitId}`)
                      : `${assigningSchedule.lockerName ?? `Kiosk #${assigningSchedule.lockerId}`}${
                          assigningSchedule.lockerCode
                            ? ` (${assigningSchedule.lockerCode})`
                            : ""
                        }`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium">
                    Hạn kỳ này:
                  </span>
                  <span className="font-mono font-medium text-rose-700">
                    {formatDateOnly(assigningSchedule.nextDueAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium">
                    KTV phụ trách thiết bị:
                  </span>
                  {assigningSchedule.assignedTechnicianId ? (
                    <Link
                      to={`/admin/technicians/${assigningSchedule.assignedTechnicianId}`}
                      onClick={() => setAssigningSchedule(null)}
                      className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      {assigningSchedule.assignedTechnicianName ??
                        `KTV #${assigningSchedule.assignedTechnicianId}`}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">
                      Chưa phân công
                    </span>
                  )}
                </div>
                {assigningSchedule.substituteTechnicianId && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground font-medium">
                      Đang giao thay cho:
                    </span>
                    <Link
                      to={`/admin/technicians/${assigningSchedule.substituteTechnicianId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-rose-700 hover:underline inline-flex items-center gap-1"
                    >
                      {assigningSchedule.substituteTechnicianName ??
                        `KTV #${assigningSchedule.substituteTechnicianId}`}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </Link>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 min-w-0" data-tour="sched-assign-tech">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-orange-600" />
                  KTV thực hiện kỳ này <span className="text-rose-500">*</span>
                </label>
                <TechnicianCandidatePicker
                  technicians={(isDroneSchedule(assigningSchedule)
                    ? droneTechnicians
                    : technicians
                  ).filter(
                    (tech: any) =>
                      tech.id !==
                      (assigningSchedule.substituteTechnicianId ??
                        assigningSchedule.assignedTechnicianId),
                  )}
                  presences={techPresences}
                  isLoadingPresences={isFetchingTechPresences}
                  deviceCoords={resolveScheduleCoords(assigningSchedule)}
                  selectedId={selectedTechToAssign}
                  onSelect={setSelectedTechToAssign}
                  primaryTechnicianId={assigningSchedule.assignedTechnicianId}
                  accent="rose"
                />
              </div>

              <div className="space-y-1" data-tour="sched-assign-reason">
                <label className="font-semibold text-foreground block">
                  Lý do đổi KTV (tuỳ chọn)
                </label>
                <textarea
                  rows={2}
                  value={assignReason}
                  maxLength={1000}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder="Ví dụ: KTV phụ trách nghỉ phép, không phản hồi..."
                  className="w-full rounded-md border p-2.5 text-xs bg-background border-border/80 focus:outline-none focus:ring-1 focus:ring-rose-400"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs cursor-pointer"
              onClick={() => setAssigningSchedule(null)}
              disabled={isAssigningTech}
            >
              Huỷ
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
              onClick={handleSaveTechnicianAssignment}
              data-tour="sched-assign-save"
              disabled={isAssigningTech || selectedTechToAssign === ""}
            >
              {isAssigningTech ? "Đang lưu..." : "Giao kỳ này"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG XEM PHÓNG TO ẢNH MINH CHỨNG */}
      <Dialog
        open={!!enlargedPhoto}
        onOpenChange={(open) => !open && setEnlargedPhoto(null)}
      >
        <DialogContent className="max-w-3xl p-2 bg-black/90 border-zinc-800 text-white">
          <DialogHeader className="p-2">
            <DialogTitle className="text-sm font-medium text-zinc-300">
              Ảnh minh chứng kiểm tra
            </DialogTitle>
          </DialogHeader>
          {enlargedPhoto && (
            <div className="flex items-center justify-center max-h-[75vh] overflow-hidden rounded-lg">
              <img
                src={enlargedPhoto}
                alt="Ảnh minh chứng"
                className="max-h-[75vh] w-auto object-contain rounded-md"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* XOÁ MỀM LỊCH KIỂM TRA (BẮT BUỘC LÝ DO) */}
      <DeleteReasonDialog
        open={!!deleteConfirm}
        onOpenChange={(open) => !open && setDeleteConfirm(null)}
        title={t("admin.maintenance.schedules.delete.title")}
        description={t("admin.maintenance.schedules.delete.description", {
          title: deleteConfirm?.title ?? "",
        })}
        actionLabel={t("admin.maintenance.schedules.delete.confirm")}
        onConfirm={async (reason) => {
          if (!deleteConfirm) return;
          try {
            await deleteSchedule({ id: deleteConfirm.id, reason }).unwrap();
            toast.success(t("admin.maintenance.schedules.toast.deleted"), {
              description: t("admin.maintenance.schedules.toast.deletedDesc", {
                title: deleteConfirm.title,
              }),
            });
            setDeleteConfirm(null);
          } catch (err: any) {
            toast.error(t("admin.maintenance.schedules.toast.deleteFailed"), {
              description:
                err?.data?.message ||
                err?.message ||
                t("admin.maintenance.schedules.toast.deleteFailedDesc"),
            });
          }
        }}
      />
      {mapDialog}
    </Card>
  );
}
