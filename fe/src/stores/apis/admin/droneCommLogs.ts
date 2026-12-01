import { baseApi } from '../../baseAPi';
import type { ApiResponse } from '~/types';
import type { DroneOrderTracking } from './droneOrders';

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface DroneLockerCommLog {
  id: number;
  messageId?: string | null;
  correlationId?: string | null;
  sessionId?: string | null;
  orderId?: number | null;
  journeyId?: number | null;
  droneId?: string | null;
  lockerId?: number | null;
  compartmentId?: number | null;
  markerId?: number | null;
  markerDictionary?: string | null;
  sourceDevice: string;
  destinationDevice?: string | null;
  targetDevice?: string | null;
  mqttTopic: string;
  eventType: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL' | string;
  payload?: string | null;
  payloadJson?: string | null;
  publishStatus?: string | null;
  deliveryStatus?: string | null;
  ackStatus?: string | null;
  processingStatus:
    | 'SUCCESS'
    | 'PROCESSED'
    | 'PENDING'
    | 'PROCESSING'
    | 'REJECTED'
    | 'FAILED'
    | 'ABORTED'
    | 'ERROR'
    | string;
  errorCode?: string | null;
  errorMessage?: string | null;
  retryCount: number;
  processingDurationMs?: number | null;
  timestamp: string;
  createdAt?: string | null;
  processedAt?: string | null;
}

export interface DroneActiveSession {
  sessionId: string;
  correlationId?: string | null;
  orderId?: number | null;
  journeyId?: number | null;
  droneUnitId?: number | null;
  droneId?: string | null;
  lockerId?: number | null;
  compartmentId?: number | null;
  targetDictionary?: string | null;
  targetMarkerId?: number | null;
  mode?: string | null;
  state?: string | null;
  openCommandId?: string | null;
  closeCommandId?: string | null;
  lidOpenedAt?: string | null;
  createdAt?: string | null;
}

/// Mục đích của nhật ký: giao hàng theo đơn, thử nắp trượt, thử servo, còn lại.
export type DroneCommLogCategory = 'ORDER' | 'LID_TEST' | 'SERVO_TEST' | 'OTHER';

export interface DroneCommLogFilter {
  /** Mã đơn (một phần) hoặc ID đơn. */
  order?: string;
  droneId?: string;
  eventType?: string;
  processingStatus?: string;
}

/// Một đơn / một lượt thử nắp / một lượt thử servo. `key` = `O<đơn>`, `S<phiên>` hoặc `L<bản ghi đứng riêng>`.
export interface DroneCommLogGroup {
  key: string;
  category: DroneCommLogCategory;
  orderId?: number | null;
  sessionId?: string | null;
  droneId?: string | null;
  lockerId?: number | null;
  compartmentId?: number | null;
  markerId?: number | null;
  messageCount: number;
  errorCount: number;
  firstAt: string;
  lastAt: string;
  latest: DroneLockerCommLog | null;
}

/// Giới hạn số trang (×100 bản ghi) khi gom nhật ký drone của một tủ, tránh kéo vô hạn mỗi lượt làm mới.
const LOCKER_LOG_MAX_PAGES = 10;

function normalizeCommLog(
  raw: DroneLockerCommLog,
  sessionContextMap: Map<string, Partial<DroneLockerCommLog>>
): DroneLockerCommLog {
  const ctx = raw.sessionId ? sessionContextMap.get(raw.sessionId) : undefined;
  return {
    ...raw,
    orderId: raw.orderId ?? ctx?.orderId ?? null,
    journeyId: raw.journeyId ?? ctx?.journeyId ?? null,
    droneId: raw.droneId ?? ctx?.droneId ?? null,
    lockerId: raw.lockerId ?? ctx?.lockerId ?? null,
    compartmentId: raw.compartmentId ?? ctx?.compartmentId ?? null,
    markerId: raw.markerId ?? ctx?.markerId ?? null,
    markerDictionary: raw.markerDictionary ?? ctx?.markerDictionary ?? null,
    destinationDevice: raw.destinationDevice ?? raw.targetDevice ?? '—',
    targetDevice: raw.targetDevice ?? raw.destinationDevice ?? '—',
    payload: raw.payload ?? raw.payloadJson ?? null,
    payloadJson: raw.payloadJson ?? raw.payload ?? null,
    publishStatus: raw.publishStatus ?? raw.deliveryStatus ?? null,
    deliveryStatus: raw.deliveryStatus ?? raw.publishStatus ?? null,
  };
}

