import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, ExternalLink, PlayCircle } from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import {
  nodeMarks,
  pick,
  processCounts,
  type LText,
  type Process,
  type ProcessActor,
  type ProcessNode,
  type ProcessOption,
  type ProcessScreen,
} from "~/onboarding/processes";

/** Việc người xem có thể làm từ một bước: mở màn hình / chạy hướng dẫn trên màn hình / xem trang HDSD. */
export interface FlowActions {
  /** Route web của màn hình — không có thì bước đó nằm trên app. */
  openScreen: (route: string) => void;
  /** Nhóm hướng dẫn chạy được trên web ⇒ "Xem hướng dẫn từng bước"; không ⇒ "Xem HDSD" (ảnh + chữ). */
  canRunTour: (group: string) => boolean;
  runTour: (group: string) => void;
  openManual: (group: string) => void;
}

const ACTOR_CHIP: Record<ProcessActor | "you", string> = {
  you: "bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200",
  SYSTEM: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  CUSTOMER: "bg-orange-100 text-orange-900 dark:bg-orange-900/40 dark:text-orange-200",
  ADMIN: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200",
  LOCKER_TECHNICIAN: "bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200",
  DRONE_TECHNICIAN: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200",
};

/** Sơ đồ dọc của một quy trình (F3-G24): thẻ bắt đầu → các bước (số) / điểm rẽ nhánh (chữ, nhánh rẽ sang phải) →
 *  kết quả. Bấm một bước có màn hình / hướng dẫn ⇒ hiện nút mở. `self` = người xem đúng vai trò của quy trình
 *  (bước của vai trò đó ghi "Bạn"). */
