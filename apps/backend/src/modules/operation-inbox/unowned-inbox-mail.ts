import { parseRemedSubjectLine, toInboundTitleCaseTR } from '@sigorta/shared';

export interface UnownedInboxMailFacts {
  fileNo?: string | null;
  customerName?: string | null;
  insuredName?: string | null;
  fileSubject?: string | null;
  rawSubject?: string | null;
  city?: string | null;
  district?: string | null;
}

function shown(value?: string | null): string {
  const text = value?.trim() ?? '';
  return text || '—';
}

function personName(value?: string | null): string {
  const text = value?.trim() ?? '';
  if (!text) return '—';
  return toInboundTitleCaseTR(text);
}

const FILE_SUBJECT_PLACEHOLDERS = new Set(
  ['—', '-', 'ihbar', 'belirtilmemiş', 'belirtilmemis', 'yok', 'n/a', 'na'].map((s) =>
    s.toLocaleLowerCase('tr'),
  ),
);

/** Ham konu satırını dosya konusuna indirger. Konut Anahtar durur; Ynt: zinciri basılmaz. */
export function smartInboxFileSubject(rawSubject?: string | null, known?: string | null): string {
  const cleaned = known?.trim() ?? '';
  const looksPlaceholder = FILE_SUBJECT_PLACEHOLDERS.has(cleaned.toLocaleLowerCase('tr'));
  const looksRaw =
    !cleaned
    || looksPlaceholder
    || cleaned.includes('/')
    || /^(?:(?:ynt|re|fwd|ilt|yanıt):\s*)+/i.test(cleaned);
  if (!looksRaw) return cleaned;
  const parsed = rawSubject?.trim() ? parseRemedSubjectLine(rawSubject) : undefined;
  return parsed?.fileSubject?.trim() || (looksPlaceholder ? '' : cleaned) || '—';
}

/**
 * Bu yazıda il/ilçe eksikse aynı zincirdeki ilk ihbardan tamamlar.
 * İl var ilçe yokken (Ynt: cevapları) zincirden ilçe alınır.
 */
export function threadFilePlace(
  current: { city?: string | null; district?: string | null },
  earlier: Array<{ city?: string | null; district?: string | null }>,
): { city: string | null; district: string | null } {
  let city = current.city?.trim() || '';
  let district = current.district?.trim() || '';

  if (city && district) {
    return { city, district };
  }

  const ownCityNorm = city.toLocaleLowerCase('tr');
  for (const row of earlier) {
    const rowCity = row.city?.trim() || '';
    const rowDistrict = row.district?.trim() || '';
    if (!rowCity && !rowDistrict) continue;

    if (!city && rowCity) city = rowCity;
    if (!district && rowDistrict) {
      // Bu yazıda il varsa yalnız aynı ilden ilçe; yoksa zincirdeki ilk dolu çift
      if (!ownCityNorm || !rowCity || rowCity.toLocaleLowerCase('tr') === ownCityNorm) {
        district = rowDistrict;
      }
    }
    if (city && district) break;
  }

  return { city: city || null, district: district || null };
}

export function formatInboxFilePlace(city?: string | null, district?: string | null): string {
  const placeCity = city?.trim() ? toInboundTitleCaseTR(city.trim()) : '';
  const placeDistrict = district?.trim() ? toInboundTitleCaseTR(district.trim()) : '';
  if (placeDistrict && placeCity) return `${placeDistrict} · ${placeCity}`;
  return placeDistrict || placeCity || '—';
}

export function unownedInboxSummaryRows(facts: UnownedInboxMailFacts): Array<{ label: string; value: string }> {
  return [
    { label: 'Dosya Numarası', value: shown(facts.fileNo) },
    { label: 'Müşteri Adı', value: personName(facts.customerName) },
    { label: 'Sigortalı Adı Soyadı', value: personName(facts.insuredName) },
    { label: 'Dosya Konusu', value: smartInboxFileSubject(facts.rawSubject, facts.fileSubject) },
    { label: 'Dosya İl İlçe', value: formatInboxFilePlace(facts.city, facts.district) },
  ];
}

function hasInboxFact(value?: string | null): boolean {
  const text = value?.trim() ?? '';
  return Boolean(text) && text !== '—' && text !== '-';
}

/**
 * Boş «Sahiplenilmemiş Yeni İhbar» maili gitmez.
 * Kapı: dosya numarası, sigortalı, konu veya il. Müşteri adı, gönderen imzası ve kutu adı kapıyı açmaz.
 */
export function unownedInboxHasSummaryFacts(facts: UnownedInboxMailFacts): boolean {
  if (hasInboxFact(facts.fileNo)) return true;
  if (hasInboxFact(facts.insuredName)) return true;
  const subject = smartInboxFileSubject(facts.rawSubject, facts.fileSubject);
  if (hasInboxFact(subject)) return true;
  if (hasInboxFact(facts.city) || hasInboxFact(facts.district)) return true;
  return false;
}

/**
 * Dosya no markasından müşteri firması.
 * RCS-* Remed ihbarıdır; CRM eşleşmesi düşse de Müşteri Adı boş kalmaz.
 */
export function unownedInboxCustomerFromFileNo(fileNo?: string | null): string | null {
  const n = String(fileNo ?? '').trim().toUpperCase();
  if (/^RCS-/.test(n)) return 'Remed Assistance';
  return null;
}

/** Gönderen görünen adından operasyon eki temizlenir (Safran BH-Hasar Operasyon → Safran BH). */
export function unownedInboxCustomerFromDisplayName(fromName?: string | null): string | null {
  let text = String(fromName ?? '').trim();
  if (!text) return null;
  text = text
    .replace(/\s*[-–—]\s*Hasar\s+Operasyon.*$/i, '')
    .replace(/\s+Hasar\s+Operasyon.*$/i, '')
    .replace(/\s*[-–—]\s*Acil\s+Operasyon.*$/i, '')
    .trim();
  if (!text || text.length < 2) return null;
  if (/@/.test(text)) return null;
  if (/[*|]/.test(text)) return null;
  return text;
}

/**
 * Sahiplenilmemiş özet Müşteri Adı sırası:
 * asistan CRM → müşteri CRM → RCS markası → sigorta şirketi → gönderen ünvanı.
 * Sigortalı kişi adı buraya yazılmaz.
 */
export function unownedInboxCustomerName(input: {
  assistantName?: string | null;
  customerName?: string | null;
  fileNo?: string | null;
  insurerName?: string | null;
  fromDisplayName?: string | null;
}): string | null {
  const assistant = input.assistantName?.trim();
  if (assistant) return assistant;
  const customer = input.customerName?.trim();
  if (customer) return customer;
  const fromFile = unownedInboxCustomerFromFileNo(input.fileNo);
  if (fromFile) return fromFile;
  const insurer = input.insurerName?.trim();
  if (insurer) return insurer;
  return unownedInboxCustomerFromDisplayName(input.fromDisplayName);
}
