// Kiểm sơ đồ quy trình xử lý theo vai trò (F3-G24) — đỏ là sơ đồ lệch giao diện thật:
// - processes.json đúng cấu trúc, đủ chữ vi + en, mỗi vai trò có ít nhất một quy trình;
// - mọi màn hình một bước trỏ tới (route web / route app) còn trong router, mọi nhóm hướng dẫn còn trong tours.json;
// - mọi nút "Xem quy trình xử lý" (<ProcessLink process="…">) trỏ tới quy trình có thật;
// - tài liệu gốc trong kho tri thức còn đó (khi repo backend nằm cạnh).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  matchesQuery,
  nodeMarks,
  normalizeProcessRoles,
  pick,
  processCounts,
  processesFor,
  validateProcesses,
  visibleRoles,
} from '../src/onboarding/processes.ts';

const FE = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(FE, 'public', 'onboarding');
const content = JSON.parse(readFileSync(join(PUB, 'processes.json'), 'utf8'));
const tours = JSON.parse(readFileSync(join(PUB, 'tours.json'), 'utf8'));

function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(p);
  }
  return out;
}

/** Trang tĩnh của web admin (bỏ route có tham số, chuyển hướng giữ lại vì vẫn mở được). */
function webRoutes() {
  const src = readFileSync(join(FE, 'src', 'routes', 'routes-config.tsx'), 'utf8');
  const start = src.indexOf('// Admin Routes');
  const end = src.indexOf('// Admin catch-all', start);
  const admin = src.slice(start, end);
  const set = new Set(
    [...admin.matchAll(/path:\s*"([a-z][^"]*)"/g)].map((m) => m[1]).filter((p) => !p.includes(':') && p !== 'admin').map((p) => `/admin/${p}`),
  );
  assert.ok(set.has('/admin/dashboard') && set.has('/admin/quy-trinh'), `không đọc được router: ${[...set].join(', ')}`);
  return set;
}

function mobileRoutes() {
  const lib = process.env.MOBILE_LIB || join(FE, '..', '..', 'mobile', 'lib');
  const routerFile = join(lib, 'core', 'routing', 'app_router.dart');
  assert.ok(existsSync(routerFile), `không thấy ${routerFile} — clone repo mobile cạnh frontend hoặc đặt MOBILE_LIB`);
  return new Set([...readFileSync(routerFile, 'utf8').matchAll(/static const String \w+ = '([^']+)'/g)].map((m) => m[1]));
}

/** Tài liệu kho tri thức — chỉ kiểm khi repo backend nằm cạnh (CI frontend không có). */
function knowledgeFiles() {
  const dir = process.env.KNOWLEDGE_DIR || join(FE, '..', '..', 'backend', 'scripts', 'knowledge');
  return existsSync(dir) ? new Set(readdirSync(dir).filter((f) => f.endsWith('.md'))) : undefined;
}

test('processes.json đúng cấu trúc, đủ chữ vi/en, màn hình và hướng dẫn trỏ tới còn tồn tại', () => {
  const errors = validateProcesses(content, {
    webRoutes: webRoutes(),
    mobileRoutes: mobileRoutes(),
    tourGroups: new Set(tours.groups.map((g) => g.id)),
    sources: knowledgeFiles(),
  });
  assert.deepEqual(errors, [], errors.join('\n'));
});

test('quy trình của admin mở màn hình web; của KTV / khách mở màn hình app', () => {
  const wrong = [];
  for (const p of content.processes) {
    const own = p.role === 'ADMIN' ? 'web' : 'mobile';
    const other = own === 'web' ? 'mobile' : 'web';
    const all = p.nodes.flatMap((n) => [n, ...(n.branches ?? []).flatMap((b) => b.options)]);
    for (const x of all) for (const s of x.screens ?? []) if (s[other] && !s[own]) wrong.push(`${p.id}: "${s.label.vi}" chỉ có route ${other}`);
  }
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test('mọi nút "Xem quy trình xử lý" trỏ tới quy trình có thật', () => {
  const ids = new Set(content.processes.map((p) => p.id));
  const src = walk(join(FE, 'src'), ['.tsx']).map((f) => readFileSync(f, 'utf8')).join('\n');
  const used = [...src.matchAll(/<ProcessLink[^>]*\sprocess="([^"]+)"/g)].map((m) => m[1]);
  const missing = used.filter((id) => !ids.has(id));
  assert.deepEqual(missing, [], `quy trình không có: ${missing.join(', ')}`);
});

test('đánh số: bước + kết quả 1, 2, 3…; điểm rẽ nhánh A, B, C…', () => {
  const p = {
    nodes: [
      { id: 'a', kind: 'step' },
      { id: 'b', kind: 'decision' },
      { id: 'c', kind: 'step' },
      { id: 'd', kind: 'decision' },
      { id: 'e', kind: 'end' },
    ],
  };
  assert.deepEqual(nodeMarks(p), { a: '1', b: 'A', c: '2', d: 'B', e: '3' });
  assert.deepEqual(processCounts(p), { steps: 3, decisions: 2 });
});

test('admin xem quy trình mọi vai trò; KTV / khách chỉ vai trò của mình', () => {
  assert.deepEqual(visibleRoles(normalizeProcessRoles(['ROLE_ADMIN'])), ['ADMIN', 'LOCKER_TECHNICIAN', 'DRONE_TECHNICIAN', 'CUSTOMER']);
  assert.deepEqual(visibleRoles(normalizeProcessRoles(['TECHNICIAN'])), ['LOCKER_TECHNICIAN']);
  assert.deepEqual(visibleRoles(normalizeProcessRoles('MAINTENANCE')), ['DRONE_TECHNICIAN']);
  assert.deepEqual(visibleRoles(normalizeProcessRoles(['CUSTOMER', 'LOCKER_TECHNICIAN'])), ['LOCKER_TECHNICIAN', 'CUSTOMER']);
  assert.deepEqual(visibleRoles(normalizeProcessRoles(undefined)), []);
  const own = processesFor(content, ['LOCKER_TECHNICIAN']);
  assert.ok(own.length > 0 && own.every((p) => p.role === 'LOCKER_TECHNICIAN'));
  const orders = own.map((p) => p.order);
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
});

test('tìm không dấu, không phân biệt hoa thường, theo cả tiếng Anh', () => {
  const p = {
    title: { vi: 'Xử lý phiếu sự cố tại tủ', en: 'Handle a cabinet incident ticket' },
    summary: { vi: 'Khi có phiếu mới', en: 'When a ticket arrives' },
    start: { title: { vi: 'Có phiếu', en: 'Ticket' } },
    nodes: [{ id: 'x', kind: 'step', title: { vi: 'Điều chuyển đồ', en: 'Move items' } }],
  };
  assert.ok(matchesQuery(p, 'su co'));
  assert.ok(matchesQuery(p, 'DIEU CHUYEN'));
  assert.ok(matchesQuery(p, 'cabinet'));
  assert.ok(matchesQuery(p, '  '));
  assert.ok(!matchesQuery(p, 'drone'));
  assert.equal(pick({ vi: 'A', en: 'B' }, 'en-US'), 'B');
  assert.equal(pick({ vi: 'A', en: '' }, 'en'), 'A');
  assert.equal(pick(undefined, 'vi'), '');
});