export function ProcessFlow({
  process,
  self,
  actions,
  anchors = false,
}: {
  process: Process;
  self: boolean;
  actions: FlowActions;
  /** Gắn neo hướng dẫn trên màn hình (data-tour) — chỉ sơ đồ đang hiện trên trang. */
  anchors?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const tx = (v: LText | undefined) => pick(v, lang);
  const marks = nodeMarks(process);
  const [open, setOpen] = useState<string | null>(null);
  const counts = processCounts(process);
  const firstActionable = process.nodes.find((n) => n.screens?.length || n.tour)?.id;
  const actors = new Set<ProcessActor | "you">();
  const actorKey = (a: ProcessActor | undefined): ProcessActor | "you" | null =>
    !a ? null : a === process.role && self ? "you" : a;
  for (const n of process.nodes) {
    const k = actorKey(n.actor);
    if (k && n.kind !== "end") actors.add(k);
    for (const b of n.branches ?? []) for (const o of b.options) {
      const ok = actorKey(o.actor);
      if (ok) actors.add(ok);
    }
  }
  const actorLabel = (k: ProcessActor | "you") => (k === "you" ? t("processes.actor.you") : t(`processes.actor.${k}`));
  const date = new Intl.DateTimeFormat(lang?.startsWith("en") ? "en-GB" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${process.updated}T00:00:00`));

  const toggle = (key: string) => setOpen((cur) => (cur === key ? null : key));

  return (
    <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-border/70 bg-slate-50 shadow-sm dark:bg-slate-950/40">
      <div className="bg-[#0A2342] px-5 pb-4 pt-4 text-white">
        <p className="text-xs font-medium uppercase tracking-wide text-white/70">
          {t("processes.roleOf", { role: t(`processes.actor.${process.role}`) })}
        </p>
        <h2 className="mt-1 text-xl font-bold leading-snug">{tx(process.title)}</h2>
        <p className="mt-1 text-sm text-white/80">{tx(process.summary)}</p>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
          <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5">
            {t("processes.meta.counts", { steps: counts.steps, decisions: counts.decisions })}
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5">
            {t("processes.meta.version", { version: process.version, date })}
          </span>
        </div>
      </div>

      <div data-tour={anchors ? "processes-legend" : undefined} className="flex flex-wrap items-center gap-1.5 px-5 pb-1 pt-3 text-xs text-muted-foreground">
        {[...actors].map((k) => (
          <span key={k} className={cn("rounded-md px-2 py-0.5 text-[11px] font-semibold", ACTOR_CHIP[k])}>
            {actorLabel(k)}
          </span>
        ))}
        <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          {t("processes.legend.decision")}
        </span>
        <span className="w-full pt-1 text-[11.5px] print:hidden">{t("processes.tapHint")}</span>
      </div>

      <div className="px-5 pb-5 pt-2">
        <div className="rounded-xl bg-[#12355B] px-3.5 py-3 text-white">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white text-[11px] font-bold text-[#0A2342]">▶</span>
            <h3 className="text-[15px] font-bold leading-snug">{tx(process.start.title)}</h3>
          </div>
          {process.start.body && <p className="mt-1.5 text-[13px] leading-relaxed text-white/85">{tx(process.start.body)}</p>}
        </div>

        {process.nodes.map((node, index) => {
          const prev = process.nodes[index - 1];
          return (
            <div key={node.id}>
              <Arrow label={prev?.kind === "decision" ? tx(prev.next) : undefined} />
              <NodeCard
                node={node}
                mark={marks[node.id]}
                actor={actorKey(node.actor)}
                actorLabel={actorLabel}
                open={open === node.id}
                onToggle={() => toggle(node.id)}
                actions={actions}
                anchor={anchors && node.id === firstActionable}
              />
              {node.branches?.map((branch, bi) => (
                <div key={bi} className="ml-6 border-l-2 border-dashed border-amber-300 pb-0.5 pl-4 pt-2.5 dark:border-amber-700">
                  <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">{tx(branch.label)}</p>
                  {branch.options.map((option, oi) => {
                    const key = `${node.id}/${bi}/${oi}`;
                    return (
                      <OptionCard
                        key={key}
                        option={option}
                        actor={actorKey(option.actor)}
                        actorLabel={actorLabel}
                        open={open === key}
                        onToggle={() => toggle(key)}
                        actions={actions}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {(process.note || process.sources.length > 0) && (
        <div className="mx-5 mb-5 space-y-1 rounded-lg border border-border/70 bg-card px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
          {process.note && <p>{tx(process.note)}</p>}
          <p>{t("processes.sources", { files: process.sources.join(", ") })}</p>
        </div>
      )}
    </div>
  );
}

function Arrow({ label }: { label?: string }) {
  return (
    <div className="relative ml-6 h-6 border-l-2 border-slate-300 dark:border-slate-600">
      <span className="absolute -bottom-0.5 -left-[6px] h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-slate-300 dark:border-t-slate-600" />
      {label && (
        <span className="absolute left-3 top-1 text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">{label}</span>
      )}
    </div>
  );
}

function Actionable({
  links,
  open,
  onToggle,
  actions,
  className,
  anchor,
  children,
}: {
  links: { screens?: ProcessScreen[]; tour?: string };
  open: boolean;
  onToggle: () => void;
  actions: FlowActions;
  className: string;
  anchor?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const route = links.screens?.find((s) => s.web)?.web;
  const onApp = !route && links.screens?.some((s) => s.mobile);
  const tour = links.tour;
  const actionable = Boolean(route || tour || onApp);
  return (
    <div
      data-tour={anchor ? "processes-step" : undefined}
      role={actionable ? "button" : undefined}
      tabIndex={actionable ? 0 : undefined}
      aria-expanded={actionable ? open : undefined}
      onClick={actionable ? onToggle : undefined}
      onKeyDown={
        actionable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onToggle();
              }
            }
          : undefined
      }
      className={cn(
        className,
        actionable && "cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
        open && "ring-2 ring-blue-500 ring-offset-2 ring-offset-slate-50 dark:ring-offset-slate-950",
      )}
    >
      {children}
      {open && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 print:hidden" onClick={(e) => e.stopPropagation()}>
          {route && (
            <Button size="sm" className="h-7 bg-[#0A2342] px-2.5 text-xs text-white hover:bg-[#12355B]" onClick={() => actions.openScreen(route)}>
              <ExternalLink className="mr-1 h-3.5 w-3.5" />
              {t("processes.openScreen")}
            </Button>
          )}
          {tour &&
            (actions.canRunTour(tour) ? (
              <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => actions.runTour(tour)}>
                <PlayCircle className="mr-1 h-3.5 w-3.5" />
                {t("processes.runGuide")}
              </Button>
            ) : (
              <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => actions.openManual(tour)}>
                <BookOpen className="mr-1 h-3.5 w-3.5" />
                {t("processes.openManual")}
              </Button>
            ))}
          {onApp && <span className="text-xs text-muted-foreground">{t("processes.onApp")}</span>}
        </div>
      )}
    </div>
  );
}

function Chips({
  actor,
  actorLabel,
  screens,
}: {
  actor: ProcessActor | "you" | null;
  actorLabel: (k: ProcessActor | "you") => string;
  screens?: ProcessScreen[];
}) {
  const { i18n } = useTranslation();
  if (!actor && !screens?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {actor && <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-semibold", ACTOR_CHIP[actor])}>{actorLabel(actor)}</span>}
      {screens?.map((s, i) => (
        <span
          key={i}
          className="rounded-md border border-dashed border-slate-400 bg-card px-2 py-0.5 text-[11px] font-medium text-[#12355B] dark:border-slate-500 dark:text-sky-300"
        >
          {pick(s.label, i18n.language)}
        </span>
      ))}
    </div>
  );
}

function NodeCard({
  node,
  mark,
  actor,
  actorLabel,
  open,
  onToggle,
  actions,
  anchor,
}: {
  node: ProcessNode;
  mark: string;
  actor: ProcessActor | "you" | null;
  actorLabel: (k: ProcessActor | "you") => string;
  open: boolean;
  onToggle: () => void;
  actions: FlowActions;
  anchor: boolean;
}) {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  const decision = node.kind === "decision";
  const end = node.kind === "end";
  const stopped = end && node.outcome === "stopped";
  return (
    <Actionable
      links={node}
      open={open}
      onToggle={onToggle}
      actions={actions}
      anchor={anchor}
      className={cn(
        "rounded-xl border px-3.5 py-3",
        decision
          ? "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30"
          : end
            ? stopped
              ? "border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800/60"
              : "border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/30"
            : "border-border bg-card",
      )}
    >
      <div className="flex items-center gap-2.5">
        {decision ? (
          <span className="ml-0.5 mr-0.5 grid h-5 w-5 shrink-0 rotate-45 place-items-center rounded-[5px] bg-amber-700">
            <b className="-rotate-45 text-xs text-white">{mark}</b>
          </span>
        ) : (
          <span
            className={cn(
              "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white",
              end ? (stopped ? "bg-slate-500" : "bg-emerald-700") : "bg-[#0A2342] dark:bg-sky-700",
            )}
          >
            {mark}
          </span>
        )}
        <h3 className="text-[14.5px] font-bold leading-snug">{pick(node.title, lang)}</h3>
      </div>
      {node.body && <p className="mt-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">{pick(node.body, lang)}</p>}
      <Chips actor={end ? null : actor} actorLabel={actorLabel} screens={node.screens} />
    </Actionable>
  );
}

function OptionCard({
  option,
  actor,
  actorLabel,
  open,
  onToggle,
  actions,
}: {
  option: ProcessOption;
  actor: ProcessActor | "you" | null;
  actorLabel: (k: ProcessActor | "you") => string;
  open: boolean;
  onToggle: () => void;
  actions: FlowActions;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <Actionable
      links={option}
      open={open}
      onToggle={onToggle}
      actions={actions}
      className="mb-2 rounded-lg border border-amber-200 bg-card px-3 py-2 dark:border-amber-900"
    >
      <h4 className="text-[13px] font-bold leading-snug">
        {pick(option.title, lang)}
        {option.recommended && (
          <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-px align-middle text-[10.5px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            {t("processes.recommended")}
          </span>
        )}
        {option.outcome && (
          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-px align-middle text-[10.5px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {t(option.outcome === "done" ? "processes.endsDone" : "processes.endsHere")}
          </span>
        )}
      </h4>
      {option.body && <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{pick(option.body, lang)}</p>}
      <Chips actor={actor} actorLabel={actorLabel} screens={option.screens} />
    </Actionable>
  );
}
