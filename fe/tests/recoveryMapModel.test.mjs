import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIncidentTechnicians,
  buildRecoveryTrackPath,
  filterIncidentTechnicians,
  getRecoveryMapMode,
} from '../src/pages/Admin/drone-incidents/recoveryMapModel.ts';

test('getRecoveryMapMode distinguishes dispatch, active tracking, and saved review states', () => {
  assert.equal(getRecoveryMapMode('OPEN'), 'DISPATCH');
  assert.equal(getRecoveryMapMode('OFFERED'), 'DISPATCH');
  assert.equal(getRecoveryMapMode('ASSIGNED'), 'DISPATCH');
  assert.equal(getRecoveryMapMode('ACCEPTED'), 'TRACKING');
  assert.equal(getRecoveryMapMode('SEARCHING'), 'TRACKING');
  assert.equal(getRecoveryMapMode('SUBMITTED'), 'REVIEW');
  assert.equal(getRecoveryMapMode('VERIFIED'), 'REVIEW');
  assert.equal(getRecoveryMapMode('CLOSED'), 'REVIEW');
});

test('buildIncidentTechnicians keeps claimed/offered techs even when off-duty in review mode', () => {
  const incident = {
    recoveryStatus: 'CLOSED',
    recoveryAssignedToUserId: 12,
    recoveryTechnicianName: 'Nguyễn Văn A',
    recoveryTechnicianPhone: '0901234567',
    recoveryTechnicianRole: 'LOCKER_TECHNICIAN',
    dropLatitude: 10.841,
    dropLongitude: 106.809,
    recoveredLatitude: 10.842,
    recoveredLongitude: 106.81,
    recoveryOffers: [
      {
        technicianId: 12,
        technicianType: 'LOCKER_TECHNICIAN',
        technicianName: 'Nguyễn Văn A',
        technicianImageUrl: null,
        distanceM: 450,
        radiusM: 5000,
        status: 'CLAIMED',
        offeredAt: '2026-12-17T08:00:00',
        respondedAt: '2026-12-17T08:01:00',
        offeredLatitude: 10.8401,
        offeredLongitude: 106.8081,
        claimedLatitude: 10.8405,
        claimedLongitude: 106.8085,
      },
      {
        technicianId: 15,
        technicianType: 'DRONE_TECHNICIAN',
        technicianName: 'Trần Văn B',
        technicianImageUrl: null,
        distanceM: 1200,
        radiusM: 5000,
        status: 'WITHDRAWN',
        offeredAt: '2026-12-17T08:00:00',
        respondedAt: '2026-12-17T08:01:00',
        offeredLatitude: 10.835,
        offeredLongitude: 106.804,
      },
    ],
    recoveryTrackPoints: [
      {
        id: 1,
        technicianId: 12,
        recoveryStatus: 'ACCEPTED',
        source: 'CLAIM',
        latitude: 10.8405,
        longitude: 106.8085,
        accuracyM: 8,
        recordedAt: '2026-12-17T08:01:00',
      },
      {
        id: 2,
        technicianId: 12,
        recoveryStatus: 'SUBMITTED',
        source: 'SUBMIT',
        latitude: 10.842,
        longitude: 106.81,
        accuracyM: 5,
        recordedAt: '2026-12-17T08:15:00',
      },
    ],
  };

  const presenceByUserId = new Map([
    [12, { userId: 12, onDuty: false, latitude: 10.9, longitude: 106.9 }],
    [15, { userId: 15, onDuty: false }],
    [99, { userId: 99, onDuty: false, latitude: 10.84, longitude: 106.81 }],
  ]);

  const users = [
    { id: 12, fullName: 'Nguyễn Văn A', status: 'ACTIVE', roles: ['LOCKER_TECHNICIAN'] },
    { id: 15, fullName: 'Trần Văn B', status: 'ACTIVE', roles: ['DRONE_TECHNICIAN'] },
    { id: 99, fullName: 'Unrelated OffDuty', status: 'ACTIVE', roles: ['LOCKER_TECHNICIAN'] },
  ];

  const techs = buildIncidentTechnicians({
    incident,
    users,
    presenceByUserId,
    lockerByTechId: new Map(),
    labels: { droneRole: 'KTV Drone', lockerRole: 'KTV Kiosk', fallbackName: (id) => `KTV #${id}` },
  });

  // Chỉ giữ KTV liên quan (12 và 15), không hiện KTV ngoài ca không liên quan (99)
  assert.deepEqual(techs.map((t) => t.id), [12, 15]);
  // Ở REVIEW mode ưu tiên vị trí lịch sử đã lưu (10.842, 106.81) thay vì GPS hiện tại đã đi nơi khác
  assert.equal(techs[0].latitude, 10.842);
  assert.equal(techs[0].longitude, 106.81);
  assert.equal(techs[0].coordSource, 'TRACK');
  assert.equal(techs[1].latitude, 10.835);
  assert.equal(techs[1].coordSource, 'SNAPSHOT');

  // Bộ lọc bán kính 1 km vẫn không ẩn KTV đang phụ trách (#12), trong khi ẩn #15 (>1 km)
  const visible = filterIncidentTechnicians({
    techs,
    assignedTechId: 12,
    dutyFilter: 'ALL',
    radiusKm: 0.05,
    searchQuery: '',
  });
  assert.deepEqual(visible.map((t) => t.id), [12]);
});

test('buildRecoveryTrackPath appends live coord while tracking and freezes trail in review mode', () => {
  const saved = [
    {
      id: 1,
      technicianId: 12,
      recoveryStatus: 'ACCEPTED',
      source: 'CLAIM',
      latitude: 10.84,
      longitude: 106.808,
      recordedAt: '2026-12-17T08:01:00',
    },
    {
      id: 2,
      technicianId: 12,
      recoveryStatus: 'SEARCHING',
      source: 'PRESENCE',
      latitude: 10.84,
      longitude: 106.808,
      recordedAt: '2026-12-17T08:02:00',
    },
  ];

  const livePath = buildRecoveryTrackPath({
    trackPoints: saved,
    liveCoord: { latitude: 10.8412, longitude: 106.8091, recordedAt: '2026-12-17T08:03:00' },
    mode: 'TRACKING',
    recoveryStatus: 'SEARCHING',
  });
  assert.equal(livePath.length, 2);
  assert.equal(livePath[1].source, 'LIVE');

  const reviewPath = buildRecoveryTrackPath({
    trackPoints: saved,
    liveCoord: { latitude: 10.9, longitude: 106.9, recordedAt: '2026-12-17T09:00:00' },
    mode: 'REVIEW',
    recoveryStatus: 'CLOSED',
  });
  assert.equal(reviewPath.length, 1);
  assert.equal(reviewPath[0].source, 'CLAIM');
});
