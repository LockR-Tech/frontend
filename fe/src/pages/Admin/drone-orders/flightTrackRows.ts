import type { DroneFlightTrackPoint, DroneReturnView } from "~/stores/apis/admin/droneOrders";

/** Một dòng của bảng nhật ký vị trí bay: điểm GPS đã lưu, hoặc mốc "drone đã về trạm" (F1-G25). */
export interface FlightTrackRow {
  recordedAt: string;
  stage: string;
  latitude: number | null;
  longitude: number | null;
  headingDeg: number | null;
  batteryPercent: number | null;
  droneCode: string | null;
  /** DRONE · DRONE_SIMULATED · RETURN_CONFIRMED (mốc đã về trạm). */
  source: string;
  /** Chỉ ở mốc đã về trạm: TECHNICIAN | STATION_TECHNICIAN | ADMIN | TELEMETRY | SIMULATOR. */
  confirmSource?: string | null;
  confirmedByName?: string | null;
  confirmedByUserId?: number | null;
}

export const RETURN_CONFIRMED = "RETURN_CONFIRMED";
export const RETURNED_TO_STATION = "RETURNED_TO_STATION";

/** Mốc drone đã về trạm lấy từ chặng bay về đã xác nhận; chưa về (hoặc chặng bị đóng ngang) thì không có. */
export function returnedMark(returnFlight: DroneReturnView | null | undefined, droneCode: string | null): FlightTrackRow | null {
  if (!returnFlight || returnFlight.status !== "RETURNED" || !returnFlight.returnedAt) return null;
  return {
    recordedAt: returnFlight.returnedAt,
    stage: RETURNED_TO_STATION,
    latitude: returnFlight.stationLatitude ?? null,
    longitude: returnFlight.stationLongitude ?? null,
    headingDeg: null,
    batteryPercent: returnFlight.batteryPercent ?? null,
    droneCode,
    source: RETURN_CONFIRMED,
    confirmSource: returnFlight.confirmSource,
    confirmedByName: returnFlight.confirmedByName,
    confirmedByUserId: returnFlight.confirmedByUserId,
  };
}

/** Các dòng của bảng, mới nhất trước: điểm GPS đã lưu + mốc đã về trạm (xếp theo giờ). */
export function flightTrackRows(
  points: DroneFlightTrackPoint[],
  returnFlight: DroneReturnView | null | undefined,
  droneCode: string | null,
): FlightTrackRow[] {
  const rows: FlightTrackRow[] = points.map((p) => ({ ...p }));
  const mark = returnedMark(returnFlight, droneCode ?? points[points.length - 1]?.droneCode ?? null);
  if (mark) rows.push(mark);
  // Ổn định: cùng thời điểm thì giữ thứ tự gốc (điểm GPS trước, mốc về trạm sau).
  return rows
    .map((row, index) => ({ row, index, at: Date.parse(row.recordedAt) }))
    .sort((a, b) => (a.at === b.at || Number.isNaN(a.at) || Number.isNaN(b.at) ? b.index - a.index : b.at - a.at))
    .map(({ row }) => row);
}

/** Khoá i18n (dưới `admin.droneOrders.flightTrack.confirmedBy.`) cho nguồn xác nhận drone đã về. */
export function confirmedByKey(confirmSource: string | null | undefined): string {
  switch (confirmSource) {
    case "TECHNICIAN":
      return "technician";
    case "STATION_TECHNICIAN":
      return "stationTechnician";
    case "ADMIN":
      return "admin";
    case "TELEMETRY":
      return "telemetry";
    case "SIMULATOR":
      return "simulator";
    default:
      return "unknown";
  }
}
