import { baseApi } from '../../baseAPi';
import {
  ADMIN_ENDPOINTS,
  LOCKER_TECHNICIAN_ENDPOINTS,
} from '../../../constants';
import type { ApiResponse } from '../../../types';
import type {
  AttachmentStage,
  ReportAttachmentRequest,
  ReportAttachmentResponse,
} from '../media';

// ---- Types mirroring locker-service Phase 1/2 DTOs ----

export interface CellResponse {
  id: number;
  boxNumber: number;
  size: string | null;
  cellType: 'DRONE' | 'STANDARD' | 'XL' | string;
  rowIndex: number | null;
  colIndex: number | null;
  status: 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'FAULT' | string;
  faultReason: string | null;
  doorOpen?: boolean;
  hwState?: string | null;
  isDrone?: boolean;
  arucoDictionary?: string | null;
  arucoMarkerId?: number | null;
  arucoMarkerSizeCm?: number | null;
  arucoAssignedAt?: string | null;
  arucoAssignedBy?: number | null;
  active?: boolean;
  preFaultStatus?: string | null;
  hasOpenReport?: boolean;
  openReportCount?: number;
}

export interface BoxAccessLogResponse {
  id: number;
  boxId: number;
  lockerId?: number | null;
  orderId?: number | null;
  actorUserId?: number | null;
  credentialType: string;
  result: string;
  message?: string | null;
  createdAt: string;
}

export interface LockerLayoutResponse {
  lockerId: number;
  code: string;
  name: string;
  status: string;
  landingPad: boolean;
  landingMarkerId: string | null;
  totalCells: number;
  availableCells: number;
  faultCells: number;
  cells: CellResponse[];
}

export interface LockerStatsResponse {
  lockerId: number;
  code: string;
  name: string;
  status: string;
  landingPad: boolean;
  totalCells: number;
  availableCells: number;
  reservedCells: number;
  occupiedCells: number;
  faultCells: number;
  utilization: number;
  openReports: number;
}

export interface FaultCellResponse {
  lockerId: number;
  lockerCode: string | null;
  lockerName: string | null;
  lockerAddress: string | null;
  lockerLatitude: number | null;
  lockerLongitude: number | null;
  boxId: number;
  boxNumber: number;
  cellType: string;
  rowIndex: number | null;
  colIndex: number | null;
  faultReason: string | null;
  openReportId: number | null;
}

/** Nhóm tài sản của phiếu — backend suy từ nguồn báo (ô, drone, bãi đáp, cả tủ). */
export type ReportCategory = 'BOX' | 'DRONE' | 'LANDING_PAD' | 'LOCKER';

export interface LockerReportResponse {
  id: number;
  lockerId: number;
  boxId: number | null;
  userId: number;
  title: string;
  description: string;
  /** Nguồn sự thật duy nhất cùng `assignedToUserId` — không suy KTV từ tên/người báo nữa. */
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | string;
  assignedToUserId: number | null;
  assignedAt: string | null;
  resolvedByUserId: number | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt?: string | null;
  lockerCode: string | null;
  lockerName: string | null;
  lockerAddress: string | null;
  lockerLatitude: number | null;
  lockerLongitude: number | null;
  boxNumber: number | null;
  cellType: string | null;
  slaHours: number | null;
  slaDueAt: string | null;
  overdue: boolean | null;
  slaExtendedHours?: number;
  slaExtensionReason?: string | null;
  reporterName: string | null;
  reporterPhone: string | null;
  /** Ảnh theo stage (REPORT/INSPECTION/PROGRESS/RESOLUTION) — backend cũ có thể chưa trả. */
  attachments?: ReportAttachmentResponse[];
  // Các trường luồng KTV tủ — backend cũ chưa trả (undefined), khác với null
  category?: ReportCategory | string | null;
  /** Phiếu đưa cả tủ vào MAINTENANCE; đóng phiếu chặn cuối cùng thì tủ tự mở lại. */
  blocksLocker?: boolean | null;
  /** Phiếu OPEN đang chờ KTV này nhận (KTV phụ trách tủ); null = đã báo mọi KTV tủ. */
  routedToUserId?: number | null;
  /** Phiếu tự sinh từ lần kiểm tra định kỳ KHÔNG ĐẠT của lịch này. */
  scheduleId?: number | null;
  /** Drone gắn với phiếu; null với sự cố Kiosk/ô tủ. */
  droneUnitId?: number | null;
  droneCode?: string | null;
  /** Mã sự cố tuỳ chỉnh (ví dụ: "DRN-DROP-2026-001" cho sự cố rơi drone, khác với "RPT-{id}" thông thường) */
  reportCode?: string | null;
  /** Đánh dấu sự cố rơi drone khẩn cấp */
  isDroneDrop?: boolean | null;
  dropLatitude?: number | null;
  dropLongitude?: number | null;
  orderCode?: string | null;
  orderId?: number | null;
  incidentCode?: string | null;
  ticketType?: string | null;
  /** Họ tên KTV đang giữ phiếu. */
  assignedToTechnicianName?: string | null;
  /** Phiếu STORAGE_RETRIEVAL: mã OTP mở ô (null khi đã lấy hàng), hạn mã, mốc đã lấy hàng. */
  retrievalCode?: string | null;
  retrievalCodeExpiresAt?: string | null;
  retrievedAt?: string | null;
  /** KTV xin chuyển giao, chờ admin giao KTV khác. */
  transferRequestedAt?: string | null;
  transferRequestedByUserId?: number | null;
  transferReason?: string | null;
}

/** Tủ ở góc nhìn nhân sự (`/api/admin/lockers/**`) — kèm KTV phụ trách. */
export interface StaffLockerResponse {
  id: number;
  storeId: number | null;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE' | 'DISCONNECTED' | string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  landingPad: boolean | null;
  landingMarkerId: string | null;
  totalBoxes: number | null;
  /** = 0 khi tủ MAINTENANCE/INACTIVE (tủ không nhận đơn). */
  availableBoxes: number | null;
  assignedTechnicianId: number | null;
  assignedTechnicianName: string | null;
  /** Tủ nhận đơn mới: đang hoạt động VÀ có KTV phụ trách (F3-G16). Backend cũ chưa có. */
  acceptingOrders?: boolean | null;
  orderPauseReason?: string | null;
}

export interface ExtendSlaRequest {
  extensionHours: number;
  reason?: string;
}

