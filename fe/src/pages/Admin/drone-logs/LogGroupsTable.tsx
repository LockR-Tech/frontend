import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  CornerDownRight,
  Drone as DroneIcon,
  ExternalLink,
  FlaskConical,
  Layers,
  Loader2,
  MessageSquareText,
  MinusCircle,
  Package,
  RotateCw,
  Server,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppLoading } from '~/components/ui/app-loading';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card';
import { StandalonePagination } from '~/components/shared/data-table/DataTablePagination';
import { formatDate, formatDateTime, formatTime, parseBackendDateTime } from '~/lib/datetime';
import { describeDroneCommLog, isDroneCommLogError } from '~/lib/droneCommLogMessage';
import { durationLabel } from '~/pages/Admin/drone-orders/journey';
import { useGetAdminDroneOrderListQuery } from '~/pages/Admin/drone-orders/droneOrderListApi';
import type { DroneOrderTracking } from '~/stores/apis/admin/droneOrders';
import {
  useGetDroneCommLogGroupLogsQuery,
  useGetDroneCommLogGroupsQuery,
  type DroneCommLogCategory,
  type DroneCommLogFilter,
  type DroneCommLogGroup,
  type DroneLockerCommLog,
  type LidTestTargetView,
} from '~/stores/apis/admin/droneCommLogs';
import type { DroneResponse } from '~/stores/apis/admin/drones';
import type { LockerStatsResponse } from '~/stores/apis/admin/lockerOps';
import { useOrderBriefs } from '~/stores/apis/admin/orderBriefs';

const POLL_MS = 5000;
const COLUMNS = 5;

type Device = 'DRONE' | 'LOCKER' | 'BACKEND';

/// Sự kiện mà bên GỬI là tủ / drone — dùng khi bản ghi cũ thiếu sourceDevice.
const LOCKER_SENT_EVENTS = new Set([
  'LID_OPEN_ACCEPTED',
  'LID_CLOSE_ACCEPTED',
  'LID_OPENED',
  'LID_OPEN_RESULT',
  'LID_CLOSED',
  'LID_CLOSE_RESULT',
]);
const BACKEND_SENT_EVENTS = new Set([
  'OPEN_LID_REQUESTED',
  'CLOSE_LID_REQUESTED',
  'DROP_PHASE_STARTED',
  'DROP_REPORT_TIMEOUT',
  'SERVO_TEST_REQUESTED',
]);

function normalizeDevice(value: string | null | undefined): Device | null {
  const v = (value || '').toUpperCase();
  if (v === 'DRONE' || v === 'LOCKER' || v === 'BACKEND') return v;
  return null;
}

/// Bên gửi thông điệp (cột "Đối tượng").
function senderOf(log: DroneLockerCommLog): Device {
  const src = normalizeDevice(log.sourceDevice);
  if (src) return src;
  const evt = (log.eventType || '').toUpperCase();
  if (LOCKER_SENT_EVENTS.has(evt)) return 'LOCKER';
  if (BACKEND_SENT_EVENTS.has(evt)) return 'BACKEND';
  return 'DRONE';
}

/// Bên nhận thông điệp (dòng nhỏ "Gửi tới …").
function recipientOf(log: DroneLockerCommLog, sender: Device): Device | null {
  const dest = normalizeDevice(log.destinationDevice) ?? normalizeDevice(log.targetDevice);
  if (dest) return dest;
  return sender === 'BACKEND' ? null : 'BACKEND';
}

