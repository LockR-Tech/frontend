import { baseApi } from "../../baseAPi";
import type { ApiResponse } from "../../../types";

export interface DroneIncidentEvidence {
  id: number;
  stage: string;
  url?: string;
  secureUrl?: string;
  caption: string | null;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyM: number | null;
  capturedAt: string | null;
  uploadedByUserId: number;
  createdAt: string;
}

export interface DroneIncidentTimelineItem {
  id: number;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  actorUserId: number | null;
  note: string | null;
  metadataJson: string | null;
  createdAt: string;
}

export interface DroneIncidentProposal {
  id: number;
  /** order-service trả `version`; giữ `proposalVersion` cho dữ liệu mẫu cũ. */
  version?: number;
  proposalVersion?: number;
  resolutionType: string;
  redeliveryOffered: boolean;
  compensationAmount: number | null;
  refundShippingFee: boolean;
  policyVersion: string;
  overrideReason: string | null;
  /** Nội dung phương án gửi khách (bắt buộc với thỏa thuận riêng). */
  resolutionNote?: string | null;
  proposedByUserId: number;
  status: string;
  customerResponseNote: string | null;
  respondedAt: string | null;
  createdAt: string;
}

export interface DroneParcelIncident {
  id: number;
  incidentCode: string;
  orderId: number;
  orderCode: string | null;
  missionId: number;
  droneUnitId: number;
  droneCode: string;
  customerUserId: number | null;
  reportedByUserId: number;
  reason: string;
  status: string;
  parcelStatus: string;
  recoveryStatus: string;
  inspectionStatus: string;
  redeliveryStatus: string;
  compensationStatus: string;
  returnFlightStatus: string;
  dropLatitude: number | null;
  dropLongitude: number | null;
  gpsAccuracyM: number | null;
  gpsSource: string;
  telemetryObservedAt: string | null;
  telemetryStale: boolean;
  telemetryJson: string | null;
  cameraStatus: string;
  cameraSnapshotUrl: string | null;
  inspectionReportId: number | null;
  recoveryAssignedToUserId: number | null;
  recoveryLockerId: number | null;
  recoveryOutcome: string | null;
  parcelCondition: string | null;
  recoveryNote: string | null;
  recoveredLatitude: number | null;
  recoveredLongitude: number | null;
  recoveredGpsAccuracyM: number | null;
  returnedToHubAt: string | null;
  redeliveryOrderId: number | null;
  compensationReference: string | null;
  orderStatus?: string | null;
  deliveryStage?: string | null;
  compensationRate?: number | null;
  declaredValue?: number | null;
  suggestedCompensation?: number | null;
  recoveryTechnicianName?: string | null;
  recoveryTechnicianPhone?: string | null;
  recoveryTechnicianRole?: string | null;
  compensationCap?: number | null;
  freeRedeliveryAllowed?: boolean;
  refundShippingFeeAllowed?: boolean;
  recoverySlaHours?: number | null;
  approvalRequired?: boolean;
  incidentPolicyEnabled?: boolean;
  /** Trạm bay kiện đã tìm thấy được điều phối về (= recoveryLockerId) lúc admin xác minh. */
  recoveryStationName?: string | null;
  recoveryStationAddress?: string | null;
  recoveryStationLatitude?: number | null;
  recoveryStationLongitude?: number | null;
  recoveryStationDistanceM?: number | null;
  /** false ⇒ trạm đang hết drone, kiện chờ drone tại trạm. */
  recoveryStationDroneAvailable?: boolean | null;
  recoveryStationDispatchedAt?: string | null;
  disputeAllowed?: boolean;
  /** F1-G30: PARCEL_DROP (rơi kiện) | DRONE_STALLED (drone dừng bất thường, hệ thống tự mở). */
  incidentKind?: string | null;
  /** STATIONARY (đứng yên một chỗ) | SIGNAL_LOST (mất tín hiệu, dùng vị trí cuối). */
  stallReason?: string | null;
  stalledSince?: string | null;
  autoDetected?: boolean;
  /** KTV được hệ thống báo trong bán kính — 5 km, mở rộng 10 km khi không có ai. */
  recoveryOfferRadiusM?: number | null;
  recoveryOfferedAt?: string | null;
  recoveryOffers?: DroneRecoveryOffer[];
  /** Hành trình toạ độ GPS đã lưu của KTV trong quá trình nhận việc, di chuyển và thu hồi. */
  recoveryTrackPoints?: DroneRecoveryTrackPoint[];
  /** Ô tủ & mã PIN được cấp ở trạm bay gần nhất (hoặc kiosk bàn giao) để KTV bỏ hàng / KTV drone mở lấy nạp. */
  recoveryBoxId?: number | null;
  recoveryBoxNumber?: number | null;
  recoveryBoxPin?: string | null;
  recoveryBoxDepositedAt?: string | null;
  recoveryStorageConfirmedAt?: string | null;
  recoveryStationHoldUntil?: string | null;
  createdAt: string;
  updatedAt: string;
  evidence: DroneIncidentEvidence[];
  timeline: DroneIncidentTimelineItem[];
  proposals: DroneIncidentProposal[];
}

/** Mốc toạ độ GPS đã lưu khi KTV di chuyển & tìm kiếm kiện sự cố drone. */
export interface DroneRecoveryTrackPoint {
  id?: number;
  technicianId: number;
  recoveryStatus: string;
  source: string;
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  recordedAt: string;
}

