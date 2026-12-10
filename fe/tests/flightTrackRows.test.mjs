import test from 'node:test';
import assert from 'node:assert/strict';
import { flightTrackRows, confirmedByKey, RETURN_CONFIRMED, RETURNED_TO_STATION } from '../src/pages/Admin/drone-orders/flightTrackRows.ts';

const point = (at, lat) => ({
  recordedAt: at, stage: 'RETURNING', latitude: lat, longitude: 106.8366, altitudeM: null, headingDeg: 90,
  speedMps: null, batteryPercent: 82, droneCode: 'DRONE-S550-07', source: 'DRONE_SIMULATED',
});
const returned = {
  status: 'RETURNED', confirmable: false, stationLockerId: 1, stationName: 'Tủ Vinhomes', stationLatitude: 10.8424,
  stationLongitude: 106.838, startedAt: '2026-12-10T19:52:30', deadlineAt: null, overdueAt: null,
  returnedAt: '2026-12-10T19:53:32', confirmedByUserId: 7, confirmedByName: 'Vi KTV', confirmSource: 'TECHNICIAN',
  batteryPercent: 80, note: null,
};

// F1-G25 — mốc drone đã về trạm đứng đầu bảng (mới nhất), toạ độ trạm, pin lúc xác nhận, ghi người xác nhận.
test('confirmed return adds a newest back-at-station row with who confirmed it', () => {
  const rows = flightTrackRows([point('2026-12-10T19:53:29', 10.8423), point('2026-12-10T19:53:31', 10.8423)], returned, 'DRONE-S550-07');

  assert.equal(rows.length, 3);
  assert.equal(rows[0].stage, RETURNED_TO_STATION);
  assert.equal(rows[0].source, RETURN_CONFIRMED);
  assert.equal(rows[0].confirmedByName, 'Vi KTV');
  assert.equal(rows[0].confirmSource, 'TECHNICIAN');
  assert.deepEqual([rows[0].latitude, rows[0].longitude, rows[0].batteryPercent], [10.8424, 106.838, 80]);
  assert.equal(rows[1].recordedAt, '2026-12-10T19:53:31');
  assert.equal(rows[2].recordedAt, '2026-12-10T19:53:29');
});

test('no mark while the drone is still returning, overdue or the return leg was closed', () => {
  const pts = [point('2026-12-10T19:53:29', 10.8423)];
  for (const status of ['RETURNING', 'OVERDUE', 'CLOSED']) {
    assert.equal(flightTrackRows(pts, { ...returned, status, returnedAt: null }, null).length, 1, status);
  }
  assert.equal(flightTrackRows(pts, null, null).length, 1);
});

test('the mark shows even when no GPS point was saved', () => {
  const rows = flightTrackRows([], returned, 'DRONE-S550-07');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].droneCode, 'DRONE-S550-07');
});

test('every confirm source has its own label key', () => {
  assert.equal(confirmedByKey('TECHNICIAN'), 'technician');
  assert.equal(confirmedByKey('STATION_TECHNICIAN'), 'stationTechnician');
  assert.equal(confirmedByKey('ADMIN'), 'admin');
  assert.equal(confirmedByKey('TELEMETRY'), 'telemetry');
  assert.equal(confirmedByKey('SIMULATOR'), 'simulator');
  assert.equal(confirmedByKey(null), 'unknown');
});
