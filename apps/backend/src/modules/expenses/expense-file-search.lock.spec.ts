/**
 * Masraf dosya araması — sigortalı adı soyadı kelime kelime; listede sigortalı önde.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = join(import.meta.dirname, 'expenses.service.ts');

describe('Masraf dosya araması LOCK', () => {
  const src = readFileSync(root, 'utf8');

  it('Hasar listesi ad–soyad kapısını kullanır', () => {
    assert.match(src, /buildClaimFileListSearchWhere/);
    assert.match(src, /buildFileSearchFilter/);
  });

  it('listede önce sigortalı adı soyadı durur', () => {
    assert.match(src, /file\.insuredName \|\| customerName/);
    assert.doesNotMatch(src, /customerName \|\| file\.insuredName/);
  });

  it('Hasar Onarım dosya listesi müşteri kapsam kapısını kullanır (boş eski kart düşmez)', () => {
    assert.match(src, /customerAllowsHasarOnarimFileExpense/);
    assert.match(src, /fileCustomerAllowsHasarExpense/);
    assert.match(src, /serviceScopes: true/);
    assert.match(src, /SCOPE_BLOCKED/);
    assert.match(src, /HASAR_FILE_EXPENSE_KIND_WHERE/);
    assert.match(src, /boş eski kart/);
  });

  it('Dosya araması Masraf Yoluna göredir; önce onarım dosyası', () => {
    assert.match(src, /parseExpenseLane\(laneRaw\)/);
    assert.match(src, /lane !== 'hasar'/);
    assert.match(src, /findHasarFile/);
    assert.match(src, /CUSTOMER_LANE/);
  });

  it('Masraf müşteri listesi kısa ad basmaz', () => {
    assert.match(src, /expenseCustomerDisplayName/);
    assert.doesNotMatch(src, /name: row\.shortName \|\|/);
  });
});