function enrichLogsBySession(
  logs: DroneLockerCommLog[],
  activeSessions: DroneActiveSession[]
): DroneLockerCommLog[] {
  const sessionContextMap = new Map<string, Partial<DroneLockerCommLog>>();

  for (const s of activeSessions) {
    if (!s.sessionId) continue;
    sessionContextMap.set(s.sessionId, {
      orderId: s.orderId ?? null,
      journeyId: s.journeyId ?? null,
      droneId: s.droneId ?? null,
      lockerId: s.lockerId ?? null,
      compartmentId: s.compartmentId ?? null,
      markerId: s.targetMarkerId ?? null,
      markerDictionary: s.targetDictionary ?? null,
    });
  }

  for (const l of logs) {
    if (!l.sessionId) continue;
    const prev = sessionContextMap.get(l.sessionId) || {};
    sessionContextMap.set(l.sessionId, {
      orderId: prev.orderId ?? l.orderId ?? null,
      journeyId: prev.journeyId ?? l.journeyId ?? null,
      droneId: prev.droneId ?? l.droneId ?? null,
      lockerId: prev.lockerId ?? l.lockerId ?? null,
      compartmentId: prev.compartmentId ?? l.compartmentId ?? null,
      markerId: prev.markerId ?? l.markerId ?? null,
      markerDictionary: prev.markerDictionary ?? l.markerDictionary ?? null,
    });
  }

  return logs.map((l) => normalizeCommLog(l, sessionContextMap));
}