// Màu badge theo nhóm sự kiện drone ↔ tủ (mã lạ: viền xám).
const EVENT_TONE: Record<string, string> = {
  MARKER_DETECTED: 'bg-sky-600',
  MARKER_VALIDATED: 'bg-emerald-600',
  OPEN_LID_REQUESTED: 'bg-indigo-600',
  LID_OPEN_ACCEPTED: 'bg-cyan-600',
  LID_CLOSE_ACCEPTED: 'bg-cyan-600',
  TARGET_REQUEST: 'bg-slate-600',
  LID_OPENED: 'bg-blue-600',
  DROP_PHASE_STARTED: 'bg-amber-600',
  RELEASE_HEIGHT_WAITING: 'bg-amber-500',
  RELEASE_HEIGHT_REACHED: 'bg-emerald-600',
  LID_TEST_HOLD: 'bg-amber-500',
  DROP_PHASE_COMPLETED: 'bg-teal-600',
  CLOSE_LID_REQUESTED: 'bg-violet-600',
  LID_CLOSED: 'bg-purple-600',
  DELIVERY_READY: 'bg-green-700',
  MARKER_REJECTED: 'bg-rose-600',
  WRONG_MARKER: 'bg-rose-600',
  LID_OPEN_FAILED: 'bg-red-700',
  LID_CLOSE_FAILED: 'bg-red-700',
  DROP_REPORT_TIMEOUT: 'bg-red-700',
  PARCEL_RELEASE_FAILED: 'bg-red-700',
  SERVO_TEST_REQUESTED: 'bg-indigo-600',
  SERVO_TEST_COMPLETED: 'bg-teal-600',
  SERVO_TEST_FAILED: 'bg-red-700',
  SAFETY_ABORT: 'bg-red-700',
};

