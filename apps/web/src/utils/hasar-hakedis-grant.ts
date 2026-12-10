import { repairItemResolvedSupplierTotal } from '@sigorta/shared';

export type HasarHakedisGrantDetail = {
  id?: string;
  jobDescription: string;
  quantity?: number;
  unit?: string;
  amount: number;
};

export type HasarHakedisGrantLine = {
  key: string;
  workGroupId?: string;
  label: string;
  amount: number;
  details: HasarHakedisGrantDetail[];
  ornek?: boolean;
};

/** Eski örnek satır sızarsa finansa gitmez. Canlı listeye örnek basılmaz. */
export function isOrnekHakedisSatiri(row: { key?: string; vendorId?: string }): boolean {
  return String(row.key ?? '').startsWith('ornek-')
    || String(row.vendorId ?? '').startsWith('ornek-');
}

type ReportItem = {
  id?: string;
  workGroupId?: string;
  workGroup?: { id?: string; name?: string };
  jobDescription?: string;
  description?: string;
  unit?: string;
  pricingType?: string | null;
  lumpSumPrice?: number | null;
  quantity?: number | null;
  supplierUnitPrice?: number | null;
  supplierTotal?: number | null;
};

type BudgetItem = {
  category?: string | null;
  description?: string | null;
  quantity?: number | null;
  unitPrice?: number | null;
  unit?: string | null;
  vendorId?: string | null;
};

export const DOSYA_ODEME_TEDARIKCI_YOK = 'Tedarikçi Yok';
export const DOSYA_ODEME_IS_GRUBU_YOK = 'İş Grubu Yok';

/** Tedarikçi kartı vadesi — 15 / 30 dışı veya boş = yok. String «15» de kabul. */
export function normalizeHasarPaymentDueDays(value: unknown): 15 | 30 | null {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (n === 15 || n === 30) return n;
  return null;
}

function isUydurmaIsGrubu(name: string): boolean {
  const lower = name.toLocaleLowerCase('tr-TR');
  return lower === 'tedarikçi bütçesi'
    || lower === 'iş grubu'
    || lower === 'iş grubu yok'
    || lower === 'tedarikçi yok';
}

function tekGercekEtiket(names: Array<string | null | undefined>): string | null {
  const unique = [...new Set(
    names
      .map((name) => String(name ?? '').trim())
      .filter((name) => name && !isUydurmaIsGrubu(name))
      .map((name) => workGroupJobsLabel(name)),
  )];
  return unique.length === 1 ? unique[0]! : null;
}

/** Dosya hareketinde tedarikçi adı boş bırakılmaz. */
export function dosyaOdemeTedarikciAdi(source: {
  vendorName?: string | null;
  supplierName?: string | null;
  fallbackName?: string | null;
}): string {
  const name = String(source.vendorName ?? '').trim()
    || String(source.supplierName ?? '').trim()
    || String(source.fallbackName ?? '').trim();
  return name || DOSYA_ODEME_TEDARIKCI_YOK;
}

/** Dosya hareketinde iş grubu. Uydurma «Tedarikçi bütçesi» yazılmaz. */
export function dosyaOdemeIsGrubu(source: {
  lineDescription?: string | null;
  workGroupName?: string | null;
  supplierWorkGroups?: Array<{ name?: string | null }>;
  grantLabels?: Array<string | null | undefined>;
  statementLabels?: Array<string | null | undefined>;
}): string {
  const fromLine = tekGercekEtiket([source.lineDescription]);
  if (fromLine) return fromLine;
  const fromWg = tekGercekEtiket([source.workGroupName]);
  if (fromWg) return fromWg;
  const fromSupplier = tekGercekEtiket((source.supplierWorkGroups ?? []).map((item) => item.name));
  if (fromSupplier) return fromSupplier;
  const fromStatement = tekGercekEtiket(source.statementLabels ?? []);
  if (fromStatement) return fromStatement;
  const fromGrant = tekGercekEtiket(source.grantLabels ?? []);
  if (fromGrant) return fromGrant;
  return DOSYA_ODEME_IS_GRUBU_YOK;
}

/** Gider sayfası yalnız açık dosyanın ödemesini basar; tedarikçinin diğer dosyası karışmaz. */
export function isBuDosyaOdeme(
  row: { claimFileId?: string | null; claimFile?: { id?: string | null } | null },
  claimId: string,
): boolean {
  if (!claimId) return false;
  const fileId = row.claimFileId ?? row.claimFile?.id ?? null;
  return fileId === claimId;
}

