import { useEffect, useMemo, useState } from "react";
import { useMapPointDialog } from "~/components/shared/map/MapPointView";
import { ActionLogPanel } from "~/pages/Admin/audit-logs/components/ActionLogPanel";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Ban,
  Box as BoxIcon,
  CheckCircle2,
  Drone as DroneIcon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Unlock,
  Wrench,
  Luggage,
  AlertTriangle,
  Plus,
  MoreHorizontal,
  UserCheck,
  QrCode,
  Sliders,
  Monitor,
  DoorOpen,
  DoorClosed,
  Trash2,
  Layers,
  LayoutGrid,
  MapPin,
  ExternalLink,
  PackageSearch,
  Hammer,
  Power,
} from "lucide-react";
import {
  isXlCell,
  isDroneCell,
  isDoorOpen,
  normalizeBoxSize,
} from "~/lib/lockerLayoutHelper";
import { clickableCardProps } from "~/lib/clickable-card";
import { BoxRows } from "./components/BoxList";
import { BOX_FILTERS, isBoxFilter, type BoxFilter } from "./components/box-filters";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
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
import { Trans, useTranslation } from "react-i18next";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "~/components/ui/tabs";
import { DeleteReasonDialog } from "~/components/shared/data-table";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "~/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  useGetLockerLayoutQuery,
  useReportBoxFaultMutation,
  useClearBoxFaultMutation,
  useSetBoxOutOfServiceMutation,
  useSetBoxCleaningMutation,
  useReturnBoxToServiceMutation,
  useForceOpenBoxMutation,
  useAddBoxMutation,
  useAddBoxesBatchMutation,
  useDeleteBoxMutation,
  useDeleteBoxesBatchMutation,
  useDeleteAllBoxesMutation,
  useGetStaffLockerQuery,
  useAssignLockerTechnicianMutation,
  useGetAllAdminReportsQuery,
  useGetGatewaysQuery,
  useUpdateBoxMutation,
  type CellResponse,
  type LockerReportResponse,
} from "~/stores/apis/admin/lockerOps";
import { useSearchAdminOrdersQuery } from "~/stores/apis/admin/orders";
import type { AdminOrder } from "~/types/admin/reporting";
import { MetaBadge } from "~/components/shared/reporting/MetaBadge";
import { orderStatusMeta, orderTypeMeta } from "~/components/shared/reporting/report-meta";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import { extractList } from "~/lib/extract-list";
import { useWebSocket } from "@/hooks/useWebSocket";
import { GatewayPanel } from "./components/GatewayPanel";
import { BluetoothTestPanel } from "./components/BluetoothTestPanel";
import { LockerLogsPanel } from "./components/LockerLogsPanel";
import { EditBoxModal } from "./components/EditBoxModal";
import { BoxQrModal } from "./components/BoxQrModal";
import { BoxOpenQrSheet } from "./components/BoxOpenQrSheet";
import { LockerBluetoothPanel } from "./components/LockerBluetoothPanel";
import { KioskScreenModal } from "./components/KioskScreenModal";
import { LockerAddBoxPreview } from "./components/LockerAddBoxPreview";
import { LockerLocationModal } from "./components/LockerLocationModal";
import { InstallationPanel } from "./components/InstallationPanel";
import { LockerMaintenanceDialog } from "./components/LockerMaintenanceDialog";
import { LockerMaintenanceHistoryPanel } from "./components/LockerMaintenanceHistoryPanel";
import { useSetLockerMaintenanceMutation } from "~/stores/apis/admin/lockers";
import { INSTALLATION_LOCKER_STATUSES } from "~/stores/apis/admin/installations";

// Nhãn trạng thái tủ — cùng câu chữ với admin.lockers.status (messages/vi.json)
const LOCKER_STATUS_STYLE: Record<string, { labelKey: string; cls: string }> = {
  ACTIVE: { labelKey: "admin.lockers.status.active", cls: "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400" },
  INACTIVE: { labelKey: "admin.lockers.status.inactive", cls: "bg-secondary border-border text-muted-foreground" },
  MAINTENANCE: { labelKey: "admin.lockers.status.maintenance", cls: "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400" },
  // Đang lắp đặt (F3-G12): khách chưa thấy tủ, chỉ đổi qua hồ sơ lắp đặt
  PLANNED: { labelKey: "admin.lockers.status.planned", cls: "bg-sky-500/10 border-sky-500/20 text-sky-700 dark:text-sky-400" },
  INSTALLING: { labelKey: "admin.lockers.status.installing", cls: "bg-indigo-500/10 border-indigo-500/20 text-indigo-700 dark:text-indigo-400" },
  COMMISSIONING: { labelKey: "admin.lockers.status.commissioning", cls: "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400" },
};

// Tủ MAINTENANCE/INACTIVE bị server từ chối đặt ô (LOCKER_NOT_ACTIVE)
const SUSPENDED_LOCKER_STATUSES = ["MAINTENANCE", "INACTIVE"];

const NO_TECHNICIAN = "NONE";

// Đơn còn giữ ô — khớp `LockerOrderRepository.findActiveByBoxId` (mọi trạng thái trừ
// COMPLETED/CANCELED/EXPIRED; RETURNED là giá trị cũ còn sót).
const OPEN_ORDER_STATUSES = ["INITIALIZED", "STORING", "AWAITING_DISPATCH", "RETURNED"];
// Trần `AdminOrderQueryService.MAX_PAGE_SIZE` — lớn hơn là server trả 400 và không có đơn nào.
const OPEN_ORDERS_PAGE_SIZE = 100;

/** Ô mà đơn đang giữ: ô gửi/nhận, hoặc ô đã giữ chỗ trước khi bỏ hàng. */
function orderBoxIds(order: AdminOrder): number[] {
  return [order.sendBoxId, order.receiveBoxId, order.reservedBoxId].filter(
    (boxId): boxId is number => boxId != null,
  );
}

/** Trang chi tiết đúng loại đơn: đơn drone có màn riêng. */
function orderDetailPath(order: AdminOrder) {
  return order.type === "DRONE_DELIVERY" ? `/admin/drone-orders/${order.id}` : `/admin/orders/${order.id}`;
}

// user-service /api/admin/users lọc theo `role` (khớp chuỗi con) ⇒ chỉ tải KTV tủ.
// PageableRequest của users slice chưa khai báo `role` nên truyền qua hằng thay vì object literal.
const TECHNICIAN_USERS_QUERY = { page: 0, size: 1000, role: "LOCKER_TECHNICIAN" };

const STATUS_STYLE: Record<string, { labelKey: string; cls: string }> = {
  AVAILABLE: { labelKey: "admin.lockers.boxStatus.available", cls: "bg-cyan-500/10 border-cyan-500/20 text-cyan-700 dark:text-cyan-400" },
  RESERVED: { labelKey: "admin.lockers.boxStatus.reserved", cls: "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400" },
  OCCUPIED: { labelKey: "admin.lockers.boxStatus.occupied", cls: "bg-secondary border-border text-foreground" },
  FAULT: { labelKey: "admin.lockers.boxStatus.fault", cls: "bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-400" },
  // Khách báo sự cố: tạm ngưng cấp ô, chủ đồ vẫn mở được — chờ KTV xác nhận (FAULT) hoặc từ chối phiếu.
  PENDING_CHECK: { labelKey: "admin.lockers.boxStatus.pendingCheck", cls: "bg-orange-500/10 border-orange-500/20 text-orange-700 dark:text-orange-400" },
  OUT_OF_SERVICE: { labelKey: "admin.lockers.boxStatus.outOfService", cls: "bg-secondary/40 border-border text-muted-foreground" },
  CLEANING: { labelKey: "admin.lockers.boxStatus.cleaning", cls: "bg-blue-500/10 border-blue-500/20 text-blue-700 dark:text-blue-400" },
};

type BoxActionType = "FORCE_OPEN" | "FAULT" | "OUT_OF_SERVICE" | "CLEANING" | "RETURN" | "CLEAR_FAULT" | "DELETE_BOX";

interface BoxActionDialogState {
  open: boolean;
  cell: CellResponse | null;
  type: BoxActionType;
  title: string;
  description: string;
  reason: string;
  requireReason?: boolean;
  confirmLabel: string;
  variant?: "default" | "destructive";
}

