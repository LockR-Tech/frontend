import { useState } from "react";
import { Star, ThumbsUp, TrendingUp } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { orderTypeMeta } from "~/components/shared/reporting/report-meta";
import {
  useGetFeedbackAnalyticsQuery,
  useGetSatisfactionMetricsQuery,
} from "~/stores/apis/admin";
import type { FeedbackTrendDTO } from "~/types/admin/feedback";
import { StarRow, ErrorBanner } from "./shared";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { formatNumber, shiftDay, startOfMonth, startOfWeek, vietnamToday } from "~/lib/report-format";
import type { FeedbackPreset } from "./FeedbackTab";

type Period = "day" | "week" | "month";

// Message key cho tiêu đề biểu đồ theo khoảng thời gian.
const PERIOD_TITLE_KEY: Record<Period, string> = {
  day: "admin.feedback.analytics.trendTitle.day",
  week: "admin.feedback.analytics.trendTitle.week",
  month: "admin.feedback.analytics.trendTitle.month",
};

const PERIOD_BUTTON_KEY: Record<Period, string> = {
  day: "admin.feedback.analytics.period.day",
  week: "admin.feedback.analytics.period.week",
  month: "admin.feedback.analytics.period.month",
};

// Loại khiếu nại do khách nhập tự do — chỉ dịch các giá trị đã biết.
// Loại khiếu nại khách chọn trên app (`order_feedback_section.dart`); dữ liệu cũ có thêm vài mã riêng.
const COMPLAINT_LABEL_KEY: Record<string, string> = {
  DAMAGED: "admin.feedback.analytics.complaint.damaged",
  MISSING: "admin.feedback.analytics.complaint.missing",
  LOCKER: "admin.feedback.analytics.complaint.locker",
  LOCKER_ISSUE: "admin.feedback.analytics.complaint.locker",
  DIRTY_BOX: "admin.feedback.analytics.complaint.dirtyBox",
  PAYMENT: "admin.feedback.analytics.complaint.payment",
  SERVICE: "admin.feedback.analytics.complaint.service",
  OTHER: "admin.feedback.analytics.complaint.other",
};

/** `date` là ngày (yyyy-MM-dd) theo giờ Việt Nam do backend gom sẵn. */
function trendLabel(date: string, period: Period, t: TFunction) {
  const [y, m, d] = date.split("-");
  if (period === "month") return `${m}/${y}`;
  return period === "week"
    ? t("admin.feedback.analytics.weekLabel", { date: `${d}/${m}` })
    : `${d}/${m}`;
}

/** Ngày cuối của một cột biểu đồ (cột ghi ngày đầu ngày / tuần / tháng). */
function bucketEnd(date: string, period: Period): string {
  if (period === "day") return date;
  if (period === "week") return shiftDay(date, 6);
  return shiftDay(startOfMonth(shiftDay(date, 31)), -1);
}

const NUMBER_BUTTON = "transition-all hover:border-primary/40 hover:shadow-sm";

function TrendBars({
  trends,
  period,
  onOpen,
}: {
  trends: FeedbackTrendDTO[];
  period: Period;
  onOpen: (preset: FeedbackPreset) => void;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...trends.map((tr) => tr.count));
  if (trends.every((tr) => tr.count === 0)) {
    return <p className="py-8 text-center text-xs text-muted-foreground">{t("admin.feedback.analytics.noTrend")}</p>;
  }
  return (
    <div className="flex h-40 items-end gap-1.5">
      {trends.map((tr) => (
        <button
          key={tr.date}
          type="button"
          disabled={!tr.count}
          onClick={() =>
            onOpen({ label: trendLabel(tr.date, period, t), from: tr.date, to: bucketEnd(tr.date, period) })
          }
          className="flex h-full min-w-0 flex-1 flex-col items-center gap-1 enabled:cursor-pointer enabled:hover:opacity-80"
          title={
            tr.count
              ? t("admin.feedback.analytics.barTitleAvg", {
                  label: trendLabel(tr.date, period, t),
                  count: tr.count,
                  avg: tr.avgRating.toFixed(1),
                })
              : t("admin.feedback.analytics.barTitle", {
                  label: trendLabel(tr.date, period, t),
                  count: tr.count,
                })
          }
        >
          <span className="text-[10px] text-muted-foreground">{tr.count || ""}</span>
          <div className="flex w-full flex-1 items-end">
            <div
              className="w-full rounded-t bg-primary/80"
              style={{ height: `${(tr.count / max) * 100}%`, minHeight: tr.count ? 4 : 0 }}
            />
          </div>
          <span className="truncate text-[10px] text-muted-foreground">{trendLabel(tr.date, period, t)}</span>
        </button>
      ))}
    </div>
  );
}

