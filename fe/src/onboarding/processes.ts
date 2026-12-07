// Sơ đồ quy trình xử lý theo vai trò (F3-G24): mỗi tình huống một sơ đồ dọc — bước ai làm, ở màn hình nào, rẽ nhánh
// khi nào. Nội dung là file tĩnh public/onboarding/processes.json, dùng chung web admin + app (app tải bản mới từ
// admin.locker-drone.tech/onboarding/, kèm bản dự phòng). Chữ song ngữ nằm ngay trong file ({vi, en}).
// Không import alias "~/" để chạy được bằng `node --test` (tests/processes-content.test.mjs). Bản Dart ở app mobile:
// lib/features/onboarding/domain/process_models.dart.

export const PROCESS_ROLES = ["ADMIN", "LOCKER_TECHNICIAN", "DRONE_TECHNICIAN", "CUSTOMER"] as const;
export type ProcessRole = (typeof PROCESS_ROLES)[number];
export const PROCESS_ACTORS = [...PROCESS_ROLES, "SYSTEM"] as const;
export type ProcessActor = (typeof PROCESS_ACTORS)[number];
export const PROCESS_LANGUAGES = ["vi", "en"] as const;
export const PROCESS_ID_PREFIX: Record<ProcessRole, string> = {
  ADMIN: "admin-",
  LOCKER_TECHNICIAN: "ltech-",
  DRONE_TECHNICIAN: "dtech-",
  CUSTOMER: "customer-",
};
export const PROCESS_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface LText {
  vi: string;
  en: string;
}

export interface ProcessScreen {
  /** Đường tới chỗ thao tác, đúng chữ trên giao diện: "Tab Sự cố › Nhận việc". */
  label: LText;
  /** Route để nút "Mở màn hình này" nhảy tới (web admin / app). */
  web?: string;
  mobile?: string;
}

interface Linkable {
  screens?: ProcessScreen[];
  /** Nhóm hướng dẫn trên màn hình (tours.json) ⇒ nút "Xem hướng dẫn từng bước". */
  tour?: string;
}

export interface ProcessOption extends Linkable {
  title: LText;
  body?: LText;
  recommended?: boolean;
  actor?: ProcessActor;
  /** Lựa chọn này kết thúc quy trình (không quay lại trục). */
  outcome?: "done" | "stopped";
}

export interface ProcessBranch {
  label: LText;
  options: ProcessOption[];
}

export interface ProcessNode extends Linkable {
  id: string;
  kind: "step" | "decision" | "end";
  actor?: ProcessActor;
  title: LText;
  body?: LText;
  /** decision: các nhánh rẽ ra khỏi trục; trục dọc là nhánh "tiếp tục". */
  branches?: ProcessBranch[];
  /** decision: nhãn trên mũi tên đi tiếp ("CÓ"). */
  next?: LText;
  /** end: xong việc (xanh) / dừng, chuyển người khác (xám). */
  outcome?: "done" | "stopped";
}

export interface Process {
  id: string;
  role: ProcessRole;
  version: number;
  order: number;
  updated: string;
  /** Tài liệu kho tri thức gốc (backend/scripts/knowledge/). */
  sources: string[];
  title: LText;
  summary: LText;
  start: { title: LText; body?: LText };
  nodes: ProcessNode[];
  note?: LText;
}

export interface ProcessContent {
  schemaVersion: number;
  processes: Process[];
}

/** Chữ theo ngôn ngữ đang chọn; thiếu thì lấy tiếng Việt. */
export function pick(text: LText | undefined, lang: string | undefined): string {
  if (!text) return "";
  return (lang?.startsWith("en") ? text.en : text.vi) || text.vi || "";
}

/** Số thứ tự trên sơ đồ: bước + kết quả đánh 1, 2, 3…; điểm rẽ nhánh đánh A, B, C… */
export function nodeMarks(process: Process): Record<string, string> {
  const marks: Record<string, string> = {};
  let n = 0;
  let d = 0;
  for (const node of process.nodes) {
    marks[node.id] = node.kind === "decision" ? String.fromCharCode(65 + d++) : String(++n);
  }
  return marks;
}

export function processCounts(process: Process): { steps: number; decisions: number } {
  const decisions = process.nodes.filter((n) => n.kind === "decision").length;
  return { steps: process.nodes.length - decisions, decisions };
}

