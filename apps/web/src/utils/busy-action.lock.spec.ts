/**
 * Kritik aksiyonlarda çift tıklama kilidi + bağlantı uyarısı.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/utils/busy-action.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BAGLANTI_BEKLENIYOR_MESSAGE,
  BAGLANTI_TEKRAR_DENE_LABEL,
  BAGLANTI_ZAYIF_MESSAGE,
  createInFlightGuard,
  isConnectionFailure,
  runBusyAction,
} from './in-flight-guard.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), 'utf8');

describe('çift tıklama / busy LOCK', () => {
  it('createInFlightGuard ikinci başlangıcı keser', async () => {
    const g = createInFlightGuard();
    assert.equal(g.tryStart(), true);
    assert.equal(g.tryStart(), false);
    g.end();
    assert.equal(g.tryStart(), true);
    g.end();
  });

  it('runBusyAction mükerrer çağrıyı yok sayar ve busy bayrağını çözer', async () => {
    const g = createInFlightGuard();
    const flags: boolean[] = [];
    let runs = 0;
    const p1 = runBusyAction(
      g,
      async () => {
        runs += 1;
        await new Promise((r) => setTimeout(r, 30));
        return 'a';
      },
      (b) => flags.push(b),
    );
    const p2 = runBusyAction(g, async () => {
      runs += 1;
      return 'b';
    });
    const [a, b] = await Promise.all([p1, p2]);
    assert.equal(a, 'a');
    assert.equal(b, undefined);
    assert.equal(runs, 1);
    assert.deepEqual(flags, [true, false]);
  });

  it('bağlantı metinleri Türkçe ve sabit kalır', () => {
    assert.equal(BAGLANTI_BEKLENIYOR_MESSAGE, 'Bağlantı bekleniyor');
    assert.equal(BAGLANTI_TEKRAR_DENE_LABEL, 'Tekrar Dene');
    assert.match(BAGLANTI_ZAYIF_MESSAGE, /Bağlantı bekleniyor/);
    assert.equal(isConnectionFailure({ code: 'ERR_NETWORK' }), true);
    assert.equal(isConnectionFailure(new Error('başka')), false);
  });

  it('panel şeridi ve kritik tuşlar bu kalkanı kullanır', () => {
    const layout = read('../app/panel/layout.tsx');
    assert.match(layout, /ConnectionWaitBanner/);
    const banner = read('../components/ui/ConnectionWaitBanner.tsx');
    assert.match(banner, /baglanti-bekleniyor-seridi/);
    assert.match(banner, /BAGLANTI_BEKLENIYOR_MESSAGE/);
    assert.match(banner, /BAGLANTI_TEKRAR_DENE_LABEL/);

    const faturalar = read('../app/panel/finans/faturalar/page.tsx');
    assert.match(faturalar, /createInFlightGuard|runBusyAction|statusBusyId/);
    assert.match(faturalar, /handleStatusChange/);

    const finansTab = read('../app/panel/hasar-dosyalari/[id]/_components/tabs/finans-subtabs.tsx');
    assert.match(finansTab, /actionBusy|createInFlightGuard|runBusyAction/);
    assert.match(finansTab, /Onaya Gönder/);

    const rapor = read('../app/panel/hasar-dosyalari/[id]/onarim-raporu/[reportId]/page.tsx');
    assert.match(rapor, /requestApprovalGuard|createInFlightGuard/);
    assert.match(rapor, /pdfBusy/);
    assert.match(rapor, /setRequestingApproval\(true\)/);

    const acilSteps = read('../components/acil-operasyon-planlayicisi/planner-steps.tsx');
    assert.match(acilSteps, /vendorPayBusy|Kaydediliyor/);
    const acilPage = read('../app/panel/acil-yardim/[id]/page.tsx');
    assert.match(acilPage, /vendorPayBusy|setVendorPayBusy/);
    assert.match(acilPage, /if \(sendingApprovalReport\) return/);

    const ops = read('../components/operasyon/OperationRowActions.tsx');
    assert.match(ops, /createInFlightGuard|pdfGuard|pdfBusy/);
  });
});
