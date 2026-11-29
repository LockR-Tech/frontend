import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Button } from '~/components/ui/button';
import { Card, CardContent } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { ConfirmActionDialog } from '~/pages/Admin/knowledge/ConfirmActionDialog';
import { useTriggerServoTestMutation } from '~/stores/apis/admin/droneCommLogs';
import type { DroneResponse } from '~/stores/apis/admin/drones';

interface Props {
  drones: DroneResponse[];
  onSent?: () => void;
}

/// Admin gửi lệnh xoay thử servo nhả hàng xuống Pi drone (mở chốt → giữ → đóng chốt),
/// mọi thông điệp gửi/nhận hiện ngay trong bảng nhật ký bên dưới.
export function ServoTestCard({ drones, onSent }: Props) {
  const { t } = useTranslation();
  const [triggerServoTest, { isLoading }] = useTriggerServoTestMutation();
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const selectableDrones = useMemo(
    () => [...drones].sort((a, b) => Number(b.active) - Number(a.active) || a.code.localeCompare(b.code)),
    [drones]
  );

  useEffect(() => {
    if (selectableDrones.length === 0) return;
    if (!selectedCode || !selectableDrones.some((d) => d.code === selectedCode)) {
      const preferred = selectableDrones.find((d) => d.active) ?? selectableDrones[0];
      setSelectedCode(preferred.code);
    }
  }, [selectableDrones, selectedCode]);

  const targetDroneId = (selectableDrones.length > 0 ? selectedCode : manualCode).trim();

  const handleConfirm = async () => {
    if (!targetDroneId) return;
    try {
      await triggerServoTest({ droneId: targetDroneId }).unwrap();
      toast.success(t('admin.droneLogs.servoTest.toastSent', { drone: targetDroneId }));
      setConfirmOpen(false);
      onSent?.();
    } catch (err: any) {
      const serverMessage = err?.data?.message;
      toast.error(serverMessage || t('admin.droneLogs.servoTest.toastError'));
      setConfirmOpen(false);
    }
  };

  return (
    <Card data-tour="drone-logs-servo-test">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <RotateCw className="w-5 h-5 mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">{t('admin.droneLogs.servoTest.title')}</h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                {t('admin.droneLogs.servoTest.description')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectableDrones.length > 0 ? (
              <Select value={selectedCode} onValueChange={setSelectedCode}>
                <SelectTrigger className="h-8 w-[180px] text-xs font-mono">
                  <SelectValue placeholder={t('admin.droneLogs.servoTest.selectDrone')} />
                </SelectTrigger>
                <SelectContent>
                  {selectableDrones.map((d) => (
                    <SelectItem key={d.id} value={d.code} className="text-xs font-mono">
                      {d.code}
                      {!d.active ? ` (${t('admin.droneLogs.servoTest.inactive')})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={t('admin.droneLogs.filter.dronePlaceholder')}
                className="h-8 w-[180px] text-xs font-mono"
              />
            )}

            <Button
              type="button"
              size="sm"
              className="h-8 text-xs gap-1.5"
              disabled={!targetDroneId || isLoading}
              onClick={() => setConfirmOpen(true)}
            >
              {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCw className="w-3.5 h-3.5" />}
              {t('admin.droneLogs.servoTest.button')}
            </Button>
          </div>
        </div>
      </CardContent>

      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('admin.droneLogs.servoTest.confirmTitle')}
        description={
          <>
            <p>{t('admin.droneLogs.servoTest.confirmDescription', { drone: targetDroneId })}</p>
            <p className="font-medium text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{t('admin.droneLogs.servoTest.warning')}</span>
            </p>
          </>
        }
        actionLabel={t('admin.droneLogs.servoTest.confirmAction')}
        loading={isLoading}
        onConfirm={() => void handleConfirm()}
      />
    </Card>
  );
}
