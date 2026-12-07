/**
 * Düzenle → Eksper Ofisi: Tespit özel müşteriyi yazmaz; Onarım eksper firması durur.
 * Çalıştır: node --experimental-strip-types --test packages/shared/src/claim-edit-channel-expert.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initialChannelExpertCustomer } from './claim-edit-channel-expert.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('düzenle eksper ofisi LOCK', () => {
  it('özel müşteri eksper sayılmaz; eksper firması kanal boşken yedek olur', () => {
    assert.equal(
      initialChannelExpertCustomer({
        channelExpertCustomer: null,
        customer: {
          id: 'priv-1',
          companyName: 'Doğanlar Mobilya',
          subType: 'private_customer',
          entityType: 'individual',
        },
      }),
      null,
    );
    assert.equal(
      initialChannelExpertCustomer({
        channelExpertCustomer: null,
        customer: {
          id: 'corp-empty',
          companyName: 'Kurumsal Boş Alt Tip',
          subType: '',
          entityType: 'corporate',
          status: 'active',
        },
      }),
      null,
    );
    assert.equal(
      initialChannelExpertCustomer({
        channelExpertCustomer: null,
        customer: {
          id: 'exp-1',
          companyName: 'Demo Eksper',
          subType: 'eksper_firmasi',
          entityType: 'corporate',
          status: 'active',
        },
      })?.id,
      'exp-1',
    );
    assert.equal(
      initialChannelExpertCustomer({
        channelExpertCustomer: { id: 'ch-1', companyName: 'Kanal Eksper' },
        customer: {
          id: 'exp-1',
          companyName: 'Demo Eksper',
          subType: 'eksper_firmasi',
          entityType: 'corporate',
          status: 'active',
        },
      })?.id,
      'ch-1',
    );
  });

  it('düzenle kutusu müşteri kimliğini eksper seçimine bağlamaz', () => {
    const modal = readFileSync(
      join(here, '../../../apps/web/src/app/panel/hasar-dosyalari/[id]/_components/DosyaBilgileriEditModal.tsx'),
      'utf8',
    );
    assert.match(modal, /initialChannelExpertCustomer\(claim\)/);
    assert.match(modal, /channelExpertCustomerId: channelExpertCustomer\?\.id \?\? null/);
    assert.doesNotMatch(modal, /customerId: customer\?\.id/);
    assert.match(modal, /HASAR_EXPERT_CUSTOMER_SUB_TYPE/);
  });
});
