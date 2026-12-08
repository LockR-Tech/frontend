import { useMemo } from "react";
import { useGetAllUsersQuery } from "~/stores/apis/admin/users";
import type { LockerReportResponse } from "~/stores/apis/admin/lockerOps";
import { AssignReportDialog } from "../../maintenance/AssignReportDialog";
import type { TechnicianSummary } from "../../maintenance/technician-detail";

interface StorageReassignDialogProps {
  ticket: LockerReportResponse | null;
  onClose: () => void;
  onDone?: () => void;
}

/**
 * Giao việc mang đồ quá hạn về kho cho KTV tủ khác (duyệt "Xin chuyển giao" hoặc KTV vắng). Backend cấp hạn
 * mới và mã OTP mới cho người nhận việc.
 */
export function StorageReassignDialog({ ticket, onClose, onDone }: StorageReassignDialogProps) {
  const users = useGetAllUsersQuery({ page: 0, size: 1000 }, { skip: ticket === null });
  const technicians: TechnicianSummary[] = useMemo(() => {
    const raw = users.data?.data as unknown;
    const list: Array<Record<string, unknown>> = Array.isArray(raw)
      ? raw
      : ((raw as { content?: Array<Record<string, unknown>> })?.content ?? []);
    return list
      .filter((u) => {
        const roles = (u.roles as string[] | undefined) ?? [];
        return roles.includes("LOCKER_TECHNICIAN") || roles.includes("ROLE_LOCKER_TECHNICIAN");
      })
      .filter((u) => u.id !== ticket?.assignedToUserId)
      .map((u) => {
        const status = String(u.status ?? "ACTIVE").toUpperCase();
        return {
          id: Number(u.id),
          fullName: String(u.fullName ?? u.name ?? `#${u.id}`),
          email: String(u.email ?? ""),
          phoneNumber: String(u.phoneNumber ?? ""),
          status,
          imageUrl: String(u.imageUrl ?? ""),
          enabled: status === "ACTIVE",
          roles: (u.roles as string[] | undefined) ?? [],
          specialty: "KIOSK" as const,
        };
      });
  }, [users.data, ticket?.assignedToUserId]);

  return (
    <AssignReportDialog
      report={ticket}
      technicians={technicians}
      open={ticket !== null}
      onOpenChange={(open) => !open && onClose()}
      onSuccess={onDone}
    />
  );
}
