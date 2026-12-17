import type { MediaUpload } from "~/stores/apis/media";

// Kiểu dữ liệu cho báo cáo admin: đơn hàng, thanh toán, doanh thu.
// Hợp đồng API: ../../../../docs/01-overview/admin-reporting-api.md
//
// Quy ước quan trọng:
// - Mọi trường `LocalDateTime` là chuỗi ISO KHÔNG offset và mang giờ UTC — hiển thị
//   bằng `formatDateTime` ở `~/lib/datetime` (ra `HH:mm:ss dd/MM/yyyy` giờ Việt Nam).
// - Mọi trường `LocalDate` (`from`, `to`, `date`) là `yyyy-MM-dd` và ĐÃ là ngày Việt Nam.
// - Tiền là số VND (BigDecimal), phần trăm 2 chữ số thập phân, `null` = không có kỳ nền.

// ============================================
// Chung
// ============================================

/**
 * Envelope thật của backend báo cáo — khác `ApiResponse` cũ ở `src/types/auth.ts`
 * (không có `status`/`timestamp`, nhưng có `success` và `code`).
 */
export interface ReportEnvelope<T> {
  success: boolean;
  code: string | null;
  message?: string | null;
  data: T;
  errors?: unknown;
}

/**
 * Thân lỗi backend trả kèm mã nghiệp vụ, ví dụ `PAYMENT_DATA_UNAVAILABLE` (503),
 * `INVALID_DATE_RANGE`, `NOT_FOUND`. UI phải báo lỗi thay vì hiển thị số 0.
 */
export interface ReportErrorBody {
  success: false;
  code: string;
  message?: string | null;
}

/** Trang dữ liệu chuẩn của các API báo cáo (`data` của envelope). */
export interface ReportPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** Khoảng ngày Việt Nam dùng cho mọi màn hình báo cáo. */
export interface DateRange {
  from: string;
  to: string;
}

export interface CustomerSummary {
  id: number;
  fullName: string | null;
  phoneNumber: string | null;
  email: string | null;
  status?: string | null;
  /** Tài khoản đã xoá — tên vẫn giữ để đọc lịch sử (payment-service gửi `deleted`, order-service gửi status DELETED). */
  deleted?: boolean;
}

export interface LockerSummary {
  id: number;
  code: string | null;
  name: string | null;
  address: string | null;
  storeId: number | null;
  status: string | null;
}

export interface StoreSummary {
  id: number;
  name: string | null;
  address: string | null;
  contactPhone: string | null;
}

// ============================================
// Đơn hàng — /api/admin/orders/search, /{id}/detail
// ============================================

/** Trạng thái đơn thực tế backend sinh ra (`RETURNED` là giá trị cũ còn sót). */
export const ADMIN_ORDER_STATUSES = [
  "INITIALIZED",
  "STORING",
  "EXPIRED",
  "AWAITING_DISPATCH",
  "COMPLETED",
  "CANCELED",
] as const;

export type AdminOrderStatus = (typeof ADMIN_ORDER_STATUSES)[number] | "RETURNED";

/**
 * Bước admin được đổi tay — khớp `OrderService.STAFF_TRANSITIONS` (order-service).
 * Không có bước về INITIALIZED/STORING; COMPLETED/CANCELED là đóng hẳn.
 */
export const ADMIN_ORDER_STATUS_TRANSITIONS: Record<string, AdminOrderStatus[]> = {
  INITIALIZED: ["CANCELED"],
  AWAITING_DISPATCH: ["CANCELED"],
  STORING: ["COMPLETED", "EXPIRED"],
  RETURNED: ["COMPLETED", "EXPIRED"],
  // EXPIRED (đồ ở kho) chỉ đóng bằng trao trả có xác minh ở /admin/storage — server từ chối PUT /status.
};

export function adminOrderNextStatuses(status: string | null | undefined): AdminOrderStatus[] {
  return ADMIN_ORDER_STATUS_TRANSITIONS[(status ?? "").toUpperCase()] ?? [];
}

/** Loại đơn (`STORAGE` là giá trị cũ còn sót). */
export const ADMIN_ORDER_TYPES = ["SEND", "RENTAL", "DRONE_DELIVERY"] as const;

