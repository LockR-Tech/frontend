import { baseApi } from "../../baseAPi";
import type { ApiResponse } from "../../../types";
import type { MediaUpload } from "../media";
import type { ArucoHeightFields } from "~/components/shared/drone/ArucoHeightIndicator";

// Hành trình giao hàng bằng drone (order-service, `DroneDeliveryQueryService`).
// Cùng một read model với màn theo dõi của khách và của điều phối viên trên app,
// nên ba bên luôn nhìn cùng một bộ dữ liệu.

export interface DroneLockerPoint {
  lockerId: number;
  code: string | null;
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface DroneJourneyEvent {
  id: number;
  fromStage: string | null;
  toStage: string;
  actorUserId: number | null;
  actorName: string | null;
  note: string | null;
  occurredAt: string;
  /** Vị trí của kiện lúc ghi mốc (chỉ đơn drone); null ở mốc cũ hoặc khi không có số đo. */
  latitude?: number | null;
  longitude?: number | null;
  /** PICKUP_ADDRESS | TECHNICIAN | SOURCE_LOCKER | DRONE | DRONE_SIMULATED | DESTINATION_LOCKER */
  locationSource?: string | null;
}

/** Một điểm trong nhật ký vị trí bay. `source` = DRONE (telemetry thật) hoặc DRONE_SIMULATED (đơn DEMO). */
export interface DroneFlightTrackPoint {
  recordedAt: string;
  stage: string;
  latitude: number;
  longitude: number;
  altitudeM: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  batteryPercent: number | null;
  droneCode: string | null;
  source: "DRONE" | "DRONE_SIMULATED";
}

export interface DroneOrderTracking {
  pickup?: DronePickupView | null;
  /** Kiểm hàng ở trạm trước khi gắn lên drone (F1-G15); null khi chưa có gì. */
  loadingCheck?: DroneLoadingCheckView | null;
  sender?: { name: string | null; phone: string | null; email: string | null } | null;
  receiverEmail?: string | null;
  block?: DroneIncidentLink | null;
  failure?: DroneIncidentLink | null;
  orderId: number;
  orderCode: string;
  userId: number;
  receiverUserId: number | null;
  destinationLockerId: number | null;
  reservedBoxId: number | null;
  reservedBoxNumber: number | null;
  /** Ô drone ở tủ gửi đang giữ cho kiện; null sau khi đã nạp lên drone. */
  sourceBoxId: number | null;
  sourceBoxNumber: number | null;
  type: string;
  /** Trạng thái đơn: AWAITING_DISPATCH | STORING | COMPLETED | CANCELED | EXPIRED. */
  status: string;
  deliveryStage: string | null;
  paymentStatus: string | null;
  parcelWeightGrams: number | null;
  description: string | null;
  totalPrice: number | null;
  /** Phí thu thêm vì đội bay cân kiện nặng hơn khai báo; null khi không lệch hoặc server cũ. */
  weightSurcharge?: number | null;
  /** Phần khách còn phải trả. */
  amountDue?: number | null;
  /** Giá gốc trước giảm: totalPrice = max(originalPrice − discount − pointsDiscount, 0); phụ thu cân lệch đã cộng vào cả hai. */
  originalPrice?: number | null;
  discount?: number | null;
  promotionCode?: string | null;
  pointsUsed?: number | null;
  pointsDiscount?: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  fulfillmentMode: string | null;
  missionId: number | null;
  missionStatus: string | null;
  droneUnitId: number | null;
  droneCode: string | null;
  sourceLockerId: number | null;
  etaMinutes: number | null;
  /** Current drone coordinates; null until telemetry is wired into the shared tracking response. */
  currentLatitude: number | null;
  currentLongitude: number | null;
  assignedByUserId: number | null;
  assignedByName: string | null;
  payloadWeightGrams: number | null;
  sealCode: string | null;
  loadedByUserId: number | null;
  loadedByName: string | null;
  loadingNote: string | null;
  parcelMatched: boolean | null;
  payloadSecured: boolean | null;
  compartmentLocked: boolean | null;
  loadedAt: string | null;
  readyToLaunchAt: string | null;
  launchingAt: string | null;
  missionCreatedAt: string | null;
  missionUpdatedAt: string | null;
  paidAt: string | null;
  /** Lần thanh toán thành công gần nhất: phương thức (SEPAY, CASH; đơn cũ có thể là phương thức đã ngừng). */
  paymentMethod: string | null;
  /** Mã tham chiếu Lock.R của giao dịch — nội dung chuyển khoản / mã gửi sang cổng. */
  paymentReference: string | null;
  /** Mã giao dịch phía cổng thanh toán/ngân hàng; null với tiền mặt. */
  paymentTransactionId: string | null;
  pickupDeadline: string | null;
  completedAt: string | null;
  customerName: string | null;
  customerPhone: string | null;
  receiverName: string | null;
  receiverPhone: string | null;
  cancelReason: number | null;
  cancelNote: string | null;
  staffNote?: string | null;
  sourceLocker: DroneLockerPoint | null;
  destinationLocker: DroneLockerPoint | null;
  /** Khai báo kiện lúc đặt đơn; kích thước và giá trị khai báo có thể null. */
  parcelLengthCm?: number | null;
  parcelWidthCm?: number | null;
  parcelHeightCm?: number | null;
  /** DOCUMENT | FOOD | CLOTHING | ELECTRONICS | COSMETICS | OTHER. */
  parcelCategory?: string | null;
  declaredValue?: number | null;
  fragile?: boolean | null;
  /** Khoảng cách đường chim bay tủ gửi → tủ nhận, mét. */
  routeDistanceMeters?: number | null;
  /** Người gửi xác nhận đã bỏ kiện vào ô gửi; null ⇒ đội bay chưa tiếp nhận được. */
  parcelDroppedAt?: string | null;
  /** Đơn đã đóng mà kiện chưa được trả cho người gửi. */
  parcelReturnPending?: boolean | null;
  /** SOURCE_BOX (còn trong ô gửi) | FLIGHT_TEAM (đội bay giữ). */
  parcelHeldAt?: string | null;
  parcelReturnedAt?: string | null;
  parcelReturnNote?: string | null;
  batteryPercentAtLaunch?: number | null;
  landedAt?: string | null;
  depositedAt?: string | null;
  depositedByName?: string | null;
  missionEndedAt?: string | null;
  failedStage?: string | null;
  /** Chặng drone bay về trạm sau khi thả hàng (F1-G19); null khi chưa thả hàng / đơn trước khi có bước này. */
  returnFlight?: DroneReturnView | null;
  /** Mới nhất trước. */
  journeyEvents: DroneJourneyEvent[];
}

/** F1-G19 — drone bay về trạm nhà sau khi thả hàng và được xác nhận đã về. */
export interface DroneReturnView {
  /** RETURNING | OVERDUE | RETURNED | CLOSED (drone bị đổi trạng thái ở nơi khác khi đang bay về). */
  status: "RETURNING" | "OVERDUE" | "RETURNED" | "CLOSED" | string;
  /** Còn chờ xác nhận đã về (RETURNING / OVERDUE). */
  confirmable: boolean;
  stationLockerId: number | null;
  stationName: string | null;
  /** Toạ độ trạm về — điểm cuối chặng bay về trên bản đồ (thường là tủ gửi). */
  stationLatitude?: number | null;
  stationLongitude?: number | null;
  startedAt: string | null;
  /** Hạn phải về (bắt đầu + cấu hình "Hạn drone bay về trạm"); null khi admin tắt hạn. */
  deadlineAt: string | null;
  overdueAt: string | null;
  returnedAt: string | null;
  confirmedByUserId: number | null;
  confirmedByName: string | null;
  /** TECHNICIAN | STATION_TECHNICIAN (KTV tủ ở trạm, F1-G23) | ADMIN | TELEMETRY | SIMULATOR */
  confirmSource: string | null;
  batteryPercent: number | null;
  note: string | null;
}

export interface DroneIncidentLink {
  reason: string;
  reasonLabel: string | null;
  ticketId: number | null;
  note: string | null;
  at: string | null;
  autoCloseAt: string | null;
}

export interface DronePickupView {
  status: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  note: string | null;
  distanceToSourceLockerMeters: number | null;
  technicianId: number | null;
  technicianName: string | null;
  technicianPhone: string | null;
  technicianDistanceMeters: number | null;
  offeredAt: string | null;
  offerExpiresAt: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  failureReason: string | null;
  failureNote: string | null;
  technicianNote: string | null;
  /** Ảnh kiện KTV chụp lúc lấy hàng (bắt buộc khi xác nhận đã lấy). */
  pickupPhotoUrl?: string | null;
  pickupPhotoCapturedAt?: string | null;
  /** F1-G15 — checklist tại nhà người gửi: số cân lần gần nhất, số lần cân, ảnh kiện trên cân. */
  weighedGrams?: number | null;
  weighedAt?: string | null;
  weighCount?: number | null;
  scalePhotoUrl?: string | null;
  /** Phụ phí cân lệch tính lúc cân tại nhà; null khi không lệch. */
  weightSurcharge?: number | null;
  signerName?: string | null;
  signatureUrl?: string | null;
  /** Mã điểm bất thường: BOX_DENTED, BOX_TORN, WET, POOR_PACKAGING, NOT_INSPECTED, OTHER. */
  anomalies?: string[] | null;
}

/** Đối chiếu ở trạm (F1-G15): lệch quá sai số so với cân tại nhà ⇒ chặn phóng tới khi admin duyệt. */
export interface DroneLoadingCheckView {
  pickupWeighedGrams: number | null;
  stationWeighedGrams: number | null;
  /** Cân ở trạm trừ cân tại nhà (gram), chỉ có khi lệch quá sai số. */
  weightMismatchGrams: number | null;
  weightMismatchPending: boolean;
  weightMismatchApprovedAt: string | null;
  weightMismatchApprovedByName: string | null;
  weightMismatchNote: string | null;
  loadingPhotoUrl: string | null;
  loadingPhotoCapturedAt: string | null;
  operatorNote: string | null;
}

export interface DroneTechnicianCandidate {
  technicianId: number;
  name: string | null;
  phone: string | null;
  onDuty: boolean;
  busy: boolean;
  locationFresh: boolean;
  distanceMeters: number | null;
  locationAt: string | null;
}

export interface DroneCameraMetadata extends ArucoHeightFields {
  /** Link đã ký: hết hạn lúc này (ISO UTC); null = link không ký. */
  streamExpiresAt?: string | null;
  streamSigned?: boolean | null;
  status: "CONNECTING" | "LIVE" | "RECONNECTING" | "OFFLINE" | "UNAVAILABLE" | "ERROR";
  integrationAvailable: boolean;
  /** MJPEG (camera Pi qua Cloudflare Tunnel) hoặc HLS. */
  streamType?: "MJPEG" | "HLS" | string;
  streamUrl?: string;
  droneCode: string;
  journeyStatus: string;
  telemetryLive: boolean;
  batteryPercent?: number;
  flightMode?: string;
  latitude?: number;
  longitude?: number;
  observedAt?: string;
}

export interface ReportDroppedParcelPayload {
  reason: string;
  latitude?: number;
  longitude?: number;
  gpsAccuracyM?: number;
  cameraStatus?: string;
  cameraSnapshot?: MediaUpload;
  snapshotCapturedAt?: string;
}

/** Kết quả kiểm tra thời tiết 30 phút tới — cùng nguồn với bước chặn đặt đơn / phóng drone. */
export interface DroneWeatherAssessment {
  safe: boolean;
  /** SAFE | UNSAFE | UNAVAILABLE */
  status: string;
  message: string;
  checkedAt: string | null;
  windowMinutes: number;
  sampledRoutePoints: number;
  maxWindSpeedKmh: number;
  maxWindGustKmh: number;
  maxPrecipitationMm: number;
  worstWeatherCode: number;
  /** OPEN_METEO | MET_NORWAY */
  provider: string | null;
  temperatureC: number | null;
  condition: string | null;
  /** Admin đang tắt kiểm tra thời tiết (thử nghiệm): `status` là dự báo thật nhưng `safe` luôn true. */
  checkDisabled?: boolean;
}

export interface DroneRouteWeather {
  orderId: number;
  sourceLockerId: number | null;
  sourceLockerName: string | null;
  destinationLockerId: number | null;
  destinationLockerName: string | null;
  weather: DroneWeatherAssessment;
}

export interface DroneLockerWeather {
  lockerId: number;
  code: string | null;
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  weather: DroneWeatherAssessment;
  /** Khác null khi admin đang tạm dừng bay ở trạm này. */
  suspension?: DroneStationSuspension | null;
}

/** Trạm bay đang tạm dừng (trang Thời tiết & bay). */
export interface DroneStationSuspension {
  lockerId: number;
  /** WEATHER | LANDING_PAD | AIRSPACE | OPERATIONAL | OTHER */
  reason: string;
  reasonLabel: string | null;
  note: string | null;
  suspendedByUserId: number | null;
  /** LocalDateTime UTC, không offset (đọc bằng `~/lib/datetime`). */
  suspendedAt: string | null;
  resumeAt: string | null;
}

const TAG = "DroneOrders" as const;

export const droneOrderApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDronePickupCandidates: builder.query<ApiResponse<DroneTechnicianCandidate[]>, number>({
      query: (id) => `/api/admin/drone-orders/${id}/pickup/candidates`,
      providesTags: [TAG],
    }),
    assignDronePickup: builder.mutation<ApiResponse<DroneOrderTracking>, { orderId: number; technicianId: number }>({
      query: ({ orderId, technicianId }) => ({
        url: `/api/admin/drone-orders/${orderId}/pickup/assign`,
        method: "POST", body: { technicianId },
      }),
      invalidatesTags: [TAG],
    }),
    /** Admin cho phóng dù cân ở trạm lệch so với lúc lấy tại nhà (F1-G15). */
    approveDroneWeightMismatch: builder.mutation<ApiResponse<DroneOrderTracking>, { orderId: number; note?: string }>({
      query: ({ orderId, note }) => ({
        url: `/api/admin/drone-orders/${orderId}/weight-mismatch/approve`,
        method: "POST",
        body: { note: note?.trim() || undefined },
      }),
      invalidatesTags: (_result, _error, { orderId }) => [TAG, { type: TAG, id: orderId }],
    }),

