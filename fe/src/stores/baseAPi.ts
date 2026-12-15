import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query";
import { API_BASE_URL, CONTENT_TYPES } from "../constants";
import { getAccessToken, recoverFromUnauthorized } from "../utils/auth-session";
import { SERVER_LANGUAGE_HEADER, serverLanguageFor } from "../utils/server-language";

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,
  prepareHeaders: (headers, { arg }) => {
    const token = getAccessToken();
    if (token) {
      headers.set("authorization", `Bearer ${token}`);
    }
    // Giao diện tiếng Anh ⇒ xin backend dịch chữ server tự soạn (lỗi, ghi chú mốc, nhật ký…).
    const language = serverLanguageFor(typeof arg === "string" ? arg : arg?.url ?? "");
    if (language) headers.set(SERVER_LANGUAGE_HEADER, language);
    // Upload multipart (FormData): KHÔNG tự đặt Content-Type — trình duyệt phải tự sinh
    // `multipart/form-data; boundary=...`. Mọi request khác vẫn gửi JSON như cũ.
    const body = typeof arg === "string" ? undefined : arg?.body;
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      headers.delete("Content-Type");
    } else {
      headers.set("Content-Type", CONTENT_TYPES.JSON);
    }
    return headers;
  },
});

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  // Ghi lại token đã dùng để biết request 401 này có cần refresh hay không
  const tokenUsed = getAccessToken();
  let result = await rawBaseQuery(args, api, extraOptions);

  if (result.error?.status === 401) {
    // Single-flight: các 401 song song chờ chung một lần refresh rồi gửi lại đúng một lần
    const shouldRetry = await recoverFromUnauthorized(tokenUsed);
    if (shouldRetry) {
      result = await rawBaseQuery(args, api, extraOptions);
    }
  }

  return result;
};

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    "User",
    "Auth",
    "Users",
    "Stores",
    "Lockers",
    "Orders",
    "Payments",
    "Dashboard",
    "Scheduler",
    "Loyalty", // Giữ từ main cho Admin
    "Notifications", // Thêm cho hệ thống thông báo realtime
    "NotificationStats", // Stats của notifications
    "NotificationTemplates", // Templates của notifications
    "Promotions", // Quản lý khuyến mãi
    "Drones", // Đội drone giao/nhận gắn bãi đáp tủ
    "DroneOrders", // Hành trình giao hàng bằng drone (admin theo dõi)
    "DroneOrder", // Nhật ký liên lạc drone của một đơn (droneCommLogs) — realtime làm mới theo tin DRONE_ORDER
    "DroneIncidents", // Sự cố rơi kiện, thu hồi và phương án xử lý
    "DroneFlightControl", // Thời tiết, dừng bay từng trạm, lịch sử chặn bay
    "DroneFlightLogs", // F1-G29 — hộp đen chuyến bay (Pi gửi .tlog + sự kiện sau khi hạ cánh)
    "BusinessSettings", // Quy tắc nghiệp vụ theo scope (ADR-0005)
    "BusinessSettingAudits", // Lịch sử thay đổi quy tắc nghiệp vụ
    "PaymentRefunds", // Hoàn tiền (báo cáo admin)
    "PaymentStats", // Thống kê giao dịch có so sánh kỳ trước
    "Revenue", // Doanh thu theo tiền thực thu
    "KnowledgeDocuments", // Kho tri thức của trợ lý hỏi đáp (assistant-service)
    "AssistantConversations", // Hội thoại của trợ lý (admin xem lại chất lượng)
    "KnowledgeEvalCases", // Bộ câu hỏi đánh giá truy xuất
  ],

  endpoints: () => ({}),
});