export type AdminOrderType = (typeof ADMIN_ORDER_TYPES)[number] | "STORAGE";

/** `REFUND_PENDING` = đã ghi nhận yêu cầu hoàn, chờ admin chuyển khoản. */
export const ADMIN_ORDER_PAYMENT_STATUSES = [
  "UNPAID",
  "PAID",
  "REFUND_PENDING",
  "REFUNDED",
] as const;

export type AdminOrderPaymentStatus =
  (typeof ADMIN_ORDER_PAYMENT_STATUSES)[number];

export type DroneDeliveryStage =
  | "AWAITING_DISPATCH"
  | "ACCEPTED"
  | "LAUNCHING"
  | "DEPARTED"
  | "EN_ROUTE"
  | "APPROACHING"
  | "ARRIVED"
  | "READY_FOR_PICKUP";

export interface AdminOrderReceiver {
  userId: number | null;
  name: string | null;
  phone: string | null;
  /** Email người gửi ghi trên đơn (khác `accountEmail` của tài khoản Lock.R). */
  email: string | null;
  accountFullName: string | null;
  accountPhoneNumber: string | null;
  accountEmail: string | null;
}

/** Bóc tách phí của đơn. `overtimeFee` = `extraFee`; `basePrice` = `totalPrice − extraFee`. */
export interface AdminOrderFees {
  originalPrice: number | null;
  reservationFee: number | null;
  storagePrice: number | null;
  shippingFee: number | null;
  extraFee: number | null;
  overtimeFee: number | null;
  discount: number | null;
  basePrice: number | null;
  totalPrice: number | null;
}

/** Tổng hợp thanh toán của đơn, lấy từ payment-service. `null` = không gọi được service. */
export interface AdminOrderPaymentSummary {
  paymentCount: number;
  latestPaymentId: number | null;
  latestMethod: string | null;
  latestStatus: string | null;
  latestAmount: number | null;
  latestCreatedAt: string | null;
  paidAmount: number | null;
  lastPaidMethod: string | null;
  lastPaidAt: string | null;
  refundedAmount: number | null;
  outstandingAmount: number | null;
}

