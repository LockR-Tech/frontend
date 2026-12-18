import { useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  FlaskConical,
  MessageSquareText,
  Package,
  RefreshCw,
  RotateCw,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '~/components/shared/page-header';
import { Badge } from '~/components/ui/badge';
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
import { Tabs, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { baseApi } from '~/stores/baseAPi';
import {
  useGetDroneCommLogGroupCountsQuery,
  useGetLidTestStatusQuery,
  type DroneCommLogCategory,
  type DroneCommLogFilter,
  type LidTestStatus,
} from '~/stores/apis/admin/droneCommLogs';
import { useGetDronesQuery, type DroneResponse } from '~/stores/apis/admin/drones';
import { useGetLockerStatsQuery, type LockerStatsResponse } from '~/stores/apis/admin/lockerOps';
import { LidTestModeCard } from './LidTestModeCard';
import { LogGroupsTable } from './LogGroupsTable';
import { ServoTestCard } from './ServoTestCard';

/// Mỗi mục đích một tab; giá trị nằm trên URL (?tab=…).
const TABS: { value: string; category: DroneCommLogCategory; icon: LucideIcon; tone: string; tour: string }[] = [
  { value: 'orders', category: 'ORDER', icon: Package, tone: 'text-sky-600', tour: 'drone-logs-tab-orders' }, // data-tour
  { value: 'lid-test', category: 'LID_TEST', icon: FlaskConical, tone: 'text-amber-500', tour: 'drone-logs-tab-lid' }, // data-tour
  { value: 'servo-test', category: 'SERVO_TEST', icon: RotateCw, tone: 'text-indigo-600', tour: 'drone-logs-tab-servo' }, // data-tour
  { value: 'other', category: 'OTHER', icon: MessageSquareText, tone: 'text-slate-500', tour: 'drone-logs-tab-other' }, // data-tour
];

const DELIVERY_EVENTS = [
  'TARGET_REQUEST',
  'MARKER_DETECTED',
  'MARKER_VALIDATED',
  'MARKER_REJECTED',
  'OPEN_LID_REQUESTED',
  'LID_OPEN_ACCEPTED',
  'LID_OPENED',
  'LID_OPEN_FAILED',
  'DROP_PHASE_STARTED',
  'RELEASE_HEIGHT_WAITING',
  'RELEASE_HEIGHT_REACHED',
  'DROP_PHASE_COMPLETED',
  'DROP_REPORT_TIMEOUT',
  'PARCEL_RELEASE_FAILED',
  'CLOSE_LID_REQUESTED',
  'LID_CLOSE_ACCEPTED',
  'LID_CLOSED',
  'LID_CLOSE_FAILED',
  'DELIVERY_READY',
  'SAFETY_ABORT',
];

/// Loại sự kiện lọc được ở từng tab.
const EVENT_FILTERS: Record<DroneCommLogCategory, string[]> = {
  ORDER: DELIVERY_EVENTS,
  LID_TEST: [
    'TARGET_REQUEST',
    'MARKER_DETECTED',
    'OPEN_LID_REQUESTED',
    'LID_OPEN_ACCEPTED',
    'LID_OPENED',
    'LID_OPEN_FAILED',
    'LID_TEST_HOLD',
    'CLOSE_LID_REQUESTED',
    'LID_CLOSE_ACCEPTED',
    'LID_CLOSED',
    'LID_CLOSE_FAILED',
  ],
  SERVO_TEST: ['SERVO_TEST_REQUESTED', 'SERVO_TEST_COMPLETED', 'SERVO_TEST_FAILED'],
  OTHER: DELIVERY_EVENTS,
};

export default function DroneLogsPage() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.find((item) => item.value === searchParams.get('tab')) ?? TABS[0];
  const { category } = tab;

  // Bộ lọc
  const [order, setOrder] = useState('');
  const [droneId, setDroneId] = useState('');
  const [eventType, setEventType] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);

  // Drone và trạng thái lọc chung mọi tab; mã đơn chỉ có ở tab đơn, loại sự kiện theo từng tab.
  const commonFilter = useMemo<DroneCommLogFilter>(
    () => ({
      droneId: droneId.trim() || undefined,
      processingStatus: status === 'ALL' ? undefined : status,
    }),
    [droneId, status]
  );
  const filter = useMemo<DroneCommLogFilter>(
    () => ({
      ...commonFilter,
      order: category === 'ORDER' ? order.trim() || undefined : undefined,
      eventType: eventType === 'ALL' ? undefined : eventType,
    }),
    [commonFilter, category, order, eventType]
  );

  const { data: countsRes } = useGetDroneCommLogGroupCountsQuery(commonFilter, { pollingInterval: 15000 });
  const counts: Partial<Record<DroneCommLogCategory, number>> = countsRes?.data ?? {};

  const { data: lidTestRes } = useGetLidTestStatusQuery(undefined, { pollingInterval: 5000 });
  const lidTest: LidTestStatus | undefined = lidTestRes?.data;

  // Dữ liệu tham chiếu để gắn liên kết tới drone và tủ
  const { data: dronesRes } = useGetDronesQuery();
  const { data: lockersRes } = useGetLockerStatsQuery();
  const droneByCode = useMemo(() => {
    const map = new Map<string, DroneResponse>();
    for (const d of dronesRes?.data ?? []) {
      if (d.code) map.set(d.code.toUpperCase(), d);
    }
    return map;
  }, [dronesRes]);
  const lockerById = useMemo(() => {
    const map = new Map<number, LockerStatsResponse>();
    for (const l of lockersRes?.data ?? []) {
      if (typeof l.lockerId === 'number') map.set(l.lockerId, l);
    }
    return map;
  }, [lockersRes]);
  const lockerName = (id: number) => {
    const code = lockerById.get(id)?.code;
    return t('admin.droneLogs.locker', { label: code ? code : `#${id}` });
  };

  const refresh = () => dispatch(baseApi.util.invalidateTags(['DroneOrder'] as never));

  const changeTab = (value: string) => {
    setPage(0);
    setEventType('ALL');
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === TABS[0].value) next.delete('tab');
        else next.set('tab', value);
        return next;
      },
      { replace: true }
    );
  };

  /// Đổi bộ lọc thì về trang đầu.
  const filterWith = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(0);
  };

  return (
    <div className="space-y-4 w-full">
      <div data-tour="drone-logs-header">
        <PageHeader
          title={t('admin.droneLogs.title')}
          description={t('admin.droneLogs.description')}
          action={{
            label: t('button.refresh'),
            onClick: () => {
              refresh();
              toast.success(t('admin.droneLogs.toast.refreshed'));
            },
            icon: RefreshCw,
          }}
        />
      </div>

      <Tabs value={tab.value} onValueChange={changeTab}>
        <TabsList
          data-tour="drone-logs-tabs"
          className="grid h-auto w-full grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 p-1 bg-muted/60 border border-border/50 rounded-xl"
        >
          {TABS.map(({ value, category: tabCategory, icon: Icon, tone, tour }) => (
            <TabsTrigger
              key={value}
              value={value}
              data-tour={tour}
              className="h-9 rounded-lg gap-2 text-xs font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs"
            >
              <Icon className={`w-4 h-4 ${tone}`} />
              {t(`admin.droneLogs.tabs.${tabCategory}`)}
              <Badge variant="secondary" className="px-1.5 text-[10px] font-semibold">
                {counts[tabCategory] ?? '–'}
              </Badge>
              {tabCategory === 'LID_TEST' && lidTest?.enabled && (
                <span
                  className="h-2 w-2 rounded-full bg-amber-500"
                  title={t('admin.droneLogs.lidTest.on')}
                  aria-label={t('admin.droneLogs.lidTest.on')}
                />
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* Đang bật thử nắp thì drone không giao hàng: nhắc ở mọi tab khác. */}
      {lidTest?.enabled && category !== 'LID_TEST' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-[220px]">{t('admin.droneLogs.lidTest.warning')}</span>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => changeTab('lid-test')}>
            {t('admin.droneLogs.lidTest.openTab')}
          </Button>
        </div>
      )}

      {category === 'LID_TEST' && <LidTestModeCard lockerLabel={lockerName} />}
      {category === 'SERVO_TEST' && <ServoTestCard drones={dronesRes?.data ?? []} onSent={refresh} />}

      <Card data-tour="drone-logs-filters">
        <CardContent className="p-4">
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${category === 'ORDER' ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}
          >
            {category === 'ORDER' && (
              <div>
                <label className="text-xs font-semibold text-muted-foreground mb-1 block">
                  {t('admin.droneLogs.filter.order')}
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder={t('admin.droneLogs.filter.orderPlaceholder')}
                    value={order}
                    onChange={(e) => filterWith(setOrder)(e.target.value)}
                    className="pl-8 text-xs h-8"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-muted-foreground mb-1 block">
                {t('admin.drones.detail.info.code')}
              </label>
              <Input
                placeholder={t('admin.droneLogs.filter.dronePlaceholder')}
                value={droneId}
                onChange={(e) => filterWith(setDroneId)(e.target.value)}
                className="text-xs h-8 font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground mb-1 block">
                {t('admin.lockers.logs.filter.eventType')}
              </label>
              <Select value={eventType} onValueChange={filterWith(setEventType)}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder={t('admin.droneLogs.filter.allEvents')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('admin.droneLogs.filter.allEvents')}</SelectItem>
                  {EVENT_FILTERS[category].map((code) => (
                    <SelectItem key={code} value={code}>
                      {t(`admin.droneLogs.event.${code}`, { defaultValue: code })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground mb-1 block">
                {t('admin.droneLogs.filter.processingStatus')}
              </label>
              <Select value={status} onValueChange={filterWith(setStatus)}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder={t('admin.feedback.filters.allStatuses')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('admin.feedback.filters.allStatuses')}</SelectItem>
                  <SelectItem value="SUCCESS">{t('common.success')}</SelectItem>
                  <SelectItem value="PENDING">{t('admin.lockers.logs.result.pending')}</SelectItem>
                  <SelectItem value="IGNORED">{t('admin.droneLogs.status.ignored')}</SelectItem>
                  <SelectItem value="REJECTED">{t('admin.droneLogs.status.rejected')}</SelectItem>
                  <SelectItem value="FAILED">{t('admin.droneLogs.status.error')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <LogGroupsTable
        key={category}
        category={category}
        filter={filter}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={filterWith(setPageSize)}
        droneByCode={droneByCode}
        lockerById={lockerById}
        lidTestTargets={lidTest?.targets ?? []}
      />
    </div>
  );
}
