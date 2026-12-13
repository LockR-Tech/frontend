import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppLoading } from "~/components/ui/app-loading";
import { useTranslation } from "react-i18next";
import {
  History,
  Camera,
  User,
  Clock,
  FileText,
  MapPin,
  Boxes,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Shield,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Badge } from "~/components/ui/badge";
import { PhotoGallery, type GalleryPhoto } from "~/components/shared/media";
import {
  useGetReportLogsQuery,
  useGetMaintenanceReportsQuery,
  useGetStaffLockersQuery,
  type LockerReportResponse,
  type RepairLogResponse,
} from "~/stores/apis/admin/lockerOps";
import type { AttachmentStage } from "~/stores/apis/media";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import { formatDateTime as formatDT } from "~/lib/datetime";
import {
  ATTACHMENT_STAGES,
  STAGE_LABELS,
  calculateDurationText as calcDuration,
  isDroneReport,
} from "./maintenancePhotos";
import { ReportPhotoGroups } from "./ReportPhotoGroups";
import { DroneOrdersByTicket } from "../drone-orders/HomePickupPanels";

// Thẻ đầu ghi chú do trang tự gắn. Chuỗi tiếng Việt là mã nội bộ (logic tô màu dò theo nó);
// chỉ nhãn hiển thị được dịch qua TAG_LABEL_KEYS. Thẻ khác lấy nguyên từ ghi chú của server.
const FIELD_NOTE_TAG = "[GHI CHÚ HIỆN TRƯỜNG]";
const ACCEPTED_TAG = "[NGHIỆM THU THÀNH CÔNG]";
const ADDITIONAL_INFO_TAG = "[BỔ SUNG THÔNG TIN]";
const SCENE_CONFIRM_TAG = "[XÁC NHẬN HIỆN TRƯỜNG]";
const PROGRESS_TAG = "[TIẾN ĐỘ SỬA CHỮA]";
const EMERGENCY_OPEN_TAG = "[MỞ KHẨN CẤP]";
const EMERGENCY_OPEN_NEW_BOX_TAG = "[MỞ KHẨN CẤP Ô MỚI]";
const BOX_RELOCATED_TAG = "[ĐIỀU CHUYỂN Ô]";
const HANDOVER_TAG = "[BÀN GIAO TRỰC TIẾP]";
const HUB_ESCROW_TAG = "[NIÊM PHONG VỀ HUB]";
const LOCK_CONFIRM_TAG = "[XÁC NHẬN & KHÓA Ô]";
const ON_SITE_CHECK_TAG = "[KIỂM TRA HIỆN TRƯỜNG]";
const TAG_LABEL_KEYS: Record<string, string> = {
  [FIELD_NOTE_TAG]: "admin.maintenance.ui.repairTag.fieldNote",
  "[ON-SITE NOTE]": "admin.maintenance.ui.repairTag.fieldNote",
  [ACCEPTED_TAG]: "admin.maintenance.ui.repairTag.accepted",
  "[INSPECTION PASSED]": "admin.maintenance.ui.repairTag.accepted",
  [ADDITIONAL_INFO_TAG]: "admin.maintenance.ui.repairTag.additionalInfo",
  "[BÁO LẠI]": "admin.maintenance.ui.repairTag.additionalInfo",
  "[REPORTED AGAIN]": "admin.maintenance.ui.repairTag.additionalInfo",
  "[ADDITIONAL INFO]": "admin.maintenance.ui.repairTag.additionalInfo",
  [SCENE_CONFIRM_TAG]: "admin.maintenance.ui.repairTag.sceneConfirm",
  "[ON-SITE CONFIRMATION]": "admin.maintenance.ui.repairTag.sceneConfirm",
  [PROGRESS_TAG]: "admin.maintenance.ui.repairTag.progress",
  "[REPAIR PROGRESS]": "admin.maintenance.ui.repairTag.progress",
  [EMERGENCY_OPEN_TAG]: "admin.maintenance.ui.repairTag.emergencyOpen",
  "[EMERGENCY OPEN]": "admin.maintenance.ui.repairTag.emergencyOpen",
  [EMERGENCY_OPEN_NEW_BOX_TAG]: "admin.maintenance.ui.repairTag.emergencyOpenNewBox",
  "[EMERGENCY OPEN NEW BOX]": "admin.maintenance.ui.repairTag.emergencyOpenNewBox",
  [BOX_RELOCATED_TAG]: "admin.maintenance.ui.repairTag.boxRelocated",
  "[BOX RELOCATED]": "admin.maintenance.ui.repairTag.boxRelocated",
  [HANDOVER_TAG]: "admin.maintenance.ui.repairTag.handover",
  "[HANDED OVER IN PERSON]": "admin.maintenance.ui.repairTag.handover",
  [HUB_ESCROW_TAG]: "admin.maintenance.ui.repairTag.hubEscrow",
  "[SEALED TO HUB]": "admin.maintenance.ui.repairTag.hubEscrow",
  [LOCK_CONFIRM_TAG]: "admin.maintenance.ui.repairTag.lockAndConfirm",
  "[CONFIRMED & BOX LOCKED]": "admin.maintenance.ui.repairTag.lockAndConfirm",
  [ON_SITE_CHECK_TAG]: "admin.maintenance.ui.repairTag.onSiteCheck",
  "[ON-SITE CHECK]": "admin.maintenance.ui.repairTag.onSiteCheck",
};

