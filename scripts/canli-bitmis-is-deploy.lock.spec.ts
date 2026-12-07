/**
 * skip-rsync bitmiş iş kilitlerini atlamasın (v583 alımı).
 * Çalıştır: node --experimental-strip-types --test scripts/canli-bitmis-is-deploy.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function lockOrder(src: string) {
  const locks = src.indexOf('smoke-canli-bitmis-is.sh');
  const rsync = src.indexOf('rsync -avz');
  assert.ok(locks >= 0, 'deploy bitmiş iş kilit scriptini çağırır');
  assert.ok(rsync >= 0, 'rsync durur');
  assert.ok(locks < rsync, 'kilitler kod kopyasından önce çalışır');
}

describe('canlı bitmiş iş kilit kapısı LOCK', () => {
  it('full ve web alımı skip-rsync ile kilitleri atlamaz', () => {
    lockOrder(readFileSync(join(here, 'deploy-full-production.sh'), 'utf8'));
    lockOrder(readFileSync(join(here, 'deploy-web-production.sh'), 'utf8'));
  });

  it('full alım iki konteyneri birden durdurmaz; JWT ve Redis silinmez', () => {
    const full = readFileSync(join(here, 'deploy-full-production.sh'), 'utf8');
    assert.doesNotMatch(full, /docker stop sigorta-backend sigorta-web/);
    assert.match(full, /eski web ayakta/);
    assert.match(full, /JWT_SECRET/);
    assert.doesNotMatch(full, /redis-cli\s+.*FLUSH/);
    assert.match(full, /exclude '\.env'/);
  });

  it('kayıt güncellemesi düşerse ekran alınmaz', () => {
    const full = readFileSync(join(here, 'deploy-full-production.sh'), 'utf8');
    assert.match(full, /prisma migrate deploy/);
    assert.match(full, /HATA: kayıt güncellemesi uygulanamadı/);
    assert.doesNotMatch(full, /UYARI: prisma migrate deploy başarısız/);
  });

  it('toplu kilit listesi kendi kapısını doğrular', () => {
    const src = readFileSync(join(here, 'smoke-canli-bitmis-is.sh'), 'utf8');
    assert.match(src, /smoke-acil-netlesen\.sh/);
    assert.match(src, /smoke-liste-gorunum\.sh/);
    assert.match(src, /smoke-panel-auth-gate\.sh/);
    assert.match(src, /smoke-outbound-mail\.sh/);
    assert.match(src, /smoke-finans-kart\.sh/);
    assert.match(src, /expense-vat\.lock\.spec/);
    assert.match(src, /expense-masraf-grup\.lock\.spec/);
    assert.match(src, /masraf-aciklama-yazim\.lock\.spec/);
    assert.match(src, /expense-subgroup-unique\.lock\.spec/);
    assert.match(src, /field-open-list-smoke\.mjs/);
    assert.match(src, /pdf-preview-open\.lock\.spec/);
    assert.match(src, /customer-form-identity\.lock\.spec/);
    assert.match(src, /eksper-sigorta-matrix-removed\.lock\.spec/);
    for (const lock of [
      'login-email-code.lock.spec',
      'giris-login-email-code.lock.spec',
      'login-email-code-fill.lock.spec',
      'work-hours-gate-policy.lock.spec',
      'user-work-hours.lock.spec',
      'insurance-catalog-bind.lock.spec',
      'customer-form-helpers.insurance-bind.lock.spec',
      'session-timeout-idle.lock.spec',
      'auth-session-refresh.lock.spec',
      'morning-briefing.lock.spec',
      'site-renewal.lock.spec',
      'disk-watchdog.lock.spec',
      'offsite-status.lock.spec',
      'receipt-scan-human.lock.spec',
      'inbound-classify-human.lock.spec',
      'payment-second-eye.lock.spec',
      'hr-attendance-reminder.lock.spec',
      'hr-activity-beat.lock.spec',
      'panel-activity-heartbeat.lock.spec',
      'acil-saha-atama.lock.spec',
      'approval-72h.lock.spec',
      'acil-vendor-whatsapp.lock.spec',
      'claim-whatsapp-message.lock.spec',
      'dijital-onay-whatsapp-message.lock.spec',
      'insured-phone-fallback.lock.spec',
      'panel-release.lock.spec',
      'ops-contact-doc-status.lock.spec',
      'invoice-request-list.lock.spec',
      'relationship-type-usage.lock.spec',
      'customer-contacts-merge.lock.spec',
      'hasar-dosya-yukleme.lock.spec',
      'attendance-load-error.lock.spec',
      'ui-action-timeout.lock.spec',
      'busy-action.lock.spec',
      'panel-table-scroll.lock.spec',
      'panel-cep-duzen.lock.spec',
      'office-list-table.lock.spec',
      'dev-production-closed.lock.spec',
      'acil-status-transition.lock.spec',
      'document-download-access.lock.spec',
      'acil-finance-access.lock.spec',
      'payment-record-access.lock.spec',
      'hasar-hakedis-once.lock.spec',
      'financial-record-freeze.lock.spec',
      'public-approval-token.lock.spec',
      'panel-native-confirm.lock.spec',
      'user-permanent-delete.lock.spec',
      'personel-test-asama.lock.spec',
      'https-redirect.lock.spec',
      'crm-expert-silence.lock.spec',
      'acil-assistance-silence.lock.spec',
      'crm-eksper-sessizlik.lock.spec',
      'panel-flow-trail.lock.spec',
      'operational-mailbox.lock.spec',
      'inbound-file-no.lock.spec',
      'hasar-region-watch.lock.spec',
      'software-outbound-echo.lock.spec',
      'portal-customer-users.lock.spec',
      'user-invite-config.lock.spec',
      'inbox-assignable-users.lock.spec',
      'repair-report-pdf-groups.lock.spec',
      'repair-report-mail-pdf.lock.spec',
      'role-account-family.lock.spec',
      'personel-ekle.lock.spec',
      'claim-new-form.lock.spec',
      'claim-file-channels.lock.spec',
      'claim-mail-route.lock.spec',
      'hizmet-karti.lock.spec',
      'shrink-inspection-photo.lock.spec',
      'field-help-tip.lock.spec',
      'claim-service-kind.lock.spec',
      'report-image-paths.lock.spec',
      'operasyon-nav.lock.spec',
      'list-search-tr.lock.spec',
      'expense-lane.lock.spec',
      'danismanlik-hizmet-turleri.lock.spec',
      'musteri-gruplari-add-context.lock.spec',
      'repair-report-number-input.lock.spec',
      'tr-amount-input.lock.spec',
      'field-staff-area.lock.spec',
      'claim-pre-approval.lock.spec',
      'inspector-region.lock.spec',
      'assignable-file-owners.lock.spec',
      'field-staff-claim-view.lock.spec',
      'text-helpers.lock.spec',
      'tespit-notu-yazim.lock.spec',
      'repair-report-revise.lock.spec',
      'hasar-ek-onarim.lock.spec',
      'file-recognized-partners.lock.spec',
      'inbox-recipient-card.lock.spec',
      'bos-is-dokuz.lock.spec',
      'police-yonetimi.lock.spec',
      'claim-edit-channel-expert.lock.spec',
      'dis-kaynak-sahte-aday.lock.spec',
      'customer-open-address.lock.spec',
      'system-admin-identity.lock.spec',
      'authorized-person-name.lock.spec',
      'authorized-person-save.lock.spec',
      'customer-general-mailbox.lock.spec',
      'operasyon-agi-canli-destek.lock.spec',
      'hasar-dosya-irtibat.lock.spec',
      'hasar-randevu-alici.lock.spec',
      'operation-status.lock.spec',
      'insurance-company-catalog.lock.spec',
      'mali-mesuliyet.lock.spec',
      'repair-damage-category.lock.spec',
      'mali-mesuliyet-alanlari.lock.spec',
      'report-pdf-layout.lock.spec',
      'report-dispatch-email.lock.spec',
      'dosya-onay-ekrani.lock.spec',
      'settings-modal-overlay.lock.spec',
      'dosya-konulari-hat-secimi.lock.spec',
      'hasar-kapanis-butcesi.lock.spec',
      'hasar-office-close.lock.spec',
      'portal-file-flow-labels.lock.spec',
      'inbound-form-fields.lock.spec',
      'legal-public.lock.spec',
      'csrf-origin.lock.spec',
      'restore-missing-report-images.lock.spec',
      'backend-build-root.lock.spec',
      'preserve-chosen-file-subject.lock.spec',
      'claim-file-info-mail.lock.spec',
      'unowned-inbox-mail.lock.spec',
      'address-place-guard.lock.spec',
      'claim-notification-at.lock.spec',
      'inbox-sync-single-run.lock.spec',
      'hasar-tespit-acilis-email.lock.spec',
      'hasar-tespit-manager-mail.lock.spec',
      'hasar-tespit-hizmet-bedeli.lock.spec',
      'report-image-shared-key.lock.spec',
      'hasar-tespit-bedel.lock.spec',
      'hasar-tespit-bedel/hasar-tespit-bedel.lock.spec',
      'hasar-tespit-bedel-ui.lock.spec',
      'deploy-disk-gate.lock.spec',
    ]) {
      assert.match(src, new RegExp(lock.replace(/\./g, '\\.')));
    }
    const outbound = readFileSync(join(here, 'smoke-outbound-mail.sh'), 'utf8');
    assert.match(outbound, /crm-mail-watch\.lock\.spec/);
    assert.match(outbound, /inbox-reply-quote\.lock\.spec/);
    assert.match(outbound, /inbox-reply-attachment\.lock\.spec/);
    assert.match(outbound, /file-owner-mail-copy\.lock\.spec/);
    assert.match(outbound, /acil-yeni-ihbar-subject\.lock\.spec/);
    assert.match(outbound, /graph-send-transient-retry\.lock\.spec/);
    const acil = readFileSync(join(here, 'smoke-acil-netlesen.sh'), 'utf8');
    assert.match(acil, /outbound-mail-signal\.lock\.spec/);
    assert.match(acil, /yazisma|inbox-reply-quote/);
    assert.match(acil, /acil-photo-kind\.lock\.spec/);
    const rule = readFileSync(join(here, '../.cursor/rules/bitmis-is-dusmesin.mdc'), 'utf8');
    assert.match(rule, /smoke-canli-bitmis-is\.sh/);
    assert.match(rule, /Düşmesini bekleme/);
  });
});
