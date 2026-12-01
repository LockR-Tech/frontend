import { useMemo, useState } from "react";
import { ChevronDown, CircleCheck, CircleX, Sparkles } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { formatDateTime } from "~/lib/datetime";
import { clickableCardProps } from "~/lib/clickable-card";
import { cn } from "~/lib/utils";
import type { KnowledgeEvalResult } from "~/stores/apis/admin/knowledge";
import {
  formatRatio,
  formatScore,
  knowledgeRoleLabel,
  sameTitle,
  type EvalRun,
} from "./knowledge-utils";
import { useTranslation } from "react-i18next";

/** Nhóm câu của từng thẻ tổng kết. */
const RESULT_GROUPS = {
  ALL: () => true,
  PASSED: (r: KnowledgeEvalResult) => r.passed,
  RETRIEVAL: (r: KnowledgeEvalResult) => !r.mustRefuse,
  REFUSAL: (r: KnowledgeEvalResult) => r.mustRefuse,
};
type ResultGroup = keyof typeof RESULT_GROUPS;

/** Tổng kết + bảng từng câu của lần chạy đánh giá gần nhất. */
export function EvalReportView({ run }: { run: EvalRun }) {
  const { t } = useTranslation();
  const { report, generated, ranAt } = run;
  const [failedOnly, setFailedOnly] = useState(false);
  const [group, setGroup] = useState<ResultGroup>("ALL");
  const results = useMemo(
    () => report.results.filter(RESULT_GROUPS[group]).filter((r) => !failedOnly || !r.passed),
    [report.results, failedOnly, group],
  );
  // Bấm thẻ số: chỉ còn những câu được tính vào thẻ; bấm lại để xem mọi câu.
  const tile = (next: ResultGroup) => ({
    active: group === next,
    onClick: () => {
      setFailedOnly(false);
      setGroup((prev) => (prev === next ? "ALL" : next));
    },
  });
  const failed = report.total - report.passed;

  return (
    <Card className="space-y-4 border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-foreground">{t("admin.knowledge.report.title")}</h3>
          <Badge
            variant="outline"
            className={cn(
              "gap-1",
              generated ? "border-violet-300 bg-violet-50 text-violet-800" : "text-foreground",
            )}
          >
            {generated && <Sparkles className="h-3 w-3" />}
            {generated ? t("admin.knowledge.report.generated") : t("admin.knowledge.report.retrievalOnly")}
          </Badge>
          <span className="text-xs text-muted-foreground">{formatDateTime(ranAt)}</span>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="eval-failed-only" checked={failedOnly} onCheckedChange={setFailedOnly} />
          <Label htmlFor="eval-failed-only" className="text-xs">
            {t("admin.knowledge.report.failedOnly", { count: failed })}
          </Label>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryTile
          {...tile("PASSED")}
          label={t("admin.knowledge.report.passed")}
          value={formatRatio(report.passed, report.total)}
          tone={report.total > 0 && failed === 0 ? "good" : failed > 0 ? "bad" : undefined}
        />
        <SummaryTile
          {...tile("RETRIEVAL")}
          label={t("admin.knowledge.report.retrievalHits")}
          value={formatRatio(report.retrievalHits, report.retrievalCases)}
          tone={report.retrievalCases > 0 && report.retrievalHits < report.retrievalCases ? "bad" : undefined}
        />
        <SummaryTile
          {...tile("REFUSAL")}
          label={t("admin.knowledge.report.refusalCorrect")}
          value={formatRatio(report.refusalCorrect, report.refusalCases)}
          tone={report.refusalCases > 0 && report.refusalCorrect < report.refusalCases ? "bad" : undefined}
        />
        <SummaryTile label={t("admin.knowledge.report.minScore")} value={formatScore(report.minScore)} />
      </div>
      <p className="text-xs text-muted-foreground">
        {t("admin.knowledge.report.hint")}
      </p>

      <div className="overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow className="bg-secondary/60 hover:bg-secondary/60">
              <TableHead className="w-24 font-semibold text-foreground">
                {t("admin.knowledge.report.columns.result")}
              </TableHead>
              <TableHead className="min-w-[240px] font-semibold text-foreground">
                {t("admin.knowledge.eval.columns.question")}
              </TableHead>
              <TableHead className="min-w-[160px] font-semibold text-foreground">
                {t("admin.knowledge.eval.columns.expected")}
              </TableHead>
              <TableHead className="text-right font-semibold text-foreground">
                {t("admin.knowledge.report.columns.topScore")}
              </TableHead>
              <TableHead className="min-w-[200px] font-semibold text-foreground">
                {t("admin.knowledge.report.columns.retrieved")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  {report.total === 0 ? t("admin.knowledge.report.noCases") : t("admin.knowledge.report.noFailed")}
                </TableCell>
              </TableRow>
            ) : (
              results.map((result) => <ResultRow key={result.caseId} result={result} />)
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function SummaryTile({
  label,
  value,
  tone,
  active = false,
  onClick,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  active?: boolean;
  onClick?: () => void;
}) {
  const className = "rounded-lg border border-border bg-muted/20 px-3 py-2";
  return (
    <div {...(onClick ? clickableCardProps(onClick, active, className) : { className })}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-lg font-bold text-foreground",
          tone === "good" && "text-green-700",
          tone === "bad" && "text-red-700",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function ResultRow({ result }: { result: KnowledgeEvalResult }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const titles = result.retrievedTitles ?? [];

  return (
    <TableRow className={cn(!result.passed && "bg-red-50/40")}>
      <TableCell className="align-top">
        {result.passed ? (
          <Badge variant="outline" className="gap-1 border-green-300 bg-green-50 text-green-800">
            <CircleCheck className="h-3 w-3" />
            {t("admin.knowledge.report.passed")}
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1 border-red-300 bg-red-50 text-red-800">
            <CircleX className="h-3 w-3" />
            {t("admin.knowledge.report.failed")}
          </Badge>
        )}
      </TableCell>
      <TableCell className="align-top">
        <p className="whitespace-pre-wrap text-sm text-foreground">{result.question}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {(result.roles ?? []).map(knowledgeRoleLabel).join(", ") || t("common.customer")}
        </p>
        {result.answer && (
          <Collapsible open={open} onOpenChange={setOpen} className="mt-1.5">
            <CollapsibleTrigger className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
              {t("admin.knowledge.report.claudeAnswer")}
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-1.5 whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-2.5 text-xs text-foreground">
              {result.answer}
            </CollapsibleContent>
          </Collapsible>
        )}
      </TableCell>
      <TableCell className="align-top text-sm">
        {result.mustRefuse ? (
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
            {t("admin.knowledge.eval.mustRefuse")}
          </Badge>
        ) : (
          <span className="text-foreground">{result.expectedDocumentTitle ?? "—"}</span>
        )}
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">
        {titles.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          formatScore(result.topScore)
        )}
      </TableCell>
      <TableCell className="align-top">
        {titles.length === 0 ? (
          <span className="text-xs text-muted-foreground">{t("admin.knowledge.report.noChunks")}</span>
        ) : (
          <ul className="space-y-0.5 text-xs">
            {titles.map((title) => {
              const hit = !result.mustRefuse && sameTitle(title, result.expectedDocumentTitle);
              return (
                <li
                  key={title}
                  className={cn(
                    "text-muted-foreground",
                    hit && "font-semibold text-green-700",
                    result.mustRefuse && "text-red-700",
                  )}
                >
                  {title}
                </li>
              );
            })}
          </ul>
        )}
      </TableCell>
    </TableRow>
  );
}