export interface BatchDeleteReportsRequest {
  reportIds?: number[];
  deleteAll?: boolean;
  category?: 'LOCKER' | 'DRONE' | 'KIOSK' | string;
  /** Bắt buộc: lý do xoá mềm lưu cùng từng phiếu. */
  reason: string;
}

export interface CreateLockerReportRequest {
  lockerId: number;
  title: string;
  description: string;
  blocking?: boolean;
  boxId?: number;
  ticketType?: string;
  attachments?: ReportAttachmentRequest[];
}

export interface RepairLogResponse {
  id: number;
  reportId: number;
  actorUserId: number | null;
  note: string;
  createdAt: string;
  /** Ảnh stage PROGRESS gắn với dòng nhật ký này. */
  attachments?: ReportAttachmentResponse[];
}

/** Body tuỳ chọn khi hoàn tất phiếu: ảnh sẽ lưu stage RESOLUTION trước khi đóng phiếu. */
export interface ResolveReportBody {
  note?: string;
  attachments?: ReportAttachmentRequest[];
}

export interface AddReportAttachmentsRequest {
  reportId: number;
  stage: AttachmentStage;
  /** Có note ⇒ backend tạo 1 dòng nhật ký và gắn ảnh vào đó. */
  note?: string;
  attachments: ReportAttachmentRequest[];
}

const resolveBody = ({ note, attachments }: ResolveReportBody) => {
  const trimmed = note?.trim();
  if (!trimmed && !attachments?.length) return undefined;
  return {
    ...(trimmed ? { note: trimmed } : {}),
    ...(attachments?.length ? { attachments } : {}),
  };
};

export interface MaintenanceScheduleRequest {
  lockerId?: number;
  droneUnitId?: number;
  title: string;
  intervalDays: number;
  assignedTechnicianId?: number | null;
  priority?: string;
  description?: string;
  checklist?: string;
  firstDueDate?: string;
  locationNote?: string;
  scheduledTimeSlot?: string;
  putInMaintenance?: boolean;
  endDate?: string;
}

export type ScheduleLifecycleStatus = "ONGOING" | "UPCOMING" | "ENDED";

export interface MaintenanceScheduleResponse {
  id: number;
  lockerId: number;
  lockerName: string | null;
  lockerCode: string | null;
  title: string;
  intervalDays: number;
  lastDoneAt: string | null;
  nextDueAt: string | null;
  active: boolean | null;
  due: boolean | null;
  droneUnitId?: number | null;
  droneCode?: string | null;
  assignedTechnicianId?: number | null;
  assignedTechnicianName?: string | null;
  priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT" | string | null;
  description?: string | null;
  checklist?: string | null;
  storeId?: number | null;
  address?: string | null;
  locationNote?: string | null;
  scheduledTimeSlot?: string | null;
  /** Server tách `checklist` theo dòng hoặc ';' — dùng mảng này, không tự tách chuỗi. */
  checklistItems?: string[];
  lastResult?: "PASSED" | "FAILED" | null;
  /** Lần kiểm tra KHÔNG ĐẠT đang chờ phiếu này; hạn kế tiếp chỉ dời khi phiếu được hoàn tất. */
  pendingReportId?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  lifecycleStatus?: ScheduleLifecycleStatus | string | null;
  awaitingAdminReview?: boolean | null;
  latestLogId?: number | null;
  inspectionInProgress?: boolean | null;
  pendingReportStatus?: string | null;
  reassignedToOther?: boolean | null;
  /** Kỳ hiện tại đến hạn hôm nay (ngày VN) và chưa được kiểm tra. */
  dueToday?: boolean | null;
  /** Kỳ hiện tại đã quá hạn mà chưa ai kiểm tra — chỉ lúc này Admin mới được đổi KTV cho riêng kỳ đó. */
  overdue?: boolean | null;
  overdueDays?: number | null;
  /** KTV được Admin giao thay riêng kỳ quá hạn hiện tại (null = KTV phụ trách thiết bị tự làm). */
  substituteTechnicianId?: number | null;
  substituteTechnicianName?: string | null;
  substituteAssignedAt?: string | null;
  substituteReason?: string | null;
  viewerRole?: "ADMIN" | "PRIMARY" | "SUBSTITUTE" | "FORMER" | string | null;
  /** Lịch đã bị Admin xoá: luôn ở nhóm "Đã kết thúc", kèm thời điểm, người xoá và lý do. */
  deleted?: boolean | null;
  deletedAt?: string | null;
  deletedReason?: string | null;
  deletedByName?: string | null;
}