export function buDosyaOdemeKaynagi<T extends {
  claimFileId?: string | null;
  claimFile?: { id?: string | null } | null;
}>(rows: T[], claimId: string): T[] {
  return rows.filter((row) => isBuDosyaOdeme(row, claimId));
}

/** Rapordaki iş grubu adı — «Mobilya» → «Mobilya İşleri». */
export function workGroupJobsLabel(name?: string | null): string {
  const t = String(name ?? '').trim().replace(/\s*iş grubu$/giu, '').trim();
  if (!t) return 'İş Grubu';
  const lower = t.toLocaleLowerCase('tr-TR');
  if (lower === 'iş grubu yok') return DOSYA_ODEME_IS_GRUBU_YOK;
  if (lower.endsWith('işleri')) return t;
  return `${t} İşleri`;
}

/** Kayıt metninden «İş Grubu Yok» düşer; iş grubu adı kutu doldurmaz. */
export function avansAciklamaMetni(value?: string | null): string {
  const t = String(value ?? '').trim();
  if (!t) return '';
  if (t === DOSYA_ODEME_IS_GRUBU_YOK) return '';
  if (t.toLocaleLowerCase('tr-TR') === 'iş grubu yok') return '';
  return t;
}

/** Tedarikçi maliyeti iş grubu bazında; kalem detayı rapordan. Alış 0 olsa da iş grubu satırı durur. */
export function buildHasarHakedisGrantLines(source: {
  reportItems?: ReportItem[] | null;
  reportSupplierTotal?: number | null;
  budgetItems?: BudgetItem[] | null;
  fileSupplierCost?: number | null;
}): HasarHakedisGrantLine[] {
  const grouped = new Map<string, HasarHakedisGrantLine>();
  for (const item of source.reportItems ?? []) {
    let add = repairItemResolvedSupplierTotal(item);
    if (!(add > 0)) {
      const stored = Number(item.supplierTotal);
      if (Number.isFinite(stored) && stored > 0) add = stored;
    }
    const wgId = item.workGroupId ?? item.workGroup?.id;
    if (!(add > 0) && !wgId) continue;
    const key = wgId ?? '__diger__';
    const label = workGroupJobsLabel(item.workGroup?.name);
    const prev = grouped.get(key) ?? {
      key,
      workGroupId: item.workGroupId ?? item.workGroup?.id,
      label,
      amount: 0,
      details: [],
    };
    if (add > 0) prev.amount += add;
    prev.details.push({
      id: item.id,
      jobDescription: item.jobDescription || item.description || 'İş kalemi',
      quantity: item.quantity ?? undefined,
      unit: item.unit ?? undefined,
      amount: add > 0 ? add : 0,
    });
    grouped.set(key, prev);
  }
  const fromItems = Array.from(grouped.values());
  if (fromItems.length > 0) return fromItems;

  const byCategory = new Map<string, HasarHakedisGrantLine>();
  for (const item of source.budgetItems ?? []) {
    const qty = Number(item.quantity) || 1;
    const price = Number(item.unitPrice) || 0;
    const add = qty * price;
    if (!(add > 0)) continue;
    const label = workGroupJobsLabel(item.category);
    const key = label.toLocaleLowerCase('tr-TR');
    const prev = byCategory.get(key) ?? {
      key,
      label,
      amount: 0,
      details: [],
    };
    prev.amount += add;
    prev.details.push({
      jobDescription: item.description || label,
      quantity: qty,
      unit: item.unit ?? undefined,
      amount: add,
    });
    byCategory.set(key, prev);
  }
  const fromBudget = Array.from(byCategory.values());
  if (fromBudget.length > 0) return fromBudget;

  const fallback = [
    Number(source.reportSupplierTotal) || 0,
    Number(source.fileSupplierCost) || 0,
  ].find((n) => n > 0);
  if (fallback && fallback > 0) {
    return [{
      key: 'tedarikci-butce',
      label: 'Tedarikçi bütçesi',
      amount: fallback,
      details: [],
    }];
  }
  return [];
}

export type HasarHakedisKalemGosterim = {
  id?: string;
  name: string;
  amount: number;
  selected: boolean;
  fulfilled: boolean;
};