/** Vai trò của người xem (đã bỏ tiền tố ROLE_, tên cũ TECHNICIAN / MAINTENANCE). */
export function normalizeProcessRoles(roles: string | string[] | undefined | null): ProcessRole[] {
  const list = Array.isArray(roles) ? roles : roles ? [roles] : [];
  const out = new Set<ProcessRole>();
  for (const raw of list) {
    const r = raw.toUpperCase().replace(/^ROLE_/, "");
    const mapped = r === "TECHNICIAN" ? "LOCKER_TECHNICIAN" : r === "MAINTENANCE" ? "DRONE_TECHNICIAN" : r;
    if ((PROCESS_ROLES as readonly string[]).includes(mapped)) out.add(mapped as ProcessRole);
  }
  return [...out];
}

/** Vai trò được xem: admin xem mọi vai trò (để giám sát, hướng dẫn); người khác chỉ vai trò của mình. */
export function visibleRoles(viewer: ProcessRole[]): ProcessRole[] {
  if (viewer.includes("ADMIN")) return [...PROCESS_ROLES];
  return PROCESS_ROLES.filter((r) => viewer.includes(r));
}

export function processesFor(content: ProcessContent, roles: ProcessRole[]): Process[] {
  const rank = (r: ProcessRole) => PROCESS_ROLES.indexOf(r);
  return content.processes
    .filter((p) => roles.includes(p.role))
    .sort((a, b) => rank(a.role) - rank(b.role) || a.order - b.order);
}

/** Tìm không phân biệt hoa thường, bỏ dấu tiếng Việt: tiêu đề, tóm tắt, điều kích hoạt, chữ của các bước. */
export function matchesQuery(process: Process, query: string): boolean {
  const fold = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  const q = fold(query.trim());
  if (!q) return true;
  const texts: (LText | undefined)[] = [process.title, process.summary, process.start.title, process.start.body];
  for (const n of process.nodes) {
    texts.push(n.title, n.body);
    for (const b of n.branches ?? []) for (const o of b.options) texts.push(o.title);
  }
  return texts.some((t) => t && (fold(t.vi).includes(q) || fold(t.en).includes(q)));
}

export interface ProcessCheckContext {
  /** Route có thật (đã bỏ tham số). Không truyền ⇒ không kiểm. */
  webRoutes?: Set<string>;
  mobileRoutes?: Set<string>;
  /** Mã nhóm hướng dẫn có trong tours.json. */
  tourGroups?: Set<string>;
  /** Tên file tài liệu kho tri thức. */
  sources?: Set<string>;
}

const MAX = { title: 60, summary: 160, node: 70, body: 240, option: 60, optionBody: 200, label: 80, next: 30, note: 300 };

