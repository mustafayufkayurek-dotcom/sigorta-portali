/** Müşteri kartı — hangi Operasyon hizmetlerinde kullanılır. */

export const CUSTOMER_SERVICE_SCOPE_HEPSI = 'hepsi' as const;
export const CUSTOMER_SERVICE_SCOPE_YOK = 'kapsam-yok' as const;
export const CUSTOMER_SERVICE_SCOPE_ACIL = 'acil' as const;
export const CUSTOMER_SERVICE_SCOPE_HASAR = 'hasar-onarim' as const;
export const CUSTOMER_SERVICE_SCOPE_DANISMANLIK = 'danismanlik' as const;
export const CUSTOMER_SERVICE_SCOPE_TESPIT = 'hasar-tespit' as const;
export const CUSTOMER_SERVICE_SCOPE_POLICE = 'police-yonetimi' as const;

/** Zorunlu durum — kutu yığını değil; konuyla uyumlu üç yanıt. */
export type CustomerServiceScopeMode = 'belirli' | 'hepsi' | 'yok';

export const CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS: ReadonlyArray<{
  id: CustomerServiceScopeMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'belirli',
    label: 'Belirli Hizmetler',
    hint: 'Yalnız işaretlenen masraf yollarında listelenir',
  },
  {
    id: 'hepsi',
    label: 'Tüm Hizmetler',
    hint: 'Tüm müşteri yollarında listelenir',
  },
  {
    id: 'yok',
    label: 'Kapsam Yok',
    hint: 'Masraf müşteri listelerinde görünmez',
  },
];

/** Tekil hizmet seçenekleri (durum değil). */
export const CUSTOMER_SERVICE_SCOPE_OPTIONS = [
  { id: CUSTOMER_SERVICE_SCOPE_ACIL, label: 'Acil Yardım' },
  { id: CUSTOMER_SERVICE_SCOPE_HASAR, label: 'Hasar Onarım' },
  { id: CUSTOMER_SERVICE_SCOPE_DANISMANLIK, label: 'Danışmanlık' },
  { id: CUSTOMER_SERVICE_SCOPE_TESPIT, label: 'Hasar Tespit' },
  { id: CUSTOMER_SERVICE_SCOPE_POLICE, label: 'Poliçe Yönetimi' },
  { id: CUSTOMER_SERVICE_SCOPE_HEPSI, label: 'Hepsi' },
  { id: CUSTOMER_SERVICE_SCOPE_YOK, label: 'Kapsam Yok' },
] as const;

export type CustomerServiceScopeId = (typeof CUSTOMER_SERVICE_SCOPE_OPTIONS)[number]['id'];

/** Sol menü Operasyon kırılımı ile aynı — ana başlık → alt hizmet. */
export const CUSTOMER_SERVICE_SCOPE_GROUPS: ReadonlyArray<{
  label: string;
  options: ReadonlyArray<{
    id: Exclude<CustomerServiceScopeId, 'hepsi' | 'kapsam-yok'>;
    label: string;
  }>;
}> = [
  {
    label: 'Asistans Hizmetleri',
    options: [
      { id: CUSTOMER_SERVICE_SCOPE_ACIL, label: 'Acil Yardım' },
      { id: CUSTOMER_SERVICE_SCOPE_HASAR, label: 'Hasar Onarım' },
    ],
  },
  {
    label: 'Ek Hizmetler',
    options: [
      { id: CUSTOMER_SERVICE_SCOPE_DANISMANLIK, label: 'Danışmanlık' },
      { id: CUSTOMER_SERVICE_SCOPE_TESPIT, label: 'Hasar Tespit' },
      { id: CUSTOMER_SERVICE_SCOPE_POLICE, label: 'Poliçe Yönetimi' },
    ],
  },
];

const SCOPE_IDS = new Set<string>(CUSTOMER_SERVICE_SCOPE_OPTIONS.map((o) => o.id));

export const CUSTOMER_SERVICE_SCOPE_SINGLE_IDS: ReadonlyArray<
  Exclude<CustomerServiceScopeId, 'hepsi' | 'kapsam-yok'>
> = CUSTOMER_SERVICE_SCOPE_GROUPS.flatMap((g) => g.options.map((o) => o.id));