const STAGE_AUTO_LOG_NOTE: Record<Exclude<AttachmentStage, "REPORT">, { tag: string; noteKey: string }> = {
  INSPECTION: { tag: SCENE_CONFIRM_TAG, noteKey: "admin.maintenance.repairLog.autoSceneConfirmNote" },
  PROGRESS: { tag: PROGRESS_TAG, noteKey: "admin.maintenance.repairLog.autoProgressNote" },
  RESOLUTION: { tag: ACCEPTED_TAG, noteKey: "admin.maintenance.repairLog.autoResolutionNote" },
};

const LOG_STAGE_VISUAL: Record<AttachmentStage, { icon: typeof Camera; color: string }> = {
  REPORT: { icon: Camera, color: "text-rose-600 dark:text-rose-400" },
  INSPECTION: { icon: ShieldCheck, color: "text-amber-600 dark:text-amber-400" },
  PROGRESS: { icon: Wrench, color: "text-blue-600 dark:text-blue-400" },
  RESOLUTION: { icon: CheckCircle2, color: "text-emerald-600 dark:text-emerald-400" },
};

/// Nút "Nhật ký" + hộp thoại đầy đủ thông tin phiếu (Chế độ xem Quản trị viên - Read-only):
/// - Chi tiết phiếu: Kiosk, ô tủ, nội dung khách báo, KTV phụ trách, các mốc thời gian SLA
/// - Nhật ký xử lý từng bước (work-log) với ảnh trong quá trình sửa do KTV cập nhật trên Mobile
export function RepairLogDialog({
  reportId,
  title,
  technicianName,
  lockerTechnicianName,
  report,
  open: controlledOpen,
  onOpenChange,
  onNavigateAway,
  hideTrigger = false,
  "data-tour": tourId,
}: {
  reportId: number;
  title: string;
  technicianName?: string;
  lockerTechnicianName?: string;
  report?: LockerReportResponse;
  /** Trang tự điều khiển việc mở (vào bằng link `?reportId=`); bỏ trống thì nút tự mở. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Đóng dialog mà không reset query params (khi bấm link điều hướng sang phiếu bảo trì). */
  onNavigateAway?: () => void;
  /** Chỉ hiện hộp thoại, không vẽ nút. */
  hideTrigger?: boolean;
  /** Neo hướng dẫn trên màn hình (data-tour) cho nút mở — chỉ gắn ở dòng đầu danh sách. */
  "data-tour"?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [activeSection, setActiveSection] = useState<"info" | "logs">("info");

  const { data, isLoading } = useGetReportLogsQuery(reportId, {
    skip: !open,
    refetchOnMountOrArgChange: true,
    pollingInterval: open ? 15000 : 0,
  });
  const { data: allReportsData } = useGetMaintenanceReportsQuery(undefined, { skip: !open });
  const { data: usersData } = useGetAllUsersQuery({ page: 0, size: 1000 }, { skip: !open });
  const { data: staffLockersData } = useGetStaffLockersQuery(undefined, {
    skip: !open || Boolean(lockerTechnicianName),
  });

  const logs = data?.data ?? [];
  const eff = allReportsData?.data?.find((r) => r.id === reportId) ?? report;

  const rawUsers = usersData?.data as unknown;
  const userList: any[] = useMemo(
    () =>
      Array.isArray(rawUsers)
        ? rawUsers
        : (rawUsers as { content?: any[] })?.content ?? [],
    [rawUsers]
  );

  const userNames = useMemo(() => {
    const map: Record<number, string | undefined> = {};
    for (const u of userList) {
      if (u?.id != null) {
        map[u.id] = u.fullName || u.name;
      }
    }
    return map;
  }, [userList]);

  const resolvedLockerTechName =
    lockerTechnicianName ??
    (eff?.lockerId != null && eff?.category !== "DRONE" && eff?.droneUnitId == null
      ? (() => {
          const l = staffLockersData?.data?.find((x) => x.id === eff.lockerId);
          if (!l?.assignedTechnicianId) return undefined;
          const u = userList.find((x) => x.id === l.assignedTechnicianId);
          return l.assignedTechnicianName || u?.fullName || u?.name || t("admin.maintenance.techFallback", { id: l.assignedTechnicianId });
        })()
      : undefined);

  // Đồng bộ card ngoài với tab Nhật ký KTV: các ảnh KTV (INSPECTION / PROGRESS / RESOLUTION)
  // tải lên khi chưa nhập ghi chú (repairLogId == null) vẫn hiện đúng mốc thời gian trong nhật ký.
  const timelineEntries = useMemo<RepairLogResponse[]>(() => {
    const linkedIds = new Set<number>();
    for (const l of logs) {
      for (const a of l.attachments ?? []) {
        linkedIds.add(a.id);
      }
    }
    const unlinkedByGroup = new Map<string, NonNullable<LockerReportResponse["attachments"]>>();
    for (const a of eff?.attachments ?? []) {
      if (a.repairLogId != null || linkedIds.has(a.id) || a.stage === "REPORT") continue;
      const groupKey = `${a.stage}:${a.uploadedByUserId ?? "unknown"}`;
      const existing = unlinkedByGroup.get(groupKey) ?? [];
      existing.push(a);
      unlinkedByGroup.set(groupKey, existing);
    }
    const synthetic: RepairLogResponse[] = [];
    let synIdx = 1;
    for (const [, atts] of unlinkedByGroup) {
      const sorted = [...atts].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
      const first = sorted[0];
      const stage = first.stage as Exclude<AttachmentStage, "REPORT">;
      const autoMeta = STAGE_AUTO_LOG_NOTE[stage] ?? STAGE_AUTO_LOG_NOTE.INSPECTION;
      synthetic.push({
        id: -synIdx++,
        reportId,
        actorUserId: first.uploadedByUserId ?? eff?.assignedToUserId ?? null,
        note: `${autoMeta.tag} ${t(autoMeta.noteKey)}`,
        createdAt: first.createdAt || first.capturedAt || eff?.createdAt || "",
        attachments: sorted,
      });
    }
    return [...logs, ...synthetic].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
  }, [eff?.assignedToUserId, eff?.attachments, eff?.createdAt, logs, reportId, t]);

  // Mỗi dòng nhật ký ghi đúng người thao tác (KTV, admin gia hạn SLA…), không gán hết cho KTV phụ trách
  const actorName = (actorUserId: number | null) => {
    if (actorUserId == null) return t("common.system");
    const u = userList.find((x) => x.id === actorUserId);
    return u?.fullName || u?.name || t("admin.maintenance.repairLog.userFallback", { id: actorUserId });
  };

  const reporterUser = eff?.userId ? userList.find((u) => u.id === eff.userId) : undefined;
  const assignedUser = eff?.assignedToUserId ? userList.find((u) => u.id === eff.assignedToUserId) : undefined;
  const routedUser = eff?.routedToUserId ? userList.find((u) => u.id === eff.routedToUserId) : undefined;

  // Chỉ để gắn nhãn người báo theo vai trò — trạng thái/người phụ trách lấy từ status + assignedToUserId
  const isReporterTech = Boolean(
    reporterUser?.roles?.some((role: any) => {
      const r = typeof role === "string" ? role : role?.name || role?.roleName || "";
      // Khớp cả LOCKER_TECHNICIAN lẫn DRONE_TECHNICIAN.
      return r.includes("TECHNICIAN");
    })
  );

  const effectiveAssignedAt = eff?.assignedAt;
  const effectiveStatus = eff?.status;

  const effectiveTechnicianName =
    technicianName ??
    (assignedUser?.fullName || assignedUser?.name) ??
    (eff?.assignedToUserId ? t("admin.maintenance.techFallback", { id: eff.assignedToUserId }) : undefined);

  // Phiếu OPEN chưa ai nhận: chờ KTV phụ trách tủ, hoặc đã báo mọi KTV tủ (routedToUserId = null)
  const routingText =
    eff?.status !== "OPEN" || eff?.routedToUserId === undefined
      ? t("common.unassigned")
      : eff.routedToUserId === null
        ? t("admin.maintenance.routing.allNotified")
        : t("admin.maintenance.routing.awaitingNamed", {
            name: routedUser?.fullName || routedUser?.name || t("admin.maintenance.techFallback", { id: eff.routedToUserId }),
          });

  // Nhật ký cũ (trước khi có Cloudinary) dán link ảnh vào cuối ghi chú
  const extractImages = (content?: string | null) => {
    if (!content) return [];
    const urlRegex = /(https?:\/\/[^\s]+\.(?:png|jpg|jpeg|gif|webp|svg)|data:image\/[a-zA-Z]+;base64,[^\s]+)/gi;
    return content.match(urlRegex) || [];
  };

  const stripImages = (content?: string | null) => {
    if (!content) return "";
    return content.replace(/\[Ảnh đính kèm\]\n(https?:\/\/[^\n]+\n?)*/g, "").trim();
  };

  const logPhotoGroups = (
    log: RepairLogResponse
  ): Array<{ key: string; stage: AttachmentStage | "LEGACY"; label: string; photos: GalleryPhoto[] }> => {
    if (log.attachments?.length) {
      const byStage = new Map<AttachmentStage, NonNullable<RepairLogResponse["attachments"]>>();
      for (const a of log.attachments) {
        const list = byStage.get(a.stage) ?? [];
        list.push(a);
        byStage.set(a.stage, list);
      }
      return ATTACHMENT_STAGES.filter((st) => (byStage.get(st)?.length ?? 0) > 0).map((stage) => {
        const items = byStage.get(stage)!;
        return {
          key: `stage-${log.id}-${stage}`,
          stage,
          label: t("admin.maintenance.photos.gallery.stageCount", {
            stage: STAGE_LABELS[stage],
            count: items.length,
          }),
          photos: items.map((a, idx) => ({
            key: `att-${a.id}`,
            url: a.url,
            thumbnailUrl: a.thumbnailUrl,
            alt: t("admin.maintenance.repairLog.photoAlt", { index: idx + 1, id: Math.abs(log.id) }),
            caption: a.caption,
            time: formatDT(a.capturedAt || a.createdAt),
            meta: t("admin.maintenance.repairLog.timeMeta", { time: formatDT(a.capturedAt || a.createdAt) }),
            badge: t("common.photoNumber", { index: idx + 1 }),
            deletable: false,
          })),
        };
      });
    }
    const legacy = extractImages(log.note);
    if (!legacy.length) return [];
    return [
      {
        key: `legacy-${log.id}`,
        stage: "LEGACY",
        label: t("admin.maintenance.repairLog.progressPhotos", { count: legacy.length }),
        photos: legacy.map((url, idx) => ({
          key: `legacy-${log.id}-${idx}`,
          url,
          alt: t("admin.maintenance.repairLog.photoAlt", { index: idx + 1, id: Math.abs(log.id) }),
          time: formatDT(log.createdAt),
          meta: t("admin.maintenance.repairLog.legacyMeta", { time: formatDT(log.createdAt) }),
          badge: t("common.photoNumber", { index: idx + 1 }),
          deletable: false,
        })),
      },
    ];
  };

  return (
    <>
      {!hideTrigger && (
        <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setOpen(true)} data-tour={tourId}>
          <FileText className="w-3.5 h-3.5 text-indigo-600" />
          {t("admin.maintenance.repairLog.button")}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
          {/* Header */}
          <DialogHeader className="px-5 pt-4 pb-2 border-b border-border/60">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base font-semibold flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                {t("admin.maintenance.repairLog.title", { id: reportId, title: eff?.title ?? title })}
              </DialogTitle>
            </div>
            {/* Section switcher */}
            <div className="flex gap-1 mt-2" data-tour="repair-log-sections">
              <button
                type="button"
                onClick={() => setActiveSection("info")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  activeSection === "info"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                <FileText className="inline w-3 h-3 mr-1" />
                {t("admin.maintenance.repairLog.detailTab")}
              </button>
              <button
                type="button"
                onClick={() => setActiveSection("logs")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  activeSection === "logs"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                <History className="inline w-3 h-3 mr-1" />
                {t("admin.maintenance.repairLog.logsTab", { count: timelineEntries.length })}
              </button>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3" data-tour="repair-log-body">
            {open && <DroneOrdersByTicket ticketId={reportId} />}
            {/* ── SECTION: Chi tiết phiếu ── */}
            {activeSection === "info" && (
              <div className="space-y-3">
                {/* Report meta */}
                <div className="p-3.5 rounded-xl border border-border/70 bg-muted/30 space-y-3 text-xs">
                  {/* Status & Kiosk header */}
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-foreground">
                          RPT-{eff?.id ?? reportId} · {eff?.title ?? title}
                        </span>
                        {effectiveStatus === "RESOLVED" ? (
                          <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-semibold">
                            {t("admin.maintenance.status.resolved")}
                          </Badge>
                        ) : effectiveStatus === "IN_PROGRESS" ? (
                          <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-300 text-[10px] font-semibold">
                            {t("admin.maintenance.status.inProgress")}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-semibold">
                            {t("admin.maintenance.status.openAwaitingTech")}
                          </Badge>
                        )}
                        {eff?.blocksLocker && eff.status !== "RESOLVED" && (
                          <Badge variant="outline" className="bg-rose-100 text-rose-800 border-rose-300 font-semibold text-[10px]">
                            {t("admin.maintenance.reports.blocksLocker")}
                          </Badge>
                        )}
                        {eff?.scheduleId != null && (
                          <button
                            type="button"
                            onClick={() => {
                              const targetPath = `${isDroneReport(eff) ? "/admin/drone-maintenance" : "/admin/kiosk-maintenance"}?tab=schedules&scheduleId=${eff.scheduleId}`;
                              if (onNavigateAway) {
                                onNavigateAway();
                              } else {
                                setInnerOpen(false);
                              }
                              navigate(targetPath);
                            }}
                            title={t("admin.maintenance.reports.fromScheduleHint", { id: eff.scheduleId })}
                            className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-100 hover:border-sky-400 transition-colors cursor-pointer"
                          >
                            <span>{t("admin.maintenance.reports.fromScheduleCode", { id: eff.scheduleId })}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </button>
                        )}
                        {eff?.overdue && (
                          <Badge variant="outline" className="bg-rose-100 text-rose-800 border-rose-300 font-semibold text-[10px]">
                            {t("admin.maintenance.status.overdueSla")}
                          </Badge>
                        )}
                        {eff?.orderId != null && (
                          <button
                            type="button"
                            onClick={() => {
                              if (onNavigateAway) {
                                onNavigateAway();
                              } else {
                                setInnerOpen(false);
                              }
                              navigate(`/admin/orders/${eff.orderId}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors cursor-pointer"
                          >
                            <span>{eff.orderCode || `#${eff.orderId}`}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                        <span className="font-medium text-foreground">
                          {eff?.lockerName ?? `Kiosk #${eff?.lockerId ?? "—"}`}
                          {eff?.lockerCode ? ` (${eff.lockerCode})` : ""}
                        </span>
                        {eff?.boxNumber != null && (
                          <span className="text-foreground font-semibold">
                            · {t("admin.maintenance.boxNumber", { number: eff.boxNumber })} {eff?.cellType ? `(${eff.cellType})` : ""}
                          </span>
                        )}
                      </p>
                      {eff?.lockerAddress && (
                        <p className="text-[11px] text-muted-foreground pl-5 mt-0.5">{eff.lockerAddress}</p>
                      )}
                    </div>
                  </div>

                  {/* User report content */}
                  <div className="space-y-1.5 pt-2 border-t border-border/50">
                    <span className="text-muted-foreground font-medium flex items-center gap-1">
                      <User className="w-3.5 h-3.5" /> {t("admin.maintenance.repairLog.reportedContent")}
                    </span>
                    <p className="text-foreground bg-muted/50 p-2.5 rounded-md border border-border/50 leading-relaxed">
                      {eff?.description || t("admin.maintenance.repairLog.noDescription")}
                    </p>
                    {eff && (
                      <ReportPhotoGroups
                        report={eff}
                        variant="stacked"
                        userNames={userNames}
                        canManage={false}
                      />
                    )}
                  </div>

                  {/* Timestamps & Personnel grid */}
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-border/50">
                    <div>
                      <p className="text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" /> {t("admin.maintenance.repairLog.createdAt")}</p>
                      <p className="font-mono text-foreground font-medium">{formatDT(eff?.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground flex items-center gap-1"><User className="w-3 h-3" /> {t("admin.maintenance.repairLog.assignedTech")}</p>
                      <p className="font-medium text-foreground">
                        {effectiveTechnicianName ? (
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                            {effectiveTechnicianName}
                          </span>
                        ) : eff?.status === "OPEN" && eff?.routedToUserId == null && resolvedLockerTechName ? (
                          <span>
                            <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                              {resolvedLockerTechName}
                            </span>{" "}
                            <span className="text-xs text-muted-foreground">
                              {t("admin.maintenance.routing.offDutyNote")}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{routingText}</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" /> {t("admin.maintenance.repairLog.assignedAt")}</p>
                      <p className="font-mono text-foreground font-medium">
                        {effectiveAssignedAt ? formatDT(effectiveAssignedAt) : t("common.unassigned")}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" /> {t("admin.maintenance.repairLog.slaDue")}</p>
                      <p className={`font-mono font-semibold ${eff?.overdue ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`}>
                        {eff?.slaDueAt ? formatDT(eff.slaDueAt) : t("admin.maintenance.repairLog.slaDefault")}
                        {eff?.overdue ? t("admin.maintenance.repairLog.overdueSuffix") : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" /> {t("admin.maintenance.labels.completedAt")}</p>
                      <p className={`font-mono font-medium ${eff?.resolvedAt ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                        {eff?.resolvedAt
                          ? formatDT(eff.resolvedAt)
                          : effectiveStatus === "RESOLVED"
                            ? t("admin.maintenance.status.resolved")
                            : t("admin.maintenance.status.inProgress")}
                      </p>
                    </div>
                    {eff?.resolvedAt && (effectiveAssignedAt || eff?.createdAt) && (
                      <div>
                        <p className="text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" /> {t("admin.maintenance.repairLog.duration")}</p>
                        <p className="font-bold text-foreground">
                          {calcDuration(effectiveAssignedAt || eff?.createdAt, eff.resolvedAt)}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Reporter info */}
                  {(eff?.reporterName || eff?.reporterPhone) && (
                    <div className="pt-2 border-t border-border/50 flex items-center gap-2 text-[11px] flex-wrap">
                      <span className="text-muted-foreground">{t("admin.maintenance.repairLog.reporter")}</span>
                      <span className="font-medium text-foreground">
                        {[eff?.reporterName, eff?.reporterPhone].filter(Boolean).join(" · ")}
                      </span>
                      {isReporterTech && (
                        <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[10px] py-0 px-1.5 font-semibold">
                          {t("admin.maintenance.repairLog.reporterIsTech")}
                        </Badge>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── SECTION: Nhật ký KTV ── */}
            {activeSection === "logs" && (
              <>
                <div className="space-y-3">
                  {isLoading ? (
                    <AppLoading size={80} message={t("admin.maintenance.repairLog.loading")} className="py-6" />
                  ) : timelineEntries.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <History className="w-8 h-8 text-muted-foreground/40 mx-auto" />
                      <p className="text-sm font-semibold text-foreground">{t("admin.maintenance.repairLog.empty")}</p>
                      <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                        {t("admin.maintenance.repairLog.emptyDesc")}
                      </p>
                    </div>
                  ) : (
                    timelineEntries.map((l) => {
                      const photoGroups = logPhotoGroups(l);
                      let displayNote = l.attachments?.length ? l.note : stripImages(l.note);
                      if (displayNote) {
                        displayNote = displayNote.replace(/^\[(?:SỬA TẠI CHỖ THÀNH CÔNG|XỬ LÝ TẠI CHỖ)\]/i, FIELD_NOTE_TAG);
                        if (!displayNote.startsWith("[") && l.attachments?.some((a) => a.stage === "RESOLUTION")) {
                          displayNote = `${ACCEPTED_TAG} ${displayNote}`;
                        }
                      }
                      const isSlaExtension = displayNote?.includes("[GIA HẠN SLA]");
                      const match = displayNote?.match(/^(\[[^\]]+\])\s*([\s\S]*)$/);
                      const tag = match ? match[1] : null;
                      const restText = match ? match[2] : displayNote;
                      const upperTag = tag ? tag.toUpperCase() : "";
                      let tagBadgeClass = "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-900/60 dark:text-slate-300";
                      if (upperTag.includes("MỞ KHẨN CẤP Ô MỚI") || upperTag.includes("EMERGENCY OPEN NEW BOX")) {
                        tagBadgeClass = "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-700";
                      } else if (upperTag.includes("MỞ KHẨN CẤP") || upperTag.includes("EMERGENCY OPEN")) {
                        tagBadgeClass = "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700";
                      } else if (upperTag.includes("ĐIỀU CHUYỂN") || upperTag.includes("BOX RELOCATED")) {
                        tagBadgeClass = "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700";
                      } else if (upperTag.includes("BÀN GIAO") || upperTag.includes("HANDED OVER")) {
                        tagBadgeClass = "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700";
                      } else if (upperTag.includes("NIÊM PHONG") || upperTag.includes("SEALED TO HUB")) {
                        tagBadgeClass = "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700";
                      } else if (upperTag.includes("XÁC NHẬN & KHÓA") || upperTag.includes("CONFIRMED & BOX LOCKED")) {
                        tagBadgeClass = "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700";
                      } else if (upperTag.includes("NGHIỆM THU") || upperTag.includes("THÀNH CÔNG") || upperTag.includes("ACCEPTANCE") || upperTag.includes("INSPECTION PASSED")) {
                        tagBadgeClass = "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700";
                      } else if (upperTag.includes("HIỆN TRƯỜNG") || upperTag.includes("KIỂM TRA") || upperTag.includes("ON-SITE")) {
                        tagBadgeClass = "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700";
                      } else if (upperTag.includes("TIẾN ĐỘ") || upperTag.includes("PROGRESS")) {
                        tagBadgeClass = "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-700";
                      } else if (upperTag.includes("BỔ SUNG") || upperTag.includes("BÁO LẠI") || upperTag.includes("ADDITIONAL") || upperTag.includes("REPORTED AGAIN")) {
                        tagBadgeClass = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
                      } else if (upperTag.includes("GIA HẠN")) {
                        tagBadgeClass = "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700";
                      }
                      return (
                        <div
                          key={l.id}
                          className={`rounded-xl border p-3.5 space-y-2 ${
                            isSlaExtension
                              ? "border-amber-300/80 bg-amber-50/25 dark:bg-amber-950/20 dark:border-amber-800"
                              : "border-border/70 bg-muted/30"
                          }`}
                        >
                          {isSlaExtension && (
                            <div className="flex items-center gap-1.5 pb-1 border-b border-amber-200/50">
                              <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-300 font-semibold text-[10px] gap-1 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                                <Clock className="w-3 h-3" />
                                {t("admin.maintenance.repairLog.slaExtensionApproved")}
                              </Badge>
                            </div>
                          )}
                          {/* Note text & tag */}
                          {tag && !isSlaExtension ? (
                            <div className="space-y-1">
                              <Badge variant="outline" className={`font-bold text-[10.5px] px-2 py-0.5 ${tagBadgeClass}`}>
                                {TAG_LABEL_KEYS[tag.toUpperCase()] ? t(TAG_LABEL_KEYS[tag.toUpperCase()]) : tag}
                              </Badge>
                              {restText && (
                                <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">{restText}</p>
                              )}
                            </div>
                          ) : (
                            <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">{displayNote}</p>
                          )}

                          {/* Ảnh gắn với dòng nhật ký — hiển thị đúng stage thay vì gộp chung "trong quá trình sửa" */}
                          {photoGroups.length > 0 && (
                            <div className="pt-2 border-t border-border/50 space-y-2.5">
                              {photoGroups.map((group) => {
                                const stageStyle =
                                  group.stage !== "LEGACY"
                                    ? LOG_STAGE_VISUAL[group.stage]
                                    : { icon: Camera, color: "text-indigo-500" };
                                const StageIcon = stageStyle.icon;
                                return (
                                  <div key={group.key}>
                                    <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1 mb-2">
                                      <StageIcon className={`w-3.5 h-3.5 ${stageStyle.color}`} />
                                      {group.label}
                                    </span>
                                    <PhotoGallery
                                      photos={group.photos}
                                      title={t("admin.maintenance.repairLog.galleryTitle", { title })}
                                      thumbClassName="w-20 h-20 rounded-lg border-border bg-slate-100"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Timestamp + actor */}
                          <p className="text-[11px] text-muted-foreground font-mono flex items-center justify-between pt-1 border-t border-border/40">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDT(l.createdAt)}
                            </span>
                            <span className="font-semibold text-foreground">
                              {actorName(l.actorUserId)}
                            </span>
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Read-only notification banner */}
                <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground flex-wrap gap-2">
                  <span className="flex items-center gap-1.5 italic">
                    <Shield className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    {t("admin.maintenance.repairLog.readOnly")}
                  </span>
                  {timelineEntries.length > 0 && (
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {t("admin.maintenance.repairLog.steps", { count: timelineEntries.length })}
                    </Badge>
                  )}
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