/** Kiểm processes.json — rỗng là hợp lệ. Cùng luật với test bên app (test/onboarding/process_content_test.dart). */
export function validateProcesses(content: ProcessContent, ctx: ProcessCheckContext = {}): string[] {
  const errors: string[] = [];
  if (content.schemaVersion !== 1) errors.push("schemaVersion phải là 1");
  const ids = new Set<string>();
  const text = (v: LText | undefined, where: string, max: number) => {
    if (!v || typeof v !== "object") return errors.push(`${where}: thiếu chữ {vi, en}`);
    for (const lang of PROCESS_LANGUAGES) {
      const s = v[lang];
      if (typeof s !== "string" || !s.trim()) errors.push(`${where}.${lang}: rỗng`);
      else if (s.length > max * 1.25) errors.push(`${where}.${lang}: dài ${s.length} ký tự (tối đa ${max})`);
    }
    const extra = Object.keys(v).filter((k) => !(PROCESS_LANGUAGES as readonly string[]).includes(k));
    if (extra.length) errors.push(`${where}: ngôn ngữ lạ ${extra.join(",")}`);
  };
  const links = (o: Linkable, where: string) => {
    (o.screens ?? []).forEach((s, i) => {
      text(s.label, `${where}.screens[${i}].label`, MAX.node);
      if (s.web && ctx.webRoutes && !ctx.webRoutes.has(s.web)) errors.push(`${where}: route web không có ${s.web}`);
      if (s.mobile && ctx.mobileRoutes && !ctx.mobileRoutes.has(s.mobile)) errors.push(`${where}: route app không có ${s.mobile}`);
    });
    if (o.tour && ctx.tourGroups && !ctx.tourGroups.has(o.tour)) errors.push(`${where}: nhóm hướng dẫn không có ${o.tour}`);
  };
  const actor = (a: ProcessActor | undefined, where: string, required: boolean) => {
    if (a === undefined ? required : !(PROCESS_ACTORS as readonly string[]).includes(a)) errors.push(`${where}: actor sai`);
  };
  for (const p of content.processes) {
    const at = p.id;
    if (!PROCESS_ID.test(p.id)) errors.push(`${at}: mã sai`);
    if (ids.has(p.id)) errors.push(`${at}: trùng mã`);
    ids.add(p.id);
    if (!(PROCESS_ROLES as readonly string[]).includes(p.role)) {
      errors.push(`${at}: vai trò sai ${p.role}`);
      continue;
    }
    if (!p.id.startsWith(PROCESS_ID_PREFIX[p.role])) errors.push(`${at}: mã phải bắt đầu bằng ${PROCESS_ID_PREFIX[p.role]}`);
    if (!Number.isInteger(p.version) || p.version < 1) errors.push(`${at}: phiên bản < 1`);
    if (!Number.isInteger(p.order)) errors.push(`${at}: order`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.updated ?? "")) errors.push(`${at}: updated phải là YYYY-MM-DD`);
    if (!p.sources?.length) errors.push(`${at}: thiếu nguồn`);
    for (const s of p.sources ?? []) if (ctx.sources && !ctx.sources.has(s)) errors.push(`${at}: nguồn không có ${s}`);
    text(p.title, `${at}.title`, MAX.title);
    text(p.summary, `${at}.summary`, MAX.summary);
    text(p.start?.title, `${at}.start.title`, MAX.node);
    if (p.start?.body) text(p.start.body, `${at}.start.body`, MAX.body);
    if (p.note) text(p.note, `${at}.note`, MAX.note);
    const nodes = p.nodes ?? [];
    if (nodes.length < 3 || nodes.length > 12) errors.push(`${at}: ${nodes.length} nút (cần 3–12)`);
    if (nodes.at(-1)?.kind !== "end") errors.push(`${at}: nút cuối phải là kết quả (end)`);
    const nodeIds = new Set<string>();
    nodes.forEach((n, i) => {
      const w = `${at}.${n.id ?? i}`;
      if (!PROCESS_ID.test(n.id ?? "") || nodeIds.has(n.id)) errors.push(`${w}: mã nút sai / trùng`);
      nodeIds.add(n.id);
      text(n.title, `${w}.title`, MAX.node);
      if (n.body) text(n.body, `${w}.body`, MAX.body);
      links(n, w);
      if (n.kind === "step") actor(n.actor, w, true);
      else if (n.kind === "end") {
        actor(n.actor, w, false);
        if (n.outcome !== "done" && n.outcome !== "stopped") errors.push(`${w}: outcome sai`);
        if (i !== nodes.length - 1) errors.push(`${w}: kết quả phải là nút cuối`);
      } else if (n.kind === "decision") {
        const branches = n.branches ?? [];
        if (branches.length < 1 || branches.length > 3) errors.push(`${w}: cần 1–3 nhánh rẽ`);
        if (n.next) text(n.next, `${w}.next`, MAX.next);
        branches.forEach((b, bi) => {
          text(b.label, `${w}.branches[${bi}].label`, MAX.label);
          if (b.options.length < 1 || b.options.length > 4) errors.push(`${w}.branches[${bi}]: cần 1–4 lựa chọn`);
          if (b.options.filter((o) => o.recommended).length > 1) errors.push(`${w}.branches[${bi}]: > 1 khuyến nghị`);
          b.options.forEach((o, oi) => {
            const ow = `${w}.branches[${bi}].options[${oi}]`;
            text(o.title, `${ow}.title`, MAX.option);
            if (o.body) text(o.body, `${ow}.body`, MAX.optionBody);
            actor(o.actor, ow, false);
            if (o.outcome && o.outcome !== "done" && o.outcome !== "stopped") errors.push(`${ow}: outcome sai`);
            links(o, ow);
          });
        });
      } else errors.push(`${w}: kind sai ${String(n.kind)}`);
    });
  }
  for (const role of PROCESS_ROLES) {
    if (!content.processes.some((p) => p.role === role)) errors.push(`vai trò ${role} chưa có quy trình nào`);
  }
  return errors;
}
