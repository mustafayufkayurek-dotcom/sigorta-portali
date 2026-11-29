/** Tespit/onarım randevu yazısı müşteri yetkilisine değil, dosyadaki irtibata gider. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OFFICE_CUSTOMER_SUB_TYPES = new Set([
  'eksper_firmasi',
  'eksper',
  'asistan_firmasi',
  'asistans_firmasi',
  'asistan',
  'asistans',
  'sigorta_sirketi',
  'broker_firmasi',
  'acente',
  'acente_firmasi',
]);

export type HasarRandevuAliciInput = {
  siteContactName?: string | null;
  siteContactPhone?: string | null;
  siteContactEmail?: string | null;
  insuredName?: string | null;
  insuredPhone?: string | null;
  customerPhone?: string | null;
  /** Eksper / ofis kartı telefonunun yedek sayılmaması için. */
  customer?: {
    subType?: string | null;
    type?: string | null;
    entityType?: string | null;
    companyName?: string | null;
    fullName?: string | null;
  } | null;
};

function randevuInsuredPhone(input: HasarRandevuAliciInput | null | undefined): string {
  const insured = trimText(input?.insuredPhone);
  if (insured) return insured;
  const customer = input?.customer;
  if (!customer) return '';
  const sub = String(customer.subType ?? '').trim().toLocaleLowerCase('tr-TR');
  if (OFFICE_CUSTOMER_SUB_TYPES.has(sub)) return '';
  if (!sub) {
    const kind = String(customer.type ?? customer.entityType ?? '').trim().toLowerCase();
    if (kind === 'corporate' || kind === 'kurumsal') return '';
  }
  return trimText(input?.customerPhone);
}

export type HasarRandevuAlici = {
  name: string;
  phone: string;
  viaIrtibat: boolean;
};

function trimText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function hasarRandevuAlici(input: HasarRandevuAliciInput | null | undefined): HasarRandevuAlici {
  const irtibatAd = trimText(input?.siteContactName);
  const irtibatTel = trimText(input?.siteContactPhone);
  const insuredName = trimText(input?.insuredName);
  const insuredPhone = randevuInsuredPhone(input);
  if (irtibatTel) {
    return { name: irtibatAd || insuredName, phone: irtibatTel, viaIrtibat: true };
  }
  return { name: insuredName, phone: insuredPhone, viaIrtibat: false };
}

export type HasarRandevuMailAlici = {
  email: string;
  name: string;
};

/** Tespit planı maili yalnız irtibat e-postasına gider; yoksa gitmez. */
export function hasarRandevuMailAlici(
  input: HasarRandevuAliciInput | null | undefined,
): HasarRandevuMailAlici | null {
  const email = trimText(input?.siteContactEmail).toLowerCase();
  if (!email || !EMAIL_RE.test(email)) return null;
  const name = trimText(input?.siteContactName);
  return { email, name };
}
