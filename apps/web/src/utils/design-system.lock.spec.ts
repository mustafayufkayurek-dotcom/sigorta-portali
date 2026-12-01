/**
 * Kurumsal tasarım sistemi — Hasar referans dili.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/utils/design-system.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../../..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(name) && !name.endsWith('.lock.spec.ts')) out.push(full);
  }
  return out;
}

describe('design-system LOCK — Hasar kurumsal dil', () => {
  it('design-system.mdc kuralı durur', () => {
    const rule = read('.cursor/rules/design-system.mdc');
    assert.match(rule, /bg-brand-600/);
    assert.match(rule, /dark:/);
    assert.match(rule, /SectionCard/);
    assert.match(rule, /PanelTableScroll/);
    assert.match(rule, /shadow-2xl/);
  });

  it('ortak SectionCard / EmptyState / PanelLoadingState durur', () => {
    const card = read('apps/web/src/components/ui/SectionCard.tsx');
    assert.match(card, /rounded-xl border border-slate-100 bg-white shadow-sm/);
    assert.ok(statSync(join(root, 'apps/web/src/components/ui/EmptyState.tsx')).isFile());
    assert.ok(statSync(join(root, 'apps/web/src/components/ui/PanelLoadingState.tsx')).isFile());
    const index = read('apps/web/src/components/ui/index.ts');
    assert.match(index, /PanelLoadingState/);
    assert.match(index, /SectionCard/);
    assert.match(index, /EmptyState/);
  });

  it('finans panel sayfalarında dark: yok', () => {
    const offenders: string[] = [];
    for (const file of walk(join(root, 'apps/web/src/app/panel/finans'))) {
      const text = readFileSync(file, 'utf8');
      if (/\bdark:/.test(text)) offenders.push(file.replace(root + '/', ''));
    }
    assert.deepEqual(offenders, [], `dark: kalan: ${offenders.join(', ')}`);
  });

  it('onarım raporunda mor/indigo gradyan ve shadow-2xl yok', () => {
    const src = read(
      'apps/web/src/app/panel/hasar-dosyalari/[id]/onarim-raporu/[reportId]/page.tsx',
    );
    assert.doesNotMatch(src, /from-indigo|to-indigo|bg-purple-600|shadow-2xl|bg-gradient-to-r/);
    assert.match(src, /bg-brand-600/);
  });

  it('Hasar atama panelinde purple/teal kutu yok', () => {
    const src = read('apps/web/src/app/panel/hasar-dosyalari/[id]/page.tsx');
    assert.doesNotMatch(src, /\bpurple-|\bteal-/);
    assert.match(src, /accent="emerald"/);
    assert.match(src, /accent="brand"/);
  });

  it('eksper/sigorta portal modalı shadow-2xl değil', () => {
    const eksper = read('apps/web/src/app/panel/eksper-portal/page.tsx');
    const sigorta = read('apps/web/src/app/panel/sigorta-portal/page.tsx');
    assert.doesNotMatch(eksper, /shadow-2xl/);
    assert.doesNotMatch(sigorta, /shadow-2xl/);
    assert.doesNotMatch(eksper, /\bdark:/);
    assert.doesNotMatch(sigorta, /\bdark:/);
  });
});