    getDroneOrdersByTicket: builder.query<ApiResponse<DroneOrderTracking[]>, number>({
      query: (id) => `/api/admin/drone-orders/by-ticket/${id}`,
      providesTags: [TAG],
    }),
    // includeFinished=true (mặc định của backend): cả đơn đã hoàn tất/huỷ để xem lại.
    getDroneOrders: builder.query<ApiResponse<DroneOrderTracking[]>, void>({
      query: () => "/api/admin/drone-orders",
      providesTags: [TAG],
    }),

    getDroneOrder: builder.query<ApiResponse<DroneOrderTracking>, number>({
      query: (orderId) => `/api/admin/drone-orders/${orderId}`,
      providesTags: (_result, _error, orderId) => [{ type: TAG, id: orderId }],
    }),

    // Đường bay đã lưu, cũ → mới. Đơn đang bay thì trang tự hỏi lại theo chu kỳ.
    getDroneFlightTrack: builder.query<ApiResponse<DroneFlightTrackPoint[]>, number>({
      query: (orderId) => `/api/admin/drone-orders/${orderId}/flight-track`,
      providesTags: (_result, _error, orderId) => [{ type: TAG, id: orderId }],
    }),

    // Không gắn tag: thời tiết tự làm mới theo chu kỳ, không theo thao tác trên đơn.
    getDroneRouteWeather: builder.query<ApiResponse<DroneRouteWeather>, number>({
      query: (orderId) => `/api/admin/drone-orders/${orderId}/weather`,
    }),

