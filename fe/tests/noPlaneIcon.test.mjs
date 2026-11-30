// Drone hiển thị bằng icon drone (lucide `Drone`, dùng tên `DroneIcon`), không dùng icon máy bay hay emoji
// máy bay / trực thăng / UFO — cả web admin lẫn trang giới thiệu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FE = join(dirname(fileURLToPath(import.meta.url)), '..');
const LANDING = join(FE, '..', 'landingPage');
const PLANE = /\bPlane(Takeoff|Landing)?\b|\bTicketsPlane\b|✈|🛩|🛫|🛬|🚁|🛸/u;

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

test('không còn icon hay emoji máy bay cho drone', () => {
  const targets = [
    ...files(join(FE, 'src')),
    ...files(join(LANDING, 'src')),
    ...['vi', 'en'].flatMap((l) => [
      join(FE, 'messages', `${l}.json`),
      join(FE, 'public', 'onboarding', 'locales', `${l}.json`),
    ]),
  ];
  const found = [];
  for (const file of targets) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (PLANE.test(line)) found.push(`${relative(FE, file)}:${i + 1}: ${line.trim().slice(0, 140)}`);
    });
  }
  assert.deepEqual(found, [], `dùng DroneIcon (lucide Drone) thay cho:\n${found.join('\n')}`);
});