/** Thông tin chuyến bay drone, chỉ có khi `type = DRONE_DELIVERY`. */
export interface AdminOrderDrone {
  missionId: number | null;
  missionStatus: string | null;
  deliveryStage: DroneDeliveryStage | null;
  droneUnitId: number | null;
  droneCode: string | null;
  sourceLockerId: number | null;
  sourceLocker: LockerSummary | null;
  destinationLockerId: number | null;
  assignedByUserId: number | null;
  readyToLaunchAt: string | null;
  launchingAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminOrderTimelineEntry {
  oldStatus: AdminOrderStatus | null;
  newStatus: AdminOrderStatus;
  changedByUserId: number | null;
  changedByName: string | null;
  note: string | null;
  createdAt: string;
  /** Vị trí của kiện lúc ghi mốc (chỉ đơn drone); null ở mốc cũ hoặc khi không có số đo. */
  latitude?: number | null;
  longitude?: number | null;
  /** PICKUP_ADDRESS | TECHNICIAN | SOURCE_LOCKER | DRONE | DRONE_SIMULATED | DESTINATION_LOCKER */
  locationSource?: string | null;
}

/** Khai báo kiện như app khách thấy (`OrderParcelView`). */
export interface CustomerOrderParcel {
  description: string | null;
  weightGrams: number | null;
  actualWeight: number | null;
  weightUnit: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  category: string | null;
  declaredValue: number | null;
  fragile: boolean | null;
  prohibitedItemsDeclaredAt: string | null;
}

/**
 * Đơn đúng như app khách nhận (`GET /api/orders/{id}`, admin được phép đọc) — chỉ các field trang chi
 * tiết admin dùng để hiện giống màn "Chi tiết đơn" của khách.
 */
export interface CustomerOrderView {
  id: number;
  type: string;
  status: string;
  pinCode: string | null;
  /** Token QR đã ký — đúng mã khách quét ở tủ. */
  qrToken: string | null;
  totalPrice: number | null;
  receiverName: string | null;
  receiverPhone: string | null;
  receiverEmail: string | null;
  customerNote: string | null;
  deliveryAddress: string | null;
  rentalDurationHours: number | null;
  accessBlockReason: string | null;
  pickupOvertimeFee: number | null;
  paidAmount: number | null;
  amountDue: number | null;
  milestones: { code: string; label: string; occurredAt: string | null }[] | null;
  parcel: CustomerOrderParcel | null;
  paidAt: string | null;
  dropOpenedAt: string | null;
  intendedReceiveAt: string | null;
  delegateName: string | null;
  delegatePhone: string | null;
  delegateNote: string | null;
  delegatedAt: string | null;
  sourceLockerId: number | null;
  destinationLockerId: number | null;
  routeDistanceMeters: number | null;
  parcelDroppedAt: string | null;
  parcelReturnedAt: string | null;
  deliveryBlockReasonLabel: string | null;
  deliveryBlockedAt: string | null;
  failureReasonLabel: string | null;
  failedAt: string | null;
  pointsUsed: number | null;
  pointsDiscount: number | null;
  overtimeRatePerHour: number | null;
  boxIncidentOpenedAt: string | null;
  /** Mã khách đọc cho KTV khi lấy hàng tận nhà; chỉ có trước khi KTV cầm kiện. */
  dronePickupCode: string | null;
  pendingExtensionHours?: number | null;
  pendingExtensionFee?: number | null;
  extendedHours?: number | null;
  initialDurationHours?: number | null;
}

/** Một dòng kiện hàng (`OrderDetailResponse`). `price` đã là thành tiền của cả dòng. */
export interface AdminOrderDetailLine {
  serviceId: number | null;
  quantity: number | null;
  price: number | null;
  description: string | null;
}

/**
 * Một đơn hàng ở màn hình admin. Các đối tượng làm giàu (`customer`, `locker`,
 * `store`, `payment`, `drone`, số ô) là `null` khi không có dữ liệu hoặc service
 * nguồn lỗi — danh sách vẫn hiển thị được.
 */
export interface AdminOrder {
  id: number;
  orderCode: string | null;
  userId: number | null;
  receiverId: number | null;
  lockerId: number | null;
  sendBoxId: number | null;
  receiveBoxId: number | null;
  storeId: number | null;
  staffId: number | null;
  type: AdminOrderType;
  serviceCategory: string | null;
  status: AdminOrderStatus;
  deliveryStage: DroneDeliveryStage | null;
  pinCode: string | null;
  qrToken: string | null;
  actualWeight: number | null;
  weightUnit: string | null;
  extraFee: number | null;
  discount: number | null;
  totalPrice: number | null;
  originalPrice: number | null;
  promotionCode: string | null;
  /** Chuỗi các mã nối bằng dấu phẩy (`"KM1,KM2"`), không phải mảng. */
  appliedPromotionCodes: string | null;
  /** Số điểm thưởng khách dùng cho đơn (0 = không dùng). Backend cũ chưa có. */
  pointsUsed?: number | null;
  /** Số tiền giảm nhờ điểm, trừ sau voucher. Backend cũ chưa có. */
  pointsDiscount?: number | null;
  nextAction: string | null;
  nextActionMessage: string | null;
  paymentRequired: boolean | null;
  paymentStatus: AdminOrderPaymentStatus | null;
  overtime: boolean | null;
  pickupDeadline: string | null;
  returnedAt: string | null;
  completedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  orderDetails: AdminOrderDetailLine[] | null;

  receiverUserId: number | null;
  receiverPhone: string | null;
  receiverName: string | null;
  destinationLockerId: number | null;
  reservedBoxId: number | null;
  fulfillmentMode: string | null;
  paidAt: string | null;
  parcelWeightGrams: number | null;
  reservationFee: number | null;
  storagePrice: number | null;
  shippingFee: number | null;
  pinCodeIssuedAt: string | null;
  receiveAt: string | null;
  intendedReceiveAt: string | null;
  rentalDurationHours: number | null;
  lastReminderAt: string | null;
  description: string | null;
  customerNote: string | null;
  staffNote: string | null;
  cancelReason: number | null;
  deliveryAddress: string | null;

