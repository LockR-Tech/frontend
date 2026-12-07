import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, Printer, Search } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import { useAuth } from "~/context/auth-context";
import { loadProcesses, loadTourContent } from "~/onboarding/content";
import { runnable, type TourContent } from "~/onboarding/engine";
import {
  matchesQuery,
  normalizeProcessRoles,
  pick,
  processCounts,
  processesFor,
  visibleRoles,
  type ProcessContent,
  type ProcessRole,
} from "~/onboarding/processes";
import { useTour } from "~/onboarding/useTour";
import { ProcessFlow, type FlowActions } from "./ProcessFlow";

/** Trang "Quy trình xử lý" (F3-G24): sơ đồ xử lý từng tình huống theo vai trò. Admin xem được quy trình của mọi vai
 *  trò (để giám sát, hướng dẫn KTV và khách); mặc định là quy trình của admin. Mở thẳng một quy trình qua
 *  /admin/quy-trinh#<mã>. */
export default function ProcessesPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const { startGroups } = useTour();
  const location = useLocation();
  const navigate = useNavigate();
  const flowRef = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState<ProcessContent | null>(null);
  const [tours, setTours] = useState<TourContent | null>(null);
  const [failed, setFailed] = useState(false);
  const viewer = useMemo(() => normalizeProcessRoles(user?.role), [user?.role]);
  const roles = useMemo(() => visibleRoles(viewer), [viewer]);
  const [role, setRole] = useState<ProcessRole | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    loadProcesses().then(setContent, () => setFailed(true));
    loadTourContent().then(setTours, () => setTours(null));
  }, []);

  const all = useMemo(() => (content ? processesFor(content, roles) : []), [content, roles]);
  const activeRole = role && roles.includes(role) ? role : roles[0] ?? null;

  // Mở thẳng một quy trình: /admin/quy-trinh#<mã> (từ nút "Xem quy trình xử lý" ở các trang khác).
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = all.find((p) => p.id === id);
    if (!target) return;
    setRole(target.role);
    setSelectedId(target.id);
    setQuery("");
  }, [location.hash, all]);

  const list = all.filter((p) => p.role === activeRole && matchesQuery(p, query));
  const selected = list.find((p) => p.id === selectedId) ?? list[0] ?? null;

  const select = (id: string) => {
    setSelectedId(id);
    navigate({ hash: id }, { replace: true });
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => flowRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
  };

  const actions: FlowActions = {
    openScreen: (route) => navigate(route),
    canRunTour: (group) => {
      const g = tours?.groups.find((x) => x.id === group);
      return Boolean(g && runnable(g, "web"));
    },
    runTour: (group) => startGroups([group]),
    openManual: (group) => navigate(`/admin/huong-dan#${group}`),
  };

  // In sơ đồ: chỉ phần sơ đồ (index.css › body.print-process), khổ A4 dọc.
  const print = () => {
    document.body.classList.add("print-process");
    const done = () => {
      document.body.classList.remove("print-process");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  };

  return (
    <div className="space-y-6">
      <div data-tour="processes-header" className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-5">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{t("processes.title")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("processes.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/huong-dan")}>
            <BookOpen className="mr-1.5 h-4 w-4" />
            {t("processes.toManual")}
          </Button>
          <Button data-tour="processes-print" variant="outline" size="sm" onClick={print} disabled={!selected}>
            <Printer className="mr-1.5 h-4 w-4" />
            {t("processes.print")}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {roles.length > 1 && (
          <div data-tour="processes-roles" role="tablist" aria-label={t("processes.roleFilter")} className="flex flex-wrap gap-1.5">
            {roles.map((r) => {
              const count = all.filter((p) => p.role === r).length;
              const active = r === activeRole;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setRole(r);
                    setSelectedId(null);
                    navigate({ hash: "" }, { replace: true });
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                    active
                      ? "border-[#0A2342] bg-[#0A2342] text-white dark:border-sky-600 dark:bg-sky-700"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {t(`processes.actor.${r}`)}
                  <span className={cn("ml-1.5 text-xs", active ? "text-white/75" : "text-muted-foreground")}>{count}</span>
                </button>
              );
            })}
          </div>
        )}
        <div data-tour="processes-search" className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("processes.search")}
            aria-label={t("processes.search")}
            className="pl-8"
          />
        </div>
      </div>

      {failed ? (
        <p className="text-sm text-destructive">{t("processes.loadError")}</p>
      ) : !content ? (
        <p className="text-sm text-muted-foreground">{t("processes.loading")}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <nav data-tour="processes-list" aria-label={t("processes.listLabel")} className="space-y-2">
            {list.length === 0 && <p className="text-sm text-muted-foreground">{t("processes.empty")}</p>}
            {list.map((p) => {
              const c = processCounts(p);
              const active = p.id === selected?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => select(p.id)}
                  className={cn(
                    "w-full rounded-xl border px-3.5 py-3 text-left transition-colors",
                    active ? "border-[#1E5A8A] bg-sky-50 dark:border-sky-600 dark:bg-sky-950/40" : "border-border/70 bg-card hover:bg-muted/60",
                  )}
                >
                  <p className="text-sm font-semibold leading-snug">{pick(p.title, lang)}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{pick(p.summary, lang)}</p>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {t("processes.meta.counts", { steps: c.steps, decisions: c.decisions })}
                  </p>
                </button>
              );
            })}
          </nav>
          <div ref={flowRef} data-tour="processes-flow" data-print-root className="min-w-0 scroll-mt-24">
            {selected && (
              <ProcessFlow
                key={selected.id}
                process={selected}
                self={viewer.includes(selected.role)}
                actions={actions}
                anchors
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
