/**
 * IDOR / path / oturum / davet güvenlik kalkanı.
 * Çalıştır: node --experimental-strip-types --test apps/backend/src/common/security/security-isolation.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isSafeStorageKey, resolveSafeLocalPath } from '../../modules/storage/storage-path.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../../../..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('security-isolation LOCK — path traversal', () => {
  it('resolveSafeLocalPath kök dışına çıkmayı 400 ile keser', () => {
    const rootDir = '/opt/app/uploads';
    assert.equal(isSafeStorageKey('../etc/passwd'), false);
    assert.equal(isSafeStorageKey('/etc/passwd'), false);
    assert.equal(isSafeStorageKey('claim/file/a.pdf'), true);
    assert.throws(() => resolveSafeLocalPath(rootDir, '../secret'), /Geçersiz dosya anahtarı/);
    const ok = resolveSafeLocalPath(rootDir, 'claim/file/a.pdf');
    assert.ok(ok.startsWith(rootDir));
  });

  it('storage download/upload resolveSafeLocalPath kullanır', () => {
    const src = read('apps/backend/src/modules/storage/storage.service.ts');
    assert.match(src, /resolveSafeLocalPath/);
    const uploads = read('apps/backend/src/modules/uploads/uploads.service.ts');
    assert.match(uploads, /isSafeStorageKey/);
  });
});

describe('security-isolation LOCK — scope / IDOR kapıları', () => {
  it('ödeme ve masraf claim-file-scope kullanır', () => {
    const pay = read('apps/backend/src/modules/payments/payments.service.ts');
    assert.match(pay, /assertClaimFileAccess|canViewPaymentRecord/);
    const exp = read('apps/backend/src/modules/expenses/expenses.service.ts');
    assert.match(exp, /assertClaimFileAccess/);
  });

  it('not uçları dosya kapsamına bağlıdır', () => {
    const notes = read('apps/backend/src/modules/notes/notes.service.ts');
    assert.match(notes, /assertClaimFileAccess/);
    assert.match(notes, /assertNoteClaimAccess/);
    const ctl = read('apps/backend/src/modules/notes/notes.controller.ts');
    assert.match(ctl, /@CurrentUser\(\) user/);
  });

  it('evrak indirme sahiplik kapısı durur', () => {
    const access = read('apps/backend/src/common/helpers/document-download-access.ts');
    assert.match(access, /assertScopedFileEntityAccess/);
    assert.match(access, /silentDocumentDownloadDeny/);
  });
});

describe('security-isolation LOCK — auth throttle / tokenVersion / davet', () => {
  it('login ve forgot-password dakikada 5 deneme', () => {
    const ctl = read('apps/backend/src/modules/auth/auth.controller.ts');
    const login = ctl.slice(ctl.indexOf("@Post('login')") - 120, ctl.indexOf("@Post('login')") + 40);
    assert.match(login, /limit:\s*5/);
    assert.match(login, /ttl:\s*60000/);
    const forgot = ctl.slice(ctl.indexOf("@Post('forgot-password')") - 120, ctl.indexOf("@Post('forgot-password')") + 40);
    assert.match(forgot, /limit:\s*5/);
    assert.match(forgot, /ttl:\s*60000/);
    assert.match(ctl, /logout-all/);
  });

  it('JWT tv claim ve bump / logoutAll durur', () => {
    const auth = read('apps/backend/src/modules/auth/auth.service.ts');
    assert.match(auth, /tv:\s*row\?\.tokenVersion/);
    assert.match(auth, /async bumpTokenVersion/);
    assert.match(auth, /async logoutAll/);
    assert.match(auth, /tokenVersion:\s*\{\s*increment:\s*1\s*\}/);
    const guard = read('apps/backend/src/common/guards/jwt-auth.guard.ts');
    assert.match(guard, /payload\?\.tv/);
    assert.match(guard, /user\.tokenVersion/);
    const schema = read('apps/backend/prisma/schema.prisma');
    assert.match(schema, /tokenVersion\s+Int/);
    const mig = read('apps/backend/prisma/migrations/20261201120000_user_token_version/migration.sql');
    assert.match(mig, /token_version/);
  });

  it('davet/hoş geldin açık geçici şifre mailde yok; setPasswordUrl var', () => {
    const users = read('apps/backend/src/modules/users/users.service.ts');
    assert.match(users, /issueInviteSetPasswordLink/);
    assert.match(users, /setPasswordUrl:\s*setPassword\.url/);
    assert.doesNotMatch(
      users.slice(users.indexOf('private async sendWelcomeInviteEmail')),
      /temporaryPassword:\s*params\.temporaryPassword/,
    );
    const welcome = read('apps/backend/src/modules/notifications/email/welcome-email.template.ts');
    assert.match(welcome, /setPasswordUrl/);
    assert.match(welcome, /Şifreni Belirle/);
  });
});

describe('security-isolation LOCK — mail sessiz başarı yasak', () => {
  it('şifre sıfırlama ve test maili fail’de exception atar', () => {
    const auth = read('apps/backend/src/modules/auth/auth.service.ts');
    const forgot = auth.slice(auth.indexOf('async forgotPassword'));
    assert.match(forgot, /if \(!result\.sent\)/);
    assert.match(forgot, /BadRequestException/);
    const settings = read('apps/backend/src/modules/system-settings/system-settings.service.ts');
    assert.match(settings, /via !== 'graph'/);
    assert.match(settings, /BadRequestException/);
  });

  it('hoş geldin fail loglanır; sahte gönderildi yok', () => {
    const users = read('apps/backend/src/modules/users/users.service.ts');
    const block = users.slice(users.indexOf('private async sendWelcomeInviteEmail'));
    assert.match(block, /this\.logger\.error/);
    assert.match(block, /sent:\s*false/);
    assert.doesNotMatch(block, /message:\s*'Hoş geldin e-postası gönderildi\.'/);
  });
});