export type HasarHakedisSecimSatiri = {
  key: string;
  workGroupId?: string;
  workGroupLabel: string;
  vendorId: string;
  vendorName: string;
  paymentDueDays: number | null;
  amount: number;
  jobs: HasarHakedisKalemGosterim[];
};

function jobsFromLine(
  line?: HasarHakedisGrantLine | null,
  selectedMatcher?: (jobName: string) => boolean,
): HasarHakedisKalemGosterim[] {
  return (line?.details ?? []).map((item) => {
    const name = String(item.jobDescription || '').trim() || 'İş kalemi';
    return {
      id: item.id,
      name,
      amount: Number(item.amount) || 0,
      selected: selectedMatcher ? selectedMatcher(name) : false,
      fulfilled: false,
    };
  });
}

/** Bu dosyada seçilen ve yerine getirilen kalemler öne alınır. */
export function withHakedisKalemDurumu(
  rows: HasarHakedisSecimSatiri[],
  source: {
    selectedJobIds?: string[];
    selectedJobNames?: string[];
    repairFulfilled?: boolean;
  } = {},
): HasarHakedisSecimSatiri[] {
  const ids = new Set((source.selectedJobIds ?? []).map((id) => id.trim()).filter(Boolean));
  const names = new Set(
    (source.selectedJobNames ?? [])
      .map((name) => name.trim().toLocaleLowerCase('tr-TR'))
      .filter(Boolean),
  );
  const hasSelection = ids.size > 0 || names.size > 0;
  const done = Boolean(source.repairFulfilled);
  return rows.map((row) => {
    const marked = row.jobs.map((job) => {
      const selected = hasSelection
        ? ids.has(String(job.id ?? '').trim())
          || names.has(job.name.trim().toLocaleLowerCase('tr-TR'))
        : Boolean(job.selected);
      return { ...job, selected, fulfilled: done && selected };
    });
    // Ön onay / seçim varsa yalnız seçilenler. Yoksa rapordaki kalemler «Raporda» kalır.
    const visible = hasSelection
      ? marked.filter((job) => job.selected || job.fulfilled)
      : marked;
    return { ...row, jobs: visible.length > 0 ? visible : marked };
  });
}

/** Finansa aktarım satır açıklaması — seçilen iş kalemi; yoksa iş grubu. */
export function hakedisSatirAciklamasi(satir: {
  workGroupLabel?: string | null;
  jobs?: Array<{ name?: string | null; selected?: boolean; amount?: number }>;
}): string {
  const selected = (satir.jobs ?? []).filter((job) => job.selected);
  const pool = selected.length > 0 ? selected : (satir.jobs ?? []);
  const named = pool
    .map((job) => String(job.name ?? '').trim())
    .filter(Boolean);
  if (named.length === 1) return named[0]!;
  if (named.length > 1) {
    const byAmount = [...pool].sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
    const top = String(byAmount[0]?.name ?? '').trim();
    if (top) return top;
  }
  return String(satir.workGroupLabel ?? '').trim() || 'İş Grubu';
}

export function groupHakedisSatirlariByVendor(rows: HasarHakedisSecimSatiri[]): Array<{
  vendorId: string;
  vendorName: string;
  rows: HasarHakedisSecimSatiri[];
}> {
  const map = new Map<string, { vendorId: string; vendorName: string; rows: HasarHakedisSecimSatiri[] }>();
  for (const row of rows) {
    const prev = map.get(row.vendorId);
    if (prev) prev.rows.push(row);
    else map.set(row.vendorId, { vendorId: row.vendorId, vendorName: row.vendorName, rows: [row] });
  }
  return Array.from(map.values());
}

export type HasarHakedisSecimTedarikci = {
  id: string;
  name: string;
  paymentDueDays?: number | null;
  workGroups?: Array<{ id: string; name: string }>;
  serviceBranches?: string[] | null;
  assignmentNote?: string | null;
};

/** Katalog yığını (boş tedarikçiye basılan tüm gruplar) iş grubu sayılmaz. */
export function gercekTedarikciIsGruplari(
  supplier: HasarHakedisSecimTedarikci,
  catalogIds: string[] = [],
): Array<{ id: string; name: string }> {
  const groups = supplier.workGroups ?? [];
  if (groups.length === 0) return [];
  const cat = new Set(catalogIds.filter(Boolean));
  if (cat.size > 0 && groups.length >= cat.size && groups.every((g) => cat.has(g.id))) {
    return [];
  }
  return groups;
}