export function normalizeCustomerServiceScopes(raw: unknown): CustomerServiceScopeId[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomerServiceScopeId[] = [];
  for (const item of raw) {
    const id = String(item ?? '').trim().toLowerCase().replace(/_/g, '-');
    if (!SCOPE_IDS.has(id)) continue;
    if (!out.includes(id as CustomerServiceScopeId)) out.push(id as CustomerServiceScopeId);
  }
  if (out.includes(CUSTOMER_SERVICE_SCOPE_YOK)) return [CUSTOMER_SERVICE_SCOPE_YOK];
  if (out.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) return [CUSTOMER_SERVICE_SCOPE_HEPSI];
  const singles = out.filter(
    (x) => x !== CUSTOMER_SERVICE_SCOPE_HEPSI && x !== CUSTOMER_SERVICE_SCOPE_YOK,
  ) as Array<Exclude<CustomerServiceScopeId, 'hepsi' | 'kapsam-yok'>>;
  if (
    singles.length === CUSTOMER_SERVICE_SCOPE_SINGLE_IDS.length &&
    CUSTOMER_SERVICE_SCOPE_SINGLE_IDS.every((id) => singles.includes(id))
  ) {
    return [CUSTOMER_SERVICE_SCOPE_HEPSI];
  }
  return singles;
}

/** Kayıttan zorunlu durum — boş dizi = henüz yanıt yok. */
export function customerServiceScopeModeFromScopes(
  scopes: unknown,
): CustomerServiceScopeMode | null {
  const list = normalizeCustomerServiceScopes(scopes);
  if (list.length === 0) return null;
  if (list.includes(CUSTOMER_SERVICE_SCOPE_YOK)) return 'yok';
  if (list.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) return 'hepsi';
  return 'belirli';
}

/** Durum seçimini kayda yazar. Belirli’de mevcut tekilleri korur. */
export function applyCustomerServiceScopeMode(
  mode: CustomerServiceScopeMode,
  current: readonly string[] = [],
): CustomerServiceScopeId[] {
  if (mode === 'yok') return [CUSTOMER_SERVICE_SCOPE_YOK];
  if (mode === 'hepsi') return [CUSTOMER_SERVICE_SCOPE_HEPSI];
  const cur = normalizeCustomerServiceScopes(current);
  if (cur.includes(CUSTOMER_SERVICE_SCOPE_YOK) || cur.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) {
    return [];
  }
  return cur.filter(
    (x) => x !== CUSTOMER_SERVICE_SCOPE_HEPSI && x !== CUSTOMER_SERVICE_SCOPE_YOK,
  );
}

/**
 * Kaydet doğrulaması — zorunlu olan durum yanıtıdır.
 * Belirli seçildiyse en az bir hizmet kutusu gerekir.
 * explicitMode: formda Belirli seçilip kutu henüz boşken (kayıt hâlâ []).
 */
export function customerServiceScopeAnswerError(
  scopes: unknown,
  explicitMode?: CustomerServiceScopeMode | null,
): string | null {
  const mode =
    explicitMode !== undefined
      ? explicitMode
      : customerServiceScopeModeFromScopes(scopes);
  if (mode === null) {
    return 'Hizmet kapsamı durumunu seçin: Belirli Hizmetler, Tüm Hizmetler veya Kapsam Yok';
  }
  if (mode === 'belirli') {
    const list = normalizeCustomerServiceScopes(scopes).filter(
      (x) => x !== CUSTOMER_SERVICE_SCOPE_HEPSI && x !== CUSTOMER_SERVICE_SCOPE_YOK,
    );
    if (list.length === 0) {
      return 'Belirli hizmetlerden en az birini işaretleyin';
    }
  }
  return null;
}

/** Ekranda kutu işaretli mi — Hepsi seçiliyse tüm tekil hizmetler işaretli görünür. */
export function customerServiceScopeIsSelected(
  scopes: readonly string[],
  id: string,
): boolean {
  const key = String(id ?? '').trim().toLowerCase().replace(/_/g, '-') as CustomerServiceScopeId;
  if (!SCOPE_IDS.has(key)) return false;
  const cur = normalizeCustomerServiceScopes(scopes);
  if (key === CUSTOMER_SERVICE_SCOPE_YOK) return cur.includes(CUSTOMER_SERVICE_SCOPE_YOK);
  if (key === CUSTOMER_SERVICE_SCOPE_HEPSI) return cur.includes(CUSTOMER_SERVICE_SCOPE_HEPSI);
  if (cur.includes(CUSTOMER_SERVICE_SCOPE_YOK)) return false;
  if (cur.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) return true;
  return cur.includes(key);
}

/**
 * Hepsi seçilince kayıtta yalnız «hepsi» durur; ekranda tüm kutular işaretli görünür.
 * Hepsi varken bir alt hizmete tıklanınca o kalkar, diğerleri tek tek kalır.
 * Kapsam Yok varken hizmete tıklanınca Belirli’ye geçer.
 */
