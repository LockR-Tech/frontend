// LUẬT F3-G16: xem vị trí / bản đồ NGAY TRONG WEB (useMapPointDialog, Coordinates) — không nhảy sang Google Maps
// hay trang bản đồ khác. Gọi dịch vụ ô bản đồ / tra địa chỉ thì được, mở trang của họ thì không.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FE = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXTERNAL =
  /google\.[a-z.]{2,6}\/maps|maps\.google|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.apple|geo:\d|google maps/i;

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

test('không còn link hay chữ dẫn sang Google Maps / Apple Maps', () => {
  const targets = [
    ...files(join(FE, 'src')),
    ...['vi', 'en'].flatMap((l) => [
      join(FE, 'messages', `${l}.json`),
      join(FE, 'public', 'onboarding', 'locales', `${l}.json`),
    ]),
  ];
  const found = [];
  for (const file of targets) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const trimmed = line.trim();
      // Chú thích được phép nhắc tên Google Maps để giải thích luật.
      if (/^(\/\/|\*|\/\*)/.test(trimmed)) return;
      if (EXTERNAL.test(line)) found.push(`${relative(FE, file)}:${i + 1}: ${trimmed.slice(0, 140)}`);
    });
  }
  assert.deepEqual(found, [], `mở bản đồ trong web thay vì trang ngoài:\n${found.join('\n')}`);
});