    getDroneLockerWeather: builder.query<ApiResponse<DroneLockerWeather[]>, void>({
      query: () => "/api/admin/drone-orders/weather/lockers",
    }),

    getDroneCamera: builder.query<ApiResponse<DroneCameraMetadata>, number>({
      query: (orderId) => `/api/admin/drone-orders/${orderId}/camera`,
      providesTags: (_result, _error, orderId) => [{ type: TAG, id: `camera-${orderId}` }],
    }),

    reportDroppedParcel: builder.mutation<
      ApiResponse<unknown>,
      { orderId: number; idempotencyKey: string; payload: ReportDroppedParcelPayload }
    >({
      query: ({ orderId, idempotencyKey, payload }) => ({
        url: `/api/admin/drone-orders/${orderId}/drop-incident`,
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: payload,
      }),
      invalidatesTags: (_result, _error, { orderId }) => [
        TAG,
        { type: TAG, id: orderId },
        "DroneIncidents",
      ],
    }),

    // Giao không hoàn tất trước/sau phóng: nhả tài nguyên, tạo yêu cầu hoàn tiền.
    // reason là mã nghiệp vụ; reasonCode chỉ dùng cho client cũ.
    failDroneOrder: builder.mutation<
      ApiResponse<unknown>,
      { orderId: number; reason?: string; reasonCode?: number; note?: string }
    >({
      query: ({ orderId, reason, reasonCode, note }) => ({
        url: `/api/admin/drone-orders/${orderId}/fail`,
        method: "POST",
        body: { ...(reason ? { reason } : { reasonCode }), ...(note ? { note } : {}) },
      }),
      invalidatesTags: (_result, _error, { orderId }) => [TAG, { type: TAG, id: orderId }, "PaymentRefunds"],
    }),

