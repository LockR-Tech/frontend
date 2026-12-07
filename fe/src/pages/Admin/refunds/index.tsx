import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  CreditCard,
  Clock,
  ArrowRight,
  ShieldCheck,
  History,
  HelpCircle,
  BookOpen,
  Users,
  List,
} from "lucide-react";
import { PageHeader } from "~/components/shared/page-header";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useGetAdminRefundsQuery } from "~/stores/apis/admin/payments";
import { formatNumber } from "~/lib/report-format";
import type { RefundUserSummary } from "~/lib/refund-history";
import type { AdminRefund } from "~/types/admin/reporting";
import { PaymentDetailModal } from "~/pages/Admin/payments/components/PaymentDetailModal";
import { RefundStats } from "./components/RefundStats";
import { RefundTable } from "./components/RefundTable";
import { RefundRulesGuide } from "./components/RefundRulesGuide";
import { RefundUserHistoryPanel } from "./components/RefundUserHistoryPanel";
import { UserRefundHistoryModal } from "./components/UserRefundHistoryModal";
import { RefundDetailDialog } from "./components/RefundDetailDialog";
import { ProcessLink } from "~/components/shared/ProcessLink";

export default function RefundsPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const requestedOrderId = Number(searchParams.get("orderId"));
  const hasOrderFilter = Number.isSafeInteger(requestedOrderId) && requestedOrderId > 0;

  const [activeTab, setActiveTab] = useState<"pending" | "history" | "rules">(
    hasOrderFilter ? "history" : "pending",
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    hasOrderFilter ? "ALL" : "PENDING",
  );
  const [historyView, setHistoryView] = useState<"users" | "tickets">(
    hasOrderFilter ? "tickets" : "users",
  );
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [selectedUserSummary, setSelectedUserSummary] =
    useState<RefundUserSummary | null>(null);
  const [detailRefund, setDetailRefund] = useState<AdminRefund | null>(null);
  const [detailPaymentId, setDetailPaymentId] = useState<number | null>(null);

  // Truy vấn số lượng theo trạng thái để hiển thị trên KPI cards
  const { data: pendingData, isLoading: isPendingLoading } = useGetAdminRefundsQuery({
    status: ["PENDING"],
    size: 1,
  });
  const { data: completedData, isLoading: isCompletedLoading } = useGetAdminRefundsQuery({
    status: ["COMPLETED"],
    size: 1,
  });
  const { data: rejectedData, isLoading: isRejectedLoading } = useGetAdminRefundsQuery({
    status: ["REJECTED"],
    size: 1,
  });
  const { data: totalData, isLoading: isTotalLoading } = useGetAdminRefundsQuery({
    size: 1,
  });

  const pendingCount = pendingData?.data?.totalElements ?? 0;
  const completedCount = completedData?.data?.totalElements ?? 0;
  const rejectedCount = rejectedData?.data?.totalElements ?? 0;
  const totalCount = totalData?.data?.totalElements ?? 0;

  const isStatsLoading =
    isPendingLoading || isCompletedLoading || isRejectedLoading || isTotalLoading;

  const handleStatusChange = (status: string) => {
    setStatusFilter(status);
    if (status === "PENDING") {
      setActiveTab("pending");
    } else {
      setActiveTab("history");
    }
  };

  const handleTabChange = (val: string) => {
    const tab = val as "pending" | "history" | "rules";
    setActiveTab(tab);
    if (tab === "pending") {
      setStatusFilter("PENDING");
    } else if (tab === "history") {
      if (statusFilter === "PENDING") {
        setStatusFilter("ALL");
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          title={t("admin.refunds.title")}
          description={t("admin.refunds.description")}
        />
        <div className="flex flex-wrap items-center gap-2">
          <ProcessLink process="admin-refund-approval" data-tour="refunds-process" className="h-9 text-xs" />
          <div className="flex items-center gap-2" data-tour="refunds-header-actions">
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/5"
              onClick={() => setIsRulesModalOpen(true)}
            >
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              <span>{t("admin.refunds.page.rulesButton")}</span>
            </Button>

            <Link to="/admin/payments">
              <Button variant="outline" size="sm" className="h-9 text-xs gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                {t("admin.refunds.viewPayments")}
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Banner thông báo nếu có yêu cầu chờ duyệt */}
      {pendingCount > 0 && activeTab !== "pending" && (
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200"
          data-tour="refunds-pending-alert"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
              <Clock className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <p className="font-semibold text-sm">
                {t("admin.refunds.pendingAlert", { count: pendingCount })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("admin.refunds.stats.pendingSub")}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="border-amber-500/40 hover:bg-amber-500/20 text-xs shrink-0 font-medium bg-background/50"
            onClick={() => {
              setActiveTab("pending");
              setStatusFilter("PENDING");
            }}
          >
            {t("admin.refunds.pendingAlertAction")}
          </Button>
        </div>
      )}

      {/* Các thẻ KPI thống kê nhanh */}
      <div data-tour="refunds-stats">
      <RefundStats
        pendingCount={pendingCount}
        completedCount={completedCount}
        rejectedCount={rejectedCount}
        totalCount={totalCount}
        isLoading={isStatsLoading}
        activeStatus={statusFilter}
        onStatusClick={handleStatusChange}
      />
      </div>

      {/* Bộ chọn Tab chính */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        <TabsList className="bg-muted/70 p-1 rounded-xl" data-tour="refunds-tabs">
          <TabsTrigger value="pending" className="text-xs font-semibold gap-1.5 px-4 py-2">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>{t("admin.refunds.page.tabs.pending")}</span>
            {pendingCount > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500 text-white animate-pulse">
                {pendingCount}
              </span>
            )}
          </TabsTrigger>

          <TabsTrigger value="history" className="text-xs font-semibold gap-1.5 px-4 py-2" data-tour="refunds-tab-history">
            <History className="w-3.5 h-3.5 text-primary" />
            <span>{t("admin.refunds.page.tabs.history")}</span>
            <span className="ml-1 text-[11px] text-muted-foreground font-normal">
              ({formatNumber(completedCount + rejectedCount)})
            </span>
          </TabsTrigger>

          <TabsTrigger value="rules" className="text-xs font-semibold gap-1.5 px-4 py-2" data-tour="refunds-tab-rules">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t("admin.refunds.page.tabs.rules")}</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Yêu cầu chờ xử lý */}
        <TabsContent value="pending" className="space-y-4">
          <Card className="border-0 shadow-sm" data-tour="refunds-pending">
            <CardContent className="p-6">
              <div className="mb-4 flex items-center justify-between pb-3 border-b">
                <div>
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    {t("admin.refunds.page.pendingTab.title")}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t("admin.refunds.page.pendingTab.description")}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-primary gap-1"
                  onClick={() => setIsRulesModalOpen(true)}
                  data-tour="refunds-check-rules"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  {t("admin.refunds.page.pendingTab.checkRules")}
                </Button>
              </div>

              <RefundTable
                statusFilter={statusFilter}
                onStatusFilterChange={handleStatusChange}
                pendingCount={pendingCount}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Lịch sử hoàn tiền */}
        <TabsContent value="history" className="space-y-4">
          <Card className="border-0 shadow-sm" data-tour="refunds-history">
            <CardContent className="p-6">
              <div className="mb-4 pb-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    {t("admin.refunds.page.historyTab.title")}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t("admin.refunds.page.historyTab.description")}
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-muted/70 p-1 rounded-lg self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setHistoryView("users")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      historyView === "users"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 text-primary" />
                    <span>{t("admin.refunds.page.historyUsers.viewByUsers")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryView("tickets")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      historyView === "tickets"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <List className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t("admin.refunds.page.historyUsers.viewByTickets")}</span>
                  </button>
                </div>
              </div>

              {historyView === "users" ? (
                <RefundUserHistoryPanel
                  statusFilter={statusFilter}
                  onStatusFilterChange={handleStatusChange}
                  onSelectUser={setSelectedUserSummary}
                  onOpenRefundDetail={setDetailRefund}
                  onOpenPayment={setDetailPaymentId}
                />
              ) : (
                <RefundTable
                  statusFilter={statusFilter}
                  onStatusFilterChange={handleStatusChange}
                  pendingCount={pendingCount}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Quy tắc hoàn tiền đối chiếu */}
        <TabsContent value="rules" className="space-y-4">
          <RefundRulesGuide />
        </TabsContent>
      </Tabs>

      <UserRefundHistoryModal
        summary={selectedUserSummary}
        open={!!selectedUserSummary}
        onClose={() => setSelectedUserSummary(null)}
        onOpenRefundDetail={setDetailRefund}
        onOpenPayment={setDetailPaymentId}
      />

      <RefundDetailDialog
        refund={detailRefund}
        onClose={() => setDetailRefund(null)}
        onOpenPayment={setDetailPaymentId}
      />

      <PaymentDetailModal
        paymentId={detailPaymentId}
        onClose={() => setDetailPaymentId(null)}
      />

      {/* Modal xem nhanh Quy tắc hoàn tiền */}
      <Dialog open={isRulesModalOpen} onOpenChange={setIsRulesModalOpen}>
        <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto p-6">
          <DialogHeader className="pb-2 border-b">
            <DialogTitle className="text-base font-semibold flex items-center gap-2 text-primary">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              {t("admin.refunds.page.rulesModalTitle")}
            </DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <RefundRulesGuide />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