export const droneCommLogsApi = baseApi.injectEndpoints({
  endpoints: (builder: any) => ({
    /// Nhật ký gom theo mục đích, phân trang theo nhóm (backend xếp loại và gom).
    getDroneCommLogGroups: builder.query({
      query: (params: DroneCommLogFilter & { category: DroneCommLogCategory; page: number; size: number }) => ({
        url: '/api/admin/drone-locker-logs/groups',
        params,
      }),
      providesTags: ['DroneOrder'],
    }),

    /// Số nhóm của từng mục đích (nhãn tab).
    getDroneCommLogGroupCounts: builder.query({
      query: (params: DroneCommLogFilter) => ({
        url: '/api/admin/drone-locker-logs/groups/counts',
        params,
      }),
      providesTags: ['DroneOrder'],
    }),

    /// Thông điệp của một nhóm, mới nhất trước.
    getDroneCommLogGroupLogs: builder.query({
      query: (params: DroneCommLogFilter & { key: string }) => ({
        url: '/api/admin/drone-locker-logs/groups/logs',
        params,
      }),
      providesTags: ['DroneOrder'],
    }),

    // Mọi thông điệp Drone ↔ Tủ thuộc một tủ, gán tủ như sau: lockerId của
    // bản ghi; thiếu thì lấy theo phiên giao (sessionId) rồi tới tủ đích của đơn. Bản ghi chỉ có
    // sessionId/orderId (vd. MARKER_DETECTED trước khi khớp đơn, DROP_PHASE_COMPLETED) vẫn được gom.
    getLockerDroneCommLogs: builder.query({
      async queryFn(lockerId: number, _queryApi: any, _extraOptions: any, fetchWithBQ: any) {
        const byId = new Map<number, DroneLockerCommLog>();
        const collect = (list: DroneLockerCommLog[] | undefined) => {
          for (const item of list ?? []) {
            if (item && typeof item.id === 'number') byId.set(item.id, item);
          }
        };

        // 1. Bản ghi đã gắn lockerId của tủ (backend tối đa 100 bản ghi/trang).
        for (let page = 0; page < LOCKER_LOG_MAX_PAGES; page++) {
          const res = await fetchWithBQ({
            url: '/api/admin/drone-locker-logs',
            params: { lockerId, fromDate: '2020-01-01', toDate: '2099-12-31', page, size: 100 },
          });
          if (res.error) return { error: res.error };
          const pageData = (res.data as ApiResponse<PageResponse<DroneLockerCommLog>> | undefined)?.data;
          collect(pageData?.content);
          if (!pageData || page + 1 >= pageData.totalPages) break;
        }

        // 2. Đơn drone có tủ đích là tủ này + đơn đã xuất hiện ở bước 1 ⇒ lấy đủ nhật ký từng đơn.
        const [ordersRes, activeRes] = await Promise.all([
          fetchWithBQ({ url: '/api/admin/drone-orders', params: { includeFinished: true } }),
          fetchWithBQ('/api/admin/drone-locker-logs/active-sessions'),
        ]);
        const droneOrders: DroneOrderTracking[] =
          (ordersRes.data as ApiResponse<DroneOrderTracking[]> | undefined)?.data ?? [];
        const activeSessions: DroneActiveSession[] =
          (activeRes.data as ApiResponse<DroneActiveSession[]> | undefined)?.data ?? [];
        const destinationByOrder = new Map<number, number | null>();
        for (const o of droneOrders) destinationByOrder.set(o.orderId, o.destinationLockerId);

        const orderIds = new Set<number>();
        for (const o of droneOrders) if (o.destinationLockerId === lockerId) orderIds.add(o.orderId);
        for (const l of byId.values()) if (l.orderId) orderIds.add(l.orderId);
        const orderResults = await Promise.all(
          Array.from(orderIds).map((oid) => fetchWithBQ(`/api/admin/drone-locker-logs/orders/${oid}`))
        );
        for (const r of orderResults) collect((r?.data as ApiResponse<DroneLockerCommLog[]> | undefined)?.data);

        // 3. Trọn phiên giao của các bản ghi đã gom (bắt cả bản ghi chưa gắn đơn/tủ).
        const sessionIds = new Set<string>();
        for (const s of activeSessions) if (s.sessionId && s.lockerId === lockerId) sessionIds.add(s.sessionId);
        for (const l of byId.values()) if (l.sessionId) sessionIds.add(l.sessionId);
        const sessionResults = await Promise.all(
          Array.from(sessionIds).map((sid) =>
            fetchWithBQ(`/api/admin/drone-locker-logs/sessions/${encodeURIComponent(sid)}`)
          )
        );
        for (const r of sessionResults) collect((r?.data as ApiResponse<DroneLockerCommLog[]> | undefined)?.data);

        const mine = enrichLogsBySession(Array.from(byId.values()), activeSessions).filter((log) => {
          const resolved = log.lockerId ?? (log.orderId ? destinationByOrder.get(log.orderId) : null) ?? null;
          return resolved === lockerId;
        });
        mine.sort((a, b) => {
          const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
          const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
          if (tB !== tA) return tB - tA;
          return (b.id ?? 0) - (a.id ?? 0);
        });
        const response: ApiResponse<DroneLockerCommLog[]> = {
          data: mine,
          message: 'OK',
          status: 200,
          timestamp: new Date().toISOString(),
        };
        return { data: response };
      },
      providesTags: ['DroneOrder'],
    }),

    getSessionTimeline: builder.query({
      query: (sessionId: string) =>
        `/api/admin/drone-locker-logs/sessions/${encodeURIComponent(sessionId)}`,
      providesTags: ['DroneOrder'],
    }),

    getOrderCommLogs: builder.query({
      query: (orderId: number) => `/api/admin/drone-locker-logs/orders/${orderId}`,
      providesTags: ['DroneOrder'],
    }),

    getActiveDroneSessions: builder.query({
      query: () => '/api/admin/drone-locker-logs/active-sessions',
      providesTags: ['DroneOrder'],
    }),

    /// Chế độ thử nắp theo ArUco (bật/tắt bằng setting `app.drone.lid-test.enabled`, scope order).
    getLidTestStatus: builder.query({
      query: () => '/api/admin/drone-locker-logs/lid-test',
      providesTags: ['DroneOrder'],
    }),

    /// Admin gửi lệnh xoay thử servo nhả hàng xuống Pi drone (ghi nhận vào nhật ký giao tiếp).
    triggerServoTest: builder.mutation({
      query: (body: ServoTestRequest) => ({
        url: '/api/admin/drone-locker-logs/servo-test',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DroneOrder'],
    }),
  }),
});

export const {
  useGetDroneCommLogGroupsQuery,
  useGetDroneCommLogGroupCountsQuery,
  useGetDroneCommLogGroupLogsQuery,
  useGetLockerDroneCommLogsQuery,
  useGetSessionTimelineQuery,
  useGetOrderCommLogsQuery,
  useGetActiveDroneSessionsQuery,
  useGetLidTestStatusQuery,
  useTriggerServoTestMutation,
} = droneCommLogsApi as any;

export interface ServoTestRequest {
  droneId: string;
  holdSeconds?: number;
}

export interface ServoTestCommandResult {
  commandId: string;
  sessionId: string;
  droneId: string;
}

export interface LidTestTargetView {
  markerId: number;
  boxId: number;
  boxNumber?: number | null;
  cellLockerId?: number | null;
  cellMarkerId?: number | null;
  /** Ô không khớp cấu hình (tủ khác / mã gán khác) — null khi ổn. */
  problem?: string | null;
}

export interface LidTestStatus {
  enabled: boolean;
  lockerId: number;
  holdSeconds: number;
  targets: LidTestTargetView[];
  activeSessions: DroneActiveSession[];
}