export interface PagedMaintenanceSchedulesResponse {
  content: MaintenanceScheduleResponse[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  awaitingReviewCount?: number;
  ongoingCount: number;
  upcomingCount: number;
  endedCount: number;
  deviceCounts?: Record<string, number>;
  technicianCounts?: Record<string, number>;
  deviceTotalCount?: number;
  technicianTotalCount?: number;
  /** Card "Đến hạn hôm nay / Quá hạn". */
  dueOrOverdueCount?: number;
  overdueCount?: number;
  /** Trong nhóm "Đã kết thúc": số lịch Admin đã xoá. */
  deletedCount?: number;
}

export interface StationDroneAllocationResponse {
  lockerId: number | null;
  lockerName: string;
  lockerCode: string | null;
  totalActiveDrones: number;
  maxConcurrentMaintenance: number;
  drones: Array<{
    droneUnitId: number;
    droneCode: string;
    status: string | null;
    scheduledDates: string[];
  }>;
  busyDays: Array<{
    date: string;
    droneCodes: string[];
    maintenanceCount: number;
    availableCount: number;
  }>;
  conflictDays: Array<{
    date: string;
    otherDroneCodes: string[];
  }>;
  blocked: boolean;
  warningMessage: string | null;
  suggestedStartDate: string | null;
}

export type InspectionItemVerdict = "PASS" | "FAIL" | "NA";

/** Kết quả một mục checklist khi hoàn tất lần kiểm tra. */
export interface InspectionItemResult {
  label: string;
  result: InspectionItemVerdict;
  note?: string | null;
  photoUrls?: string[];
}

export interface CompleteScheduleRequest {
  /** Có `items` ⇒ phải đủ đúng `checklistItems` của lịch; server tự suy ĐẠT/KHÔNG ĐẠT. */
  items?: InspectionItemResult[];
  /** Admin ghi biên bản hộ KTV; bỏ trống ⇒ server ghi tài khoản đang đăng nhập. */
  technicianId?: number;
  technicianName?: string;
  /** Chỉ dùng khi không gửi `items` (lịch không có checklist): PASSED | FAILED. */
  status?: "PASSED" | "ATTENTION" | "DEFECT_DETECTED" | "FAILED" | string;
  note?: string;
  photoUrls?: string[];
  /** @deprecated server tự ghi kết quả từ `items`. */
  checklistResults?: string;
  /** @deprecated server bỏ qua — KHÔNG ĐẠT luôn mở phiếu. */
  autoCreateReport?: boolean;
  /** Ô hỏng (thuộc tủ của lịch) khi KHÔNG ĐẠT — ô chuyển FAULT. */
  faultBoxId?: number;
  faultReason?: string;
  /** Tuỳ chọn khi QTV đánh giá KHÔNG ĐẠT: giao phiếu khắc phục / leo thang cho KTV khác. */
  reassignTechnicianId?: number | null;
}

export interface AdminRejectionRoundEntry {
  round: number;
  reviewerId?: number | null;
  reviewerName?: string | null;
  rejectedAt?: string | null;
  reason?: string | null;
  failedItems?: string[];
  reportId?: number | null;
  reassignedTechnicianId?: number | null;
  reassignedTechnicianName?: string | null;
  escalated?: boolean;
}

export interface MaintenanceInspectionLogResponse {
  id: number;
  scheduleId: number;
  lockerId?: number | null;
  lockerName?: string | null;
  lockerCode?: string | null;
  droneUnitId?: number | null;
  droneCode?: string | null;
  technicianId?: number | null;
  technicianName?: string | null;
  /** Bản ghi mới: PASSED/FAILED; ATTENTION/DEFECT_DETECTED chỉ còn ở dữ liệu cũ. */
  status: "PASSED" | "ATTENTION" | "DEFECT_DETECTED" | "FAILED" | string;
  note?: string | null;
  photoUrls?: string[];
  /** Bản ghi mới: JSON `InspectionItemResult[]`; dữ liệu cũ: văn bản tự do. */
  checklistResults?: string | null;
  createdReportId?: number | null;
  createdAt: string;
  createdReportStatus?: string | null;
  adminReviewerId?: number | null;
  adminReviewerName?: string | null;
  adminStatus?: "PASSED" | "FAILED" | string | null;
  adminNote?: string | null;
  adminPhotoUrls?: string[];
  adminChecklistResults?: string | null;
  adminReviewedAt?: string | null;
  /** Lý do chuyển kết quả chung về Đạt sau khi KTV xử lý xong phiếu sự cố liên quan. */
  remediationReason?: string | null;
  remediatedAt?: string | null;
  /** Biên bản do KTV thay thế (Admin giao riêng kỳ quá hạn) thực hiện. */
  substitutionId?: number | null;
  bySubstitute?: boolean | null;
  /** Số lần QTV đã từ chối nghiệm thu cho lượt kiểm tra này (tối đa 2; lần 2 leo thang). */
  adminRejectionCount?: number | null;
  /** Mã phiếu sự cố mới do QTV mở khi từ chối nghiệm thu vòng 1 (tách khỏi createdReportId của KTV). */
  adminCreatedReportId?: number | null;
  adminCreatedReportStatus?: string | null;
  /** true khi QTV từ chối lần 2 ⇒ đã leo thang thành sự cố khẩn cấp độc lập. */
  escalated?: boolean | null;
  escalatedReportId?: number | null;
  escalatedReportStatus?: string | null;
  /** Chuỗi JSON danh sách các vòng từ chối của QTV (`AdminRejectionRoundEntry[]`). */
  adminRejectionHistory?: string | null;
}

export interface DroneMaintenanceHistoryResponse {
  droneUnitId: number;
  droneCode: string;
  completedMaintenance: MaintenanceInspectionLogResponse[];
  resolvedIncidents: LockerReportResponse[];
}

export interface DeviceStatusResponse {
  id: number;
  deviceId: string;
  lockerId: number | null;
  status: string;
  lastSeenAt: string | null;
}

/** Kết quả thử một ô khi gán bộ điều khiển (iot/{mac}/setup/result — ADR-0008). */
export interface GatewaySetupLocker {
  slotIndex: number;
  boxId?: number | null;
  row: number;
  column: number;
  testResult: 'OK' | 'FAIL' | string;
  hwState: string;
  responseTimeMs?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface GatewaySetupResult {
  commandId: string;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED' | string;
  summary?: { total: number; totalOk: number; totalFail: number; duration: number };
  lockers?: GatewaySetupLocker[];
  errorMessage?: string | null;
}

/** Bộ điều khiển tủ (Pi) — iot-service `GatewayDeviceResponse`. */
export interface GatewayDeviceResponse {
  id: number;
  macAddress: string;
  hardware: string | null;
  firmwareVersion: string | null;
  slaveId: number | null;
  availableSlots: number | null;
  /** Tủ Pi tự báo đang phục vụ (đã setup hoặc LOCKER_ID trong .env của Pi). */
  reportedLockerId: number | null;
  /** Tủ admin gán. */
  lockerId: number | null;
  online: boolean;
  setupStatus: 'NONE' | 'PENDING' | 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CLEARED' | string;
  setupProgress: string | null;
  setupResult: GatewaySetupResult | null;
  setupRequestedAt: string | null;
  setupFinishedAt: string | null;
  lastSeenAt: string | null;
  ipAddress?: string | null;
}

export interface TechnicianRatingItem {
  id: number;
  reportId: number;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface TechnicianPerformanceResponse {
  technicianId: number;
  totalAssigned: number;
  inProgress: number;
  resolved: number;
  overdue: number;
  penaltyLevel: 'NORMAL' | 'WARNING' | 'RESTRICTED' | 'SUSPENDED';
  penaltyReason: string;
  ratingCount: number;
  averageRating: number;
  ratings: TechnicianRatingItem[];
}

export interface BatchCreateBoxesRequest {
  boxes?: Array<{
    boxNumber: number;
    size?: string;
    status?: string;
    cellType?: string;
    rowIndex?: number;
    colIndex?: number;
  }>;
  startBoxNumber?: number;
  count?: number;
  size?: string;
  status?: string;
  cellType?: string;
  startRowIndex?: number;
  startColIndex?: number;
}

export interface BatchDeleteBoxesRequest {
  boxIds?: number[];
  boxNumbers?: number[];
  deleteAll?: boolean;
  reason: string;
}

export interface TechnicianPresenceResponse {
  userId: number;
  userName?: string;
  technicianType?: 'LOCKER_TECHNICIAN' | 'DRONE_TECHNICIAN' | string;
  onDuty: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  headingDeg?: number | null;
  speedMs?: number | null;
  altitudeM?: number | null;
  batteryLevel?: number | null;
  deviceInfo?: string | null;
  shiftStartedAt?: string | null;
  shiftEndedAt?: string | null;
  lastLocatedAt?: string | null;
  updatedAt?: string | null;
}

/** iot-service BleTestGrantResponse — tên/email ghép từ danh sách người dùng của admin. */
export interface BleTestGrantResponse {
  lockerId: number;
  userId: number;
  grantedBy: number | null;
  createdAt: string;
}

const TAG = 'Lockers' as const;

export const lockerOpsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getLockerStats: builder.query<ApiResponse<LockerStatsResponse[]>, void>({
      query: () => '/api/admin/lockers/stats',
      providesTags: [TAG],
    }),