/** KTV được hệ thống báo việc trong bán kính; ai bấm "Nhận việc" trước thì được giao. */
export interface DroneRecoveryOffer {
  technicianId: number;
  technicianType: string;
  technicianName: string | null;
  technicianImageUrl: string | null;
  distanceM: number | null;
  radiusM: number | null;
  /** OFFERED | CLAIMED | WITHDRAWN */
  status: string;
  offeredAt: string;
  respondedAt: string | null;
  offeredLatitude?: number | null;
  offeredLongitude?: number | null;
  claimedLatitude?: number | null;
  claimedLongitude?: number | null;
}

const TAG = "DroneIncidents" as const;

export const droneIncidentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDroneIncidents: builder.query<ApiResponse<DroneParcelIncident[]>, void>({
      query: () => "/api/admin/drone-incidents",
      providesTags: [TAG],
    }),
    getDroneIncident: builder.query<ApiResponse<DroneParcelIncident>, number>({
      query: (id) => `/api/admin/drone-incidents/${id}`,
      providesTags: (_result, _error, id) => [{ type: TAG, id }],
    }),
    verifyDroneRecovery: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      number
    >({
      query: (id) => ({
        url: `/api/admin/drone-incidents/${id}/recovery/verify`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, id) => [TAG, { type: TAG, id }],
    }),
    assignDroneRecovery: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      {
        id: number;
        technicianId: number;
        responsibilityLockerId?: number;
        note?: string;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/api/admin/drone-incidents/${id}/recovery/assign`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [TAG, { type: TAG, id }],
    }),
    createDroneIncidentProposal: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      {
        id: number;
        resolutionType: string;
        redeliveryOffered: boolean;
        compensationAmount: number;
        refundShippingFee: boolean;
        overrideReason?: string;
        resolutionNote?: string;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/api/admin/drone-incidents/${id}/proposals`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [TAG, { type: TAG, id }],
    }),
    approveDroneIncidentCompensation: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      number
    >({
      query: (id) => ({
        url: `/api/admin/drone-incidents/${id}/compensation/approve`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, id) => [TAG, { type: TAG, id }],
    }),
    // Drone không nhận lệnh quay về từ xa (DEMO / telemetry cũ): đội bay đưa về rồi admin xác nhận.
    confirmDroneIncidentReturn: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      { id: number; note?: string }
    >({
      query: ({ id, note }) => ({
        url: `/api/admin/drone-incidents/${id}/return-flight/confirm`,
        method: "POST",
        body: note ? { note } : {},
      }),
      invalidatesTags: (_result, _error, { id }) => [TAG, { type: TAG, id }],
    }),
    completeDroneIncidentRedelivery: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      number
    >({
      query: (id) => ({
        url: `/api/admin/drone-incidents/${id}/redelivery/complete`,
        method: "POST",
      }),
      invalidatesTags: (_result, _error, id) => [TAG, { type: TAG, id }],
    }),
    confirmStorageReceipt: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      { id: number; note?: string }
    >({
      query: ({ id, note }) => ({
        url: `/api/admin/drone-incidents/${id}/confirm-storage-receipt`,
        method: "POST",
        body: note ? { note } : {},
      }),
      invalidatesTags: (_result, _error, { id }) => [
        TAG,
        { type: TAG, id },
        "Orders",
      ],
    }),
    transferIncidentToStorage: builder.mutation<
      ApiResponse<DroneParcelIncident>,
      { id: number; note?: string }
    >({
      query: ({ id, note }) => ({
        url: `/api/admin/drone-incidents/${id}/transfer-to-storage`,
        method: "POST",
        body: note ? { note } : {},
      }),
      invalidatesTags: (_result, _error, { id }) => [
        TAG,
        { type: TAG, id },
        "Orders",
      ],
    }),
  }),
});

export const {
  useGetDroneIncidentsQuery,
  useGetDroneIncidentQuery,
  useVerifyDroneRecoveryMutation,
  useAssignDroneRecoveryMutation,
  useCreateDroneIncidentProposalMutation,
  useApproveDroneIncidentCompensationMutation,
  useCompleteDroneIncidentRedeliveryMutation,
  useConfirmDroneIncidentReturnMutation,
  useConfirmStorageReceiptMutation,
  useTransferIncidentToStorageMutation,
} = droneIncidentApi;

/** Tìm sự cố rơi kiện / dừng bất thường gắn với đơn (ưu tiên đơn gốc, sau đó đơn giao lại). */
export function findDroneIncidentForOrder(
  incidents: readonly DroneParcelIncident[],
  orderId: number | null | undefined,
  orderCode?: string | null,
): DroneParcelIncident | null {
  if (incidents.length === 0 || (orderId == null && !orderCode)) return null;
  const direct = incidents.filter(
    (inc) =>
      (orderId != null && inc.orderId === orderId) ||
      Boolean(orderCode && inc.orderCode === orderCode),
  );
  if (direct.length > 0) {
    return [...direct].sort((a, b) => b.id - a.id)[0];
  }
  if (orderId == null) return null;
  const redelivery = incidents.filter((inc) => inc.redeliveryOrderId === orderId);
  if (redelivery.length === 0) return null;
  return [...redelivery].sort((a, b) => b.id - a.id)[0];
}

