import { baseApi } from "../../baseAPi";
import type { ApiResponse } from "../../../types";
import type { PageResponse } from "./droneCommLogs";

// F1-G29 — "Hộp đen chuyến bay" (order-service, ADMIN). Pi trên drone ghi .tlog + nhật ký sự kiện từ lúc arm tới
// lúc disarm, hạ cánh xong thì tự gửi lên; trang này đọc lại:
//   GET /api/admin/drone-flight-logs                   -> danh sách chuyến bay (phân trang, lọc)
//   GET /api/admin/drone-flight-logs/stats             -> thẻ tổng quan (cùng bộ lọc drone / ngày / lý do kết thúc)
//   GET /api/admin/drone-flight-logs/orders/{orderId}  -> các chuyến bay của một đơn
//   GET /api/admin/drone-flight-logs/{id}              -> chi tiết + dòng thời gian sự kiện
//   GET /api/admin/drone-flight-logs/{id}/track        -> đường bay (mỗi giây một điểm)
//   GET /api/admin/drone-flight-logs/{id}/files/{kind} -> file gốc: tlog | events | track

const BASE = "/api/admin/drone-flight-logs";
const TAG = "DroneFlightLogs" as const;

/** DISARMED | AUTOPILOT_LOST | INTERRUPTED */
export type FlightEndReason = string;
/** REPORTED (Pi báo nhiệm vụ) | MATCHED (máy chủ khớp theo drone + giờ phóng) | NONE */
export type FlightMissionLink = string;
/** INFO | WARNING | CRITICAL */
export type FlightEventSeverity = string;
export type FlightLogFileKind = "tlog" | "events" | "track";

export interface DroneFlightLogItem {
  id: number;
  droneCode: string;
  sessionId: string;
  missionId: number | null;
  orderId: number | null;
  orderCode: string | null;
  missionLink: FlightMissionLink;
  /** LocalDateTime UTC, không offset. */
  startedAt: string;
  armedAt: string | null;
  disarmedAt: string | null;
  endedAt: string | null;
  endReason: FlightEndReason;
  durationS: number | null;
  airborneS: number | null;
  distanceM: number | null;
  maxRelativeAltM: number | null;
  maxGroundSpeedMs: number | null;
  maxTiltDeg: number | null;
  batteryStartPercent: number | null;
  batteryEndPercent: number | null;
  batteryMinPercent: number | null;
  modes: string[];
  eventCount: number;
  warningCount: number;
  criticalCount: number;
  tlogBytes: number;
  uploadedAt: string;
}

export interface DroneFlightLogEvent {
  id: number;
  occurredAt: string;
  /** ARMED, DISARMED, MODE_CHANGED, BATTERY_LOW, GPS_LOST, AUTOPILOT_MESSAGE, PARCEL_RELEASE … */
  type: string;
  severity: FlightEventSeverity;
  message: string | null;
  data: Record<string, unknown> | null;
}

export interface DroneFlightLogDetail {
  flight: DroneFlightLogItem;
  maxClimbMs: number | null;
  voltageMinV: number | null;
  currentMaxA: number | null;
  minSatellites: number | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
  messageCount: number | null;
  trackPoints: number | null;
  tlogRawBytes: number | null;
  tlogSha256: string;
  eventsSha256: string;
  trackSha256: string;
  recorderVersion: number | null;
  events: DroneFlightLogEvent[];
}

export interface DroneFlightLogTrackPoint {
  at: string;
  lat: number;
  lng: number;
  altM: number | null;
  headingDeg: number | null;
  speedMs: number | null;
  battery: number | null;
  mode: string | null;
  landed: string | null;
  armed: boolean | null;
  airspeedMs?: number | null;
  climbMs?: number | null;
  rollDeg?: number | null;
  pitchDeg?: number | null;
  voltageV?: number | null;
  currentA?: number | null;
  satellites?: number | null;
  gpsFixType?: number | null;
  gpsHdop?: number | null;
  motorPwms?: number[] | null;
  motorRpms?: number[] | null;
  escTempC?: number | null;
  escStatus?: string | null;
  rcChannels?: number[] | null;
  rcRssi?: number | null;
  gyroX?: number | null;
  gyroY?: number | null;
  gyroZ?: number | null;
  accelX?: number | null;
  accelY?: number | null;
  accelZ?: number | null;
  pressureHpa?: number | null;
  baroTempC?: number | null;
  dataSource?: string | null;
}

