import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { useStorageReceivedMutation } from "@/stores/apis/admin/orders";
import { formatDateTime } from "~/lib/datetime";
import { toReportError } from "~/lib/report-error";
import type { AdminOrder } from "~/types/admin/reporting";

interface ReceiveIntoStorageDialogProps {
  order: AdminOrder | null;
  onClose: () => void;
  onDone?: () => void;
}

/**
 * Quầy xác nhận đã nhận đồ KTV mang về (giai đoạn "Đang mang về" → "Đã ở quầy"). Sau bước này khách mới được
 * báo tới nhận và nút "Trao trả" mới hiện.
 */
export function ReceiveIntoStorageDialog({ order, onClose, onDone }: ReceiveIntoStorageDialogProps) {
  const { t } = useTranslation();
  const [receive, { isLoading }] = useStorageReceivedMutation();
  const storage = order?.storage;
  const code = order?.orderCode ?? (order ? `#${order.id}` : "");

  const confirm = async () => {
    if (!order) return;
    try {
      await receive(order.id).unwrap();
      toast.success(t("admin.storage.receive.done", { code }));
      onDone?.();
      onClose();
    } catch (error) {
      toast.error(
        toReportError(error as Parameters<typeof toReportError>[0])?.message ?? t("admin.storage.receive.failed"),
      );
    }
  };

  return (
    <AlertDialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent data-tour="storage-receive-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("admin.storage.receive.title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("admin.storage.receive.description", { code })}</AlertDialogDescription>
        </AlertDialogHeader>
        {storage?.retrievedAt && (
          <p className="rounded-md border bg-muted/30 p-3 text-sm">
            {t("admin.storage.receive.retrievedBy", {
              name: storage.retrievedByName || (storage.retrievedByUserId ? `#${storage.retrievedByUserId}` : "—"),
              time: formatDateTime(storage.retrievedAt),
            })}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={isLoading}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {t("admin.storage.receive.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
