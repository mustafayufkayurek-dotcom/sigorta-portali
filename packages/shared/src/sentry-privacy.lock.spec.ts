/**
 * Sentry gizlilik kilidi — TCKN/IBAN/şifre/JWT/e-posta/telefon → [REDACTED]; DSN yoksa kapalı.
 * Çalıştır: node --experimental-strip-types --test packages/shared/src/sentry-privacy.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SENTRY_REDACTED,
  isSentryDsnConfigured,
  redactSensitiveText,
  scrubSensitiveData,
  sentryBeforeSend,
} from './sentry-privacy.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('sentry-privacy LOCK — KVKK maskeleme', () => {
  it('TCKN, IBAN, JWT, e-posta, telefon ve şifre [REDACTED] olur', () => {
    const sample =
      'tckn=12345678901 iban=TR33 0006 1005 1978 6457 8413 26 ' +
      'mail=ali@ornek.com tel=0532 133 4144 ' +
      'jwt=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.abc ' +
      'password=GizliSifre123';
    const out = redactSensitiveText(sample);
    assert.match(out, new RegExp(SENTRY_REDACTED));
    assert.doesNotMatch(out, /12345678901/);
    assert.doesNotMatch(out, /TR33/);
    assert.doesNotMatch(out, /ali@ornek\.com/);
    assert.doesNotMatch(out, /0532/);
    assert.doesNotMatch(out, /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/);
    assert.doesNotMatch(out, /GizliSifre123/);
  });

  it('nesne anahtarları (password, token, phone, email, iban) maskelenir', () => {
    const scrubbed = scrubSensitiveData({
      password: 'x',
      accessToken: 'y',
      phone: '05321234567',
      email: 'a@b.com',
      iban: 'TR330006100519786457841326',
      note: 'dosya AY-1',
    }) as Record<string, string>;
    assert.equal(scrubbed.password, SENTRY_REDACTED);
    assert.equal(scrubbed.accessToken, SENTRY_REDACTED);
    assert.equal(scrubbed.phone, SENTRY_REDACTED);
    assert.equal(scrubbed.email, SENTRY_REDACTED);
    assert.equal(scrubbed.iban, SENTRY_REDACTED);
    assert.equal(scrubbed.note, 'dosya AY-1');
  });

  it('beforeSend exception / request gövdesini maskeler', () => {
    const event = sentryBeforeSend({
      message: 'fail 12345678901',
      request: { data: { password: 'abc', note: 'ok' } },
      exception: { values: [{ value: 'iban TR330006100519786457841326' }] },
    });
    assert.equal((event.request as any).data.password, SENTRY_REDACTED);
    assert.equal((event.request as any).data.note, 'ok');
    assert.doesNotMatch(event.message as string, /12345678901/);
    assert.doesNotMatch((event.exception as any).values[0].value, /TR33/);
  });

  it('DSN boş/tanımsız → Sentry kapalı sayılır', () => {
    assert.equal(isSentryDsnConfigured(undefined), false);
    assert.equal(isSentryDsnConfigured(null), false);
    assert.equal(isSentryDsnConfigured(''), false);
    assert.equal(isSentryDsnConfigured('   '), false);
    assert.equal(isSentryDsnConfigured('https://abc@o.ingest.sentry.io/1'), true);
  });

  it('web ve backend Sentry init DSN kapısı + beforeSend / scrub kullanır', () => {
    const client = read('apps/web/sentry.client.config.ts');
    const server = read('apps/web/sentry.server.config.ts');
    const edge = read('apps/web/sentry.edge.config.ts');
    const rootClient = read('sentry.client.config.ts');
    const rootServer = read('sentry.server.config.ts');
    const rootEdge = read('sentry.edge.config.ts');
    const main = read('apps/backend/src/main.ts');
    for (const src of [client, server, edge, rootClient, rootServer, rootEdge, main]) {
      assert.match(src, /isSentryDsnConfigured/);
      assert.match(src, /sentryBeforeSend/);
      assert.match(src, /from '@sigorta\/shared'|from \"@sigorta\/shared\"/);
      assert.match(src, /beforeSend/);
    }
    assert.match(read('packages/shared/src/sentry-privacy.ts'), /SENTRY_REDACTED = '\[REDACTED\]'/);
    assert.match(client, /\benabled,/);
    assert.match(server, /\benabled,/);
    assert.match(edge, /\benabled,/);
    assert.match(main, /if\s*\(\s*isSentryDsnConfigured/);
    assert.match(main, /DSN yoksa init yok/);
  });
});