export function toggleCustomerServiceScope(
  current: readonly string[],
  nextId: string,
): CustomerServiceScopeId[] {
  const id = String(nextId ?? '').trim().toLowerCase().replace(/_/g, '-') as CustomerServiceScopeId;
  if (!SCOPE_IDS.has(id)) return normalizeCustomerServiceScopes(current);
  if (id === CUSTOMER_SERVICE_SCOPE_YOK) {
    const cur = normalizeCustomerServiceScopes(current);
    return cur.includes(CUSTOMER_SERVICE_SCOPE_YOK) ? [] : [CUSTOMER_SERVICE_SCOPE_YOK];
  }
  if (id === CUSTOMER_SERVICE_SCOPE_HEPSI) {
    const cur = normalizeCustomerServiceScopes(current);
    return cur.includes(CUSTOMER_SERVICE_SCOPE_HEPSI) ? [] : [CUSTOMER_SERVICE_SCOPE_HEPSI];
  }
  const cur = normalizeCustomerServiceScopes(current);
  if (cur.includes(CUSTOMER_SERVICE_SCOPE_YOK)) {
    return [id as Exclude<CustomerServiceScopeId, 'hepsi' | 'kapsam-yok'>];
  }
  if (cur.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) {
    return normalizeCustomerServiceScopes(
      CUSTOMER_SERVICE_SCOPE_SINGLE_IDS.filter((x) => x !== id),
    );
  }
  const withoutMode = cur.filter(
    (x) => x !== CUSTOMER_SERVICE_SCOPE_HEPSI && x !== CUSTOMER_SERVICE_SCOPE_YOK,
  );
  if (withoutMode.includes(id)) {
    return withoutMode.filter((x) => x !== id);
  }
  return normalizeCustomerServiceScopes([...withoutMode, id]);
}

export function customerServiceScopeLabel(id: string): string {
  const found = CUSTOMER_SERVICE_SCOPE_OPTIONS.find((o) => o.id === id);
  if (found) return found.label;
  const mode = CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS.find((o) => o.id === id);
  return mode?.label ?? id;
}

/** Masraf yolu açan kapsam var mı (Kapsam Yok / boş = yok). */
export function customerHasServiceScope(scopes: unknown): boolean {
  const mode = customerServiceScopeModeFromScopes(scopes);
  return mode === 'belirli' || mode === 'hepsi';
}

/**
 * Masraf müşteri listesi (Masraf Yolu’na göre).
 * — boş (eski / henüz yanıt yok) → listede durur
 * — Kapsam Yok → listede yok
 * — Hepsi → tüm müşteri yolları
 * — Belirli → yalnız işaretlenen yol
 */
export function customerMatchesExpenseServiceScope(
  scopes: unknown,
  lane: 'danismanlik' | 'tespit' | 'police' | 'asistans' | string,
): boolean {
  const list = normalizeCustomerServiceScopes(scopes);
  if (list.includes(CUSTOMER_SERVICE_SCOPE_YOK)) return false;
  if (list.length === 0) return true;
  if (list.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) {
    return (
      lane === 'danismanlik'
      || lane === 'tespit'
      || lane === 'police'
      || lane === 'asistans'
    );
  }
  if (lane === 'danismanlik') return list.includes(CUSTOMER_SERVICE_SCOPE_DANISMANLIK);
  if (lane === 'tespit') return list.includes(CUSTOMER_SERVICE_SCOPE_TESPIT);
  if (lane === 'police') return list.includes(CUSTOMER_SERVICE_SCOPE_POLICE);
  if (lane === 'asistans') return list.includes(CUSTOMER_SERVICE_SCOPE_ACIL);
  return false;
}

/**
 * Hasar Onarım dosya masrafı.
 * Dosya zaten Hasar Onarım türündedir. Müşteri kartı:
 * — boş (eski / henüz yanıt yok) → listede durur (dosya türü yeter)
 * — Kapsam Yok → listede yok
 * — Hepsi veya Hasar Onarım → listede
 * — yalnız diğer hizmetler (Danışmanlık / Tespit…) → listede yok (Doğanlar)
 */
export function customerAllowsHasarOnarimFileExpense(scopes: unknown): boolean {
  const list = normalizeCustomerServiceScopes(scopes);
  if (list.includes(CUSTOMER_SERVICE_SCOPE_YOK)) return false;
  if (list.length === 0) return true;
  if (list.includes(CUSTOMER_SERVICE_SCOPE_HEPSI)) return true;
  return list.includes(CUSTOMER_SERVICE_SCOPE_HASAR);
}

/** Masraf formu / listesi — kısa ad kullanılmaz; ünvan veya ad soyad. */
export function expenseCustomerDisplayName(row: {
  shortName?: string | null;
  companyName?: string | null;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}): string {
  const company = String(row.companyName ?? '').trim();
  if (company) return company;
  const full = String(row.fullName ?? '').trim();
  if (full) return full;
  const person = [row.firstName, row.lastName].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ');
  if (person) return person;
  return 'Müşteri';
}