/// "mã ArUco #7" (vi) / "ArUco marker #7" (en) trong nội dung ⇒ hiển thị trong badge.
const ARUCO_PATTERN = /(mã ArUco #\d+|ArUco marker #\d+)/gi;

function MessageWithArucoBadges({ text }: { text: string }) {
  const parts = text.split(ARUCO_PATTERN);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <Badge
            key={index}
            variant="outline"
            className="mx-0.5 align-baseline font-mono text-[11px] bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800"
          >
            {part}
          </Badge>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

/// Kết quả cuối của một lệnh nắp (theo mã lệnh = messageId): tủ báo đã mở/đóng xong hoặc lỗi.
const FINAL_SUCCESS_EVENTS = new Set(['LID_OPENED', 'LID_CLOSED']);
const FINAL_FAILURE_EVENTS = new Set(['LID_OPEN_FAILED', 'LID_CLOSE_FAILED']);

function finalStatusByCommand(logs: DroneLockerCommLog[]): Map<string, 'SUCCESS' | 'FAILED'> {
  const map = new Map<string, 'SUCCESS' | 'FAILED'>();
  for (const log of logs) {
    // Lệnh nhả hàng (mã "DROP-<phiên>") xong khi drone báo DROP_PHASE_COMPLETED thành công cho phiên đó,
    // hỏng khi drone báo PARCEL_RELEASE_FAILED (servo không nhả được hàng).
    if (
      log.eventType === 'DROP_PHASE_COMPLETED' &&
      log.sessionId &&
      (log.processingStatus || '').toUpperCase() === 'SUCCESS'
    ) {
      map.set(`DROP-${log.sessionId}`, 'SUCCESS');
    }
    if (
      log.eventType === 'PARCEL_RELEASE_FAILED' &&
      log.sessionId &&
      (log.processingStatus || '').toUpperCase() === 'FAILED'
    ) {
      map.set(`DROP-${log.sessionId}`, 'FAILED');
    }
    if (!log.messageId) continue;
    if (FINAL_SUCCESS_EVENTS.has(log.eventType)) map.set(log.messageId, 'SUCCESS');
    else if (FINAL_FAILURE_EVENTS.has(log.eventType)) map.set(log.messageId, 'FAILED');
  }
  return map;
}

function statusOf(log: DroneLockerCommLog, finalByCommand?: Map<string, 'SUCCESS' | 'FAILED'>): string {
  const s = (log.processingStatus || 'PENDING').toUpperCase();
  // Dòng "đã gửi lệnh" / "tủ đã nhận lệnh" lưu trước khi backend tự cập nhật: lấy trạng thái theo kết quả cuối
  // của cùng mã lệnh, để không treo "Đang xử lý" khi tủ đã báo xong.
  if ((s === 'PENDING' || s === 'PROCESSING') && log.messageId) return finalByCommand?.get(log.messageId) ?? s;
  return s;
}

/// Nhóm đứng riêng một thông điệp (không phải đơn) hiện thẳng thành một dòng, không cần mở ra.
function isExpandable(group: DroneCommLogGroup): boolean {
  return group.category === 'ORDER' || group.messageCount > 1;
}

interface Props {
  category: DroneCommLogCategory;
  filter: DroneCommLogFilter;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  droneByCode: Map<string, DroneResponse>;
  lockerById: Map<number, LockerStatsResponse>;
  /// Ô của danh sách thử nắp: id ô → số ô (nhật ký thử nắp chỉ có id ô).
  lidTestTargets: LidTestTargetView[];
}

/// Nhật ký của một mục đích, mỗi đơn / lượt thử là một dòng nhóm; bấm dòng để xem từng thông điệp.
export function LogGroupsTable({
  category,
  filter,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  droneByCode,
  lockerById,
  lidTestTargets,
}: Props) {
  const { t } = useTranslation();
  // Nhóm mặc định thu gọn; giữ lựa chọn qua các lượt tự làm mới.
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  const { data, isLoading } = useGetDroneCommLogGroupsQuery(
    { category, ...filter, page, size: pageSize },
    { pollingInterval: POLL_MS }
  );
  const groups = useMemo<DroneCommLogGroup[]>(() => data?.data?.content ?? [], [data]);
  const total: number = data?.data?.totalElements ?? 0;
  const totalPages: number = Math.max(1, data?.data?.totalPages ?? 1);

  const { data: droneOrdersRes } = useGetAdminDroneOrderListQuery(
    { includeFinished: true },
    { skip: category !== 'ORDER' }
  );
  const orderById = useMemo(() => {
    const map = new Map<number, DroneOrderTracking>();
    for (const o of droneOrdersRes?.data ?? []) {
      if (typeof o.orderId === 'number') map.set(o.orderId, o);
    }
    return map;
  }, [droneOrdersRes]);
  // Đơn cũ không nằm trong danh sách đơn drone: tra mã đơn theo lô (F1-G17).
  const orderBriefs = useOrderBriefs(groups.map((group) => group.orderId));
  const boxNumberById = useMemo(() => {
    const map = new Map<number, number>();
    for (const target of lidTestTargets) {
      if (target.boxNumber) map.set(target.boxId, target.boxNumber);
    }
    return map;
  }, [lidTestTargets]);

  const expandableKeys = groups.filter(isExpandable).map((group) => group.key);
  const allExpanded = expandableKeys.length > 0 && expandableKeys.every((key) => expandedKeys.has(key));

  const toggle = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  // ─── ngữ cảnh: đơn, drone, tủ, ô (bản ghi thiếu thì lấy theo nhóm) ───
  const contextOf = (group: DroneCommLogGroup, log?: DroneLockerCommLog) => {
    const orderInfo = group.orderId ? orderById.get(group.orderId) : undefined;
    const droneCode = log?.droneId || group.droneId || orderInfo?.droneCode || null;
    const droneUnit = droneCode ? droneByCode.get(droneCode.toUpperCase()) : undefined;
    const lockerId = log?.lockerId ?? group.lockerId ?? orderInfo?.destinationLockerId ?? null;
    const compartmentId = log?.compartmentId ?? group.compartmentId ?? orderInfo?.reservedBoxId ?? null;
    return {
      orderInfo,
      droneCode,
      droneUnitId: droneUnit?.id ?? orderInfo?.droneUnitId ?? null,
      lockerId,
      lockerInfo: lockerId ? lockerById.get(lockerId) : undefined,
      compartmentId,
      boxNumber:
        orderInfo?.reservedBoxNumber ?? (compartmentId ? (boxNumberById.get(compartmentId) ?? null) : null),
    };
  };
  type Context = ReturnType<typeof contextOf>;

  const lockerLabel = (ctx: Context) =>
    t('admin.droneLogs.locker', {
      label: ctx.lockerInfo?.code ? ctx.lockerInfo.code : `#${ctx.lockerId}`,
    });

  const boxLabel = (ctx: Context) =>
    ctx.boxNumber
      ? t('admin.droneLogs.boxNumber', { n: ctx.boxNumber })
      : ctx.compartmentId
        ? t('admin.droneLogs.boxId', { id: ctx.compartmentId })
        : null;

  /// Bên gửi: hiển thị nổi bật, có liên kết.
  const renderSender = (device: Device, ctx: Context) => {
    if (device === 'LOCKER' && ctx.lockerId) {
      const box = boxLabel(ctx);
      return (
        <div className="flex items-center gap-1.5 text-[11px]">
          <Link
            to={`/admin/lockers/${ctx.lockerId}`}
            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
            title={t('admin.droneLogs.lockerLinkTitle')}
          >
            <Boxes className="w-3 h-3" />
            <span>{lockerLabel(ctx)}</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-70" />
          </Link>
          {box && (
            <span
              className="inline-flex items-center px-1.5 rounded bg-muted text-foreground font-mono text-[10px]"
              title={
                ctx.compartmentId
                  ? ctx.boxNumber
                    ? t('admin.droneLogs.boxTitleWithNumber', { id: ctx.compartmentId, n: ctx.boxNumber })
                    : t('admin.droneLogs.boxTitle', { id: ctx.compartmentId })
                  : undefined
              }
            >
              {box}
            </span>
          )}
        </div>
      );
    }
    if (device === 'DRONE' && ctx.droneCode) {
      return (
        <Link
          to={ctx.droneUnitId ? `/admin/drones/${ctx.droneUnitId}` : '/admin/drones'}
          className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
          title={
            ctx.droneUnitId
              ? t('admin.droneLogs.droneLinkTitle', { code: ctx.droneCode, id: ctx.droneUnitId })
              : t('admin.droneLogs.droneListTitle', { code: ctx.droneCode })
          }
        >
          <DroneIcon className="w-3 h-3" />
          <span>{ctx.droneCode}</span>
          <ExternalLink className="w-2.5 h-2.5 opacity-70" />
        </Link>
      );
    }
    if (device === 'BACKEND') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-300">
          <Server className="w-3 h-3" />
          {t('admin.droneLogs.party.system')}
        </span>
      );
    }
    return (
      <span className="text-[11px] text-muted-foreground">
        {device === 'LOCKER' ? t('admin.droneLogs.party.locker') : t('admin.droneLogs.party.drone')}
      </span>
    );
  };

  /// Tên bên nhận (chữ nhỏ dưới bên gửi).
  const recipientName = (device: Device, ctx: Context) => {
    if (device === 'BACKEND') return t('admin.droneLogs.party.system');
    if (device === 'DRONE') return ctx.droneCode || t('admin.droneLogs.party.drone');
    if (!ctx.lockerId) return t('admin.droneLogs.party.locker');
    const box = boxLabel(ctx);
    return box ? `${lockerLabel(ctx)} · ${box}` : lockerLabel(ctx);
  };

  // Nhãn đọc được cho mã sự kiện giao thức drone ↔ tủ; mã gốc nằm ở tooltip để đối chiếu log thiết bị.
  const renderEventBadge = (type: string) => {
    const label = t(`admin.droneLogs.event.${type}`, { defaultValue: type });
    const tone = EVENT_TONE[type];
    return tone ? (
      <Badge className={`${tone} text-white text-[11px]`} title={type}>
        {label}
      </Badge>
    ) : (
      <Badge variant="outline" className="text-[11px]" title={type}>
        {label}
      </Badge>
    );
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'SUCCESS':
      case 'PROCESSED':
        return (
          <Badge
            variant="outline"
            className="text-emerald-600 border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-[11px]"
          >
            <CheckCircle2 className="w-3 h-3 mr-1" /> {t('common.success')}
          </Badge>
        );
      case 'PROCESSING':
      case 'PENDING':
        return (
          <Badge
            variant="outline"
            className="text-amber-600 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-[11px]"
          >
            <Clock className="w-3 h-3 mr-1" /> {t('admin.lockers.logs.result.pending')}
          </Badge>
        );
      case 'IGNORED':
        return (
          <Badge variant="outline" className="text-muted-foreground text-[11px]">
            <MinusCircle className="w-3 h-3 mr-1" /> {t('admin.droneLogs.status.ignored')}
          </Badge>
        );
      case 'REJECTED':
      case 'FAILED':
      case 'ERROR':
      case 'ABORTED':
        return (
          <Badge
            variant="outline"
            className="text-rose-600 border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-[11px]"
          >
            <XCircle className="w-3 h-3 mr-1" />{' '}
            {status === 'REJECTED' ? t('admin.droneLogs.status.rejected') : t('admin.droneLogs.status.error')}
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-[11px]">
            {status}
          </Badge>
        );
    }
  };

  const renderLogRow = (
    group: DroneCommLogGroup,
    log: DroneLockerCommLog,
    nested: boolean,
    finalByCommand?: Map<string, 'SUCCESS' | 'FAILED'>
  ) => {
    const ctx = contextOf(group, log);
    const sender = senderOf(log);
    const recipient = recipientOf(log, sender);
    const isErr = isDroneCommLogError(log);

    return (
      <tr
        key={log.id}
        className={`hover:bg-muted/30 transition-colors align-middle ${nested ? 'bg-sky-50/40 dark:bg-sky-950/10' : ''}`}
      >
        {/* 1. Thời gian */}
        <td
          className={`py-3 pl-10 pr-3 whitespace-nowrap ${
            nested
              ? 'shadow-[inset_3px_0_0_0_var(--color-sky-200)] dark:shadow-[inset_3px_0_0_0_var(--color-sky-900)]'
              : ''
          }`}
        >
          <div className="font-mono text-[11px] text-foreground font-medium">{formatDateTime(log.timestamp)}</div>
        </td>

        {/* 2. Đối tượng: bên GỬI thông điệp, chữ nhỏ bên dưới là bên NHẬN */}
        <td className="py-3 px-3 whitespace-nowrap">
          <div className="space-y-0.5">
            {renderSender(sender, ctx)}
            {recipient && (
              <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <CornerDownRight className="w-2.5 h-2.5" />
                <span>{t('admin.droneLogs.sentTo', { name: recipientName(recipient, ctx) })}</span>
              </div>
            )}
          </div>
        </td>

        {/* 3. Sự kiện */}
        <td className="py-3 px-3 whitespace-nowrap">{renderEventBadge(log.eventType)}</td>

        {/* 4. Nội dung thông điệp — "mã ArUco #N" hiển thị trong badge */}
        <td className="py-3 px-3 min-w-[260px]">
          <div className="flex items-start gap-1.5">
            {isErr ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
            ) : (
              <MessageSquareText className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              {log.errorCode && isErr && (
                <span className="inline-block font-mono text-[10px] font-semibold px-1.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 mr-1">
                  {log.errorCode}
                </span>
              )}
              <div
                className={`text-xs leading-relaxed break-words ${
                  isErr ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-foreground'
                }`}
              >
                <MessageWithArucoBadges text={describeDroneCommLog(log)} />
              </div>
            </div>
          </div>
        </td>

        {/* 5. Trạng thái */}
        <td className="py-3 px-3 whitespace-nowrap">{renderStatusBadge(statusOf(log, finalByCommand))}</td>
      </tr>
    );
  };

  /// Cột 2 của dòng nhóm: đơn / lượt thử, bên dưới là drone → tủ · ô.
  const renderGroupSubject = (group: DroneCommLogGroup) => {
    const ctx = contextOf(group);
    const box = boxLabel(ctx);
    const orderId = group.orderId;
    return (
      <div className="space-y-0.5">
        {group.category === 'ORDER' && orderId ? (
          <Link
            to={`/admin/orders/${orderId}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
            title={t('admin.droneLogs.orderLinkTitle')}
          >
            <Package className="w-3 h-3" />
            {ctx.orderInfo?.orderCode ?? orderBriefs.get(orderId)?.orderCode ?? `#${orderId}`}
            <ExternalLink className="w-2.5 h-2.5 opacity-70" />
          </Link>
        ) : group.category === 'LID_TEST' ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
            <FlaskConical className="w-3 h-3 text-amber-500" />
            {box ? t('admin.droneLogs.group.lidRunBox', { box }) : t('admin.droneLogs.group.lidRun')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
            {group.category === 'SERVO_TEST' ? (
              <RotateCw className="w-3 h-3 text-sky-600 dark:text-sky-400" />
            ) : (
              <Layers className="w-3 h-3 text-muted-foreground" />
            )}
            {group.category === 'SERVO_TEST'
              ? t('admin.droneLogs.group.servoRun')
              : t('admin.droneLogs.group.otherSession')}
          </span>
        )}
        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
          {ctx.droneCode && (
            <span className="inline-flex items-center gap-1 font-mono">
              <DroneIcon className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
              {ctx.droneCode}
            </span>
          )}
          {group.category !== 'SERVO_TEST' && ctx.lockerId && (
            <>
              {ctx.droneCode && <ArrowRight className="w-2.5 h-2.5 opacity-60" />}
              <span className="inline-flex items-center gap-1">
                <Boxes className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-400" />
                {lockerLabel(ctx)}
                {box && group.category !== 'LID_TEST' ? ` · ${box}` : ''}
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderGroup = (group: DroneCommLogGroup) => {
    const { latest } = group;
    if (!latest) return null;
    if (!isExpandable(group)) return renderLogRow(group, latest, false);

    const expanded = expandedKeys.has(group.key);
    const sameDay = formatDate(group.firstAt) === formatDate(group.lastAt);
    const single = group.messageCount <= 1;
    const startedAt = parseBackendDateTime(group.firstAt);
    const endedAt = parseBackendDateTime(group.lastAt);
    const duration = !single && startedAt && endedAt ? durationLabel(endedAt.getTime() - startedAt.getTime()) : null;

    return (
      <React.Fragment key={group.key}>
        <tr
          className="bg-muted/40 hover:bg-muted/60 cursor-pointer select-none align-middle"
          onClick={() => toggle(group.key)}
          aria-expanded={expanded}
          data-tour={group.key === expandableKeys[0] ? 'drone-logs-first-group' : undefined}
        >
          {/* 1. Thời gian: bắt đầu → mới nhất, bên dưới là ngày và tổng thời gian */}
          <td className="py-2.5 pl-4 pr-3 whitespace-nowrap shadow-[inset_3px_0_0_0_var(--color-sky-500)]">
            <div className="flex items-center gap-2">
              {expanded ? (
                <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
              )}
              <div className="space-y-0.5 font-mono">
                <div className="text-[11px] font-medium text-foreground">
                  {single
                    ? formatTime(group.lastAt)
                    : sameDay
                      ? `${formatTime(group.firstAt)} → ${formatTime(group.lastAt)}`
                      : formatDateTime(group.firstAt)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {sameDay
                    ? [formatDate(group.lastAt), duration].filter(Boolean).join(' · ')
                    : `→ ${formatDateTime(group.lastAt)}`}
                </div>
              </div>
            </div>
          </td>

          {/* 2. Đơn / lượt thử */}
          <td className="py-2.5 px-3 whitespace-nowrap">{renderGroupSubject(group)}</td>

          {/* 3. Sự kiện mới nhất */}
          <td className="py-2.5 px-3 whitespace-nowrap">{renderEventBadge(latest.eventType)}</td>

          {/* 4. Nội dung mới nhất, bên dưới là số thông điệp và số lỗi */}
          <td className="py-2.5 px-3 min-w-[260px]">
            <div className="flex items-start gap-1.5">
              <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p
                  className="text-xs leading-relaxed text-foreground line-clamp-1"
                  title={describeDroneCommLog(latest)}
                >
                  <span className="text-muted-foreground">{t('admin.droneLogs.group.latest')} </span>
                  {describeDroneCommLog(latest)}
                </p>
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <span>{t('admin.droneLogs.group.messageCount', { count: group.messageCount })}</span>
                  {group.errorCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                      <span className="text-muted-foreground">·</span>
                      <AlertTriangle className="w-2.5 h-2.5" />
                      {t('admin.droneLogs.group.errorCount', { count: group.errorCount })}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </td>

          {/* 5. Trạng thái mới nhất */}
          <td className="py-2.5 px-3 whitespace-nowrap">{renderStatusBadge(statusOf(latest))}</td>
        </tr>
        {expanded && (
          <GroupLogs
            groupKey={group.key}
            filter={filter}
            render={(log, finalByCommand) => renderLogRow(group, log, true, finalByCommand)}
          />
        )}
      </React.Fragment>
    );
  };

  return (
    <Card data-tour="drone-logs-table">
      <CardHeader className="py-3 px-4 border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-500" />
            {t(`admin.droneLogs.listTitles.${category}`, { total })}
          </CardTitle>
          {expandableKeys.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setExpandedKeys(allExpanded ? new Set() : new Set(expandableKeys))}
              data-tour="drone-logs-expand"
            >
              {allExpanded ? (
                <ChevronsDownUp className="w-3.5 h-3.5 mr-1" />
              ) : (
                <ChevronsUpDown className="w-3.5 h-3.5 mr-1" />
              )}
              {allExpanded ? t('admin.droneLogs.group.collapseAll') : t('admin.droneLogs.group.expandAll')}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground">
              <tr>
                <th className="py-2.5 pl-10 pr-3 text-left font-semibold whitespace-nowrap">{t('common.time')}</th>
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">
                  {t(`admin.droneLogs.subjectColumn.${category}`)}
                </th>
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">
                  {t('admin.droneLogs.col.event')}
                </th>
                <th className="py-2.5 px-3 text-left font-semibold">{t('admin.droneLogs.col.message')}</th>
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">{t('common.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={COLUMNS} className="py-8 text-center text-muted-foreground">
                    <AppLoading size={72} message={t('admin.droneLogs.loading')} />
                  </td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS} className="py-8 text-center text-muted-foreground">
                    {t('admin.droneLogs.empty')}
                  </td>
                </tr>
              ) : (
                groups.map(renderGroup)
              )}
            </tbody>
          </table>
        </div>

        <StandalonePagination
          pageIndex={page}
          pageSize={pageSize}
          pageCount={totalPages}
          totalRows={total}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
          className="border-t border-border px-4 py-3"
        />
      </CardContent>
    </Card>
  );
}

/// Các thông điệp của một nhóm đang mở.
function GroupLogs({
  groupKey,
  filter,
  render,
}: {
  groupKey: string;
  filter: DroneCommLogFilter;
  render: (log: DroneLockerCommLog, finalByCommand: Map<string, 'SUCCESS' | 'FAILED'>) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const { data, isLoading } = useGetDroneCommLogGroupLogsQuery(
    { key: groupKey, ...filter },
    { pollingInterval: POLL_MS }
  );
  const logs = useMemo<DroneLockerCommLog[]>(() => data?.data ?? [], [data]);
  const finalByCommand = useMemo(() => finalStatusByCommand(logs), [logs]);

  if (isLoading) {
    return (
      <tr>
        <td colSpan={COLUMNS} className="py-3 pl-10 text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {t('admin.droneLogs.loading')}
          </span>
        </td>
      </tr>
    );
  }
  return <>{logs.map((log) => render(log, finalByCommand))}</>;
}