function CellTile({
  cell,
  orders,
  openReports,
  onAction,
  onEdit,
  onShowQr,
  onShowOrders,
  busy,
  tourFirst = false,
  tourOrders = false,
}: {
  cell: CellResponse;
  /** Đơn còn giữ ô này (thường 0 hoặc 1). */
  orders: AdminOrder[];
  /** Phiếu sự cố chưa xử lý xong của ô — khách báo qua đơn thì ô vẫn OCCUPIED. */
  openReports: LockerReportResponse[];
  onAction: (cell: CellResponse, type: BoxActionType) => void;
  onEdit: (cell: CellResponse) => void;
  onShowQr: (cell: CellResponse) => void;
  onShowOrders: (cell: CellResponse) => void;
  busy: boolean;
  /** Neo hướng dẫn (F3-G13): ô đầu sơ đồ / ô đầu tiên đang có đơn. */
  tourFirst?: boolean;
  tourOrders?: boolean;
}) {
  const tour = (id: string) => (tourFirst ? id : undefined);
  const { t } = useTranslation();
  const isXl = isXlCell(cell);
  const isDrone = isDroneCell(cell);
  const doorOpen = isDoorOpen(cell);
  const hasOrder = orders.length > 0;
  const hasOpenReport = openReports.length > 0;
  const openReportActiveWhileAvailable = hasOpenReport && cell.status === "AVAILABLE";
  // Lý do lấy từ ô (admin/KTV báo hỏng) hoặc từ phiếu (khách báo qua đơn).
  const reportReason = cell.faultReason ? null : openReports.find((r) => r.description)?.description ?? null;

  let bgClass = "bg-card";
  let borderClass = "border-border";
  let textClass = "text-foreground";
  let statusBadge = (
    <span className="text-xs font-medium z-10">
      {STATUS_STYLE[cell.status] ? t(STATUS_STYLE[cell.status].labelKey) : cell.status}
    </span>
  );

  // Kiểu riêng của ô Drone / vali XL chỉ dùng khi ô trống hoặc hỏng; trạng thái khác
  // (đang dùng, đã đặt, tạm ngưng, vệ sinh) hiển thị như ô thường để không báo sai "sẵn sàng".
  if (isDrone && cell.status === "FAULT") {
    bgClass = "bg-rose-100/90 dark:bg-rose-950/60";
    borderClass = "border-rose-400 dark:border-rose-700 ring-2 ring-rose-400/30";
    textClass = "text-rose-950 dark:text-rose-100";
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-400 z-10">
        <AlertTriangle className="w-3.5 h-3.5" /> {t("admin.lockers.cell.faultDrone")}
      </span>
    );
  } else if (isDrone && cell.status === "AVAILABLE") {
    bgClass = "bg-indigo-50/90 dark:bg-indigo-950/60";
    borderClass = "border-indigo-300 dark:border-indigo-600 ring-2 ring-indigo-400/30 shadow-xs";
    textClass = "text-indigo-950 dark:text-indigo-100";
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300 z-10">
        <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" /> {t("admin.lockers.cell.readyForDrone")}
      </span>
    );
  } else if (isXl && cell.status === "FAULT") {
    bgClass = "bg-rose-50/95 dark:bg-rose-950/50";
    borderClass = "border-rose-400 dark:border-rose-700 ring-1 ring-rose-400/30 shadow-xs";
    textClass = "text-rose-950 dark:text-rose-100";
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 z-10">
        <AlertTriangle className="w-3.5 h-3.5" /> {t("admin.lockers.cell.faultXl")}
      </span>
    );
  } else if (isXl && cell.status === "AVAILABLE") {
    bgClass = "bg-cyan-50/90 dark:bg-cyan-950/60";
    borderClass = "border-cyan-300 dark:border-cyan-600 shadow-xs";
    textClass = "text-cyan-950 dark:text-cyan-100";
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-800 dark:text-cyan-300 z-10">
        <span className="w-2 h-2 rounded-full bg-cyan-500" /> {t("admin.lockers.cell.emptyXl")}
      </span>
    );
  } else {
    switch (cell.status) {
      case "AVAILABLE":
        bgClass = "bg-sky-50/90 dark:bg-sky-950/60";
        borderClass = "border-sky-300 dark:border-sky-700 hover:border-sky-400 shadow-xs";
        textClass = "text-sky-950 dark:text-sky-100";
        statusBadge = (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 z-10">
            <span className="w-2 h-2 rounded-full bg-sky-500" /> {t("admin.lockers.cell.emptyReady")}
          </span>
        );
        break;
      case "OCCUPIED":
      case "IN_USE":
        bgClass = "bg-slate-100/90 dark:bg-slate-800/80";
        borderClass = "border-slate-300 dark:border-slate-600 shadow-xs";
        textClass = "text-slate-800 dark:text-slate-200";
        statusBadge = (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 z-10">
            <span className="w-2 h-2 rounded-full bg-slate-500" /> {t("admin.lockers.cell.holdingItems")}
          </span>
        );
        break;
      case "RESERVED":
        bgClass = "bg-amber-50/90 dark:bg-amber-950/50";
        borderClass = "border-amber-300 dark:border-amber-700 shadow-xs";
        textClass = "text-amber-950 dark:text-amber-100";
        statusBadge = (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 z-10">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> {t("admin.lockers.cell.reserved")}
          </span>
        );
        break;
      case "FAULT":
        bgClass = "bg-rose-50/95 dark:bg-rose-950/50";
        borderClass = "border-rose-400 dark:border-rose-700 ring-1 ring-rose-400/30 shadow-xs";
        textClass = "text-rose-950 dark:text-rose-100";
        statusBadge = (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 z-10">
            <AlertTriangle className="w-3.5 h-3.5" /> {t("admin.lockers.cell.faulty")}
          </span>
        );
        break;
      case "PENDING_CHECK":
        bgClass = "bg-orange-50/95 dark:bg-orange-950/50";
        borderClass = "border-orange-400 dark:border-orange-700 ring-1 ring-orange-400/30 shadow-xs";
        textClass = "text-orange-950 dark:text-orange-100";
        statusBadge = (
          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 dark:text-orange-400 z-10"
            title={t("admin.lockers.cell.pendingCheckHint")}
          >
            <AlertTriangle className="w-3.5 h-3.5" /> {t("admin.lockers.cell.pendingCheck")}
          </span>
        );
        break;
      case "CLEANING":
      case "OUT_OF_SERVICE":
      default:
        bgClass = "bg-slate-200/70 dark:bg-slate-800/70";
        borderClass = "border-slate-300 dark:border-slate-600 shadow-xs";
        textClass = "text-slate-800 dark:text-slate-200";
        statusBadge = (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 z-10">
            <Ban className="w-3.5 h-3.5" /> {t("admin.lockers.boxStatus.suspended")}
          </span>
        );
        break;
    }
  }

  // Viền cảnh báo khi cửa mở; ô có phiếu sự cố mà vẫn đang dùng thì viền đỏ, còn ô đã gỡ giữ ô (AVAILABLE)
  // thì chỉ hiện viền vàng nhạt để không gây hiểu nhầm ô đang hỏng so với app khách.
  const doorRingClass = doorOpen
    ? "ring-2 ring-amber-400 border-amber-400 dark:border-amber-500 shadow-md shadow-amber-400/20"
    : openReportActiveWhileAvailable
      ? "ring-1 ring-amber-400/60 border-amber-400/80 dark:border-amber-600"
      : hasOpenReport && cell.status !== "FAULT" && cell.status !== "PENDING_CHECK"
        ? "ring-2 ring-rose-400/60 border-rose-400 dark:border-rose-600"
        : "";

  return (
    <div
      className={`relative h-full rounded-xl border p-3 flex flex-col gap-1.5 overflow-hidden shadow-xs hover:shadow-md transition-all ${bgClass} ${borderClass} ${doorRingClass} ${textClass}`}
      title={cell.faultReason ?? undefined}
      data-tour={tour("adm-locker-cell-first")}
    >
      <div className="flex items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-1.5 min-w-0">
          {isDrone && <DroneIcon className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />}
          {isXl && <Luggage className="w-4 h-4 shrink-0 text-cyan-600 dark:text-cyan-400" />}
          {!isDrone && !isXl && <BoxIcon className="w-4 h-4 shrink-0 text-sky-700 dark:text-sky-300" />}
          <span className="font-bold text-sm tracking-tight truncate">{t("admin.lockers.boxLabel", { number: cell.boxNumber })}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0 hover:bg-black/10 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 rounded"
            title={t("admin.lockers.cell.qrTooltip")}
            data-tour={tour("adm-locker-cell-qr")}
            onClick={(e) => {
              e.stopPropagation();
              onShowQr(cell);
            }}
          >
            <QrCode className="w-3.5 h-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 w-6 p-0 hover:bg-black/10 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 rounded"
                disabled={busy}
                title={t("admin.lockers.cell.moreActions")}
                data-tour={tour("adm-locker-cell-menu")}
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 text-xs">
              <DropdownMenuItem onClick={() => onShowQr(cell)} className="cursor-pointer font-medium" data-tour={tour("adm-locker-cell-menu-qr")}>
                <QrCode className="w-3.5 h-3.5 mr-2 text-primary" /> {t("admin.lockers.cell.qrAndLabel")}
              </DropdownMenuItem>
              {isDrone && (
                <DropdownMenuItem onClick={() => onShowQr(cell)} className="cursor-pointer font-medium text-sky-600 dark:text-sky-400" data-tour={tour("adm-locker-cell-menu-aruco")}>
                  <DroneIcon className="w-3.5 h-3.5 mr-2 text-sky-500" />
                  {cell.arucoMarkerId !== null && cell.arucoMarkerId !== undefined
                    ? t("admin.lockers.tools.layout.arucoCode", { id: cell.arucoMarkerId })
                    : t("admin.lockers.tools.layout.assignAruco")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onEdit(cell)} className="cursor-pointer font-medium" data-tour={tour("adm-locker-cell-menu-edit")}>
                <Sliders className="w-3.5 h-3.5 mr-2 text-indigo-600" /> {t("admin.lockers.cell.editFunction")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {cell.status === "AVAILABLE" && (
                <>
                  <DropdownMenuItem onClick={() => onAction(cell, "OUT_OF_SERVICE")} className="cursor-pointer" data-tour={tour("adm-locker-cell-menu-suspend")}>
                    <Ban className="w-3.5 h-3.5 mr-2 text-slate-500" /> {t("admin.lockers.cell.suspendUse")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onAction(cell, "CLEANING")} className="cursor-pointer" data-tour={tour("adm-locker-cell-menu-cleaning")}>
                    <Sparkles className="w-3.5 h-3.5 mr-2 text-amber-500" /> {t("admin.lockers.cell.sendToCleaning")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {(cell.status === "FAULT" || cell.status === "PENDING_CHECK" || cell.status === "OUT_OF_SERVICE" || cell.status === "CLEANING") && (
                <DropdownMenuItem onClick={() => onAction(cell, "FORCE_OPEN")} className="cursor-pointer" data-tour={tour("adm-locker-cell-menu-force-open")}>
                  <Unlock className="w-3.5 h-3.5 mr-2 text-slate-500" /> {t("admin.lockers.cell.forceOpen")}
                </DropdownMenuItem>
              )}
              {cell.status !== "FAULT" && (
                <DropdownMenuItem onClick={() => onAction(cell, "FAULT")} className="cursor-pointer text-rose-600 dark:text-rose-400" data-tour={tour("adm-locker-cell-menu-fault")}>
                  <Wrench className="w-3.5 h-3.5 mr-2" /> {t("admin.lockers.cell.reportFault")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onAction(cell, "DELETE_BOX")}
                disabled={cell.status === "OCCUPIED" || cell.status === "RESERVED" || busy}
                className="cursor-pointer text-rose-600 dark:text-rose-400 focus:text-rose-600 font-medium"
                title={cell.status === "OCCUPIED" || cell.status === "RESERVED" ? t("admin.lockers.cell.cannotDelete") : undefined}
                data-tour={tour("adm-locker-cell-menu-delete")}
              >
                <Trash2 className="w-3.5 h-3.5 mr-2" /> {t("admin.lockers.cell.deleteBox")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {(isDrone || isXl || doorOpen) && (
        <div className="flex flex-wrap items-center gap-1 z-10">
          {isDrone && (
            cell.arucoMarkerId !== null && cell.arucoMarkerId !== undefined ? (
              <Badge className="bg-sky-700 text-white border-0 text-[10px] font-bold px-1.5 py-0 h-4 font-mono">
                ArUco #{cell.arucoMarkerId}
              </Badge>
            ) : (
              <Badge variant="outline" className="text-amber-600 border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-[10px] font-semibold px-1.5 py-0 h-4">
                {t("admin.lockers.tools.layout.arucoUnassigned")}
              </Badge>
            )
          )}
          {isXl && (
            <Badge className="bg-cyan-600 text-white border-0 text-[10px] font-bold px-1.5 py-0 h-4">
              {t("admin.lockers.cell.xlBadge")}
            </Badge>
          )}
          {doorOpen && (
            <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-400 font-bold text-[10px] px-1.5 py-0 h-4 flex items-center gap-1">
              <DoorOpen className="w-3 h-3 text-amber-600 dark:text-amber-400" /> {t("admin.lockers.cell.doorOpen")}
            </Badge>
          )}
        </div>
      )}
      {statusBadge}
      {hasOpenReport && (
        <Link
          to={`/admin/kiosk-maintenance?reportId=${openReports[0].id}`}
          className={
            openReportActiveWhileAvailable
              ? "z-10 mt-0.5 inline-flex items-center gap-1 self-start rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              : "z-10 mt-0.5 inline-flex items-center gap-1 self-start rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
          }
          title={openReports.map((r) => `RPT-${r.id}: ${r.title}`).join("\n")}
        >
          <AlertTriangle className="w-3 h-3" />
          {t(
            openReportActiveWhileAvailable
              ? "admin.lockers.cell.openReportsReleased"
              : "admin.lockers.cell.openReports",
            { reports: openReports.map((r) => `RPT-${r.id}`).join(", ") },
          )}
        </Link>
      )}
      {(cell.faultReason || reportReason) && (
        <span className="text-[11px] leading-tight line-clamp-2 mt-1 z-10 text-red-600 dark:text-red-400">
          {cell.faultReason ?? t("admin.lockers.cell.reportReason", { reason: reportReason })}
        </span>
      )}

      {/* Hàng thao tác: đơn đang giữ ô (chỉ hiện khi có) và thao tác chính theo trạng thái */}
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2 z-10" data-tour={tour("adm-locker-cell-actions")}>
        {hasOrder && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[10px] font-semibold border-violet-300 text-violet-700 bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800"
            onClick={() => onShowOrders(cell)}
            data-tour={tourOrders ? "adm-locker-cell-orders" : undefined}
          >
            <PackageSearch className="w-3 h-3 mr-1" />
            {orders.length > 1
              ? t("admin.lockers.cell.holdingOrdersCount", { count: orders.length })
              : t("admin.lockers.cell.holdingOrder")}
          </Button>
        )}
        {cell.status === "FAULT" || cell.status === "PENDING_CHECK" ? (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[10px] font-semibold border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
            disabled={busy}
            onClick={() => onAction(cell, "CLEAR_FAULT")}
          >
            <CheckCircle2 className="w-3 h-3 mr-1" /> {t("admin.lockers.cell.restoreBox")}
          </Button>
        ) : cell.status === "OUT_OF_SERVICE" || cell.status === "CLEANING" ? (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[10px] font-semibold border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800"
            disabled={busy}
            onClick={() => onAction(cell, "RETURN")}
          >
            <RotateCcw className="w-3 h-3 mr-1" /> {t("admin.lockers.cell.restore")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[10px] font-semibold border-slate-300/80 dark:border-slate-600 bg-white/95 dark:bg-slate-800 hover:bg-white text-slate-800 dark:text-slate-100"
            disabled={busy}
            onClick={() => onAction(cell, "FORCE_OPEN")}
          >
            <Unlock className="w-3 h-3 mr-1" /> {t("admin.lockers.cell.forceOpen")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Ô nằm ở cột Kiosk (cột 1: hàng 2 trở xuống dưới màn hình 7 inch), hoặc cột 0 legacy */
function isKioskColumnCell(cell: CellResponse) {
  return (cell.colIndex == null || cell.colIndex <= 1) && (cell.rowIndex == null || cell.rowIndex <= 1);
}

/** Chỗ ô được gán trên lưới (cột ≤ 0 hoặc thiếu ⇒ cột 1, dưới màn hình Kiosk). */
function baseSlot(cell: CellResponse) {
  const col = cell.colIndex != null && cell.colIndex > 0 ? cell.colIndex : 1;
  const row = cell.rowIndex ?? 1;
  return { row, col };
}

/**
 * Chỗ vẽ từng ô. Ô được lưu trùng Màn hình Kiosk (1, 1) hoặc trùng ô khác được đẩy sang chỗ trống
 * kế tiếp để không vẽ đè lên nhau; dữ liệu giữ nguyên, cảnh báo và "Tự sắp xếp" sửa hẳn.
 */
function placeCells(cells: CellResponse[], cols: number) {
  const taken = new Set(["1:1"]);
  const placed = new Map<number, { row: number; col: number }>();
  const displaced: CellResponse[] = [];
  for (const cell of [...cells].sort((a, b) => a.boxNumber - b.boxNumber)) {
    const slot = baseSlot(cell);
    const key = `${slot.row}:${slot.col}`;
    if (taken.has(key)) {
      displaced.push(cell);
    } else {
      taken.add(key);
      placed.set(cell.id, slot);
    }
  }
  for (const cell of displaced) {
    let row = 1;
    let col = 1;
    while (taken.has(`${row}:${col}`)) {
      col += 1;
      if (col > cols) {
        col = 1;
        row += 1;
      }
    }
    taken.add(`${row}:${col}`);
    placed.set(cell.id, { row, col });
  }
  return placed;
}

function occupiedSlots(cells: CellResponse[]) {
  return new Set(cells.map((c) => {
    const { row, col } = baseSlot(c);
    return `${row}:${col}`;
  }));
}

/**
 * Số hàng ô chiếm khi vẽ. Ô vali XL được vẽ cao hơn (2 hàng; ở cột 1 từ hàng 2 thì kéo hết
 * chiều cao dưới màn hình 7 inch) nhưng CHỈ khi các chỗ bên dưới còn trống. Tủ thật có ô XL
 * cùng cỡ cửa với ô thường (lưới đều, ô bên dưới đã có chủ) thì vẽ đúng một ô — trước đây
 * luôn kéo 2 hàng nên đè lên ô bên dưới dù dữ liệu hàng/cột đúng.
 */
function rowSpanOf(cell: CellResponse, occupied: Set<string>, maxRows: number, slot = baseSlot(cell)) {
  if (!isXlCell(cell)) return 1;
  const { row, col } = slot;
  const wanted = col === 1 && row === 2 ? Math.max(1, maxRows - 1) : 2;
  let span = 1;
  while (span < wanted && !occupied.has(`${row + span}:${col}`)) span += 1;
  return span;
}

function getBoxGridStyle({ row, col }: { row: number; col: number }, rowSpan: number) {
  return {
    gridColumn: `${col}`,
    gridRow: rowSpan > 1 ? `${row} / span ${rowSpan}` : `${row}`,
  };
}

interface OverlapGroup {
  boxNumbers: number[];
  kiosk: boolean;
}

/** Các nhóm ô bị vẽ chồng lên nhau: cùng ô lưới hoặc trùng Màn hình Kiosk (1, 1). */
function findOverlappingBoxes(cells: CellResponse[], maxRows: number): OverlapGroup[] {
  const slots = new Map<string, number[]>();
  const put = (key: string, boxNumber: number) => {
    const list = slots.get(key);
    if (list) list.push(boxNumber);
    else slots.set(key, [boxNumber]);
  };
  // Cùng cách tính chiều cao với lúc vẽ: chỉ còn báo chồng khi hai ô thật sự gán trùng chỗ.
  const occupied = occupiedSlots(cells);
  for (const cell of cells) {
    const { row, col } = baseSlot(cell);
    if (row === 1 && col === 1) {
      put("kiosk_screen", cell.boxNumber);
    }
    const span = rowSpanOf(cell, occupied, maxRows);
    for (let r = row; r < row + span; r += 1) {
      put(`${r}:${col}`, cell.boxNumber);
    }
  }
  const groups = new Map<string, OverlapGroup>();
  for (const [key, list] of slots) {
    const boxNumbers = [...new Set(list)].sort((a, b) => a - b);
    if (key === "kiosk_screen") {
      groups.set("kiosk_screen", { boxNumbers, kiosk: true });
    } else if (boxNumbers.length >= 2) {
      groups.set(boxNumbers.join(","), { boxNumbers, kiosk: false });
    }
  }
  return [...groups.values()];
}

export default function LockerLayoutPage() {
  const { lockerId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const id = Number(lockerId);
  const { data, isLoading, isFetching, refetch } = useGetLockerLayoutQuery(id, {
    skip: !Number.isFinite(id),
    pollingInterval: 15000,
  });
  const [reportFault, { isLoading: faulting }] = useReportBoxFaultMutation();
  const [clearFault, { isLoading: clearing }] = useClearBoxFaultMutation();
  const [outOfService, { isLoading: oosing }] = useSetBoxOutOfServiceMutation();
  const [updateBox] = useUpdateBoxMutation();
  const [cleaning, { isLoading: cleaningBusy }] = useSetBoxCleaningMutation();
  const [returnToService, { isLoading: returning }] = useReturnBoxToServiceMutation();
  const [forceOpen, { isLoading: forceOpening }] = useForceOpenBoxMutation();
  const [addBox, { isLoading: isAddingBox }] = useAddBoxMutation();
  const [addBoxesBatch, { isLoading: isAddingBoxesBatch }] = useAddBoxesBatchMutation();
  const [deleteBox, { isLoading: isDeletingBox }] = useDeleteBoxMutation();
  const [deleteBoxesBatch, { isLoading: isDeletingBatch }] = useDeleteBoxesBatchMutation();
  const [showDeleteAllBoxesModal, setShowDeleteAllBoxesModal] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [pendingBox, setPendingBox] = useState<number | null>(null);

  const handleDeleteAllBoxes = async (reason: string) => {
    if (!id || !cells.length) return;
    setIsDeletingAll(true);
    try {
      const boxIds = cells.map((c) => c.id);
      const res = await deleteBoxesBatch({ lockerId: id, data: { boxIds, reason } }).unwrap();
      const count = res?.data?.deletedCount ?? cells.length;
      toast.success(t("admin.lockers.layout.deleteAllSuccess", { count }));
      setShowDeleteAllBoxesModal(false);
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || t("admin.lockers.layout.deleteAllFailed"));
    } finally {
      setIsDeletingAll(false);
    }
  };

  const { subscribe } = useWebSocket({ autoConnect: true });

  useEffect(() => {
    if (!subscribe) return;
    const subNotif = subscribe<any>("/topic/notifications", (msg) => {
      if (
        (msg?.type === "LOCKER_LAYOUT_UPDATED" ||
          msg?.type === "LOCKER_BOX_FAULT" ||
          msg?.type === "DOOR_STATUS_CHANGED" ||
          msg?.type === "DOOR_OPENED" ||
          msg?.type === "DOOR_CLOSED" ||
          msg?.type === "BOX_STATUS_CHANGED" ||
          msg?.type === "HARDWARE_EVENT") &&
        (!msg?.lockerId || Number(msg?.lockerId) === id)
      ) {
        refetch();
        toast.info(msg?.message || t("admin.lockers.layout.toast.layoutUpdated"));
      }
    });

    const subLockers = subscribe<any>("/topic/lockers", (msg) => {
      if (!msg?.lockerId || Number(msg?.lockerId) === id) {
        refetch();
      }
    });

    const subSpecific = subscribe<any>(`/topic/lockers/${id}`, () => {
      refetch();
    });

    return () => {
      subNotif?.unsubscribe();
      subLockers?.unsubscribe();
      subSpecific?.unsubscribe();
    };
  }, [subscribe, id, refetch, t]);

  // KTV phụ trách tủ: phiếu mới của tủ chỉ gửi cho người này; chưa gán ⇒ báo mọi KTV tủ
  const { data: staffLockerData, refetch: refetchStaffLocker } = useGetStaffLockerQuery(id, { skip: !Number.isFinite(id) });
  const staffLocker = staffLockerData?.data;
  // Xem vị trí tủ trên bản đồ ngay trong web (F3-G16).
  const { openMap, dialog: mapDialog } = useMapPointDialog();
  const [assignLockerTechnician, { isLoading: savingTechnician }] = useAssignLockerTechnicianMutation();
  const { data: usersData } = useGetAllUsersQuery(TECHNICIAN_USERS_QUERY);
  const lockerTechnicians = useMemo(
    () =>
      extractList<any>(usersData?.data)
        .filter((u) => {
          const roles: string[] = u.roles ?? [];
          return roles.includes("LOCKER_TECHNICIAN") || roles.includes("ROLE_LOCKER_TECHNICIAN");
        })
        .map((u) => ({
          id: u.id as number,
          name: (u.fullName || u.name || t("admin.lockers.table.technicianId", { id: u.id })) as string,
          phone: (u.phoneNumber || "") as string,
          active: u.enabled !== false,
        })),
    [usersData, t],
  );
  const assignedTechId = staffLocker?.assignedTechnicianId ?? null;
  const assignedTechName =
    staffLocker?.assignedTechnicianName ??
    lockerTechnicians.find((tech) => tech.id === assignedTechId)?.name ??
    (assignedTechId != null ? t("admin.lockers.table.technicianId", { id: assignedTechId }) : null);
  const currentTechValue = assignedTechId != null ? String(assignedTechId) : NO_TECHNICIAN;
  // null = chưa chỉnh ⇒ bám theo giá trị server
  const [techChoice, setTechChoice] = useState<string | null>(null);
  const selectedTechValue = techChoice ?? currentTechValue;

  // Bỏ KTV phụ trách ⇒ tủ ngừng nhận đơn mới (F3-G16): hỏi lại trước khi lưu.
  const [confirmUnassign, setConfirmUnassign] = useState(false);

  const handleSaveTechnician = async (confirmed = false) => {
    const technicianId = selectedTechValue === NO_TECHNICIAN ? null : Number(selectedTechValue);
    if (technicianId == null && assignedTechId != null && !confirmed) {
      setConfirmUnassign(true);
      return;
    }
    try {
      const res = await assignLockerTechnician({ lockerId: id, technicianId }).unwrap();
      setTechChoice(null);
      if (technicianId == null) {
        toast.success(t("admin.lockers.layout.tech.unassignedToast"), {
          description: t("admin.lockers.layout.tech.unassignedToastDesc"),
        });
      } else {
        const name =
          res.data?.assignedTechnicianName ??
          lockerTechnicians.find((tech) => tech.id === technicianId)?.name ??
          t("admin.lockers.table.technicianId", { id: technicianId });
        toast.success(t("admin.lockers.layout.tech.assignedToast", { name }), {
          description: t("admin.lockers.layout.tech.assignedToastDesc"),
        });
      }
    } catch (err: any) {
      toast.error(t("admin.lockers.layout.tech.saveFailed"), {
        description: err?.data?.message || err?.message || t("common.pleaseRetry"),
      });
    }
  };

  // Phiếu báo hỏng của admin không có người nhận ⇒ server định tuyến theo KTV phụ trách tủ
  const faultRoutingText = !staffLocker
    ? t("admin.lockers.layout.routing.byTechnician")
    : assignedTechId != null
      ? t("admin.lockers.layout.routing.toTechnician", { name: assignedTechName })
      : t("admin.lockers.layout.routing.allTechnicians");

  // Phiếu đang chặn cả tủ (chỉ cần khi tủ đang bảo trì)
  const lockerStatus = data?.data?.status ?? staffLocker?.status ?? "";
  const [setLockerMaintenance, { isLoading: togglingMaintenance }] = useSetLockerMaintenanceMutation();
  const [showMaintenanceDialog, setShowMaintenanceDialog] = useState(false);

  const handleReactivateLocker = async () => {
    try {
      await setLockerMaintenance({ id, data: { maintenance: false } }).unwrap();
      toast.success(t("admin.lockers.toast.reactivated"));
      refetch();
      refetchStaffLocker();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || t("admin.lockers.toast.activateFailed"));
    }
  };
  // Tải luôn (không chỉ khi tủ bảo trì): ô có phiếu khách báo qua đơn vẫn OCCUPIED,
  // chỉ phiếu mới cho biết ô đang hỏng như app khách thấy.
  const { data: reportsData, refetch: refetchReports } = useGetAllAdminReportsQuery(undefined, {
    skip: !Number.isFinite(id),
    pollingInterval: 30000,
  });

  useEffect(() => {
    if (!subscribe || !Number.isFinite(id)) return;
    const subMaint = subscribe<any>("/topic/staff/maintenance", (msg) => {
      if (
        (msg?.entity === "REPORT" || msg?.entity === "LOCKER") &&
        (!msg?.lockerId || Number(msg?.lockerId) === id)
      ) {
        refetch();
        refetchReports();
      }
    });
    return () => {
      subMaint?.unsubscribe();
    };
  }, [subscribe, id, refetch, refetchReports]);
  const blockingReports = useMemo(
    () =>
      (reportsData?.data ?? []).filter(
        (r) => r.lockerId === id && r.blocksLocker && r.status !== "RESOLVED" && r.status !== "REJECTED",
      ),
    [reportsData, id],
  );

  const openReportsByBox = useMemo(() => {
    const byBox = new Map<number, LockerReportResponse[]>();
    for (const r of reportsData?.data ?? []) {
      if (
        r.lockerId !== id ||
        r.boxId == null ||
        r.status === "RESOLVED" ||
        r.status === "REJECTED" ||
        r.ticketType === "STORAGE_RETRIEVAL"
      ) {
        continue;
      }
      byBox.set(r.boxId, [...(byBox.get(r.boxId) ?? []), r]);
    }
    return byBox;
  }, [reportsData, id]);

  // Đơn còn mở của tủ (tủ gửi/nhận hoặc tủ đích drone) — gom theo ô đang giữ.
  const { data: openOrdersData } = useSearchAdminOrdersQuery(
    { lockerId: id, status: OPEN_ORDER_STATUSES, size: OPEN_ORDERS_PAGE_SIZE, sort: "createdAt,desc" },
    { skip: !Number.isFinite(id), pollingInterval: 15000 },
  );
  const ordersByBox = useMemo(() => {
    const byBox = new Map<number, AdminOrder[]>();
    for (const order of openOrdersData?.data?.content ?? []) {
      for (const boxId of new Set(orderBoxIds(order))) {
        byBox.set(boxId, [...(byBox.get(boxId) ?? []), order]);
      }
    }
    return byBox;
  }, [openOrdersData]);
  const [ordersCell, setOrdersCell] = useState<CellResponse | null>(null);
  // Neo hướng dẫn: nút "Đơn đang chứa" của ô đầu tiên có đơn.
  const firstOrderCellId = useMemo(
    () => (openOrdersData?.data?.content ?? []).flatMap(orderBoxIds)[0] ?? null,
    [openOrdersData],
  );
  const ordersCellOrders = ordersCell ? ordersByBox.get(ordersCell.id) ?? [] : [];

  // Danh sách ô sau một con số (thẻ số, chú giải sơ đồ); `?boxes=` khi vào từ danh sách tủ.
  const [searchParams] = useSearchParams();
  const [boxFilter, setBoxFilter] = useState<BoxFilter | null>(() => {
    const requested = searchParams.get("boxes");
    return isBoxFilter(requested) ? requested : null;
  });
  const boxFilterLabel: Record<BoxFilter, string> = {
    ALL: t("admin.lockers.layout.kpi.totalBoxes"),
    AVAILABLE: t("admin.lockers.layout.kpi.emptyBoxes"),
    IN_USE: t("admin.lockers.layout.kpi.inUse"),
    FAULT: t("admin.lockers.layout.kpi.faultyBoxes"),
    PENDING_CHECK: t("admin.lockers.boxStatus.pendingCheck"),
    SUSPENDED: t("admin.lockers.boxStatus.suspended"),
    DRONE: "Drone",
    XL: "XL",
    DOOR_OPEN: t("admin.lockers.cell.doorOpen"),
  };

  // Modal State for Adding Box(es)
  const [showAddModal, setShowAddModal] = useState(false);
  const [addMode, setAddMode] = useState<"single" | "batch">("single");
  const [newBoxNumber, setNewBoxNumber] = useState<number | "">("");
  const [newCellType, setNewCellType] = useState<string>("STANDARD");
  const [newSize, setNewSize] = useState<string>("M");
  const [newRowIndex, setNewRowIndex] = useState<number>(2);
  const [newColIndex, setNewColIndex] = useState<number>(1);
  // Batch box creation state
  const [batchMethod, setBatchMethod] = useState<"list" | "range">("list");
  const [batchNumbersText, setBatchNumbersText] = useState<string>("");
  const [batchStartNumber, setBatchStartNumber] = useState<number>(1);
  const [batchCount, setBatchCount] = useState<number>(6);
  const [batchStartRow, setBatchStartRow] = useState<number>(2);
  const [batchStartCol, setBatchStartCol] = useState<number>(1);
  const [batchColsPerRow, setBatchColsPerRow] = useState<number>(4);

  // Modal State for Editing Box Functionality
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingCell, setEditingCell] = useState<CellResponse | null>(null);

  // Modal State for Box QR Code & Printing
  const [showQrModal, setShowQrModal] = useState(false);
  const [selectedQrCell, setSelectedQrCell] = useState<CellResponse | null>(null);
  // Tờ QR mở ô để thử tủ (quét là ô bật ra, không cần đơn)
  const [showOpenQrSheet, setShowOpenQrSheet] = useState(false);

  // Modal State for 7-inch Touch Screen
  const [showScreenModal, setShowScreenModal] = useState(false);

  // Modal State for Locker GPS Location Picker (Grab / Green SM style)
  const [showLocationModal, setShowLocationModal] = useState(false);

  // Lấy trạng thái kết nối phần cứng thực tế của bộ điều khiển Kiosk (Gateway/Raspberry Pi)
  const { data: gatewaysData } = useGetGatewaysQuery(undefined, { pollingInterval: 5000 });
  const currentGateway = useMemo(
    () => gatewaysData?.data?.find((g) => g.lockerId === id) ?? null,
    [gatewaysData, id]
  );
  // Màn hình cảm ứng 7 inch gắn trực tiếp vào Raspberry Pi qua Micro-HDMI và USB Touch.
  // Khi Pi chưa cắm nguồn (Gateway mất kết nối / offline), màn hình cũng sẽ ngoại tuyến.
  const isKioskScreenOnline = Boolean(currentGateway?.online);

  const handleOpenEdit = (c: CellResponse) => {
    setEditingCell(c);
    setShowEditModal(true);
  };

  const handleOpenQr = (c: CellResponse) => {
    setSelectedQrCell(c);
    setShowQrModal(true);
  };

  const layout = data?.data;

  // Render all active cells dynamically configured by Admin
  const cells = useMemo(() => {
    if (!layout?.cells) return [];
    return layout.cells;
  }, [layout]);

  const maxRows = useMemo(() => {
    if (!cells.length) return 3;
    return Math.max(
      3,
      ...cells.map((c) => (c.rowIndex ?? 1) + (isXlCell(c) ? 1 : 0)),
    );
  }, [cells]);

  const overlapGroups = useMemo(() => findOverlappingBoxes(cells, maxRows), [cells, maxRows]);
  const placement = useMemo(() => placeCells(cells, Math.max(3, Math.max(0, ...cells.map((c) => c.colIndex ?? 0)))), [cells]);
  const occupied = useMemo(() => new Set([...placement.values()].map(({ row, col }) => `${row}:${col}`)), [placement]);
  const gridRows = useMemo(
    () => Math.max(maxRows, 0, ...[...placement.values()].map(({ row }) => row)),
    [maxRows, placement],
  );

  const maxCols = useMemo(() => {
    if (!cells.length) return 3;
    return Math.max(
      3,
      ...cells.map((c) => (c.colIndex != null && c.colIndex > 0 ? c.colIndex : 1)),
    );
  }, [cells]);

  // Vị trí gợi ý khi thêm ô: tìm ô trống đầu tiên (row-major), bỏ qua (1, 1) vì là Màn hình Kiosk
  const nextSlot = useMemo(() => {
    const boxNumber = cells.length ? Math.max(...cells.map((c) => c.boxNumber)) + 1 : 1;
    const colsCount = Math.max(3, maxCols);
    const rowsCount = Math.max(3, maxRows);

    const occupied = new Set<string>();
    occupied.add("1:1"); // Màn hình Kiosk cố định ở (1, 1)

    cells.forEach((c) => {
      const col = c.colIndex != null && c.colIndex > 0 ? c.colIndex : 1;
      const row = c.rowIndex ?? 1;
      occupied.add(`${row}:${col}`);
      if (isXlCell(c)) {
        occupied.add(`${row + 1}:${col}`);
      }
    });

    // Tìm ô trống đầu tiên theo thứ tự đọc (row-major) để không bị khoảng trống
    for (let r = 1; r <= rowsCount + 2; r++) {
      const startC = r === 1 ? 2 : 1;
      for (let c = startC; c <= colsCount; c++) {
        if (!occupied.has(`${r}:${c}`)) {
          return { row: r, col: c, colsPerRow: colsCount, boxNumber };
        }
      }
    }

    return { row: rowsCount + 1, col: 1, colsPerRow: colsCount, boxNumber };
  }, [cells, maxCols, maxRows]);

  const openAddModal = () => {
    setNewRowIndex(nextSlot.row);
    setNewColIndex(nextSlot.col);
    setNewBoxNumber(nextSlot.boxNumber);
    setBatchStartRow(nextSlot.row);
    setBatchStartCol(nextSlot.col);
    setBatchColsPerRow(nextSlot.colsPerRow);
    setBatchStartNumber(nextSlot.boxNumber);
    setShowAddModal(true);
  };

  // Tự sắp xếp: xếp lại các ô theo số ô, lần lượt từng hàng quanh Màn hình Kiosk (1, 1)
  const [arrangeOpen, setArrangeOpen] = useState(false);
  const [arrangeCols, setArrangeCols] = useState(3);
  const [arranging, setArranging] = useState(false);
  const arrangePlan = useMemo(() => {
    const perRow = Math.max(2, Math.min(10, Number(arrangeCols) || 3));
    const sorted = [...cells].sort((a, b) => a.boxNumber - b.boxNumber);
    const plan: { cell: CellResponse; rowIndex: number; colIndex: number }[] = [];

    // Màn hình Kiosk cố định ở (1, 1)
    // Hàng 1: các ô bắt đầu từ Cột 2 đến perRow
    // Hàng 2 trở đi: các ô xếp từ Cột 1 đến perRow
    let curRow = 1;
    let curCol = 2;

    for (const cell of sorted) {
      plan.push({ cell, rowIndex: curRow, colIndex: curCol });

      curCol++;
      if (curCol > perRow) {
        curRow++;
        curCol = 1;
      }
    }

    return plan.filter((t) => t.cell.rowIndex !== t.rowIndex || t.cell.colIndex !== t.colIndex);
  }, [cells, arrangeCols]);

  const openArrange = () => {
    setArrangeCols(Math.max(3, maxCols));
    setArrangeOpen(true);
  };

  const handleArrange = async () => {
    setArranging(true);
    let moved = 0;
    try {
      for (const step of arrangePlan) {
        await updateBox({ boxId: step.cell.id, rowIndex: step.rowIndex, colIndex: step.colIndex }).unwrap();
        moved += 1;
      }
      toast.success(t("admin.lockers.layout.arrange.done", { count: moved }));
      setArrangeOpen(false);
    } catch (err: any) {
      toast.error(t("admin.lockers.layout.arrange.stoppedAt", { index: moved + 1 }), {
        description: err?.data?.message || err?.message || t("admin.lockers.layout.arrange.updateFailed"),
      });
    } finally {
      setArranging(false);
      refetch();
    }
  };

  const parsedBatchNumbers = useMemo(() => {
    if (batchMethod === "range") {
      const start = Number(batchStartNumber) || 1;
      const count = Number(batchCount) || 0;
      if (count <= 0) return [];
      return Array.from({ length: Math.min(count, 50) }, (_, i) => start + i);
    }
    const parts = batchNumbersText.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    const result: number[] = [];
    for (const part of parts) {
      if (part.includes("-")) {
        const [a, b] = part.split("-").map(Number);
        if (!isNaN(a) && !isNaN(b) && a <= b && b - a < 50) {
          for (let i = a; i <= b; i++) result.push(i);
        }
      } else {
        const n = Number(part);
        if (!isNaN(n) && n > 0) result.push(n);
      }
    }
    return Array.from(new Set(result));
  }, [batchMethod, batchStartNumber, batchCount, batchNumbersText]);

  const handleAddBox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;

    const chosenSize = normalizeBoxSize(newSize);

    if (addMode === "single") {
      if (!newBoxNumber) {
        toast.error(t("admin.lockers.boxNumberRequired"));
        return;
      }
      const targetR = Number(newRowIndex);
      const targetC = Number(newColIndex);
      if (targetR === 1 && targetC === 1) {
        toast.error(t("admin.lockers.tools.layout.screenSlotTaken"));
        return;
      }
      try {
        await addBox({
          lockerId: id,
          boxNumber: Number(newBoxNumber),
          cellType: newCellType,
          size: chosenSize,
          rowIndex: targetR,
          colIndex: targetC,
          status: "AVAILABLE",
        }).unwrap();
        toast.success(t("admin.lockers.layout.add.addedOne", { number: newBoxNumber }));
        setShowAddModal(false);
        setNewBoxNumber("");
        refetch();
      } catch (err: any) {
        toast.error(err?.data?.message || err?.message || t("admin.lockers.layout.add.addFailed"));
      }
    } else {
      if (parsedBatchNumbers.length === 0) {
        toast.error(t("admin.lockers.layout.add.listRequired"));
        return;
      }
      const startRow = Number(batchStartRow);
      const startCol = Number(batchStartCol);
      const colsPerRow = Number(batchColsPerRow);
      if (!Number.isInteger(startRow) || startRow < 1) {
        toast.error(t("admin.lockers.layout.add.startRowMin"));
        return;
      }
      if (!Number.isInteger(startCol) || startCol < 1) {
        toast.error(t("admin.lockers.layout.add.startColMin"));
        return;
      }
      if (!Number.isInteger(colsPerRow) || colsPerRow < 1) {
        toast.error(t("admin.lockers.layout.add.colsPerRowMin"));
        return;
      }
      // Ô vali XL cao 2 hàng ⇒ xuống hàng thì lùi 2 để không đè lên nhau
      const rowStep = newCellType === "XL" || chosenSize === "XL" ? 2 : 1;

      let curRow = startRow;
      let curCol = startCol;
      const boxes = parsedBatchNumbers.map((num) => {
        // Hàng 1 Cột 1 là Màn hình Kiosk cố định => Tự động chuyển sang Cột 2
        if (curRow === 1 && curCol === 1) {
          curCol = 2;
        }
        const item = {
          boxNumber: num,
          cellType: newCellType,
          size: chosenSize,
          rowIndex: curRow,
          colIndex: curCol,
          status: "AVAILABLE",
        };
        curCol++;
        // Hết số cột của hàng ⇒ quay về cột bắt đầu ở hàng kế tiếp
        if (curCol >= startCol + colsPerRow) {
          curCol = startCol === 1 && curRow + rowStep === 1 ? 2 : startCol;
          curRow += rowStep;
        }
        return item;
      });

      try {
        await addBoxesBatch({ lockerId: id, data: { boxes } }).unwrap();
      } catch (batchErr: any) {
        // Endpoint batch tạo tất cả hoặc không tạo ô nào. Chỉ khi server chưa có endpoint (404)
        // mới tạo lần lượt; lỗi khác (trùng số ô, tủ không tồn tại...) báo luôn, không tạo dở dang.
        if (batchErr?.status !== 404) {
          toast.error(batchErr?.data?.message || batchErr?.message || t("admin.lockers.layout.add.batchFailed"));
          return;
        }
        let created = 0;
        try {
          for (const box of boxes) {
            await addBox({ lockerId: id, ...box }).unwrap();
            created += 1;
          }
        } catch (err: any) {
          toast.error(t("admin.lockers.layout.add.partialFailed", { created, total: boxes.length, number: boxes[created].boxNumber }), {
            description: err?.data?.message || err?.message || t("admin.lockers.layout.add.addFailed"),
          });
          refetch();
          return;
        }
      }

      toast.success(t("admin.lockers.layout.add.addedMany", { count: boxes.length }));
      setShowAddModal(false);
      setBatchNumbersText("");
      refetch();
    }
  };

  const [actionDialog, setActionDialog] = useState<BoxActionDialogState>({
    open: false,
    cell: null,
    type: "FORCE_OPEN",
    title: "",
    description: "",
    reason: "",
    confirmLabel: t("button.confirm"),
  });

  const handleOpenAction = (cell: CellResponse, type: BoxActionType) => {
    switch (type) {
      case "FORCE_OPEN":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.forceOpenTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.forceOpenDesc"),
          reason: "",
          confirmLabel: t("admin.lockers.layout.action.forceOpenConfirm"),
          variant: "default",
        });
        break;
      case "FAULT":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.faultTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.faultDesc", { routing: faultRoutingText }),
          reason: "Khóa kẹt / không phản hồi",
          requireReason: true,
          confirmLabel: t("admin.lockers.layout.action.faultConfirm"),
          variant: "destructive",
        });
        break;
      case "OUT_OF_SERVICE":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.outOfServiceTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.outOfServiceDesc"),
          reason: "",
          confirmLabel: t("admin.lockers.layout.action.outOfServiceConfirm"),
          variant: "default",
        });
        break;
      case "CLEANING":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.cleaningTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.cleaningDesc"),
          reason: "",
          confirmLabel: t("button.confirm"),
          variant: "default",
        });
        break;
      case "RETURN":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.returnTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.returnDesc"),
          reason: "",
          confirmLabel: t("admin.lockers.layout.action.returnConfirm"),
          variant: "default",
        });
        break;
      case "CLEAR_FAULT":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.clearFaultTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.clearFaultDesc"),
          reason: "",
          confirmLabel: t("admin.lockers.layout.action.clearFaultConfirm"),
          variant: "default",
        });
        break;
      case "DELETE_BOX":
        setActionDialog({
          open: true,
          cell,
          type,
          title: t("admin.lockers.layout.action.deleteTitle", { number: cell.boxNumber }),
          description: t("admin.lockers.layout.action.deleteDesc", { number: cell.boxNumber, locker: layout?.name || "" }),
          reason: "",
          requireReason: true,
          confirmLabel: t("admin.lockers.layout.action.deleteConfirm"),
          variant: "destructive",
        });
        break;
    }
  };

  const handleExecuteAction = async () => {
    const { cell, type, reason } = actionDialog;
    if (!cell) return;
    setPendingBox(cell.id);
    setActionDialog((prev) => ({ ...prev, open: false }));

    try {
      if (type === "FORCE_OPEN") {
        const res = await forceOpen(cell.id).unwrap();
        const message = typeof res.data?.message === "string" ? res.data.message : undefined;
        if (res.data?.accepted === true) {
          toast.success(t("admin.lockers.layout.action.unlocked", { number: cell.boxNumber }));
        } else if (res.data?.accepted === false) {
          // Bộ điều khiển không nhận lệnh / quá thời gian chờ ⇒ ô chưa mở
          toast.error(t("admin.lockers.layout.action.openFailed", { number: cell.boxNumber }), {
            description: message || t("admin.lockers.layout.action.openNotConfirmed"),
          });
        } else {
          toast.info(t("admin.lockers.layout.action.openSent", { number: cell.boxNumber }));
        }
      } else if (type === "FAULT") {
        await reportFault({ boxId: cell.id, reason: reason.trim() || "Khóa kẹt / không phản hồi" }).unwrap();
        toast.success(t("admin.lockers.layout.action.faultReported", { number: cell.boxNumber }), { description: faultRoutingText });
      } else if (type === "OUT_OF_SERVICE") {
        await outOfService({ boxId: cell.id, reason: reason.trim() || undefined }).unwrap();
        toast.success(t("admin.lockers.layout.action.suspended", { number: cell.boxNumber }));
      } else if (type === "CLEANING") {
        await cleaning(cell.id).unwrap();
        toast.success(t("admin.lockers.layout.action.cleaning", { number: cell.boxNumber }));
      } else if (type === "RETURN") {
        await returnToService(cell.id).unwrap();
        toast.success(t("admin.lockers.layout.action.returned", { number: cell.boxNumber }));
      } else if (type === "CLEAR_FAULT") {
        // Server đóng phiếu mở của ô (nếu có) và trả ô về trạng thái trước khi hỏng
        const res = await clearFault(cell.id).unwrap();
        const nextStatus = res.data?.status;
        toast.success(t("admin.lockers.layout.action.restored", { number: cell.boxNumber }), {
          description: nextStatus
            ? t("admin.lockers.layout.action.restoredDescWithStatus", {
                status: STATUS_STYLE[nextStatus] ? t(STATUS_STYLE[nextStatus].labelKey) : nextStatus,
              })
            : t("admin.lockers.layout.action.restoredDesc"),
        });
      } else if (type === "DELETE_BOX") {
        await deleteBox({ boxId: cell.id, reason: reason.trim() }).unwrap();
        toast.success(t("admin.lockers.layout.action.deleted", { number: cell.boxNumber }));
      }
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || t("admin.lockers.layout.action.failed"));
    } finally {
      setPendingBox(null);
      refetch();
    }
  };

  if (isLoading) {
    return <div className="p-8 text-center text-muted-foreground">{t("admin.lockers.layout.loading")}</div>;
  }
  if (!layout) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-muted-foreground">{t("admin.lockers.layout.notFound", { id: lockerId })}</p>
        <Button variant="outline" onClick={() => navigate("/admin/lockers")}>
          <ArrowLeft className="w-4 h-4 mr-2" /> {t("button.back")}
        </Button>
      </div>
    );
  }

  const overlapLabel = overlapGroups
    .map((g) => `${g.boxNumbers.map((n) => `#${n}`).join(" & ")}${g.kiosk ? ` (${t("admin.lockers.layout.overlap.kioskColumn")})` : ""}`)
    .join("; ");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3" data-tour="adm-locker-title">
          <Button variant="ghost" size="icon" onClick={() => navigate("/admin/lockers")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-xl font-semibold">
              {layout.name} <span className="text-muted-foreground">({layout.code})</span>
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant="outline" className={LOCKER_STATUS_STYLE[lockerStatus]?.cls}>
                {LOCKER_STATUS_STYLE[lockerStatus] ? t(LOCKER_STATUS_STYLE[lockerStatus].labelKey) : (lockerStatus || "—")}
              </Badge>
              {layout.landingPad && (
                <Badge className="bg-violet-100 text-violet-800 border-violet-300">
                  <DroneIcon className="w-3 h-3 mr-1" />
                  {t("admin.lockers.layout.landingPad")} {layout.landingMarkerId ? `· ${layout.landingMarkerId}` : ""}
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching} data-tour="adm-locker-refresh">
            <RefreshCw className={`w-4 h-4 mr-2 ${isFetching ? "animate-spin" : ""}`} /> {t("button.refresh")}
          </Button>
          <Button onClick={openAddModal} className="bg-primary text-primary-foreground shadow-xs" data-tour="adm-locker-add-box">
            <Plus className="w-4 h-4 mr-1.5" /> {t("admin.lockers.layout.addBox")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" title={t("admin.lockers.cell.moreActions")} data-tour="adm-locker-more">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem className="cursor-pointer" onClick={() => setShowLocationModal(true)} data-tour="adm-locker-more-location">
                <MapPin className="w-4 h-4 mr-2 text-sky-600 dark:text-sky-400" />
                {staffLocker?.latitude != null && staffLocker?.longitude != null
                  ? t("admin.lockers.tools.layout.locationMenu")
                  : t("admin.lockers.tools.layout.pinLocation")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                disabled={cells.length === 0}
                onClick={() => {
                  setSelectedQrCell(cells[0] || null);
                  setShowQrModal(true);
                }}
                data-tour="adm-locker-more-qr"
              >
                <QrCode className="w-4 h-4 mr-2 text-primary" /> {t("admin.lockers.layout.qrAndPrint")}
              </DropdownMenuItem>
              <DropdownMenuItem className="cursor-pointer" disabled={cells.length === 0} onClick={() => setShowOpenQrSheet(true)} data-tour="adm-locker-more-open-qr">
                <Unlock className="w-4 h-4 mr-2 text-amber-600" /> {t("admin.lockers.tools.openQr.button")}
              </DropdownMenuItem>
              <DropdownMenuItem className="cursor-pointer" disabled={cells.length === 0} onClick={openArrange} data-tour="adm-locker-more-arrange">
                <LayoutGrid className="w-4 h-4 mr-2 text-primary" /> {t("admin.lockers.layout.autoArrange")}
              </DropdownMenuItem>
              {lockerStatus === "ACTIVE" && (
                <DropdownMenuItem
                  data-tour="adm-locker-more-maintenance"
                  className="cursor-pointer text-amber-600 focus:text-amber-600"
                  onClick={() => setShowMaintenanceDialog(true)}
                >
                  <Wrench className="w-4 h-4 mr-2" /> {t("dropdown.maintenance")}
                </DropdownMenuItem>
              )}
              {(lockerStatus === "MAINTENANCE" || lockerStatus === "INACTIVE") && (
                <DropdownMenuItem
                  data-tour="adm-locker-more-activate"
                  className="cursor-pointer text-emerald-600 focus:text-emerald-600"
                  disabled={togglingMaintenance}
                  onClick={() => void handleReactivateLocker()}
                >
                  <Power className="w-4 h-4 mr-2" /> {t("dropdown.activate")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="cursor-pointer text-destructive focus:text-destructive"
                disabled={cells.length === 0 || isDeletingAll || isDeletingBatch || isDeletingBox}
                onClick={() => setShowDeleteAllBoxesModal(true)}
                data-tour="adm-locker-more-delete-all"
              >
                <Trash2 className="w-4 h-4 mr-2" /> {t("admin.lockers.layout.deleteAllBoxes")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {SUSPENDED_LOCKER_STATUSES.includes(lockerStatus) && (
        <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 flex items-start gap-3" data-tour="adm-locker-suspended">
          <Ban className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-sm text-amber-900 dark:text-amber-200">
              {t("admin.lockers.layout.suspended.title", {
                status: LOCKER_STATUS_STYLE[lockerStatus] ? t(LOCKER_STATUS_STYLE[lockerStatus].labelKey) : lockerStatus,
              })}
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              {t("admin.lockers.layout.suspended.desc")}
            </p>
            {blockingReports.length > 0 && (
              <p className="text-amber-800 dark:text-amber-300">
                {t("admin.lockers.layout.suspended.blockedBy", { reports: blockingReports.map((r) => `RPT-${r.id}`).join(", ") })}
              </p>
            )}
          </div>
        </div>
      )}

      {INSTALLATION_LOCKER_STATUSES.includes(lockerStatus) && (
        <div className="p-4 rounded-xl border border-sky-300 bg-sky-50 dark:bg-sky-950/40 dark:border-sky-800 flex items-start gap-3" data-tour="adm-locker-installing">
          <Hammer className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-sm text-sky-900 dark:text-sky-200">
              {t("admin.lockers.layout.installing.title", { status: t(LOCKER_STATUS_STYLE[lockerStatus].labelKey) })}
            </p>
            <p className="text-sky-800 dark:text-sky-300">{t("admin.lockers.layout.installing.desc")}</p>
          </div>
        </div>
      )}

      {/* KPI Cards — bấm để xem đúng các ô được đếm */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4" data-tour="adm-locker-kpis">
        {(
          [
            ["ALL", ""],
            ["AVAILABLE", "text-emerald-600"],
            ["IN_USE", "text-amber-600"],
            ["FAULT", "text-destructive"],
          ] as [BoxFilter, string][]
        ).map(([key, tone]) => (
          <Card key={key} {...clickableCardProps(() => setBoxFilter(key), boxFilter === key)}>
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">{boxFilterLabel[key]}</p>
              <p className={`text-2xl font-bold ${tone}`}>{cells.filter(BOX_FILTERS[key]).length}</p>
              {key === "FAULT" && cells.some(BOX_FILTERS.PENDING_CHECK) && (
                <button
                  type="button"
                  className="text-xs font-semibold text-orange-600 dark:text-orange-400 mt-0.5 hover:underline"
                  onClick={(event) => {
                    event.stopPropagation();
                    setBoxFilter("PENDING_CHECK");
                  }}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  {t("admin.lockers.layout.kpi.pendingCheckBoxes")}: {cells.filter(BOX_FILTERS.PENDING_CHECK).length}
                </button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Cảnh báo cửa đang mở (đồng bộ Mobile) */}
      {cells.some((c) => isDoorOpen(c)) && (
        <div className="flex items-center justify-between p-3.5 rounded-xl bg-amber-500/10 border-2 border-amber-500/40 text-amber-900 dark:text-amber-200" data-tour="adm-locker-door-warning">
          <div className="flex items-center gap-2.5">
            <DoorOpen className="w-5 h-5 text-amber-600 animate-pulse shrink-0" />
            <div>
              <p className="text-xs font-bold">
                {t("admin.lockers.layout.doorWarning.title", {
                  count: cells.filter((c) => isDoorOpen(c)).length,
                  boxes: cells.filter((c) => isDoorOpen(c)).map((c) => `#${c.boxNumber}`).join(", "),
                })}
              </p>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                {t("admin.lockers.layout.doorWarning.desc")}
              </p>
            </div>
          </div>
          <Badge className="bg-amber-500 text-white font-bold text-xs px-2.5 py-0.5 animate-pulse border-0">
            {t("admin.lockers.layout.doorWarning.badge")}
          </Badge>
        </div>
      )}

      <Tabs defaultValue={INSTALLATION_LOCKER_STATUSES.includes(lockerStatus) ? "installation" : "grid"} className="space-y-4">
        <TabsList data-tour="adm-locker-tabs">
          <TabsTrigger value="grid" data-tour="adm-locker-tab-grid">{t("admin.lockers.layout.tabs.grid")}</TabsTrigger>
          <TabsTrigger value="operations" data-tour="adm-locker-tab-operations">{t("admin.lockers.layout.tabs.operations")}</TabsTrigger>
          <TabsTrigger value="devices" data-tour="adm-locker-tab-devices">{t("admin.lockers.layout.tabs.devices")}</TabsTrigger>
          <TabsTrigger value="logs" data-tour="adm-locker-tab-logs">{t("admin.lockers.layout.tabs.logs")}</TabsTrigger>
          <TabsTrigger value="maintenance" data-tour="adm-locker-tab-maintenance">{t("admin.lockers.layout.tabs.maintenance")}</TabsTrigger>
          <TabsTrigger value="installation" data-tour="adm-locker-tab-installation">{t("admin.lockers.layout.tabs.installation")}</TabsTrigger>
          <TabsTrigger value="audit" data-tour="adm-locker-tab-audit">{t("admin.lockers.layout.tabs.audit")}</TabsTrigger>
        </TabsList>

        <TabsContent value="grid" className="mt-0">
      <Card className="border border-border/80 shadow-xs overflow-hidden" data-tour="adm-locker-grid">
        <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <DroneIcon className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            {t("admin.lockers.layout.gridTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-5">
          {/* Cảnh báo ô lưu trùng hàng/cột: trên lưới các ô này vẽ đè lên nhau nên dễ bị bỏ sót */}
          {overlapGroups.length > 0 && (
            <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-tour="adm-locker-overlap">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-sm text-amber-900 dark:text-amber-200">
                    {t("admin.lockers.layout.overlap.title")}
                  </p>
                  <p className="text-amber-800 dark:text-amber-300">
                    {overlapGroups.some((g) => g.kiosk)
                      ? t("admin.lockers.layout.overlap.bodyKiosk", { groups: overlapLabel })
                      : t("admin.lockers.layout.overlap.body", { groups: overlapLabel })}
                  </p>
                </div>
              </div>
              {overlapGroups.some((g) => !g.kiosk) && (
                <Button size="sm" variant="outline" onClick={openArrange} className="shrink-0 h-8 text-xs">
                  <LayoutGrid className="w-3.5 h-3.5 mr-1.5" /> {t("admin.lockers.layout.autoArrange")}
                </Button>
              )}
            </div>
          )}
          <div className="overflow-x-auto">
          <div
            className="grid gap-3 p-4 bg-slate-100/90 dark:bg-slate-900/90 rounded-2xl border border-slate-300/90 dark:border-slate-700"
            style={{
              gridTemplateColumns: `repeat(${maxCols}, minmax(200px, 1fr))`,
              gridTemplateRows: `repeat(${gridRows}, minmax(130px, auto))`,
            }}
          >
            {/* Màn hình cảm ứng 7 inch (Waveshare 1024x600 HDMI/Touch) cố định ở hàng 1 cột 1 */}
            <div
              style={{ gridColumn: "1", gridRow: "1" }}
              className="flex flex-col h-full shadow-xs transition-all hover:shadow-md"
            >
              <div
                data-tour="adm-locker-screen"
                onClick={() => setShowScreenModal(true)}
                className={`relative h-full rounded-xl border-2 p-3.5 flex flex-col justify-between overflow-hidden shadow-xs hover:shadow-md cursor-pointer transition-all group ${
                  isKioskScreenOnline
                    ? "border-slate-700/80 hover:border-sky-500 bg-slate-950"
                    : "border-slate-800 hover:border-rose-500/60 bg-slate-950/90"
                }`}
                title={
                  isKioskScreenOnline
                    ? t("admin.lockers.layout.screen.tooltipOnline")
                    : t("admin.lockers.layout.screen.tooltipOffline")
                }
              >
                {/* Gloss reflection overlay */}
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/10 pointer-events-none" />

                {/* Screen Header */}
                <div className="flex items-center justify-between z-10">
                  <div className="flex items-center gap-1.5">
                    <Monitor
                      className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                        isKioskScreenOnline ? "text-sky-400" : "text-slate-400"
                      }`}
                    />
                    <span className="font-bold text-sm text-white tracking-tight">{t("admin.lockers.layout.screen.name")}</span>
                    <Badge className="bg-sky-950/80 border border-sky-500/50 text-sky-300 text-[10px] px-1.5 py-0 h-4 font-mono">
                      1024×600
                    </Badge>
                  </div>
                  {isKioskScreenOnline ? (
                    <div className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-sm shadow-emerald-500/50" />
                      <span className="text-[11px] font-semibold text-emerald-400">{t("common.online")}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-rose-500 shadow-sm shadow-rose-500/50" />
                      <span className="text-[11px] font-semibold text-rose-400">{t("common.disconnected")}</span>
                    </div>
                  )}
                </div>

                {/* Screen Mockup Body */}
                {isKioskScreenOnline ? (
                  <div className="z-10 bg-slate-900/90 rounded-lg p-2 border border-slate-800 text-center space-y-0.5 my-1">
                    <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-100">
                      <Sparkles className="w-3.5 h-3.5 text-sky-400" /> Lock.R Kiosk Touch UI
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono">Waveshare HDMI LCD (C) · :3002</p>
                  </div>
                ) : (
                  <div className="z-10 bg-slate-900/60 rounded-lg p-2 border border-rose-950/50 text-center space-y-0.5 my-1">
                    <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> {t("admin.lockers.layout.screen.noPower")}
                    </div>
                    <p className="text-[10px] text-rose-400/80 font-mono">{t("admin.lockers.layout.screen.waitingPower")}</p>
                  </div>
                )}

                {/* Screen Footer Action */}
                <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 z-10 text-[11px]">
                  <span className={isKioskScreenOnline ? "text-slate-400" : "text-slate-500"}>
                    {isKioskScreenOnline ? t("admin.lockers.layout.screen.touch5") : t("admin.lockers.layout.screen.notPowered")}
                  </span>
                  <span
                    className={`font-medium inline-flex items-center gap-0.5 ${
                      isKioskScreenOnline
                        ? "text-sky-400 group-hover:text-sky-300"
                        : "text-rose-400 group-hover:text-rose-300"
                    }`}
                  >
                    {isKioskScreenOnline ? t("admin.lockers.layout.screen.data") : t("admin.lockers.layout.screen.specs")}
                  </span>
                </div>
              </div>
            </div>

            {cells.map((cell, index) => {
              const slot = placement.get(cell.id) ?? baseSlot(cell);
              const gridStyle = getBoxGridStyle(slot, rowSpanOf(cell, occupied, gridRows, slot));
              return (
                <div
                  key={cell.id}
                  style={gridStyle}
                  className="flex flex-col h-full shadow-xs transition-all hover:shadow-md"
                >
                  <CellTile
                    cell={cell}
                    orders={ordersByBox.get(cell.id) ?? []}
                    openReports={openReportsByBox.get(cell.id) ?? []}
                    onAction={handleOpenAction}
                    onEdit={handleOpenEdit}
                    onShowQr={handleOpenQr}
                    onShowOrders={setOrdersCell}
                    tourFirst={index === 0}
                    tourOrders={cell.id === firstOrderCellId}
                    busy={
                      (faulting || clearing || oosing || cleaningBusy || returning || forceOpening) &&
                      pendingBox === cell.id
                    }
                  />
                </div>
              );
            })}
          </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground" data-tour="adm-locker-legend">
            {(
              [
                ["AVAILABLE", t("admin.lockers.boxStatus.available"), "bg-sky-500"],
                ["IN_USE", t("admin.lockers.layout.kpi.inUse"), "bg-amber-500"],
                ["FAULT", t("admin.lockers.boxStatus.fault"), "bg-rose-500"],
                ["PENDING_CHECK", t("admin.lockers.boxStatus.pendingCheck"), "bg-orange-500"],
                ["SUSPENDED", t("admin.lockers.boxStatus.suspended"), "bg-slate-400"],
                ["DRONE", "Drone", "bg-indigo-500"],
                ["XL", "XL", "bg-cyan-500"],
                ["DOOR_OPEN", t("admin.lockers.cell.doorOpen"), "bg-amber-400 ring-2 ring-amber-200"],
              ] as [BoxFilter, string, string][]
            ).map(([key, label, dot]) => {
              const matched = cells.filter(BOX_FILTERS[key]);
              return (
                <button
                  key={key}
                  type="button"
                  className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline"
                  title={matched.map((c) => `#${c.boxNumber}`).join(", ")}
                  onClick={() => setBoxFilter(key)}
                >
                  <span className={`w-2 h-2 rounded-full ${dot}`} />
                  {label} <span className="font-semibold text-foreground">{matched.length}</span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

        </TabsContent>

        <TabsContent value="operations" className="mt-0">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Kỹ thuật viên phụ trách */}
        <Card className="border border-border/80 shadow-xs" data-tour="adm-locker-ops-tech">
          <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 h-full">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200/60 dark:bg-indigo-950/40 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold">{t("admin.lockers.columns.technician")}</p>
                <div className="text-xs text-muted-foreground mt-0.5 space-y-1">
                  {assignedTechId != null ? (
                    <>
                      <p>
                        <Trans
                          i18nKey="admin.lockers.layout.tech.routedTo"
                          values={{ name: assignedTechName }}
                          components={{
                            b: (
                              <Link
                                to={`/admin/technicians/${assignedTechId}`}
                                className="font-semibold text-primary hover:underline"
                              />
                            ),
                          }}
                        />
                      </p>
                      
                    </>
                  ) : (
                    <p className="text-amber-700 dark:text-amber-300 font-medium">
                      {t("admin.lockers.layout.tech.unassignedHint")}
                    </p>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2" data-tour="adm-locker-ops-tech-select">
              <Select value={selectedTechValue} onValueChange={setTechChoice} disabled={!staffLocker || savingTechnician}>
                <SelectTrigger className="w-full md:w-56 h-9 text-xs">
                  <SelectValue placeholder={t("admin.lockers.layout.tech.selectPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_TECHNICIAN}>{t("admin.lockers.layout.tech.noneOption")}</SelectItem>
                  {/* KTV đang gán có thể không nằm trong danh sách (VD tài khoản ADMIN) */}
                  {assignedTechId != null && !lockerTechnicians.some((tech) => tech.id === assignedTechId) && (
                    <SelectItem value={currentTechValue}>{assignedTechName}</SelectItem>
                  )}
                  {lockerTechnicians.map((tech) => (
                    <SelectItem key={tech.id} value={String(tech.id)} disabled={!tech.active}>
                      {tech.name} (#{tech.id}){tech.phone ? ` · ${tech.phone}` : ""}
                      {!tech.active ? ` · ${t("admin.lockers.layout.tech.locked")}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                className="h-9 text-xs"
                onClick={() => handleSaveTechnician()}
                disabled={!staffLocker || savingTechnician || selectedTechValue === currentTechValue}
              >
                {savingTechnician ? t("common.saving") : t("button.save")}
              </Button>
            </div>
          </CardContent>
        </Card>
        <AlertDialog open={confirmUnassign} onOpenChange={setConfirmUnassign}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("admin.lockers.layout.tech.unassignConfirmTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("admin.lockers.layout.tech.unassignConfirmBody", { name: assignedTechName ?? "" })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("button.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-amber-600 hover:bg-amber-700"
                onClick={() => {
                  setConfirmUnassign(false);
                  void handleSaveTechnician(true);
                }}
              >
                {t("admin.lockers.layout.tech.unassignConfirmAction")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Vị trí & Tọa độ GPS của tủ */}
        <Card className="border border-border/80 shadow-xs" data-tour="adm-locker-ops-gps">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 h-full">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200/60 dark:bg-sky-950/40 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold">{t("admin.lockers.tools.layout.gpsCardTitle")}</p>
                  {staffLocker?.latitude != null && staffLocker?.longitude != null ? (
                    <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-[10px] px-1.5 py-0 font-medium">
                      {t("admin.lockers.tools.layout.located")}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-500/30 text-[10px] px-1.5 py-0">
                      {t("admin.lockers.tools.layout.noGps")}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-xs" title={staffLocker?.address || undefined}>
                  {staffLocker?.address || t("admin.lockers.tools.layout.noAddress")}
                </p>
                {staffLocker?.latitude != null && staffLocker?.longitude != null && (
                  <p className="text-[11px] font-mono text-sky-700 dark:text-sky-400 mt-0.5">
                    {staffLocker.latitude.toFixed(6)}, {staffLocker.longitude.toFixed(6)}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {staffLocker?.latitude != null && staffLocker?.longitude != null && (
                <Button
                  size="icon"
                  variant="outline"
                  className="h-9 w-9 text-muted-foreground hover:text-foreground"
                  title={t("admin.lockers.tools.layout.viewOnMap")}
                  onClick={() =>
                    openMap({ lat: staffLocker.latitude!, lng: staffLocker.longitude!, title: staffLocker.name })
                  }
                >
                  <MapPin className="w-3.5 h-3.5" />
                </Button>
              )}
              {mapDialog}
              <Button
                size="sm"
                variant="outline"
                className="h-9 text-xs gap-1.5 border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                onClick={() => setShowLocationModal(true)}
                data-tour="adm-locker-ops-location"
              >
                <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                {staffLocker?.latitude != null
                  ? t("admin.lockers.tools.layout.editMap")
                  : t("admin.lockers.tools.layout.pickOnMap")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

        </TabsContent>

        <TabsContent value="devices" className="mt-0 space-y-4">
          <GatewayPanel
            lockerId={id}
            cellCount={cells.length}
            highestBoxNumber={cells.reduce((max, c) => Math.max(max, c.boxNumber ?? 0), 0)}
          />
          <BluetoothTestPanel lockerId={id} />
          {/* Kiểm tra beacon Bluetooth của tủ và mở thử từng ô */}
          <LockerBluetoothPanel lockerId={id} lockerCode={layout.code} cells={cells} />
        </TabsContent>

        <TabsContent value="logs" className="mt-0">
          <LockerLogsPanel lockerId={id} lockerCode={layout.code} cells={cells} gateway={currentGateway} />
        </TabsContent>

        <TabsContent value="maintenance" className="mt-0">
          <LockerMaintenanceHistoryPanel lockerId={id} lockerCode={layout.code} />
        </TabsContent>

        {/* Ai bật bảo trì / kích hoạt / gán KTV / báo hỏng ô… của tủ này, lúc nào (F3-G16). */}
        <TabsContent value="audit" className="mt-0">
          <div data-tour="adm-locker-audit">
            <ActionLogPanel scope={{ lockerId: id }} />
          </div>
        </TabsContent>

        <TabsContent value="installation" className="mt-0">
          <InstallationPanel lockerId={id} lockerCode={layout.code} technicians={lockerTechnicians} />
        </TabsContent>
      </Tabs>

      {/* Action Dialog (Replaces browser prompt/confirm) */}
      <Dialog
        open={actionDialog.open}
        onOpenChange={(isOpen) => {
          if (!isOpen) setActionDialog((prev) => ({ ...prev, open: false }));
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              {actionDialog.type === "FAULT" && <AlertTriangle className="w-4 h-4 text-rose-600" />}
              {actionDialog.type === "FORCE_OPEN" && <Unlock className="w-4 h-4 text-indigo-600" />}
              {actionDialog.type === "OUT_OF_SERVICE" && <Ban className="w-4 h-4 text-slate-600" />}
              {actionDialog.type === "CLEANING" && <Sparkles className="w-4 h-4 text-amber-600" />}
              {actionDialog.type === "RETURN" && <RotateCcw className="w-4 h-4 text-emerald-600" />}
              {actionDialog.type === "CLEAR_FAULT" && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              {actionDialog.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed pt-1">
              {actionDialog.description}
            </DialogDescription>
          </DialogHeader>

          {actionDialog.requireReason && (
            <div className="space-y-2 py-2">
              <Label htmlFor="actionReason" className="text-xs font-semibold">
                {actionDialog.type === "DELETE_BOX" ? t("common.deleteReason.label") : t("admin.lockers.layout.action.reasonLabel")}
              </Label>
              <Input
                id="actionReason"
                value={actionDialog.reason}
                onChange={(e) => setActionDialog((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder={actionDialog.type === "DELETE_BOX" ? t("common.deleteReason.placeholder") : t("admin.lockers.layout.action.reasonPlaceholder")}
                maxLength={500}
                className="text-xs h-9"
              />
            </div>
          )}

          {actionDialog.type === "OUT_OF_SERVICE" && (
            <div className="space-y-2 py-2">
              <Label htmlFor="oosReason" className="text-xs font-semibold">
                {t("admin.lockers.layout.action.oosReasonLabel")}
              </Label>
              <Input
                id="oosReason"
                value={actionDialog.reason}
                onChange={(e) => setActionDialog((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder={t("admin.lockers.layout.action.oosReasonPlaceholder")}
                className="text-xs h-9"
              />
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs h-8"
              onClick={() => setActionDialog((prev) => ({ ...prev, open: false }))}
            >
              {t("button.cancel")}
            </Button>
            <Button
              type="button"
              variant={actionDialog.variant ?? "default"}
              size="sm"
              className="text-xs h-8"
              onClick={handleExecuteAction}
              disabled={
                (faulting || clearing || oosing || cleaningBusy || returning || forceOpening || isDeletingBox) ||
                (actionDialog.requireReason && !actionDialog.reason.trim())
              }
            >
              {actionDialog.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Thêm ô tủ (Hỗ trợ tạo 1 ô hoặc tạo nhiều ô cùng lúc kèm Xem trước sơ đồ trực quan như Word Table) */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="max-w-6xl w-[96vw] max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <form onSubmit={handleAddBox}>
            <DialogHeader className="pb-2 border-b border-border/60">
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                <BoxIcon className="w-5 h-5 text-primary" /> {t("admin.lockers.layout.add.title")}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t("admin.lockers.layout.add.description", { locker: layout?.name })}
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-3">
              {/* CỘT TRÁI (5/12 cols): Form nhập thông số */}
              <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
                <Tabs value={addMode} onValueChange={(v) => setAddMode(v as any)} className="w-full">
                  <TabsList className="grid w-full grid-cols-2" data-tour="adm-locker-add-mode">
                    <TabsTrigger value="single" className="flex items-center gap-1.5 text-xs">
                      <BoxIcon className="w-3.5 h-3.5" /> {t("admin.lockers.layout.add.tabSingle")}
                    </TabsTrigger>
                    <TabsTrigger value="batch" className="flex items-center gap-1.5 text-xs">
                      <Layers className="w-3.5 h-3.5" /> {t("admin.lockers.layout.add.tabBatch")}
                    </TabsTrigger>
                  </TabsList>

                  <div className="grid gap-3.5 py-3" data-tour="adm-locker-add-fields">
                    {addMode === "single" ? (
                      <>
                        <div className="grid grid-cols-4 items-center gap-3">
                          <Label htmlFor="boxNumber" className="text-right font-medium text-xs">
                            {t("admin.lockers.layout.add.boxNumber")}
                          </Label>
                          <Input
                            id="boxNumber"
                            type="number"
                            placeholder={t("admin.lockers.layout.add.boxNumberPlaceholder")}
                            value={newBoxNumber}
                            onChange={(e) => setNewBoxNumber(e.target.value ? Number(e.target.value) : "")}
                            className="col-span-3 text-xs h-9"
                            required={addMode === "single"}
                          />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-3">
                          <Label htmlFor="rowIndex" className="text-right font-medium text-xs">
                            {t("admin.lockers.layout.add.row")}
                          </Label>
                          <Input
                            id="rowIndex"
                            type="number"
                            min={1}
                            max={10}
                            value={newRowIndex}
                            onChange={(e) => setNewRowIndex(Number(e.target.value))}
                            className="col-span-3 text-xs h-9"
                            required={addMode === "single"}
                          />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-3">
                          <Label htmlFor="colIndex" className="text-right font-medium text-xs">
                            {t("admin.lockers.layout.add.col")}
                          </Label>
                          <Input
                            id="colIndex"
                            type="number"
                            min={1}
                            max={10}
                            value={newColIndex}
                            onChange={(e) => setNewColIndex(Number(e.target.value))}
                            className="col-span-3 text-xs h-9"
                            required={addMode === "single"}
                          />
                          <p className="text-[10px] text-muted-foreground col-span-3 col-start-2 leading-relaxed">
                            {t("admin.lockers.layout.add.colHint")}
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-center gap-5 p-1 bg-muted/30 rounded-lg border border-border/50 text-xs">
                          <label className="flex items-center gap-2 cursor-pointer font-medium">
                            <input
                              type="radio"
                              name="batchMethod"
                              checked={batchMethod === "list"}
                              onChange={() => setBatchMethod("list")}
                              className="accent-primary"
                            />
                            {t("admin.lockers.layout.add.methodList")}
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer font-medium">
                            <input
                              type="radio"
                              name="batchMethod"
                              checked={batchMethod === "range"}
                              onChange={() => setBatchMethod("range")}
                              className="accent-primary"
                            />
                            {t("admin.lockers.layout.add.methodRange")}
                          </label>
                        </div>

                        {batchMethod === "list" ? (
                          <div className="grid grid-cols-4 items-start gap-3">
                            <Label htmlFor="batchList" className="text-right font-medium text-xs pt-2">
                              {t("admin.lockers.layout.add.list")}
                            </Label>
                            <div className="col-span-3 space-y-1.5">
                              <Input
                                id="batchList"
                                placeholder={t("admin.lockers.layout.add.listPlaceholder")}
                                value={batchNumbersText}
                                onChange={(e) => setBatchNumbersText(e.target.value)}
                                className="text-xs h-9"
                              />
                              <p className="text-[10px] text-muted-foreground">
                                {t("admin.lockers.layout.add.listHint")}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-4 items-center gap-3">
                            <Label className="text-right font-medium text-xs">{t("admin.lockers.layout.add.range")}</Label>
                            <div className="col-span-3 grid grid-cols-2 gap-2">
                              <div>
                                <span className="text-[10px] text-muted-foreground block mb-1">{t("admin.lockers.layout.add.startNumber")}</span>
                                <Input
                                  type="number"
                                  min={1}
                                  value={batchStartNumber}
                                  onChange={(e) => setBatchStartNumber(Number(e.target.value))}
                                  className="text-xs h-9"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-muted-foreground block mb-1">{t("admin.lockers.layout.add.count")}</span>
                                <Input
                                  type="number"
                                  min={1}
                                  max={50}
                                  value={batchCount}
                                  onChange={(e) => setBatchCount(Number(e.target.value))}
                                  className="text-xs h-9"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Preview box numbers */}
                        {parsedBatchNumbers.length > 0 && (
                          <div className="bg-muted/40 p-2.5 rounded-lg border border-border/60 text-xs">
                            <div className="flex items-center justify-between mb-1.5 font-medium">
                              <span>{t("admin.lockers.layout.add.willCreate", { count: parsedBatchNumbers.length })}</span>
                              <span className="text-[10px] text-muted-foreground">{t("admin.lockers.layout.add.autoPlace")}</span>
                            </div>
                            <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                              {parsedBatchNumbers.map((n) => (
                                <Badge key={n} variant="secondary" className="text-[10px] px-1.5 py-0 font-semibold">
                                  #{n}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-4 items-center gap-3 pt-1">
                          <Label className="text-right font-medium text-xs">{t("admin.lockers.layout.add.layout")}</Label>
                          <div className="col-span-3 grid grid-cols-3 gap-2">
                            <div>
                              <span className="text-[10px] text-muted-foreground block mb-1">{t("admin.lockers.layout.add.startRow")}</span>
                              <Input
                                type="number"
                                min={1}
                                value={batchStartRow}
                                onChange={(e) => setBatchStartRow(Number(e.target.value))}
                                className="text-xs h-9"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] text-muted-foreground block mb-1">{t("admin.lockers.layout.add.startCol")}</span>
                              <Input
                                type="number"
                                min={1}
                                value={batchStartCol}
                                onChange={(e) => setBatchStartCol(Number(e.target.value))}
                                className="text-xs h-9"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] text-muted-foreground block mb-1">{t("admin.lockers.layout.add.colsPerRow")}</span>
                              <Input
                                type="number"
                                min={1}
                                max={10}
                                value={batchColsPerRow}
                                onChange={(e) => setBatchColsPerRow(Number(e.target.value))}
                                className="text-xs h-9"
                              />
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Common fields */}
                    <div className="grid grid-cols-4 items-center gap-3" data-tour="adm-locker-add-type">
                      <Label htmlFor="cellType" className="text-right font-medium text-xs">
                        {t("admin.lockers.layout.add.cellType")}
                      </Label>
                      <Select value={newCellType} onValueChange={setNewCellType}>
                        <SelectTrigger className="col-span-3 text-xs h-9">
                          <SelectValue placeholder={t("admin.lockers.layout.add.cellTypePlaceholder")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="STANDARD">{t("admin.lockers.boxType.standard")}</SelectItem>
                          <SelectItem value="DRONE">{t("admin.lockers.boxType.drone")}</SelectItem>
                          <SelectItem value="XL">{t("admin.lockers.boxType.xl")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-4 items-center gap-3">
                      <Label htmlFor="size" className="text-right font-medium text-xs">
                        {t("admin.lockers.layout.add.size")}
                      </Label>
                      <Select value={newSize} onValueChange={setNewSize}>
                        <SelectTrigger className="col-span-3 text-xs h-9">
                          <SelectValue placeholder={t("admin.lockers.layout.add.sizePlaceholder")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="S">{t("admin.lockers.boxSize.small")}</SelectItem>
                          <SelectItem value="M">{t("admin.lockers.boxSize.medium")}</SelectItem>
                          <SelectItem value="L">{t("admin.lockers.boxSize.large")}</SelectItem>
                          <SelectItem value="XL">{t("admin.lockers.boxSize.xl")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </Tabs>

                <DialogFooter className="pt-2 border-t border-border/60" data-tour="adm-locker-add-submit">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowAddModal(false)}>
                    {t("button.cancel")}
                  </Button>
                  <Button type="submit" size="sm" disabled={isAddingBox || isAddingBoxesBatch}>
                    {isAddingBox || isAddingBoxesBatch
                      ? t("admin.lockers.layout.add.adding")
                      : addMode === "single"
                      ? t("admin.lockers.layout.add.submitOne")
                      : parsedBatchNumbers.length > 0
                      ? t("admin.lockers.layout.add.submitMany", { count: parsedBatchNumbers.length })
                      : t("admin.lockers.layout.addBox")}
                  </Button>
                </DialogFooter>
              </div>

              {/* CỘT PHẢI (7/12 cols): Phần xem trước trực quan như Word Table */}
              <div className="lg:col-span-7 bg-muted/20 p-3.5 rounded-xl border border-border/70 flex flex-col justify-between" data-tour="adm-locker-add-preview">
                <LockerAddBoxPreview
                  cells={cells}
                  mode={addMode}
                  newBoxNumber={newBoxNumber}
                  newRowIndex={newRowIndex}
                  newColIndex={newColIndex}
                  batchNumbers={parsedBatchNumbers}
                  batchStartRow={batchStartRow}
                  batchStartCol={batchStartCol}
                  batchColsPerRow={batchColsPerRow}
                  newCellType={newCellType}
                  newSize={newSize}
                  onSelectSlot={(r, c) => {
                    if (addMode === "single") {
                      setNewRowIndex(r);
                      setNewColIndex(c);
                    } else {
                      setBatchStartRow(r);
                      setBatchStartCol(c);
                    }
                  }}
                />
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Các ô tạo nên con số vừa bấm */}
      <Dialog open={boxFilter != null} onOpenChange={(open) => !open && setBoxFilter(null)}>
        <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-lg" data-tour="adm-locker-box-list">
          <DialogHeader>
            <DialogTitle>
              {boxFilter &&
                t("admin.lockers.boxList.title", {
                  label: boxFilterLabel[boxFilter],
                  count: cells.filter(BOX_FILTERS[boxFilter]).length,
                })}
            </DialogTitle>
            <DialogDescription>{t("admin.lockers.boxList.description", { locker: layout.name })}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {boxFilter && (
              <BoxRows
                cells={cells.filter(BOX_FILTERS[boxFilter])}
                extra={(cell) => {
                  const orders = ordersByBox.get(cell.id) ?? [];
                  const reports = openReportsByBox.get(cell.id) ?? [];
                  if (orders.length === 0 && reports.length === 0) return null;
                  return (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {orders.map((order) => (
                        <Link
                          key={`order-${order.id}`}
                          to={orderDetailPath(order)}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-primary hover:underline"
                        >
                          {order.orderCode ?? `#${order.id}`} <ExternalLink className="w-3 h-3" />
                        </Link>
                      ))}
                      {reports.map((report) => (
                        <Link
                          key={`report-${report.id}`}
                          to={`/admin/kiosk-maintenance?reportId=${report.id}`}
                          className="inline-flex items-center gap-1 font-semibold text-rose-700 hover:underline dark:text-rose-300"
                        >
                          RPT-{report.id} <ExternalLink className="w-3 h-3" />
                        </Link>
                      ))}
                    </div>
                  );
                }}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Đơn đang giữ ô — mở từ nút "Đơn đang chứa" trên thẻ ô */}
      <Dialog open={ordersCell != null} onOpenChange={(open) => !open && setOrdersCell(null)}>
        <DialogContent className="sm:max-w-md" data-tour="adm-locker-orders-dialog">
          <DialogHeader>
            <DialogTitle>
              {t("admin.lockers.cell.ordersDialogTitle", { number: ordersCell?.boxNumber ?? "" })}
            </DialogTitle>
            <DialogDescription>{t("admin.lockers.cell.ordersDialogDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {ordersCellOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("admin.lockers.cell.noOrder")}</p>
            ) : (
              ordersCellOrders.map((order, index) => (
                <div key={order.id} className="rounded-lg border border-border p-3 space-y-1.5" data-tour={index === 0 ? "adm-locker-orders-first" : undefined}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sm select-all">{order.orderCode ?? `#${order.id}`}</span>
                    <Link
                      to={orderDetailPath(order)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      {t("admin.lockers.cell.viewOrder")} <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <MetaBadge meta={orderTypeMeta(order.type)} />
                    <MetaBadge meta={orderStatusMeta(order.status)} />
                  </div>
                  {(order.customer?.fullName || order.receiverName || order.receiverPhone) && (
                    <p className="text-xs text-muted-foreground">
                      {order.customer?.fullName && t("admin.lockers.cell.orderCustomer", { name: order.customer.fullName })}
                      {order.customer?.fullName && (order.receiverName || order.receiverPhone) && " · "}
                      {(order.receiverName || order.receiverPhone) &&
                        t("admin.lockers.cell.orderReceiver", {
                          name: [order.receiverName, order.receiverPhone].filter(Boolean).join(" – "),
                        })}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 2) Chỉnh sửa công năng tủ (ô thường, ô drone, ô vali XL...) */}
      <EditBoxModal
        open={showEditModal}
        onOpenChange={setShowEditModal}
        cell={editingCell}
        lockerName={layout.name}
        onSuccess={() => refetch()}
      />

      {/* Tự sắp xếp lại vị trí các ô theo số ô (sửa sơ đồ nhập lệch) */}
      <Dialog open={arrangeOpen} onOpenChange={(open) => !arranging && setArrangeOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("admin.lockers.layout.arrange.title")}</DialogTitle>
            <DialogDescription>
              {t("admin.lockers.layout.arrange.description")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="arrange-cols">{t("admin.lockers.layout.arrange.perRow")}</Label>
            <Input
              id="arrange-cols"
              type="number"
              min={1}
              max={10}
              value={arrangeCols}
              onChange={(e) => setArrangeCols(Number(e.target.value))}
              disabled={arranging}
            />
            <p className="text-xs text-muted-foreground">
              {arrangePlan.length === 0
                ? t("admin.lockers.layout.arrange.nothing")
                : t("admin.lockers.layout.arrange.willMove", { count: arrangePlan.length })}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setArrangeOpen(false)} disabled={arranging}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleArrange} disabled={arranging || arrangePlan.length === 0}>
              {arranging ? <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" /> : <LayoutGrid className="w-4 h-4 mr-1.5" />}
              {t("admin.lockers.layout.arrange.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 3) Hiển thị mã QR và in ấn tem nhãn dán cho từng ô tủ */}
      <BoxQrModal
        open={showQrModal}
        onOpenChange={setShowQrModal}
        cell={selectedQrCell}
        cells={cells}
        lockerId={id}
        lockerName={layout.name}
        lockerCode={layout.code}
      />

      <BoxOpenQrSheet
        open={showOpenQrSheet}
        onOpenChange={setShowOpenQrSheet}
        lockerId={id}
        lockerCode={layout.code}
        lockerName={layout.name}
        cells={cells}
      />

      {/* 4) Modal thông số & data Màn hình cảm ứng 7 inch */}
      <KioskScreenModal
        open={showScreenModal}
        onOpenChange={setShowScreenModal}
        lockerId={id}
        lockerCode={layout.code}
        isOnline={isKioskScreenOnline}
        gatewayMac={currentGateway?.macAddress}
        lastSeenAt={currentGateway?.lastSeenAt}
      />

      {/* 5) Modal xác nhận Xóa tất cả ô tủ */}
      <DeleteReasonDialog
        open={showDeleteAllBoxesModal}
        onOpenChange={setShowDeleteAllBoxesModal}
        title={t("admin.lockers.layout.deleteAllBoxesTitle")}
        description={<p>{t("admin.lockers.layout.deleteAllBoxesDesc", { count: cells.length })}</p>}
        note={t("admin.lockers.layout.deleteAllBoxesWarning")}
        actionLabel={t("admin.lockers.layout.deleteAllBoxesConfirm")}
        loading={isDeletingAll}
        onConfirm={(reason) => void handleDeleteAllBoxes(reason)}
      />

      {/* 6) Modal chọn vị trí và toạ độ GPS chuẩn Grab / Xanh SM */}
      {staffLocker && (
        <LockerLocationModal
          locker={staffLocker}
          open={showLocationModal}
          onOpenChange={setShowLocationModal}
          onSuccess={() => refetchStaffLocker?.()}
        />
      )}

      {/* 7) Modal chuyển tủ sang bảo trì + tạo phiếu sự cố cho KTV */}
      <LockerMaintenanceDialog
        open={showMaintenanceDialog}
        onOpenChange={setShowMaintenanceDialog}
        locker={{
          id,
          code: layout.code,
          name: layout.name,
          assignedTechnicianId: assignedTechId,
          assignedTechnicianName: assignedTechName,
        }}
        onSuccess={() => {
          refetch();
          refetchStaffLocker();
        }}
      />
    </div>
  );
}