    getLockerLayout: builder.query<ApiResponse<LockerLayoutResponse>, number>({
      query: (lockerId) => `/api/lockers/${lockerId}/layout`,
      providesTags: (_r, _e, id) => [{ type: TAG, id }, TAG],
    }),

    // Tủ góc nhìn admin — có KTV phụ trách (API công khai /api/lockers/{id} để null)
    getStaffLocker: builder.query<ApiResponse<StaffLockerResponse>, number>({
      query: (lockerId) => `/api/admin/lockers/${lockerId}`,
      providesTags: (_r, _e, id) => [{ type: TAG, id }],
    }),

    // Danh sách tủ kèm KTV phụ trách cho admin/KTV (hỗ trợ lọc theo technicianId / storeId)
    getStaffLockers: builder.query<ApiResponse<StaffLockerResponse[]>, { technicianId?: number; storeId?: number } | void>({
      query: (params) => ({
        url: '/api/admin/lockers',
        params: params || {},
      }),
      providesTags: (result) =>
        result?.data
          ? [...result.data.map(({ id }) => ({ type: TAG, id })), TAG]
          : [TAG],
    }),

    // technicianId = null ⇒ bỏ gán, phiếu mới của tủ báo mọi KTV tủ
    assignLockerTechnician: builder.mutation<
      ApiResponse<StaffLockerResponse>,
      { lockerId: number; technicianId: number | null }
    >({
      query: ({ lockerId, technicianId }) => ({
        url: `/api/admin/lockers/${lockerId}/technician`,
        method: 'PUT',
        body: { technicianId },
      }),
      // Phiếu OPEN chưa ai nhận của tủ được định tuyến lại ⇒ danh sách phiếu (tag chung) cũng đổi
      invalidatesTags: [TAG],
    }),

    // Cập nhật vị trí và toạ độ GPS tủ (thử endpoint location trước, fallback về updateLocker)
    updateLockerLocation: builder.mutation<
      ApiResponse<StaffLockerResponse>,
      { lockerId: number; latitude: number | null; longitude: number | null; address?: string }
    >({
      async queryFn(args, _queryApi, _extraOptions, baseQuery) {
        const locRes = await baseQuery({
          url: `/api/admin/lockers/${args.lockerId}/location`,
          method: 'PUT',
          body: {
            latitude: args.latitude,
            longitude: args.longitude,
            address: args.address,
          },
        });
        if (!locRes.error) {
          return { data: locRes.data as ApiResponse<StaffLockerResponse> };
        }

        const currentRes = await baseQuery(`/api/admin/lockers/${args.lockerId}`);
        if (currentRes.error) {
          return { error: currentRes.error };
        }
        const currentLocker = (currentRes.data as any)?.data;
        const updateRes = await baseQuery({
          url: `/api/admin/lockers/${args.lockerId}`,
          method: 'PUT',
          body: {
            storeId: currentLocker?.storeId ?? 1,
            code: currentLocker?.code ?? '',
            name: currentLocker?.name ?? '',
            status: currentLocker?.status,
            address: args.address ?? currentLocker?.address,
            latitude: args.latitude,
            longitude: args.longitude,
          },
        });
        if (updateRes.error) {
          return { error: updateRes.error };
        }
        return { data: updateRes.data as ApiResponse<StaffLockerResponse> };
      },
      invalidatesTags: (_r, _e, { lockerId }) => [{ type: TAG, id: lockerId }, TAG],
    }),

    getFaultCells: builder.query<ApiResponse<FaultCellResponse[]>, void>({
      query: () => '/api/locker-technician/faults',
      providesTags: [TAG],
    }),

    getMaintenanceReports: builder.query<ApiResponse<LockerReportResponse[]>, void>({
      query: () => '/api/locker-technician/reports',
      providesTags: [TAG],
    }),

    claimReport: builder.mutation<ApiResponse<LockerReportResponse>, number>({
      query: (reportId) => ({
        url: `/api/locker-technician/reports/${reportId}/claim`,
        method: 'PUT',
      }),
      invalidatesTags: [TAG],
    }),

    resolveReport: builder.mutation<
      ApiResponse<LockerReportResponse>,
      { reportId: number } & ResolveReportBody
    >({
      query: ({ reportId, ...body }) => ({
        url: LOCKER_TECHNICIAN_ENDPOINTS.REPORT_RESOLVE(reportId),
        method: 'PUT',
        body: resolveBody(body),
      }),
      invalidatesTags: [TAG],
    }),

    // Admin đóng phiếu ở mọi trạng thái, tuỳ chọn kèm ghi chú + ảnh nghiệm thu
    resolveAdminReport: builder.mutation<
      ApiResponse<LockerReportResponse>,
      { reportId: number } & ResolveReportBody
    >({
      query: ({ reportId, ...body }) => ({
        url: ADMIN_ENDPOINTS.REPORT_RESOLVE(reportId),
        method: 'PUT',
        body: resolveBody(body),
      }),
      invalidatesTags: [TAG, 'NotificationStats'],
    }),