/** Bütçe − ödenen avans − verilen hakediş = kalan hakediş. */
export function hasarHakedisKalan(butce: number, odenenAvans: number, verilenHakedis = 0): number {
  return Math.round(Math.max(0, butce - odenenAvans - verilenHakedis) * 100) / 100;
}

function isGrubuEtiketKey(name?: string | null): string {
  return workGroupJobsLabel(name).toLocaleLowerCase('tr-TR');
}

export type HasarHakedisVerilenKalem = {
  workGroupId?: string | null;
  lineDescription?: string | null;
  workGroup?: { name?: string | null } | null;
  totalAmount?: number | null;
};

export type HasarHakedisVerilenKaynak = {
  vendorId?: string;
  vendor?: { id?: string };
  status?: string;
  totalAmount?: number | null;
  items?: HasarHakedisVerilenKalem[];
};

function satirIsGrubuEslesir(
  item: HasarHakedisVerilenKalem,
  satir: { workGroupId?: string; workGroupLabel?: string },
): boolean {
  if (satir.workGroupId && item.workGroupId && item.workGroupId === satir.workGroupId) return true;
  const want = isGrubuEtiketKey(satir.workGroupLabel);
  if (!want || want === 'iş grubu' || want === isGrubuEtiketKey(DOSYA_ODEME_IS_GRUBU_YOK)) return false;
  const got = isGrubuEtiketKey(item.lineDescription || item.workGroup?.name);
  return Boolean(got && got === want);
}

/** Dosya genelinde aynı iş grubuna verilen hakediş (tedarikçi karışmaz / çift ödeme engeli). */
export function verilenHakedisForIsGrubu(source: {
  workGroupId?: string;
  workGroupLabel?: string;
  statements?: HasarHakedisVerilenKaynak[];
}): number {
  let total = 0;
  for (const row of source.statements ?? []) {
    if (String(row.status ?? '').toLowerCase() === 'cancelled') continue;
    const items = row.items ?? [];
    const matched = items.filter((item) => satirIsGrubuEslesir(item, source));
    if (matched.length === 0) continue;
    const matchedSum = matched.reduce((sum, item) => sum + (Number(item.totalAmount) || 0), 0);
    if (matchedSum > 0) {
      total += matchedSum;
      continue;
    }
    if (items.length === 1 || matched.length === items.length) {
      total += Number(row.totalAmount) || 0;
    }
  }
  return Math.round(total * 100) / 100;
}

/**
 * Verilen hakediş iş grubuna yazılır. Aynı tedarikçinin diğer kalemi
 * bu satırın kalanını sıfırlamaz. Dosyada aynı iş grubuna başka tedarikçiye
 * verilen tutar da kalanı düşürür (çift hakediş ekranı yok).
 */
export function verilenHakedisForSatir(source: {
  vendorId: string;
  workGroupId?: string;
  workGroupLabel?: string;
  statements?: HasarHakedisVerilenKaynak[];
  payments?: Array<{ payerId?: string | null; amount?: number; skip?: boolean }>;
  vendorSatirSayisi?: number;
}): number {
  const fileGroupGranted = verilenHakedisForIsGrubu({
    workGroupId: source.workGroupId,
    workGroupLabel: source.workGroupLabel,
    statements: source.statements,
  });
  if (fileGroupGranted > 0 && (source.workGroupId || source.workGroupLabel)) {
    return fileGroupGranted;
  }
  const vendorId = source.vendorId;
  if (!vendorId) return 0;
  let fromItems = 0;
  let vendorHasStatement = false;
  for (const row of source.statements ?? []) {
    const id = row.vendorId || row.vendor?.id;
    if (id !== vendorId) continue;
    if (String(row.status ?? '').toLowerCase() === 'cancelled') continue;
    vendorHasStatement = true;
    const items = row.items ?? [];
    const matched = items.filter((item) => satirIsGrubuEslesir(item, source));
    if (matched.length === 0) {
      if (items.length === 0 && (source.vendorSatirSayisi ?? 1) <= 1) {
        fromItems += Number(row.totalAmount) || 0;
      }
      continue;
    }
    const matchedSum = matched.reduce((sum, item) => sum + (Number(item.totalAmount) || 0), 0);
    if (matchedSum > 0) {
      fromItems += matchedSum;
      continue;
    }
    const onlyThisLine = items.length === 1 || matched.length === items.length;
    if (onlyThisLine) fromItems += Number(row.totalAmount) || 0;
  }
  if (fromItems > 0) return Math.round(fromItems * 100) / 100;
  if (vendorHasStatement) return 0;
  if ((source.vendorSatirSayisi ?? 1) > 1) return 0;
  let fromPayments = 0;
  for (const row of source.payments ?? []) {
    if (row.payerId !== vendorId) continue;
    if (row.skip) continue;
    fromPayments += Number(row.amount ?? 0);
  }
  return Math.round(fromPayments * 100) / 100;
}

