/**
 * Boş / bağlı olmayan dokuz iş.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/utils/bos-is-dokuz.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

describe('boş iş dokuz LOCK', () => {
  it('yanıt listesi gelmeden gönderilmez; gitmeyecek adres düşer', () => {
    const modal = read('../components/operation-inbox/InboxReplyModal.tsx');
    assert.match(modal, /recipientListReady/);
    assert.match(modal, /Gelen kopya okunamadı, yeniden deneyin/);
    assert.match(modal, /Yeniden Dene/);
    assert.match(modal, /recipientsLoaded/);
    const draft = read('../../../../packages/shared/src/operational-mailbox.ts');
    assert.match(draft, /isMeridyenInternalMailbox/);
  });

  it('anket sonuçlarında bağlı olmayan tuş ve finans tablosu yok; excel durur', () => {
    const page = read('../app/panel/anketler/sonuclar/page.tsx');
    assert.doesNotMatch(page, /Yeni Anket/);
    assert.doesNotMatch(page, /henüz bağlanmadı/);
    assert.doesNotMatch(page, /DepartmentFinanceTable/);
    assert.match(page, /anket-sonuclari\.csv/);
    const filter = read('../app/panel/anketler/sonuclar/_components/FilterDrawer.tsx');
    assert.doesNotMatch(filter, /henüz bağlı değil/);
    assert.doesNotMatch(filter, /NPS Aralığı/);
  });

  it('izin düzenleme canlıdadır; test şeridi durur', () => {
    const leaves = read('../components/hr/HrMyLeavesPanel.tsx');
    assert.doesNotMatch(leaves, /Canlıda Düzenleme Yakında/);
    assert.doesNotMatch(leaves, /row\.status === 'pending' && preview/);
    assert.match(leaves, /aria-label="Düzenle"/);
    assert.match(leaves, /if \(!editId && !docFileName\)/);
    assert.match(leaves, /Yeni evrak seçmezseniz mevcut evrak durur/);
    assert.match(leaves, /leaveId/);
    const page = read('../app/panel/personel-ozluk/page.tsx');
    assert.match(page, /Sayfa Test Aşamasındadır/);
    assert.match(page, /leave-requests\/\$\{payload\.leaveId\}/);
    assert.match(page, /İzin Talebi Güncellenemedi/);
    assert.match(leaves, /Vekil:/);
    const service = read('../../../../apps/backend/src/modules/hr/hr.service.ts');
    assert.match(service, /updateOwnLeaveRequest/);
  });

  it('sigortalı sözleşmesi ve onarım kabul yakında kutusu yok; muvafakat durur', () => {
    const tab = read('../app/panel/hasar-dosyalari/[id]/_components/tabs/EvraklarTab.tsx');
    assert.doesNotMatch(tab, /Yakında/);
    assert.doesNotMatch(tab, /Sigortalı Sözleşmesi/);
    assert.match(tab, /Mutabakat \/ Muvafakat Formu/);
  });

  it('özel dosyalar boş sayfa açmaz', () => {
    const page = read('../app/panel/ozel-dosyalar/page.tsx');
    assert.match(page, /redirect\('\/panel'\)/);
    assert.doesNotMatch(page, /Yakında/);
  });

  it('poliçe listesi 200 kayıtta kesilmez', () => {
    const page = read('../app/panel/danismanlik/police-yonetimi/page.tsx');
    assert.match(page, /totalPages/);
    assert.doesNotMatch(page, /limit=200/);
  });

  it('PayTR kapalıyken tahsilat kapalı yazar', () => {
    const panel = read('../components/finance/OnlineCollectionLinksPanel.tsx');
    assert.match(panel, /Tahsilat kapalı/);
    assert.match(panel, /collectionEnabled/);
    const controller = read('../../../../apps/backend/src/modules/collection-links/collection-links.controller.ts');
    assert.match(controller, /collectionEnabled/);
  });

  it('Logo kapalıyken senkron kapalı yazar', () => {
    const page = read('../app/panel/ayarlar/entegrasyonlar/page.tsx');
    assert.match(page, /Senkron kapalı/);
    const processor = read('../../../../apps/backend/src/modules/logo-integration/processors/logo-sync.processor.ts');
    assert.match(processor, /Senkron kapalı/);
    assert.match(processor, /markSyncClosed/);
  });

  it('ilişki türü hatasında kutu açık kalır', () => {
    const page = read('../app/panel/musteriler/page.tsx');
    const fn = page.slice(page.indexOf('const handleAddNewRelType'), page.indexOf('const handleAddNewRelType') + 1800);
    assert.match(fn, /İlişki türü kaydedilemedi/);
    assert.doesNotMatch(fn, /catch \{ \/\* ignore \*\/ \}/);
  });
});