    // ---- Ảnh phiếu sự cố (docs/01-overview/media-storage.md §4.2) ----
    getMaintenanceReport: builder.query<ApiResponse<LockerReportResponse>, number>({
      query: (reportId) => LOCKER_TECHNICIAN_ENDPOINTS.REPORT_DETAIL(reportId),
      providesTags: (_r, _e, id) => [{ type: TAG, id: `report-${id}` }],
    }),

    getMaintenanceReportAttachments: builder.query<
      ApiResponse<ReportAttachmentResponse[]>,
      { reportId: number; stage?: AttachmentStage }
    >({
      query: ({ reportId, stage }) => ({
        url: LOCKER_TECHNICIAN_ENDPOINTS.REPORT_ATTACHMENTS(reportId),
        params: stage ? { stage } : undefined,
      }),
      providesTags: (_r, _e, { reportId }) => [{ type: TAG, id: `attachments-${reportId}` }],
    }),

    getAdminReportAttachments: builder.query<ApiResponse<ReportAttachmentResponse[]>, number>({
      query: (reportId) => ADMIN_ENDPOINTS.REPORT_ATTACHMENTS(reportId),
      providesTags: (_r, _e, id) => [{ type: TAG, id: `attachments-${id}` }],
    }),

    // Admin gắn ảnh mọi stage, mọi trạng thái phiếu
    addAdminReportAttachments: builder.mutation<
      ApiResponse<ReportAttachmentResponse[]>,
      AddReportAttachmentsRequest
    >({
      query: ({ reportId, stage, note, attachments }) => ({
        url: ADMIN_ENDPOINTS.REPORT_ATTACHMENTS(reportId),
        method: 'POST',
        body: { stage, ...(note?.trim() ? { note: note.trim() } : {}), attachments },
      }),
      // Danh sách phiếu (attachments[]) + nhật ký (khi có note) đều phải làm mới
      invalidatesTags: [TAG],
    }),

    deleteAdminReportAttachment: builder.mutation<
      ApiResponse<void>,
      { reportId: number; attachmentId: number }
    >({
      query: ({ reportId, attachmentId }) => ({
        url: ADMIN_ENDPOINTS.REPORT_ATTACHMENT_BY_ID(reportId, attachmentId),
        method: 'DELETE',
      }),
      invalidatesTags: [TAG],
    }),