export interface DemoFlightLogRequest {
  droneCode?: string;
  orderId?: number;
  withIncident?: boolean;
}

export interface DroneFlightLogStats {
  flights: number;
  withWarnings: number;
  withCritical: number;
  unlinked: number;
  totalDistanceM: number;
  totalAirborneS: number;
  /** Mọi drone đã có chuyến bay (cho ô lọc). */
  droneCodes: string[];
}

export interface FlightLogFilters {
  droneCode?: string;
  orderId?: number;
  /** WARNING = có cảnh báo hoặc nghiêm trọng · CRITICAL = có sự kiện nghiêm trọng */
  severity?: "WARNING" | "CRITICAL";
  /** LINKED = gắn được với đơn · UNLINKED = bay không gắn đơn (thử, bay tay) */
  link?: "LINKED" | "UNLINKED";
  endReason?: string;
  /** yyyy-MM-dd */
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

const params = (filters: object) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ""));

export const droneFlightLogsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFlightLogs: builder.query<ApiResponse<PageResponse<DroneFlightLogItem>>, FlightLogFilters>({
      query: (filters) => ({ url: BASE, params: params(filters) }),
      providesTags: [{ type: TAG, id: "list" }],
    }),
    getFlightLogStats: builder.query<
      ApiResponse<DroneFlightLogStats>,
      Pick<FlightLogFilters, "droneCode" | "orderId" | "endReason" | "from" | "to">
    >({
      query: (filters) => ({ url: `${BASE}/stats`, params: params(filters) }),
      providesTags: [{ type: TAG, id: "list" }],
    }),
    getOrderFlightLogs: builder.query<ApiResponse<DroneFlightLogItem[]>, number>({
      query: (orderId) => `${BASE}/orders/${orderId}`,
      providesTags: [{ type: TAG, id: "list" }],
    }),
    getFlightLog: builder.query<ApiResponse<DroneFlightLogDetail>, number>({
      query: (id) => `${BASE}/${id}`,
      providesTags: (_result, _error, id) => [{ type: TAG, id }],
    }),
    getFlightLogTrack: builder.query<ApiResponse<DroneFlightLogTrackPoint[]>, number>({
      query: (id) => `${BASE}/${id}/track`,
      providesTags: (_result, _error, id) => [{ type: TAG, id }],
    }),
    /**
     * File gốc (đã giải nén) dạng object URL — chuỗi, không lưu Blob vào store. Nơi gọi tự `URL.revokeObjectURL`.
     * Tải qua fetch có token chứ không mở link trần: /api/admin/** cần JWT admin.
     */
    downloadFlightLogFile: builder.mutation<string, { id: number; kind: FlightLogFileKind }>({
      query: ({ id, kind }) => ({
        url: `${BASE}/${id}/files/${kind}`,
        method: "GET",
        responseHandler: async (response) =>
          response.ok ? URL.createObjectURL(await response.blob()) : response.json().catch(() => null),
      }),
    }),
    createDemoFlightLog: builder.mutation<ApiResponse<DroneFlightLogDetail>, DemoFlightLogRequest | void>({
      query: (body) => ({
        url: `${BASE}/demo`,
        method: "POST",
        body: body ?? {},
      }),
      invalidatesTags: [{ type: TAG, id: "list" }],
    }),
  }),
});

export const {
  useGetFlightLogsQuery,
  useGetFlightLogStatsQuery,
  useGetOrderFlightLogsQuery,
  useGetFlightLogQuery,
  useGetFlightLogTrackQuery,
  useDownloadFlightLogFileMutation,
  useCreateDemoFlightLogMutation,
} = droneFlightLogsApi;