/** Mọi con số ở đây bấm được: mở tab Đánh giá, lọc đúng những đánh giá được đếm. */
export function AnalyticsTab({ onOpenFeedback }: { onOpenFeedback: (preset: FeedbackPreset) => void }) {
  const { t } = useTranslation();
  const today = vietnamToday();
  const [period, setPeriod] = useState<Period>("month");

  const {
    data: analyticsRes,
    isLoading: analyticsLoading,
    isError: analyticsError,
    refetch: refetchAnalytics,
  } = useGetFeedbackAnalyticsQuery({ period });

  const {
    data: satisfactionRes,
    isLoading: satLoading,
    isError: satError,
    refetch: refetchSat,
  } = useGetSatisfactionMetricsQuery();

  const analytics = analyticsRes?.data;
  const satisfaction = satisfactionRes?.data;

  const ratingDist = analytics?.ratingDistribution ?? {};
  const totalForPct = Object.values(ratingDist).reduce((a, b) => a + b, 0) || 1;

  return (
    <div className="space-y-6">
      {(analyticsError || satError) && (
        <ErrorBanner
          onRetry={() => {
            refetchAnalytics();
            refetchSat();
          }}
        />
      )}

      {/* Xu hướng số lượt đánh giá — nút chọn khoảng chỉ đổi biểu đồ này */}
      <Card data-tour="feedback-analytics-trend" className="border border-border">
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <TrendingUp size={15} className="text-muted-foreground" /> {t(PERIOD_TITLE_KEY[period])}
          </CardTitle>
          <div data-tour="feedback-analytics-period" className="flex gap-2">
            {(["day", "week", "month"] as const).map((p) => (
              <Button
                key={p}
                variant={period === p ? "default" : "outline"}
                size="sm"
                onClick={() => setPeriod(p)}
                className="h-8 text-xs"
              >
                {t(PERIOD_BUTTON_KEY[p])}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {analyticsLoading ? (
            <Skeleton className="h-40" />
          ) : (
            <TrendBars trends={analytics?.trends ?? []} period={period} onOpen={onOpenFeedback} />
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Feedback overview */}
        <Card data-tour="feedback-analytics-overview" className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Star size={15} className="text-muted-foreground" /> {t("admin.feedback.analytics.overview")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {analyticsLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className={`flex w-full items-center justify-between p-3 bg-secondary/50 border border-border/60 rounded-xl ${NUMBER_BUTTON}`}
                  onClick={() => onOpenFeedback({ label: t("admin.feedback.analytics.averageRating") })}
                >
                  <span className="text-xs text-muted-foreground font-medium">
                    {t("admin.feedback.analytics.averageRating")}
                  </span>
                  <div className="flex items-center gap-2">
                    <StarRow
                      rating={Math.round(analytics?.averageRating ?? 0)}
                    />
                    <span className="font-bold text-base text-foreground">
                      {analytics?.averageRating?.toFixed(1) ?? "—"}
                    </span>
                  </div>
                </button>

                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: t("common.today"), value: analytics?.feedbackToday, from: today },
                    { label: t("admin.feedback.analytics.thisWeek"), value: analytics?.feedbackThisWeek, from: startOfWeek(today) },
                    { label: t("admin.feedback.analytics.thisMonth"), value: analytics?.feedbackThisMonth, from: startOfMonth(today) },
                  ].map(({ label, value, from }) => (
                    <button
                      key={label}
                      type="button"
                      className={`text-center p-2.5 bg-secondary/30 border border-border/50 rounded-lg ${NUMBER_BUTTON}`}
                      onClick={() => onOpenFeedback({ label, from, to: today })}
                    >
                      <p className="text-base font-bold text-foreground">
                        {formatNumber(value) ?? "—"}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{label}</p>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 pt-1">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = ratingDist[String(star)] ?? 0;
                    const pct = ((count / totalForPct) * 100).toFixed(0);
                    return (
                      <button
                        key={star}
                        type="button"
                        className="flex w-full items-center gap-3 rounded-md px-1 py-0.5 hover:bg-muted/50"
                        onClick={() => onOpenFeedback({ label: `${star}★`, minRating: star, maxRating: star })}
                      >
                        <span className="text-xs text-muted-foreground w-6 text-right font-medium">
                          {star}★
                        </span>
                        <div className="flex-1 bg-muted/60 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground w-8 text-right font-medium">
                          {pct}%
                        </span>
                        <span className="text-xs text-muted-foreground/70 w-12 text-right">
                          {formatNumber(count)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {analytics?.unresolvedCount !== undefined && (
                  <button
                    type="button"
                    className={`flex w-full items-center justify-between p-2.5 bg-secondary/40 border border-border/60 rounded-lg ${NUMBER_BUTTON}`}
                    onClick={() =>
                      onOpenFeedback({ label: t("admin.feedback.analytics.pendingFeedback"), isResolved: false })
                    }
                  >
                    <span className="text-xs text-muted-foreground font-medium">{t("admin.feedback.analytics.pendingFeedback")}</span>
                    <span className="font-bold text-sm text-foreground">
                      {formatNumber(analytics.unresolvedCount)}
                    </span>
                  </button>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Satisfaction metrics */}
        <Card data-tour="feedback-analytics-satisfaction" className="border border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ThumbsUp size={15} className="text-muted-foreground" /> {t("admin.feedback.analytics.satisfaction")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {satLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    className={`p-4 bg-secondary/40 border border-border/60 rounded-xl text-center ${NUMBER_BUTTON}`}
                    onClick={() => onOpenFeedback({ label: t("admin.feedback.analytics.satisfactionScore") })}
                  >
                    <p className="text-2xl font-bold tracking-tight text-foreground">
                      {satisfaction?.overallSatisfactionScore?.toFixed(0) ??
                        "—"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {t("admin.feedback.analytics.satisfactionScore")}
                    </p>
                  </button>
                  <button
                    type="button"
                    className={`p-4 bg-secondary/40 border border-border/60 rounded-xl text-center ${NUMBER_BUTTON}`}
                    onClick={() => onOpenFeedback({ label: t("admin.feedback.analytics.nps") })}
                  >
                    <p className="text-2xl font-bold tracking-tight text-foreground">
                      {satisfaction?.npsScore?.toFixed(0) ?? "—"}
                    </p>
                    <p
                      className="text-xs text-muted-foreground mt-1"
                      title={t("admin.feedback.analytics.npsHint")}
                    >
                      {t("admin.feedback.analytics.nps")}
                    </p>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    className={`p-3 bg-secondary/30 border border-border/50 rounded-lg text-left ${NUMBER_BUTTON}`}
                    onClick={() =>
                      onOpenFeedback({ label: t("admin.feedback.analytics.positive"), minRating: 4, maxRating: 5 })
                    }
                  >
                    <p className="text-xs text-muted-foreground font-medium">
                      {t("admin.feedback.analytics.positive")}
                    </p>
                    <p className="text-xl font-bold text-foreground mt-1">
                      {satisfaction?.positivePercentage ?? "—"}%
                    </p>
                  </button>
                  <button
                    type="button"
                    className={`p-3 bg-secondary/30 border border-border/50 rounded-lg text-left ${NUMBER_BUTTON}`}
                    onClick={() =>
                      onOpenFeedback({ label: t("admin.feedback.analytics.negative"), minRating: 1, maxRating: 2 })
                    }
                  >
                    <p className="text-xs text-muted-foreground font-medium">
                      {t("admin.feedback.analytics.negative")}
                    </p>
                    <p className="text-xl font-bold text-foreground mt-1">
                      {satisfaction?.negativePercentage ?? "—"}%
                    </p>
                  </button>
                </div>

                {satisfaction?.mostCommonComplaint && (
                  <div className="p-3 bg-secondary/40 border border-border/60 rounded-lg">
                    <p className="text-xs text-muted-foreground font-medium">
                      {t("admin.feedback.analytics.topComplaint")}
                    </p>
                    <p className="text-xs font-semibold text-foreground mt-1">
                      {t(COMPLAINT_LABEL_KEY[satisfaction.mostCommonComplaint] ?? COMPLAINT_LABEL_KEY.OTHER)}
                      <span className="font-normal text-muted-foreground">
                        {" · "}
                        {t("admin.feedback.analytics.last90Days")}
                      </span>
                    </p>
                  </div>
                )}

                {satisfaction?.topServiceQuality && (
                  <div className="p-3 bg-secondary/40 border border-border/60 rounded-lg">
                    <p className="text-xs text-muted-foreground font-medium">
                      {t("admin.feedback.analytics.topService")}
                    </p>
                    <p className="text-xs font-semibold text-foreground mt-1">
                      {orderTypeMeta(satisfaction.topServiceQuality).label}
                    </p>
                  </div>
                )}

                {Object.keys(satisfaction?.departmentScores ?? {}).length >
                  0 && (
                  <div className="pt-1">
                    <p className="text-xs text-muted-foreground font-medium mb-2">
                      {t("admin.feedback.analytics.scoreByService")}
                    </p>
                    <div className="space-y-2">
                      {Object.entries(satisfaction!.departmentScores).map(
                        ([dept, score]) => (
                          <button
                            key={dept}
                            type="button"
                            className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-muted/50"
                            onClick={() => onOpenFeedback({ label: orderTypeMeta(dept).label, orderType: dept })}
                          >
                            <span className="text-xs text-muted-foreground w-28 truncate">
                              {orderTypeMeta(dept).label}
                            </span>
                            <div className="flex-1 bg-muted/60 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{
                                  width: `${Math.min((score / 5) * 100, 100)}%`,
                                }}
                              />
                            </div>
                            <span className="text-xs font-medium text-foreground w-8 text-right">
                              {score.toFixed(1)}
                            </span>
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