  customer: CustomerSummary | null;
  receiver: AdminOrderReceiver | null;
  locker: LockerSummary | null;
  destinationLocker: LockerSummary | null;
  store: StoreSummary | null;
  sendBoxNumber: number | null;
  receiveBoxNumber: number | null;
  reservedBoxNumber: number | null;
  fees: AdminOrderFees | null;
  payment: AdminOrderPaymentSummary | null;
  drone: AdminOrderDrone | null;
  /** Chỉ có ở `/detail`; `null` trong danh sách. */
  timeline: AdminOrderTimelineEntry[] | null;
  /** Chỉ có khi đơn EXPIRED (đồ đã dời vào kho vì quá hạn lấy). Backend cũ chưa có. */
  storage?: AdminOrderStorage | null;
  /** Biên bản trao đồ lưu kho tại quầy. Chỉ có ở `/detail` của đơn đã trao; backend cũ chưa có. */
  handover?: AdminOrderHandover | null;
  pendingExtensionHours?: number | null;
  pendingExtensionFee?: number | null;
  extendedHours?: number | null;
  initialDurationHours?: number | null;
  dropOpenedAt?: string | null;
  parcelDroppedAt?: string | null;
  boxIncidentOpenedAt?: string | null;
  boxIncidentBlocksAccess?: boolean | null;
  rentalCellType?: string | null;
  pointsRefundedAt?: string | null;
  staff?: CustomerSummary | null;
  sourceLockerId?: number | null;
  sourceLocker?: LockerSummary | null;
  sourceBoxId?: number | null;
  sourceBoxNumber?: number | null;
  parcel?: CustomerOrderParcel | null;
  delegate?: AdminOrderDelegate | null;
  incidentPolicy?: AdminOrderIncidentPolicy | null;
  rating?: AdminOrderRating | null;
  complaints?: AdminOrderComplaint[] | null;
  parcelReturnedBy?: CustomerSummary | null;
  parcelReturnNote?: string | null;
  /** Sự cố rơi kiện của đơn drone (F1-G27). Backend cũ chưa có. */
  dropIncident?: AdminOrderDropIncident | null;
}

/**
 * Sự cố rơi kiện gắn với đơn drone. `atHub` = KTV đã xác nhận niêm phong kiện về hub và sự cố chưa xong ⇒ đơn nằm ở
 * "Đồ lưu kho"; admin xử lý tiếp trên trang sự cố.
 */
export interface AdminOrderDropIncident {
  id: number;
  incidentCode: string | null;
  status: string | null;
  parcelStatus: string | null;
  redeliveryStatus: string | null;
  compensationStatus: string | null;
  atHub: boolean;
  /** LocalDateTime UTC, không offset. */
  returnedToHubAt: string | null;
  returnedToHubByUserId: number | null;
  returnedToHubByName: string | null;
  hubLockerId: number | null;
  hubName: string | null;
  recoveryBoxNumber?: number | null;
  recoveryBoxPin?: string | null;
  recoveryStorageConfirmedAt?: string | null;
}

/** Lý do đơn nằm ở "Đồ lưu kho": quá hạn lấy (EXPIRED) hoặc kiện rơi đã niêm phong về hub. */
export type StorageReason = "OVERDUE" | "DRONE_DROP";

export interface AdminOrderDelegate {
  name: string | null;
  phone: string | null;
  note: string | null;
  delegatedAt: string | null;
}

export interface AdminOrderIncidentPolicy {
  version: string | null;
  compensationEnabled: boolean | null;
  compensationRate: number | null;
  compensationCap: number | null;
  freeRedelivery: boolean | null;
  refundShippingFee: boolean | null;
  recoverySlaHours: number | null;
  approvalRequired: boolean | null;
  disputeAllowed: boolean | null;
}

export interface AdminOrderRating {
  id: number;
  rating: number;
  comment: string | null;
  adminReply: string | null;
  resolved: boolean;
  createdAt: string | null;
  repliedAt: string | null;
}

export interface AdminOrderComplaint {
  id: number;
  type: string;
  description: string;
  status: string;
  createdAt: string | null;
}

export type HandoverRecipientType = "SENDER" | "RECEIVER" | "DELEGATE" | "OTHER";
export type HandoverCollectionMethod = "CASH" | "TRANSFER";

export interface AdminOrderHandover {
  /** LocalDateTime UTC, không offset. */
  handedOverAt: string | null;
  handedOverByUserId: number | null;
  handedOverByName: string | null;
  recipientType: HandoverRecipientType;
  recipientName: string | null;
  recipientPhone: string | null;
  photoUrl: string | null;
  collectedAmount: number | null;
  collectionMethod: HandoverCollectionMethod | null;
  note: string | null;
}

/** Đồ đã dời vào kho: lúc vào kho và ai chuyển (`movedByUserId` null ⇒ hệ thống tự chuyển khi quá hạn). */
/**
 * Giai đoạn lưu kho của đơn EXPIRED: KTV chưa lấy hàng ra khỏi ô → đang mang về kho → KTV báo đã cho vào kho
 * → admin xác nhận đã lưu kho (mới trao trả được). `null` = đơn của luồng cũ, coi như đã ở kho.
 */
export type StorageStage = "AWAITING_RETRIEVAL" | "IN_TRANSIT" | "DELIVERED" | "IN_STORAGE";

export interface AdminOrderStorage {
  /** LocalDateTime UTC, không offset. */
  storedAt: string | null;
  movedByUserId: number | null;
  movedByName: string | null;
  note: string | null;
  stage?: StorageStage | null;
  /** Phiếu "mang đồ quá hạn về kho" của KTV phụ trách tủ và ô giữ đồ. */
  retrievalTicketId?: number | null;
  retrievalBoxId?: number | null;
  retrievedAt?: string | null;
  retrievedByUserId?: number | null;
  retrievedByName?: string | null;
  receivedAt?: string | null;
  receivedByUserId?: number | null;
  receivedByName?: string | null;
  /** KTV báo đã cho đồ vào kho; ảnh và ghi chú admin chụp khi xác nhận (tuỳ chọn). */
  deliveredAt?: string | null;
  deliveredByUserId?: number | null;
  deliveredByName?: string | null;
  receivedPhotoUrl?: string | null;
  receivedNote?: string | null;
}

/** Admin xác nhận đã lưu kho: ảnh (purpose STORAGE_HANDOVER) và ghi chú đều tuỳ chọn. */
export interface StorageReceivedRequest {
  id: number;
  photo?: MediaUpload;
  note?: string;
}

export interface AdminOrderSearchParams {
  page?: number;
  size?: number;
  status?: string[];
  type?: string[];
  paymentStatus?: string[];
  from?: string;
  to?: string;
  userId?: number;
  /** Đơn người này là người nhận (có tài khoản). */
  receiverUserId?: number;
  lockerId?: number;
  storeId?: number;
  q?: string;
  /** `field,dir` — ví dụ `createdAt,desc`. */
  sort?: string;
  /** Giai đoạn lưu kho (đơn EXPIRED); IN_STORAGE gồm cả đơn luồng cũ. */
  storageStage?: StorageStage[];
  /** Trang "Đồ lưu kho": đơn quá hạn đã vào kho và/hoặc kiện rơi đã niêm phong về hub (OR giữa các lý do). */
  storageReason?: StorageReason[];
}

/** Body JSON của `PUT|PATCH /api/admin/orders/{id}/status`. */
export interface UpdateAdminOrderStatusRequest {
  id: number;
  status: AdminOrderStatus;
  /** Id admin đang thao tác, để timeline ghi nhận ai đổi. */
  staffId?: number;
  receiveBoxId?: number | null;
}

/** Body của `POST /api/admin/orders/{id}/storage-handover` (`id` đi trên URL). */
export interface StorageHandoverRequest {
  id: number;
  recipientType: HandoverRecipientType;
  /** SENDER | RECEIVER | DELEGATE: 4 số cuối SĐT người tới nhận đọc — server tự đối chiếu. */
  phoneLast4?: string;
  /** OTHER: bắt buộc họ tên, SĐT và `note` (lý do). */
  recipientName?: string;
  recipientPhone?: string;
  photo: MediaUpload;
  /** Bắt buộc khi khách còn nợ: số đã thu (≥ số nợ) và cách thu. */
  collectedAmount?: number;
  collectionMethod?: HandoverCollectionMethod;
  note?: string;
}

// ============================================
// Thanh toán — /api/admin/payments/**
// ============================================

export const ADMIN_PAYMENT_STATUSES = ["PENDING", "COMPLETED", "FAILED"] as const;

export type AdminPaymentStatus = (typeof ADMIN_PAYMENT_STATUSES)[number];

/** Phương thức đang dùng — nguồn cho mọi danh sách lựa chọn (bộ lọc, form). */
export const ADMIN_PAYMENT_METHODS = ["SEPAY", "CASH"] as const;

/**
 * Đã ngừng: backend không nhận thanh toán mới bằng các phương thức này, nhưng giao dịch cũ vẫn mang
 * giá trị đó. Chỉ giữ để hiển thị lịch sử — không đưa vào lựa chọn. `WALLET` hiện là "Phương thức cũ".
 */
export const LEGACY_ADMIN_PAYMENT_METHODS = ["WALLET", "VNPAY", "MOMO"] as const;

export type AdminPaymentMethod =
  | (typeof ADMIN_PAYMENT_METHODS)[number]
  | (typeof LEGACY_ADMIN_PAYMENT_METHODS)[number];

/** Tóm tắt đơn kèm theo giao dịch. */
export interface AdminPaymentOrderBrief {
  id: number;
  orderCode: string | null;
  type: AdminOrderType | null;
  serviceCategory: string | null;
  status: AdminOrderStatus | null;
  paymentStatus: AdminOrderPaymentStatus | null;
  totalPrice: number | null;
  lockerId: number | null;
  createdAt: string | null;
  paidAmount?: number | null;
  parcelDeclaredValue?: number | null;
}

export interface AdminPayment {
  id: number;
  orderId: number | null;
  userId: number | null;
  amount: number;
  method: AdminPaymentMethod;
  status: AdminPaymentStatus;
  referenceId: string | null;
  referenceTransactionId: string | null;
  paymentUrl: string | null;
  qrCodeUrl: string | null;
  deeplink: string | null;
  description: string | null;
  content: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  /** `= updatedAt` khi COMPLETED, ngược lại `null` (bảng không có cột paid_at). */
  paidAt: string | null;
  refundedAmount: number | null;
  order: AdminPaymentOrderBrief | null;
  customer: CustomerSummary | null;
}

export type AdminRefundStatus = "COMPLETED" | "PENDING" | "REJECTED" | "FAILED";

export interface AdminRefund {
  id: number;
  paymentId: number;
  orderId: number | null;
  amount: number;
  status: AdminRefundStatus;
  reason: string | null;
  transactionId: string | null;
  processedByUserId: number | null;
  requestedAt: string | null;
  processedAt: string | null;
  userId: number | null;
  paymentMethod: AdminPaymentMethod | null;
  paymentAmount: number | null;
  paymentReferenceId: string | null;
  bankName?: string | null;
  bankCode?: string | null;
  accountNumber?: string | null;
  accountHolderName?: string | null;
  rejectionReason?: string | null;
  bankTransferRef?: string | null;
  proofImageUrl?: string | null;
  customerAttachmentUrl?: string | null;
  order: AdminPaymentOrderBrief | null;
  customer: CustomerSummary | null;
  processedBy: CustomerSummary | null;
  refundPercentage?: number | null;
}

export interface AdminPaymentDetail {
  payment: AdminPayment;
  refunds: AdminRefund[];
  /** Các giao dịch khác của cùng đơn, mới nhất trước. */
  orderPayments: AdminPayment[];
}

export interface AdminPaymentSearchParams {
  page?: number;
  size?: number;
  status?: string[];
  method?: string[];
  from?: string;
  to?: string;
  userId?: number;
  orderId?: number;
  q?: string;
  sort?: string;
}

export type RevenueEntryKind = "PAYMENTS" | "REFUNDS" | "NET";

/** Một khoản thu hoặc hoàn tạo nên số trên thẻ doanh thu; khoản hoàn mang dấu âm khi kind = NET. */
export interface RevenueEntry {
  kind: RevenueEntryKind;
  orderId: number | null;
  orderCode: string | null;
  orderType: string | null;
  userId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  amount: number;
  method: AdminPaymentMethod | null;
  at: string;
}

export interface RevenueEntriesResponse {
  from: string;
  to: string;
  kind: RevenueEntryKind;
  total: number;
  orderCount: number;
  entries: RevenueEntry[];
}

export interface AdminRefundSearchParams {
  page?: number;
  size?: number;
  status?: string[];
  from?: string;
  to?: string;
  orderId?: number;
  paymentId?: number;
  userId?: number;
  sort?: string;
}

/** Một dòng thống kê theo khoá (trạng thái hoặc phương thức). */
export interface PaymentStatsBucket {
  key: string;
  count: number;
  amount: number;
  completedCount: number;
  completedAmount: number;
}

export interface PaymentStatsGroup {
  count: number;
  amount: number;
  completedCount: number;
  completedAmount: number;
}

export interface PaymentStatsPeriod {
  from: string;
  to: string;
  totalCount: number;
  totalAmount: number;
  completedCount: number;
  completedAmount: number;
  pendingCount: number;
  pendingAmount: number;
  failedCount: number;
  failedAmount: number;
  otherCount: number;
  otherAmount: number;
  /** `completedCount / totalCount × 100`; `null` khi chưa có giao dịch nào. */
  successRate: number | null;
  orderPayments: PaymentStatsGroup;
  refundCount: number;
  refundAmount: number;
  /** `orderPayments.completedAmount − refundAmount`. */
  netCollectedAmount: number;
  byStatus: PaymentStatsBucket[];
  byMethod: PaymentStatsBucket[];
}

export interface PaymentStatsChanges {
  totalCountPct: number | null;
  totalAmountPct: number | null;
  completedCountPct: number | null;
  completedAmountPct: number | null;
  refundAmountPct: number | null;
  netCollectedAmountPct: number | null;
  /** Chênh lệch theo điểm phần trăm, không phải %. */
  successRatePoints: number | null;
}

export interface PaymentStatsResponse {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  current: PaymentStatsPeriod;
  previous: PaymentStatsPeriod;
  today: PaymentStatsPeriod;
  yesterday: PaymentStatsPeriod;
  changes: PaymentStatsChanges;
  todayChanges: PaymentStatsChanges;
}

// ============================================
// Doanh thu — /api/admin/revenue/**
// ============================================

export interface RevenuePeriod {
  from: string;
  to: string;
  totalRevenue: number;
  refundAmount: number;
  netRevenue: number;
  /** Đơn được TẠO trong kỳ, mọi trạng thái. */
  orderCount: number;
  /** Số đơn có ít nhất một lần thu tiền trong kỳ. */
  paidOrderCount: number;
  paymentCount: number;
  completedOrderCount: number;
  canceledOrderCount: number;
  /** `totalRevenue / paidOrderCount`; `null` khi chưa thu được đơn nào. */
  averageOrderValue: number | null;
}

export interface RevenueChanges {
  totalRevenuePct: number | null;
  refundAmountPct: number | null;
  netRevenuePct: number | null;
  orderCountPct: number | null;
  paidOrderCountPct: number | null;
  averageOrderValuePct: number | null;
}

export interface RevenueSummaryResponse {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  current: RevenuePeriod;
  previous: RevenuePeriod;
  changes: RevenueChanges;
  today: RevenuePeriod;
  thisWeek: RevenuePeriod;
  thisMonth: RevenuePeriod;
}

export interface RevenueDay {
  /** `yyyy-MM-dd`, ngày Việt Nam. */
  date: string;
  revenue: number;
  refundAmount: number;
  netRevenue: number;
  paidOrderCount: number;
  paymentCount: number;
  /** Đơn được tạo trong ngày đó. */
  orderCount: number;
}

export interface RevenueDailyResponse {
  from: string;
  to: string;
  totalRevenue: number;
  days: RevenueDay[];
}

/** Ngoài loại đơn còn có dòng tổng hợp `OVERTIME_FEE` cho phí quá hạn đã thu. */
export type RevenueServiceType =
  | AdminOrderType
  | "OVERTIME_FEE"
  | "OTHER"
  | "UNKNOWN";

export interface RevenueByServiceItem {
  serviceType: RevenueServiceType;
  revenue: number;
  refundAmount: number;
  netRevenue: number;
  sharePct: number | null;
  orderCount: number;
  paidOrderCount: number;
  paymentCount: number;
}

export interface RevenueByServiceResponse {
  from: string;
  to: string;
  totalRevenue: number;
  items: RevenueByServiceItem[];
}

export interface RevenueByMethodItem {
  method: AdminPaymentMethod;
  revenue: number;
  refundAmount: number;
  netRevenue: number;
  sharePct: number | null;
  paymentCount: number;
  paidOrderCount: number;
}

export interface RevenueByMethodResponse {
  from: string;
  to: string;
  totalRevenue: number;
  items: RevenueByMethodItem[];
}

export interface RevenueByLockerItem {
  /** `null` = đơn không gắn tủ nào. */
  lockerId: number | null;
  code: string | null;
  name: string | null;
  address: string | null;
  status: string | null;
  storeId: number | null;
  storeName: string | null;
  /** Tính cả ô ngừng hoạt động. */
  boxCount: number;
  orderCount: number;
  paidOrderCount: number;
  revenue: number;
  refundAmount: number;
  netRevenue: number;
  /** `revenue / boxCount`; `null` khi tủ chưa có ô. */
  revenuePerBox: number | null;
  sharePct: number | null;
}

export interface RevenueByLockerResponse {
  from: string;
  to: string;
  totalRevenue: number;
  /** `false` = locker/store-service lỗi: tên trống và có thể thiếu tủ doanh thu 0. */
  lookupAvailable: boolean;
  items: RevenueByLockerItem[];
}

export interface RevenueByStoreItem {
  /** `null` = đơn chưa gán cửa hàng. */
  storeId: number | null;
  name: string | null;
  address: string | null;
  contactPhone: string | null;
  lockerCount: number;
  boxCount: number;
  orderCount: number;
  paidOrderCount: number;
  revenue: number;
  refundAmount: number;
  netRevenue: number;
  sharePct: number | null;
}

export interface RevenueByStoreResponse {
  from: string;
  to: string;
  totalRevenue: number;
  lookupAvailable: boolean;
  items: RevenueByStoreItem[];
}

export interface CustomerRevenue {
  userId: number;
  fullName: string | null;
  phoneNumber: string | null;
  email: string | null;
  orderCount: number;
  paidOrderCount: number;
  totalSpent: number;
  refundAmount: number;
  netSpent: number;
  averageOrderValue: number | null;
  /** Đơn tạo gần nhất TRONG KỲ. */
  lastOrderAt: string | null;
  /** Lần thu tiền gần nhất TRONG KỲ. */
  lastPaidAt: string | null;
}

export interface RevenueByCustomerParams extends DateRange {
  page?: number;
  size?: number;
  sort?: string;
  q?: string;
}

export interface CustomerRevenueOrder {
  orderId: number;
  orderCode: string | null;
  type: AdminOrderType | null;
  status: AdminOrderStatus | null;
  paymentStatus: AdminOrderPaymentStatus | null;
  lockerId: number | null;
  lockerCode: string | null;
  lockerName: string | null;
  totalPrice: number | null;
  extraFee: number | null;
  discount: number | null;
  paidInRange: number | null;
  refundedInRange: number | null;
  /** Tổng đã thu mọi thời điểm; `null` khi payment-service lỗi. */
  paidAllTime: number | null;
  paymentMethods: AdminPaymentMethod[] | null;
  lastPaymentMethod: AdminPaymentMethod | null;
  lastPaidAt: string | null;
  createdAt: string | null;
  paidAt: string | null;
  completedAt: string | null;
}

export interface CustomerRevenueDetail {
  from: string;
  to: string;
  userId: number;
  fullName: string | null;
  phoneNumber: string | null;
  email: string | null;
  status: string | null;
  orderCount: number;
  paidOrderCount: number;
  totalSpent: number;
  refundAmount: number;
  netSpent: number;
  averageOrderValue: number | null;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  orders: CustomerRevenueOrder[];
}