    reportBoxFault: builder.mutation<ApiResponse<CellResponse>, { boxId: number; reason: string }>({
      query: ({ boxId, reason }) => ({
        url: `/api/boxes/${boxId}/fault`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: [TAG],
    }),

    clearBoxFault: builder.mutation<ApiResponse<CellResponse>, number>({
      query: (boxId) => ({
        url: `/api/locker-technician/boxes/${boxId}/clear-fault`,
        method: 'POST',
      }),
      invalidatesTags: [TAG],
    }),

    // L5 — vòng đời ô: ngưng dùng / vệ sinh / khôi phục
    setBoxOutOfService: builder.mutation<
      ApiResponse<CellResponse>,
      { boxId: number; reason?: string }
    >({
      query: ({ boxId, reason }) => ({
        url: `/api/locker-technician/boxes/${boxId}/out-of-service`,
        method: 'POST',
        body: reason ? { reason } : undefined,
      }),
      invalidatesTags: [TAG],
    }),

    setBoxCleaning: builder.mutation<ApiResponse<CellResponse>, number>({
      query: (boxId) => ({
        url: `/api/locker-technician/boxes/${boxId}/cleaning`,
        method: 'POST',
      }),
      invalidatesTags: [TAG],
    }),

    returnBoxToService: builder.mutation<ApiResponse<CellResponse>, number>({
      query: (boxId) => ({
        url: `/api/locker-technician/boxes/${boxId}/return-to-service`,
        method: 'POST',
      }),
      invalidatesTags: [TAG],
    }),

    // Emergency override: open a box without the customer's PIN/QR. Always
    // audited (credential MASTER) by iot-service's box_access_logs.
    forceOpenBox: builder.mutation<ApiResponse<Record<string, unknown>>, number>({
      query: (boxId) => ({
        url: `/api/locker-technician/boxes/${boxId}/force-open`,
        method: 'POST',
      }),
      invalidatesTags: [TAG],
    }),

// Admin assign ArUco marker to DRONE box
    assignArucoMarker: builder.mutation<ApiResponse<CellResponse>, { boxId: number }>({
      query: ({ boxId }) => ({
        url: `/api/admin/lockers/boxes/${boxId}/assign-aruco`,
        method: 'POST',
      }),
      invalidatesTags: [TAG],
    }),

    // Admin unassign ArUco marker from box
    unassignArucoMarker: builder.mutation<ApiResponse<CellResponse>, { boxId: number }>({
      query: ({ boxId }) => ({
        url: `/api/admin/lockers/boxes/${boxId}/aruco`,
        method: 'DELETE',
      }),
      invalidatesTags: [TAG],
    }),

    // Admin add box to locker
    addBox: builder.mutation<
      ApiResponse<CellResponse>,
      {
        lockerId: number;
        boxNumber: number;
        size?: string;
        status?: string;
        cellType?: string;
        rowIndex?: number;
        colIndex?: number;
      }
    >({
      query: ({ lockerId, ...body }) => ({
        url: `/api/admin/lockers/${lockerId}/boxes`,
        method: 'POST',
        body: { lockerId, ...body },
      }),
      invalidatesTags: [TAG],
    }),

    // Admin batch add boxes to locker (tạo nhiều ô cùng lúc)
    addBoxesBatch: builder.mutation<
      ApiResponse<CellResponse[]>,
      { lockerId: number; data: BatchCreateBoxesRequest }
    >({
      query: ({ lockerId, data }) => ({
        url: `/api/admin/lockers/${lockerId}/boxes/batch`,
        method: 'POST',
        body: data,
      }),
      invalidatesTags: [TAG],
    }),

    // Admin update box (chỉnh sửa công năng, loại ô STANDARD / DRONE / XL, kích cỡ, vị trí)
    updateBox: builder.mutation<
      ApiResponse<CellResponse>,
      {
        boxId: number;
        boxNumber?: number;
        size?: string;
        cellType?: string;
        rowIndex?: number;
        colIndex?: number;
        description?: string;
        status?: string;
      }
    >({
      query: ({ boxId, ...body }) => ({
        url: `/api/admin/lockers/boxes/${boxId}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: [TAG],
    }),

    // Admin delete box by ID
    deleteBox: builder.mutation<ApiResponse<void>, { boxId: number; reason: string }>({
      query: ({ boxId, reason }) => ({
        url: `/api/admin/lockers/boxes/${boxId}`,
        method: 'DELETE',
        params: { reason },
      }),
      invalidatesTags: [TAG],
    }),

    // Admin delete box by box number in locker
    deleteBoxByNumber: builder.mutation<
      ApiResponse<void>,
      { lockerId: number; boxNumber: number; reason: string }
    >({
      query: ({ lockerId, boxNumber, reason }) => ({
        url: `/api/admin/lockers/${lockerId}/boxes/by-number/${boxNumber}`,
        method: 'DELETE',
        params: { reason },
      }),
      invalidatesTags: [TAG],
    }),

    // Admin batch delete boxes (xóa nhiều ô cùng lúc)
    deleteBoxesBatch: builder.mutation<
      ApiResponse<{ deletedCount: number }>,
      { lockerId: number; data: BatchDeleteBoxesRequest }
    >({
      query: ({ lockerId, data }) => ({
        url: `/api/admin/lockers/${lockerId}/boxes/batch-delete`,
        method: 'POST',
        body: data,
      }),
      invalidatesTags: [TAG],
    }),

    // Admin delete all boxes in locker (xóa tất cả các ô trong tủ)
    deleteAllBoxes: builder.mutation<
      ApiResponse<{ deletedCount: number }>,
      { lockerId: number; reason: string }
    >({
      query: ({ lockerId, reason }) => ({
        url: `/api/admin/lockers/${lockerId}/boxes/all`,
        method: 'DELETE',
        params: { reason },
      }),
      invalidatesTags: [TAG],
    }),

    // Access & audit logs for a locker
    getLockerAccessLogs: builder.query<ApiResponse<BoxAccessLogResponse[]>, number>({
      query: (lockerId) => `/api/admin/iot/lockers/${lockerId}/logs`,
      providesTags: (_r, _e, id) => [{ type: TAG, id: `logs-${id}` }],
    }),

    // L5 — nhật ký xử lý phiếu bảo trì (work-log)
    getReportLogs: builder.query<ApiResponse<RepairLogResponse[]>, number>({
      query: (reportId) => LOCKER_TECHNICIAN_ENDPOINTS.REPORT_LOGS(reportId),
      providesTags: (_r, _e, id) => [{ type: TAG, id: `logs-${id}` }],
    }),

    addReportLog: builder.mutation<
      ApiResponse<RepairLogResponse>,
      { reportId: number; note: string; attachments?: ReportAttachmentRequest[] }
    >({
      query: ({ reportId, note, attachments }) => ({
        url: LOCKER_TECHNICIAN_ENDPOINTS.REPORT_LOGS(reportId),
        method: 'POST',
        body: attachments?.length ? { note, attachments } : { note },
      }),
      // Có ảnh (stage PROGRESS) ⇒ attachments[] của phiếu trong danh sách cũng đổi
      invalidatesTags: (_r, _e, { reportId, attachments }) =>
        attachments?.length ? [TAG] : [{ type: TAG, id: `logs-${reportId}` }],
    }),

    // L5 — bảo trì phòng ngừa (lịch kiểm tra định kỳ), dùng bởi MaintenanceSchedules.tsx
    getMaintenanceSchedules: builder.query<
      ApiResponse<MaintenanceScheduleResponse[]>,
      {
        target?: 'LOCKER' | 'DRONE';
        status?: string;
        lockerId?: number;
        droneUnitId?: number;
      } | void
    >({
      query: (params) => ({
        url: '/api/maintenance/schedules',
        params: params || undefined,
      }),
      providesTags: [{ type: TAG, id: 'schedules' }],
    }),

    getPagedMaintenanceSchedules: builder.query<
      ApiResponse<PagedMaintenanceSchedulesResponse>,
      {
        target?: 'LOCKER' | 'DRONE';
        status?: 'AWAITING_REVIEW' | 'ONGOING' | 'UPCOMING' | 'ENDED' | 'ALL' | string;
        technicianId?: number;
        lockerId?: number;
        droneUnitId?: number;
        search?: string;
        page?: number;
        size?: number;
      }
    >({
      query: (params) => ({
        url: '/api/admin/lockers/schedules/paged',
        params,
      }),
      providesTags: [{ type: TAG, id: 'schedules' }],
    }),

    getDroneStationAllocation: builder.query<
      ApiResponse<StationDroneAllocationResponse>,
      {
        droneUnitId: number;
        startDate?: string;
        endDate?: string;
        intervalDays?: number;
        excludeScheduleId?: number;
      }
    >({
      query: (params) => ({
        url: '/api/admin/lockers/schedules/drone-station-allocation',
        params,
      }),
      providesTags: [{ type: TAG, id: 'schedules' }, 'Drones'],
    }),

    createMaintenanceSchedule: builder.mutation<
      ApiResponse<MaintenanceScheduleResponse>,
      MaintenanceScheduleRequest
    >({
      query: (body) => ({
        url: '/api/admin/lockers/schedules',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: TAG, id: 'schedules' }, TAG, 'Drones'],
    }),

    completeMaintenanceSchedule: builder.mutation<
      ApiResponse<MaintenanceScheduleResponse>,
      { id: number; data?: CompleteScheduleRequest } | number
    >({
      query: (arg) => {
        const id = typeof arg === 'number' ? arg : arg.id;
        const body = typeof arg === 'number' ? undefined : arg.data;
        return {
          url: `/api/maintenance/schedules/${id}/complete`,
          method: 'POST',
          body,
        };
      },
      // KHÔNG ĐẠT ⇒ server mở phiếu (và có thể đưa ô sang FAULT); ĐẠT ⇒ có thể mở lại tủ/drone
      invalidatesTags: (result) =>
        result?.data?.lastResult === 'FAILED'
          ? [TAG, 'Drones']
          : [{ type: TAG, id: 'schedules' }, { type: TAG, id: 'inspection-logs' }, TAG, 'Drones'],
    }),

    getScheduleInspectionLogs: builder.query<
      ApiResponse<MaintenanceInspectionLogResponse[]>,
      number
    >({
      query: (scheduleId) => `/api/maintenance/schedules/${scheduleId}/logs`,
      providesTags: [{ type: TAG, id: 'inspection-logs' }],
    }),

    getDroneMaintenanceHistory: builder.query<
      ApiResponse<DroneMaintenanceHistoryResponse>,
      number
    >({
      query: (droneUnitId) => `/api/admin/drones/${droneUnitId}/maintenance-history`,
      // 'Drones': KTV ghi bảo trì drone ⇒ tin DRONE trên kênh bảo trì làm mới tag Drones (không phải Lockers).
      providesTags: [{ type: TAG, id: 'drone-maintenance-history' }, 'Drones'],
    }),

    getAllInspectionLogs: builder.query<
      ApiResponse<MaintenanceInspectionLogResponse[]>,
      { lockerId?: number; technicianId?: number; droneUnitId?: number } | void
    >({
      query: (params) => ({
        url: '/api/maintenance/inspection-logs',
        params: params || undefined,
      }),
      providesTags: [{ type: TAG, id: 'inspection-logs' }],
    }),

    assignTechnicianToSchedule: builder.mutation<
      ApiResponse<MaintenanceScheduleResponse>,
      { id: number; technicianId: number | null; reason?: string | null }
    >({
      // Chỉ dùng cho kỳ đang QUÁ HẠN: giao KTV khác thực hiện riêng kỳ đó (KTV thiết bị giữ các kỳ sau).
      query: ({ id, technicianId, reason }) => ({
        url: `/api/admin/lockers/schedules/${id}/assign`,
        method: 'PUT',
        body: { technicianId, reason: reason ?? null },
      }),
      invalidatesTags: [{ type: TAG, id: 'schedules' }],
    }),

    updateMaintenanceSchedule: builder.mutation<
      ApiResponse<MaintenanceScheduleResponse>,
      { id: number; data: Partial<MaintenanceScheduleRequest> }
    >({
      query: ({ id, data }) => ({
        url: `/api/admin/lockers/schedules/${id}`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: [{ type: TAG, id: 'schedules' }],
    }),

    // Xoá mềm lịch bảo trì — backend bắt buộc lý do (DELETE_REASON_REQUIRED).
    deleteMaintenanceSchedule: builder.mutation<ApiResponse<void>, { id: number; reason: string }>({
      query: ({ id, reason }) => ({
        url: `/api/admin/lockers/schedules/${id}`,
        method: 'DELETE',
        params: { reason },
      }),
      invalidatesTags: [{ type: TAG, id: 'schedules' }],
    }),

    // Cabinet heartbeat was collected but never surfaced anywhere until now.
    getDeviceStatuses: builder.query<ApiResponse<DeviceStatusResponse[]>, void>({
      query: () => '/api/admin/iot/device-status',
      providesTags: [{ type: TAG, id: 'device-status' }],
    }),

    // Bộ điều khiển tủ (Pi) tự báo qua MQTT; admin gán vào tủ — ADR-0008.
    getGateways: builder.query<ApiResponse<GatewayDeviceResponse[]>, void>({
      query: () => '/api/admin/iot/gateways',
      providesTags: [{ type: TAG, id: 'gateways' }],
    }),

    // testDoors = true ⇒ Pi mở lần lượt từng ô để thử; false ⇒ chỉ gửi sơ đồ ô.
    assignGateway: builder.mutation<
      ApiResponse<GatewayDeviceResponse>,
      { gatewayId: number; lockerId: number; testDoors: boolean }
    >({
      query: ({ gatewayId, lockerId, testDoors }) => ({
        url: `/api/admin/iot/gateways/${gatewayId}/assign`,
        method: 'POST',
        body: { lockerId, testDoors },
      }),
      invalidatesTags: [{ type: TAG, id: 'gateways' }],
    }),

    unassignGateway: builder.mutation<ApiResponse<GatewayDeviceResponse>, number>({
      query: (gatewayId) => ({
        url: `/api/admin/iot/gateways/${gatewayId}/unassign`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: TAG, id: 'gateways' }],
    }),

    // Xoá hẳn Pi khỏi danh sách (Pi cũ, đã thay). Backend từ chối khi Pi còn gắn tủ.
    forgetGateway: builder.mutation<ApiResponse<void>, number>({
      query: (gatewayId) => ({
        url: `/api/admin/iot/gateways/${gatewayId}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: TAG, id: 'gateways' }],
    }),

    rediscoverGateway: builder.mutation<ApiResponse<void>, number>({
      query: (gatewayId) => ({
        url: `/api/admin/iot/gateways/${gatewayId}/discover`,
        method: 'POST',
      }),
      invalidatesTags: [{ type: TAG, id: 'gateways' }],
    }),

    // Thử mở ô qua Bluetooth (F3-G11): tài khoản được admin cho thử trên tủ này.
    getBleTestGrants: builder.query<ApiResponse<BleTestGrantResponse[]>, number>({
      query: (lockerId) => `/api/admin/iot/ble-test/lockers/${lockerId}/users`,
      providesTags: (_r, _e, lockerId) => [{ type: TAG, id: `ble-test-${lockerId}` }],
    }),

    grantBleTest: builder.mutation<ApiResponse<BleTestGrantResponse>, { lockerId: number; userId: number }>({
      query: ({ lockerId, userId }) => ({
        url: `/api/admin/iot/ble-test/lockers/${lockerId}/users`,
        method: 'POST',
        body: { userId },
      }),
      invalidatesTags: (_r, _e, { lockerId }) => [{ type: TAG, id: `ble-test-${lockerId}` }],
    }),

    revokeBleTest: builder.mutation<ApiResponse<void>, { lockerId: number; userId: number }>({
      query: ({ lockerId, userId }) => ({
        url: `/api/admin/iot/ble-test/lockers/${lockerId}/users/${userId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_r, _e, { lockerId }) => [{ type: TAG, id: `ble-test-${lockerId}` }],
    }),

    // Admin view of all reports with optional technician filtering
    getAllAdminReports: builder.query<
      ApiResponse<LockerReportResponse[]>,
      { technicianId?: number; userId?: number } | void
    >({
      query: (params) => ({
        url: '/api/admin/lockers/reports',
        params: params || undefined,
      }),
      providesTags: [TAG],
    }),

    // Admin direct assignment of a report to a technician
    assignReportToTechnician: builder.mutation<
      ApiResponse<LockerReportResponse>,
      { reportId: number; technicianId: number }
    >({
      query: ({ reportId, technicianId }) => ({
        url: `/api/admin/lockers/reports/${reportId}/assign`,
        method: 'PUT',
        params: { technicianId },
      }),
      invalidatesTags: [TAG],
    }),

    // Admin revoke assignment of a report back to OPEN
    unassignReport: builder.mutation<ApiResponse<LockerReportResponse>, number>({
      query: (reportId) => ({
        url: `/api/admin/lockers/reports/${reportId}/unassign`,
        method: 'PUT',
      }),
      invalidatesTags: [TAG],
    }),

    // Admin extend SLA deadline for an ongoing report
    extendReportSla: builder.mutation<
      ApiResponse<LockerReportResponse>,
      { reportId: number; data: ExtendSlaRequest }
    >({
      query: ({ reportId, data }) => ({
        url: `/api/admin/lockers/reports/${reportId}/extend-sla`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: [TAG],
    }),

    // Admin xoá mềm một phiếu sự cố — backend bắt buộc lý do (DELETE_REASON_REQUIRED), ảnh và nhật ký được giữ.
    deleteReport: builder.mutation<ApiResponse<void>, { reportId: number; reason: string }>({
      query: ({ reportId, reason }) => ({
        url: `/api/admin/lockers/reports/${reportId}`,
        method: 'DELETE',
        params: { reason },
      }),
      invalidatesTags: [TAG],
    }),

    // Admin xóa nhiều phiếu sự cố theo danh sách hoặc toàn bộ
    deleteReportsBatch: builder.mutation<
      ApiResponse<{ deletedCount: number }>,
      BatchDeleteReportsRequest
    >({
      query: (body) => ({
        url: '/api/admin/lockers/reports/batch-delete',
        method: 'POST',
        body,
      }),
      invalidatesTags: [TAG],
    }),

    // Admin / user báo sự cố tủ (blocking: true -> chuyển tủ sang MAINTENANCE + tạo phiếu sự cố cho KTV)
    createLockerReport: builder.mutation<
      ApiResponse<LockerReportResponse>,
      CreateLockerReportRequest
    >({
      query: ({ lockerId, ...body }) => ({
        url: `/api/lockers/${lockerId}/report`,
        method: 'POST',
        body,
      }),
      invalidatesTags: [TAG],
    }),

    // Admin gửi thông báo (in-app + push) cho một người dùng — dùng cho cảnh cáo SLA KTV.
    sendUserNotification: builder.mutation<
      ApiResponse<unknown>,
      { userId: number; title: string; message: string; type?: string }
    >({
      query: ({ userId, title, message, type }) => ({
        url: '/api/admin/notifications/send',
        method: 'POST',
        body: { userId, title, message, type: type ?? 'SYSTEM', referenceType: 'TECHNICIAN', referenceId: userId },
      }),
    }),

    // Get individual technician performance, SLA breaches, and customer ratings
    getTechnicianPerformance: builder.query<
      ApiResponse<TechnicianPerformanceResponse>,
      number
    >({
      query: (technicianId) => `/api/admin/lockers/technicians/${technicianId}/performance`,
      providesTags: (_r, _e, id) => [{ type: TAG, id: `tech-perf-${id}` }],
    }),

    // Get live presence and shift status of all technicians
    getTechnicianPresences: builder.query<
      ApiResponse<TechnicianPresenceResponse[]>,
      { type?: string; all?: boolean } | void
    >({
      query: (params) => {
        const queryParams: Record<string, any> = { all: true };
        if (params && typeof params === "object") {
          if (params.type) queryParams.type = params.type;
          if (params.all !== undefined) queryParams.all = params.all;
        }
        return {
          url: "/api/admin/maintenance/technicians/presence",
          params: queryParams,
        };
      },
      providesTags: [TAG],
    }),
  }),
});

export const {
  useGetLockerStatsQuery,
  useGetLockerLayoutQuery,
  useGetStaffLockerQuery,
  useGetStaffLockersQuery,
  useAssignLockerTechnicianMutation,
  useUpdateLockerLocationMutation,
  useGetFaultCellsQuery,
  useGetMaintenanceReportsQuery,
  useClaimReportMutation,
  useResolveReportMutation,
  useResolveAdminReportMutation,
  useGetMaintenanceReportQuery,
  useGetMaintenanceReportAttachmentsQuery,
  useGetAdminReportAttachmentsQuery,
  useAddAdminReportAttachmentsMutation,
  useDeleteAdminReportAttachmentMutation,
  useReportBoxFaultMutation,
  useClearBoxFaultMutation,
  useSetBoxOutOfServiceMutation,
  useSetBoxCleaningMutation,
  useReturnBoxToServiceMutation,
  useForceOpenBoxMutation,
  useAssignArucoMarkerMutation,
  useUnassignArucoMarkerMutation,
  useAddBoxMutation,
  useAddBoxesBatchMutation,
  useUpdateBoxMutation,
  useDeleteBoxMutation,
  useDeleteBoxByNumberMutation,
  useDeleteBoxesBatchMutation,
  useDeleteAllBoxesMutation,
  useGetLockerAccessLogsQuery,
  useGetReportLogsQuery,
  useAddReportLogMutation,
  useGetMaintenanceSchedulesQuery,
  useGetPagedMaintenanceSchedulesQuery,
  useGetDroneStationAllocationQuery,
  useCreateMaintenanceScheduleMutation,
  useUpdateMaintenanceScheduleMutation,
  useAssignTechnicianToScheduleMutation,
  useCompleteMaintenanceScheduleMutation,
  useGetScheduleInspectionLogsQuery,
  useGetDroneMaintenanceHistoryQuery,
  useGetAllInspectionLogsQuery,
  useDeleteMaintenanceScheduleMutation,
  useGetDeviceStatusesQuery,
  useGetGatewaysQuery,
  useAssignGatewayMutation,
  useUnassignGatewayMutation,
  useForgetGatewayMutation,
  useRediscoverGatewayMutation,
  useGetBleTestGrantsQuery,
  useGrantBleTestMutation,
  useRevokeBleTestMutation,
  useGetAllAdminReportsQuery,
  useAssignReportToTechnicianMutation,
  useUnassignReportMutation,
  useExtendReportSlaMutation,
  useDeleteReportMutation,
  useDeleteReportsBatchMutation,
  useGetTechnicianPerformanceQuery,
  useGetTechnicianPresencesQuery,
  useCreateLockerReportMutation,
  useSendUserNotificationMutation,
} = lockerOpsApi;