/** Avans tedarikçi üzerinedir; iş grubu satırına bütçe payıyla yazılır. */
export function avansPayiForSatir(lineAmount: number, vendorLineTotal: number, vendorAvans: number): number {
  if (!(vendorAvans > 0) || !(lineAmount > 0) || !(vendorLineTotal > 0)) return 0;
  if (vendorLineTotal <= lineAmount + 0.009) return Math.round(vendorAvans * 100) / 100;
  return Math.round(((vendorAvans * lineAmount) / vendorLineTotal) * 100) / 100;
}

/** Bütçe düzenlenince kalem payları yeni tutara ölçeklenir. */
export function scaleGrantDetailsToAmount(
  details: HasarHakedisGrantDetail[],
  nextAmount: number,
): HasarHakedisGrantDetail[] {
  const next = Math.round(Math.max(0, nextAmount) * 100) / 100;
  if (details.length === 0) return details;
  const prev = details.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  if (!(prev > 0)) {
    const head = details[0];
    if (!head) return details;
    return [{ ...head, amount: next }, ...details.slice(1).map((item) => ({ ...item, amount: 0 }))];
  }
  const scaled = details.map((item) => ({
    ...item,
    amount: Math.round(((Number(item.amount) || 0) / prev) * next * 100) / 100,
  }));
  const drift = Math.round((next - scaled.reduce((sum, item) => sum + item.amount, 0)) * 100) / 100;
  if (scaled[0]) {
    scaled[0] = { ...scaled[0], amount: Math.round((scaled[0].amount + drift) * 100) / 100 };
  }
  return scaled;
}

export function isHasarHakedisSatiriPasif(source: {
  vendorId: string;
  workGroupId?: string;
  workGroupLabel?: string;
  kalanHakedis?: number;
  statements?: Array<{
    vendorId?: string;
    vendor?: { id?: string };
    status?: string;
    totalAmount?: number | null;
    items?: Array<{
      workGroupId?: string | null;
      lineDescription?: string | null;
      workGroup?: { name?: string | null } | null;
      totalAmount?: number | null;
    }>;
  }>;
  hakedisGonderildiVendorIds?: string[];
}): boolean {
  if (source.kalanHakedis != null) return source.kalanHakedis <= 0;
  // Dosyada bu iş grubuna herhangi bir tedarikçiye hakediş verildiyse satır kapanır.
  if (
    (source.workGroupId || source.workGroupLabel)
    && verilenHakedisForIsGrubu({
      workGroupId: source.workGroupId,
      workGroupLabel: source.workGroupLabel,
      statements: source.statements,
    }) > 0
  ) {
    return true;
  }
  const vendorId = source.vendorId;
  if (!vendorId) return false;
  if ((source.hakedisGonderildiVendorIds ?? []).includes(vendorId)) return true;
  for (const row of source.statements ?? []) {
    const id = row.vendorId || row.vendor?.id;
    if (id !== vendorId) continue;
    if (String(row.status ?? '').toLowerCase() === 'cancelled') continue;
    const itemGroups = (row.items ?? []).map((item) => item.workGroupId).filter(Boolean) as string[];
    if (source.workGroupId && itemGroups.length > 0) {
      if (itemGroups.includes(source.workGroupId)) return true;
      continue;
    }
    return true;
  }
  return false;
}

