/** Eksik e-posta toplu/sıralı gönderimi yarıda kesmez. */

export const MISSING_EMAIL_SKIP_LOG = 'E-posta tanımlı değil - atlandı';

export function isUsableOutboundEmail(email?: string | null): boolean {
  const folded = String(email ?? '').trim().toLowerCase();
  if (!folded.includes('@')) return false;
  if (/\s/.test(folded)) return false;
  const [local, host] = folded.split('@');
  return Boolean(local && host && host.includes('.'));
}

/**
 * Geçersiz/eksik adresleri ayıklar; her atlamada uyarır.
 * Boş liste dönebilir — çağıran akışı durdurmaz (kendi kararı).
 */
export function filterUsableOutboundEmails(
  emails: Array<string | null | undefined>,
  onSkip?: (raw: string | null | undefined) => void,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of emails) {
    if (!isUsableOutboundEmail(raw)) {
      onSkip?.(raw);
      continue;
    }
    const email = String(raw).trim();
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}

/** Gönderim modalı alıcı rolü — renk kodu (Hasar ailesi). */
export type MailRecipientRoleTone = 'insurance' | 'broker' | 'expert' | 'insured' | 'vendor' | 'office' | 'other';

export function mailRecipientRoleTone(role?: string | null): MailRecipientRoleTone {
  const r = String(role ?? '').trim().toLocaleLowerCase('tr-TR');
  if (!r) return 'other';
  if (r.includes('sigortalı') || r.includes('sigortali')) return 'insured';
  if (r.includes('sigorta')) return 'insurance';
  if (r.includes('broker') || r.includes('acente')) return 'broker';
  if (r.includes('eksper')) return 'expert';
  if (r.includes('tedarik')) return 'vendor';
  if (
    r.includes('dosya sorumlusu')
    || r.includes('platform')
    || r.includes('finans')
    || r.includes('yönetici')
    || r.includes('yonetici')
  ) {
    return 'office';
  }
  return 'other';
}

/** Tailwind sınıfları — ReportRecipientPicker rozet. */
export function mailRecipientRoleToneClass(tone: MailRecipientRoleTone): string {
  switch (tone) {
    case 'insurance':
      return 'bg-blue-100 text-blue-800 ring-blue-200';
    case 'broker':
      return 'bg-indigo-100 text-indigo-800 ring-indigo-200';
    case 'expert':
      return 'bg-teal-100 text-teal-800 ring-teal-200';
    case 'insured':
      return 'bg-emerald-100 text-emerald-800 ring-emerald-200';
    case 'vendor':
      return 'bg-orange-100 text-orange-800 ring-orange-200';
    case 'office':
      return 'bg-slate-100 text-slate-700 ring-slate-200';
    default:
      return 'bg-amber-100 text-amber-900 ring-amber-200';
  }
}
