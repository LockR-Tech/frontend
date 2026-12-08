import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { PhotoPicker } from "~/components/shared/media";
import { isHandledUploadError, useImageUpload } from "~/hooks/useImageUpload";
import { useStorageReceivedMutation } from "@/stores/apis/admin/orders";
import { formatDateTime } from "~/lib/datetime";
import { toReportError } from "~/lib/report-error";
import type { AdminOrder } from "~/types/admin/reporting";
import { WebcamCapture } from "./WebcamCapture";

interface ReceiveIntoStorageDialogProps {
  order: AdminOrder | null;
  onClose: () => void;
  onDone?: () => void;
}

/**
 * Admin xác nhận đã lưu kho đồ KTV mang về (đang mang về / KTV đã báo cho vào kho → đã ở kho). Ảnh và ghi chú
 * tuỳ chọn. Sau bước này khách mới được báo tới nhận và nút "Trao trả" mới hiện.
 */
export function ReceiveIntoStorageDialog({ order, onClose, onDone }: ReceiveIntoStorageDialogProps) {
  const { t } = useTranslation();
  const [receive, { isLoading }] = useStorageReceivedMutation();
  const { upload, items: uploadItems, isUploading } = useImageUpload("STORAGE_HANDOVER");
  const [photos, setPhotos] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const busy = isLoading || isUploading;
  const storage = order?.storage;
  const code = order?.orderCode ?? (order ? `#${order.id}` : "");

  useEffect(() => {
    setPhotos([]);
    setNote("");
  }, [order?.id]);

  const who = (name?: string | null, id?: number | null) => name || (id ? `#${id}` : "—");

  const confirm = async () => {
    if (!order) return;
    try {
      const [photo] = photos.length > 0 ? await upload(photos) : [undefined];
      await receive({
        id: order.id,
        ...(photo ? { photo } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }).unwrap();
      toast.success(t("admin.storage.receive.done", { code }));
      onDone?.();
      onClose();
    } catch (error) {
      if (isHandledUploadError(error)) return;
      toast.error(
        toReportError(error as Parameters<typeof toReportError>[0])?.message ?? t("admin.storage.receive.failed"),
      );
    }
  };

  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-lg" data-tour="storage-receive-dialog">
        <DialogHeader>
          <DialogTitle>{t("admin.storage.receive.title")}</DialogTitle>
          <DialogDescription>{t("admin.storage.receive.description", { code })}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {(storage?.retrievedAt || storage?.deliveredAt) && (
            <div className="space-y-1 rounded-md border bg-muted/30 p-3 text-sm">
              {storage?.retrievedAt && (
                <p>
                  {t("admin.storage.receive.retrievedBy", {
                    name: who(storage.retrievedByName, storage.retrievedByUserId),
                    time: formatDateTime(storage.retrievedAt),
                  })}
                </p>
              )}
              {storage?.deliveredAt ? (
                <p>
                  {t("admin.storage.receive.deliveredBy", {
                    name: who(storage.deliveredByName, storage.deliveredByUserId),
                    time: formatDateTime(storage.deliveredAt),
                  })}
                </p>
              ) : (
                <p className="text-amber-700 dark:text-amber-400">{t("admin.storage.receive.notDeliveredYet")}</p>
              )}
            </div>
          )}

          <section className="space-y-2">
            <Label>{t("admin.storage.receive.photo")}</Label>
            {photos.length === 0 && <WebcamCapture onCapture={(file) => setPhotos([file])} disabled={busy} />}
            <PhotoPicker
              value={photos}
              onChange={setPhotos}
              maxFiles={1}
              disabled={busy}
              uploadItems={uploadItems}
              hint={t("admin.storage.receive.photoHint")}
            />
          </section>

          <section className="space-y-2">
            <Label htmlFor="storage-receive-note">{t("admin.storage.receive.note")}</Label>
            <Textarea
              id="storage-receive-note"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
              rows={2}
            />
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void confirm()} disabled={busy}>
            {t("admin.storage.receive.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
