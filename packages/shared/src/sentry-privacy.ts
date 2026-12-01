/**
 * Sentry KVKK / gizlilik — hata raporu dışarı gitmeden maskeleme.
 * DSN yoksa Sentry kapalı kalır (init çağrılmaz veya enabled:false).
 */

export const SENTRY_REDACTED = '[REDACTED]' as const;

const SENSITIVE_KEY_PARTS = [
  'password',
  'passwd',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'jwt',
  'cookie',
  'tckimlik',
  'tcno',
  'nationalid',
  'iban',
  'telefon',
  'phone',
  'mobile',
  'email',
  'eposta',
  'creditcard',
  'cardnumber',
  'cvv',
] as const;

/** 11 haneli TCKN (boşluk/ayraçlı yazımlar dahil) */
const TCKN_RE = /(?<!\d)(?:\d[\s.-]?){10}\d(?!\d)/g;

/** TR IBAN — TR + 24 hane (boşluklu) */
const IBAN_RE = /\bTR[\s-]?(?:\d[\s-]?){24}\b/gi;

/** JWT benzeri üç parçalı jeton */
const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

/** E-posta */
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

/** TR cep / sabit (05xx, +90, 0xxx) */
const PHONE_RE =
  /(?:\+?90[\s-]?)?(?:0?5\d{2}|0?[2-4]\d{2})[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g;

/** password=… / Authorization: Bearer … */
const PASSWORD_ASSIGN_RE =
  /((?:password|passwd|secret|authorization|bearer)\s*[:=]\s*)([^\s"',;]+)/gi;

export function isSentryDsnConfigured(dsn: string | undefined | null): boolean {
  return Boolean(typeof dsn === 'string' && dsn.trim().length > 0);
}

export function redactSensitiveText(input: string): string {
  if (!input) return input;
  let out = input;
  out = out.replace(JWT_RE, SENTRY_REDACTED);
  out = out.replace(IBAN_RE, SENTRY_REDACTED);
  out = out.replace(EMAIL_RE, SENTRY_REDACTED);
  out = out.replace(PHONE_RE, SENTRY_REDACTED);
  out = out.replace(TCKN_RE, SENTRY_REDACTED);
  out = out.replace(PASSWORD_ASSIGN_RE, `$1${SENTRY_REDACTED}`);
  return out;
}

function isSensitiveKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return SENSITIVE_KEY_PARTS.some((part) => k.includes(part));
}

export function scrubSensitiveData(data: unknown): unknown {
  if (data == null) return data;
  if (typeof data === 'string') return redactSensitiveText(data);
  if (typeof data === 'number' || typeof data === 'boolean') return data;
  if (Array.isArray(data)) return data.map((item) => scrubSensitiveData(item));
  if (typeof data !== 'object') return data;

  const scrubbed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      scrubbed[key] = SENTRY_REDACTED;
    } else if (typeof value === 'string') {
      scrubbed[key] = redactSensitiveText(value);
    } else {
      scrubbed[key] = scrubSensitiveData(value);
    }
  }
  return scrubbed;
}

/** Sentry Event benzeri yapı — request/extra/contexts/breadcrumbs/exception */
export function scrubSentryEvent<T extends Record<string, any>>(event: T): T {
  const next = { ...event } as T;

  if (next.message && typeof next.message === 'string') {
    (next as any).message = redactSensitiveText(next.message);
  }

  if (next.request && typeof next.request === 'object') {
    const req = { ...(next.request as Record<string, unknown>) };
    if (req.data != null) req.data = scrubSensitiveData(req.data);
    if (typeof req.query_string === 'string') {
      req.query_string = redactSensitiveText(req.query_string);
    }
    if (req.headers && typeof req.headers === 'object') {
      req.headers = scrubSensitiveData(req.headers);
    }
    if (typeof req.url === 'string') req.url = redactSensitiveText(req.url);
    (next as any).request = req;
  }

  if (next.extra) (next as any).extra = scrubSensitiveData(next.extra);
  if (next.contexts) (next as any).contexts = scrubSensitiveData(next.contexts);
  if (next.user) (next as any).user = scrubSensitiveData(next.user);

  if (Array.isArray(next.breadcrumbs)) {
    (next as any).breadcrumbs = next.breadcrumbs.map((crumb: any) => {
      if (!crumb || typeof crumb !== 'object') return crumb;
      const c = { ...crumb };
      if (typeof c.message === 'string') c.message = redactSensitiveText(c.message);
      if (c.data) c.data = scrubSensitiveData(c.data);
      return c;
    });
  }

  if (next.exception?.values && Array.isArray(next.exception.values)) {
    (next as any).exception = {
      ...next.exception,
      values: next.exception.values.map((v: any) => {
        if (!v || typeof v !== 'object') return v;
        const copy = { ...v };
        if (typeof copy.value === 'string') copy.value = redactSensitiveText(copy.value);
        return copy;
      }),
    };
  }

  return next;
}

export function sentryBeforeSend<T extends Record<string, any>>(event: T): T {
  return scrubSentryEvent(event);
}