const SCOPE_STOP_WORDS = new Set([
  've', 'ile', 'veya', 'is', 'iş', 'isleri', 'işleri', 'grubu', 'genel',
  'hasar', 'tespit', 'tespiti', 'yapilacak', 'yapılacak', 'yapilmasi', 'yapılması',
  'maliyet', 'maliyeti', 'yenileme', 'onarim', 'onarım', 'bakim', 'bakım',
  'kaplama', 'hizmet', 'hizmeti', 'hizmetleri', 'diger', 'diğer', 'sonrasi', 'sonrası',
]);

const SCOPE_SYNONYM_GROUPS: string[][] = [
  ['zemin', 'parke', 'laminat', 'laminant', 'lamine', 'sap', 'şap'],
  ['boya', 'boyaci', 'boyacı', 'siva', 'sıva', 'alci', 'alçı'],
  ['temizlik', 'yikama', 'yıkama', 'kurutma'],
  ['tesisat', 'sihhi', 'sıhhi', 'boru'],
  ['elektrik', 'kablo', 'pano'],
  ['mobilya', 'marangoz', 'ahsap', 'ahşap', 'dolap'],
  ['seramik', 'fayans', 'mermer', 'granit'],
  ['cam', 'pvc', 'aluminyum', 'alüminyum', 'dograma', 'doğrama'],
];

function scopeTokens(raw: string): string[] {
  return String(raw ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-zçğıöşü0-9]+/giu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SCOPE_STOP_WORDS.has(t));
}

function expandScopeTokens(tokens: string[]): Set<string> {
  const out = new Set(tokens);
  for (const token of tokens) {
    for (const group of SCOPE_SYNONYM_GROUPS) {
      if (group.includes(token)) {
        for (const syn of group) out.add(syn);
      }
    }
  }
  return out;
}

function matchLinesByScopeText(
  lines: HasarHakedisGrantLine[],
  branches: string[],
  assignmentNote?: string | null,
): HasarHakedisGrantLine[] {
  const groupLines = lines.filter((line) => line.workGroupId);
  if (groupLines.length === 0) return [];
  const branchTokens = expandScopeTokens(branches.flatMap(scopeTokens));
  const noteTokens = scopeTokens(assignmentNote ?? '');
  const allTokens = expandScopeTokens([...branchTokens, ...noteTokens]);
  if (allTokens.size === 0) return [];

  const byBranch = branchTokens.size > 0
    ? groupLines.filter((line) => {
        const lineTokens = scopeTokens(line.label);
        return lineTokens.some((t) => branchTokens.has(t));
      })
    : [];
  if (byBranch.length > 0) return byBranch;

  const byNoteAndDetail = groupLines.filter((line) => {
    const labelTokens = scopeTokens(line.label);
    const detailTokens = line.details.flatMap((d) => scopeTokens(d.jobDescription));
    return labelTokens.some((t) => allTokens.has(t))
      || detailTokens.some((t) => noteTokens.includes(t));
  });
  return byNoteAndDetail;
}

function jobMatcherFromNote(assignmentNote?: string | null): ((jobName: string) => boolean) | undefined {
  const noteTokens = scopeTokens(assignmentNote ?? '');
  if (noteTokens.length === 0) return undefined;
  return (jobName: string) => {
    const jobTokens = scopeTokens(jobName);
    return noteTokens.some((t) => jobTokens.includes(t));
  };
}

function lineForWorkGroup(lines: HasarHakedisGrantLine[], workGroupId: string, workGroupName: string): HasarHakedisGrantLine | null {
  const byIdPaid = lines.find((line) => line.workGroupId === workGroupId && line.amount > 0);
  if (byIdPaid) return byIdPaid;
  const want = workGroupJobsLabel(workGroupName).toLocaleLowerCase('tr-TR');
  const byLabelPaid = lines.find((line) => line.label.toLocaleLowerCase('tr-TR') === want && line.amount > 0);
  if (byLabelPaid) return byLabelPaid;
  const byId = lines.find((line) => line.workGroupId === workGroupId);
  if (byId) return byId;
  return lines.find((line) => line.label.toLocaleLowerCase('tr-TR') === want) ?? null;
}

/**
 * Dosya tedarikçisi × faaliyet alanı iş grubu.
 * Rapor grubu kart kapsamına uymazsa o tedarikçiye basılmaz (v743 sızıntısı yok).
 * vendorWorkGroups boşsa serviceBranches + atama notu faaliyet alanı olarak okunur.
 * Tek tedarikçi + boş faaliyet: rapor satırları yedek kalır.
 */