    // Đơn không giao được: xác nhận kiện đã về tay người gửi (nhả ô gửi nếu còn giữ).
    confirmDroneParcelReturn: builder.mutation<
      ApiResponse<DroneOrderTracking>,
      { orderId: number; note?: string }
    >({
      query: ({ orderId, note }) => ({
        url: `/api/admin/drone-orders/${orderId}/parcel-return`,
        method: "POST",
        body: note ? { note } : {},
      }),
      invalidatesTags: (_result, _error, { orderId }) => [TAG, { type: TAG, id: orderId }],
    }),

    // F1-G19 — admin xác nhận thay KTV: drone đã đáp ở trạm, kèm mức pin (pin thấp ⇒ drone chuyển sạc).
    confirmDroneReturn: builder.mutation<
      ApiResponse<DroneOrderTracking>,
      { orderId: number; batteryPercent: number; note?: string }
    >({
      query: ({ orderId, batteryPercent, note }) => ({
        url: `/api/admin/drone-orders/${orderId}/return-confirmation`,
        method: "POST",
        body: { batteryPercent, ...(note ? { note } : {}) },
      }),
      invalidatesTags: (_result, _error, { orderId }) => [TAG, { type: TAG, id: orderId }, "Drones"],
    }),
  }),
});

export const {
  useApproveDroneWeightMismatchMutation,
  useGetDronePickupCandidatesQuery,
  useAssignDronePickupMutation,
  useGetDroneOrdersByTicketQuery,
  useGetDroneOrdersQuery,
  useGetDroneOrderQuery,
  useGetDroneFlightTrackQuery,
  useGetDroneCameraQuery,
  useGetDroneRouteWeatherQuery,
  useGetDroneLockerWeatherQuery,
  useReportDroppedParcelMutation,
  useFailDroneOrderMutation,
  useConfirmDroneParcelReturnMutation,
  useConfirmDroneReturnMutation,
} = droneOrderApi;
