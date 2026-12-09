import { useTranslation } from "react-i18next";
import { Coordinates } from "~/components/shared/Coordinates";
import { formatTime } from "~/lib/datetime";
import type { DroneOrderTracking } from "~/stores/apis/admin/droneOrders";
import { usableLivePosition, type PositionSnapshot } from "./livePosition";

/**
 * Vị trí drone hiện tại: bản tin STOMP mới nhất (drone vừa bắn về) nếu đang nghe được, không thì số
 * của API chi tiết — cùng nguồn nên hai giá trị không bao giờ lệch nhau. Dòng phụ nói rõ số lấy từ đâu.
 */
export function DronePositionValue({
  order,
  live,
}: {
  order: DroneOrderTracking;
  live: PositionSnapshot | null;
}) {
  const { t } = useTranslation();
  // F1-G22 — bỏ bản tin cũ / sai chặng, khớp bản đồ hành trình.
  live = usableLivePosition(order, live);
  const lat = live?.lat ?? order.currentLatitude;
  const lng = live?.lng ?? order.currentLongitude;
  const hasPosition = typeof lat === "number" && typeof lng === "number";

  const returnStatus = order.returnFlight?.status;
  let source: string;
  if (live) {
    source = t("admin.droneOrders.fields.positionLive", {
      time: formatTime(live.ts ? new Date(live.ts) : new Date()),
    });
  } else if (returnStatus === "RETURNED") {
    // F1-G21 — drone đã về và đậu ở trạm.
    source = t("admin.droneOrders.fields.positionParked");
  } else if (returnStatus === "OVERDUE") {
    // F1-G22 — quá hạn chưa về: drone đã "Gặp sự cố", toạ độ chỉ là ước tính.
    source = t("admin.droneOrders.map.coordsOverdue");
  } else if (returnStatus === "RETURNING") {
    source = t("admin.droneOrders.fields.positionReturning");
  } else if (order.missionStatus === "DEPOSITED") {
    source = t("admin.droneOrders.fields.positionAtLocker");
  } else if (order.fulfillmentMode === "DEMO") {
    source = t("admin.droneOrders.fields.positionSimulated");
  } else {
    source = t("admin.droneOrders.fields.positionTelemetry");
  }

  if (!hasPosition) {
    return <span className="text-xs text-muted-foreground">{t("admin.droneOrders.fields.positionNone")}</span>;
  }
  return (
    <span className="inline-flex flex-col gap-0.5">
      <Coordinates lat={lat} lng={lng} marker="drone" />
      <span className="text-[11px] font-normal text-muted-foreground">{source}</span>
    </span>
  );
}