export function buildHasarHakedisSecimSatirlari(source: {
  lines: HasarHakedisGrantLine[];
  suppliers: HasarHakedisSecimTedarikci[];
  catalogWorkGroupIds?: string[];
}): HasarHakedisSecimSatiri[] {
  const suppliers = source.suppliers.filter((row) => row.id);
  if (suppliers.length === 0) return [];
  const catalogIds = source.catalogWorkGroupIds ?? [];
  const fallback = source.lines.find((line) => !line.workGroupId && line.amount > 0) ?? null;
  const soleVendor = suppliers.length === 1;
  const rows: HasarHakedisSecimSatiri[] = [];
  for (const supplier of suppliers) {
    const due = normalizeHasarPaymentDueDays(supplier.paymentDueDays);
    const real = gercekTedarikciIsGruplari(supplier, catalogIds);
    const noteMatcher = jobMatcherFromNote(supplier.assignmentNote);
    if (real.length === 0) {
      const branches = (supplier.serviceBranches ?? []).map((b) => String(b ?? '').trim()).filter(Boolean);
      const scopeMatched = matchLinesByScopeText(source.lines, branches, supplier.assignmentNote);
      if (scopeMatched.length > 0) {
        for (const line of scopeMatched) {
          rows.push({
            key: `${supplier.id}:${line.key}`,
            workGroupId: line.workGroupId,
            workGroupLabel: line.label,
            vendorId: supplier.id,
            vendorName: supplier.name,
            paymentDueDays: due,
            amount: line.amount,
            jobs: jobsFromLine(line, noteMatcher),
          });
        }
        continue;
      }
      if (branches.length > 0) {
        for (const branch of branches) {
          rows.push({
            key: `${supplier.id}:branch:${branch.toLocaleLowerCase('tr-TR')}`,
            workGroupLabel: workGroupJobsLabel(branch),
            vendorId: supplier.id,
            vendorName: supplier.name,
            paymentDueDays: due,
            amount: 0,
            jobs: [],
          });
        }
        continue;
      }
      // Çoklu tedarikçide faaliyet yoksa rapor yığını herkese basılmaz.
      if (!soleVendor) {
        rows.push({
          key: `${supplier.id}:is-grubu-yok`,
          workGroupLabel: DOSYA_ODEME_IS_GRUBU_YOK,
          vendorId: supplier.id,
          vendorName: supplier.name,
          paymentDueDays: due,
          amount: 0,
          jobs: [],
        });
        continue;
      }
      const groupLines = source.lines.filter((line) => line.workGroupId);
      if (groupLines.length > 0) {
        for (const line of groupLines) {
          rows.push({
            key: `${supplier.id}:${line.key}`,
            workGroupId: line.workGroupId,
            workGroupLabel: line.label,
            vendorId: supplier.id,
            vendorName: supplier.name,
            paymentDueDays: due,
            amount: line.amount,
            jobs: jobsFromLine(line, noteMatcher),
          });
        }
        continue;
      }
      const amount = fallback?.amount
        ?? source.lines.filter((line) => line.amount > 0).reduce((s, line) => s + line.amount, 0);
      rows.push({
        key: `${supplier.id}:is-grubu-yok`,
        workGroupLabel: DOSYA_ODEME_IS_GRUBU_YOK,
        vendorId: supplier.id,
        vendorName: supplier.name,
        paymentDueDays: due,
        amount: amount > 0 ? amount : 0,
        jobs: jobsFromLine(fallback, noteMatcher),
      });
      continue;
    }
    for (const group of real) {
      const matched = lineForWorkGroup(source.lines, group.id, group.name)
        ?? source.lines.find((line) => line.workGroupId === group.id)
        ?? null;
      const amount = matched != null
        ? Number(matched.amount) || 0
        : (real.length === 1 ? (fallback?.amount ?? 0) : 0);
      rows.push({
        key: `${supplier.id}:${group.id}`,
        workGroupId: group.id,
        workGroupLabel: workGroupJobsLabel(group.name),
        vendorId: supplier.id,
        vendorName: supplier.name,
        paymentDueDays: due,
        amount,
        jobs: jobsFromLine(matched ?? (real.length === 1 && amount > 0 ? fallback : null), noteMatcher),
      });
    }
  }
  return rows;
}
