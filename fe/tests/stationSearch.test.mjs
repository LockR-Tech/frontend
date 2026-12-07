import assert from 'node:assert/strict';
import test from 'node:test';
import {
  foldVi,
  matchStation,
  stationKeywords,
  stationLabel,
} from '../src/pages/Admin/maintenance/stationSearch.ts';

const HUTECH = { name: 'Tủ ĐH Hutech – Cổng chính', code: 'HCM-BT-02', address: '475A Điện Biên Phủ, P. 25, Bình Thạnh' };
const TU01 = { name: 'Tủ thật TU01 (7 ô)', code: 'CAB-TU01', address: null };
const match = (station, search) => matchStation('station-1', search, stationKeywords(station)) === 1;

test('bỏ dấu, chữ thường, gộp khoảng trắng', () => {
  assert.equal(foldVi('  Tủ ĐH   Hutech '), 'tu dh hutech');
});

test('nhãn giữ nguyên dạng cũ "Tên (MÃ) — địa chỉ"', () => {
  assert.equal(stationLabel(HUTECH), 'Tủ ĐH Hutech – Cổng chính (HCM-BT-02) — 475A Điện Biên Phủ, P. 25, Bình Thạnh');
  assert.equal(stationLabel(TU01), 'Tủ thật TU01 (7 ô) (CAB-TU01)');
});

test('ô tìm trống ⇒ hiện mọi trạm', () => {
  assert.ok(match(HUTECH, ''));
  assert.ok(match(HUTECH, '   '));
});

test('tìm theo tên, mã hoặc địa chỉ, gõ không dấu vẫn ra', () => {
  assert.ok(match(HUTECH, 'hutech'));
  assert.ok(match(HUTECH, 'hcm-bt'));
  assert.ok(match(HUTECH, 'dien bien phu'));
  assert.ok(match(HUTECH, 'BÌNH THẠNH'));
  assert.ok(match(TU01, 'cab-tu01'));
});

test('nhiều từ ⇒ phải khớp đủ mọi từ, ở trường nào cũng được', () => {
  assert.ok(match(HUTECH, 'hutech binh thanh'));
  assert.ok(!match(HUTECH, 'hutech thu duc'));
  assert.ok(!match(TU01, 'tu01 binh thanh'));
});
