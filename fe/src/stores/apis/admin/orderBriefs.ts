import { useMemo } from "react";
import { baseApi } from "../../baseAPi";
import type { ApiResponse } from "../../../types";

/** GET /api/admin/orders/briefs?ids= — mã đơn, loại, trạng thái theo lô (F1-G17). */
export interface OrderBrief {
  id: number;
  orderCode: string | null;
  type: string | null;
  status: string | null;
  deliveryStage: string | null;
}

export const orderBriefsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getOrderBriefs: builder.query<ApiResponse<OrderBrief[]>, string>({
      query: (ids) => ({ url: "/api/admin/orders/briefs", params: { ids } }),
      keepUnusedDataFor: 300,
    }),
  }),
});

/**
 * Mã đơn cho mọi id đơn đang hiện trên một bảng — một lần gọi cho cả trang. Id lặp / rỗng bị bỏ; danh sách id
 * được sắp xếp để bảng làm mới (cùng tập id) không gọi lại.
 */
export function useOrderBriefs(ids: Array<number | string | null | undefined>): Map<number, OrderBrief> {
  const key = useMemo(() => {
    const unique = [...new Set(ids.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0))];
    return unique.sort((a, b) => a - b).slice(0, 500).join(",");
  }, [ids]);
  const { data } = orderBriefsApi.useGetOrderBriefsQuery(key, { skip: !key });
  return useMemo(() => new Map((data?.data ?? []).map((brief) => [brief.id, brief])), [data]);
}
