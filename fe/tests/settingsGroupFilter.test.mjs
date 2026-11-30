import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findGroup,
  groupId,
  groupOptions,
  visibleGroups,
} from '../src/pages/Admin/settings/group-filter.ts';

const PRICING = { name: 'Giá & phí', items: [{ key: 'app.order.send-base-fee' }, { key: 'app.order.drone-fee' }] };
const DEADLINES = { name: 'Thời hạn & tự động hoá', items: [{ key: 'app.order.send-pickup-hours-limit' }] };
const GROUPS = [PRICING, DEADLINES];
const all = () => true;

test('mã mục không phụ thuộc tên mục (đổi ngôn ngữ vẫn giữ lựa chọn)', () => {
  assert.equal(groupId(PRICING), 'app.order.send-base-fee');
  assert.equal(findGroup([{ ...PRICING, name: 'Prices & fees' }], groupId(PRICING))?.name, 'Prices & fees');
});

test('không chọn hoặc mã lạ ⇒ xem tất cả', () => {
  for (const id of [null, undefined, '', 'app.khong.con']) {
    assert.equal(findGroup(GROUPS, id), null);
    assert.equal(visibleGroups(GROUPS, id, all).length, 2);
  }
});

test('chọn một mục ⇒ chỉ hiện mục đó', () => {
  const shown = visibleGroups(GROUPS, groupId(DEADLINES), all);
  assert.deepEqual(shown.map((g) => g.name), ['Thời hạn & tự động hoá']);
  assert.equal(shown[0].id, 'app.order.send-pickup-hours-limit');
});

test('tìm kiếm áp trong mục đang chọn; mã mục giữ nguyên khi quy tắc đầu bị ẩn', () => {
  const drone = (item) => item.key.includes('drone');
  const shown = visibleGroups(GROUPS, null, drone);
  assert.deepEqual(shown.map((g) => [g.id, g.items.length]), [['app.order.send-base-fee', 1]]);
  assert.deepEqual(visibleGroups(GROUPS, groupId(DEADLINES), drone), []);
});

test('số trên nút: quy tắc khớp từ khoá và thay đổi chưa lưu', () => {
  const options = groupOptions(GROUPS, (i) => i.key.includes('fee'), new Set(['app.order.drone-fee']));
  assert.deepEqual(
    options.map((o) => [o.name, o.count, o.changed]),
    [['Giá & phí', 2, 1], ['Thời hạn & tự động hoá', 0, 0]],
  );
});
