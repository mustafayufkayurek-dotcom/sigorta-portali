import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(join(here, 'page.tsx'), 'utf8');
const claimList = readFileSync(
  join(here, '../../../../../../backend/src/modules/claim-files/claim-files.service.ts'),
  'utf8',
);

test('poliçe yönetimi dosyadaki poliçe numarasını listeler', () => {
  assert.match(page, /Poliçe Yönetimi/);
  assert.match(page, /Poliçe No/);
  assert.match(page, /POLICY_PAGE_SIZE = 150/);
  assert.match(page, /totalPages/);
  assert.doesNotMatch(page, /limit=200/);
  assert.match(page, /belirtilmedi/);
  assert.match(page, /hasar-dosyalari\/\$\{row\.id\}/);
  assert.match(page, /yeni=1/);
  assert.match(page, /claimFileNo/);
  assert.match(page, /row\.fileNo \?\? row\.fileNumber/);
  assert.doesNotMatch(page, /Yakında/);
  const rules = readFileSync(join(here, '../../../../utils/panel-route-access.rules.json'), 'utf8');
  assert.match(rules, /\/panel\/danismanlik\/police-yonetimi/);
});

test('dosya listesi poliçe numarasını ve dosya noyu taşır', () => {
  const selectStart = claimList.indexOf('select: {\n          id: true,\n          fileNo: true,');
  assert.ok(selectStart > 0, 'claim-files liste select');
  const selectWindow = claimList.slice(selectStart, selectStart + 900);
  assert.match(selectWindow, /policyNo: true/);
  assert.match(selectWindow, /fileNo: true/);
  assert.match(selectWindow, /insuranceCompany:/);
});
