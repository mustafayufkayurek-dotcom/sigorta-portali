/**
 * Operasyon sayfası — display mapping (backend ClaimStatus enum kırılmaz).
 * Gerçek kodlar aynı kalır; UI aşama / sonraki aksiyon / 72s bayrağı buradan türetilir.
 */

function isInspectionServiceKind(kind?: string | null): boolean {
  return String(kind ?? '').trim().toLowerCase() === 'inspection';
}

export const APPROVAL_WAITING_REPORT_STATUSES = [
  'pending_approval',
  'submitted',
  'sent_for_external_approval',
] as const;

export const APPROVAL_72H_MS = 72 * 60 * 60 * 1000;

/** Operasyon aşama sırası (ürün dili) */
export const OPERATION_STAGE_ORDER = [
  'ihbar_alindi',
  'on_inceleme',
  'eksper_atandi',
  'saha_planlandi',
  'saha_tamamlandi',
  'rapor_yaziliyor',
  'onay_bekliyor',
  'rapor_reddedildi',
  'revizyon_talep_edildi',
  'onaylandi',
  'tespit_onaylandi',
  'onarim',
  'fatura',
  'odeme',
  'ek_onarim',
  'dosya_kapandi',
  'iptal',
] as const;

export type OperationStageId = (typeof OPERATION_STAGE_ORDER)[number];

export type OperationStageMeta = {
  id: OperationStageId;
  label: string;
  tone: 'gray' | 'blue' | 'amber' | 'orange' | 'green' | 'purple' | 'red';
  nextAction: string;
};

/**
 * Ürün durum sözlüğü (tek kaynak):
 * Yeni→Yeni İhbar · Atandı→Tespit Aşamasında · Sahada→Onarım Aşamasında ·
 * Acil: Atandı Yeni İhbar’da kalır; Sahada→Hizmet Verildi.
 * Rapor Yazım Aşamasında · Onay Bekliyor · 72 Saat+→Onay Talep Et ·
 * Finansa Aktarıldı · Çözüldü→Dosya Kapatıldı
 */
export const OPERATION_STAGES: Record<OperationStageId, OperationStageMeta> = {
  ihbar_alindi: {
    id: 'ihbar_alindi',
    label: 'Yeni İhbar',
    tone: 'gray',
    nextAction: 'Ön inceleme ve sorumluluk ataması',
  },
  on_inceleme: {
    id: 'on_inceleme',
    label: 'Tespit Aşamasında',
    tone: 'blue',
    nextAction: 'Dosya sorumlusu incelemesi',
  },
  eksper_atandi: {
    id: 'eksper_atandi',
    label: 'Tespit Aşamasında',
    tone: 'blue',
    nextAction: 'Saha ziyareti planla',
  },
  saha_planlandi: {
    id: 'saha_planlandi',
    label: 'Onarım Aşamasında',
    tone: 'blue',
    nextAction: 'Saha ziyaretini tamamla',
  },
  saha_tamamlandi: {
    id: 'saha_tamamlandi',
    label: 'Saha Tamamlandı · Ofis Onayında',
    tone: 'blue',
    nextAction: 'Rapor yazımına başla',
  },
  rapor_yaziliyor: {
    id: 'rapor_yaziliyor',
    label: 'Rapor Yazım Aşamasında',
    tone: 'orange',
    nextAction: 'Raporu onaya gönder',
  },
  onay_bekliyor: {
    id: 'onay_bekliyor',
    label: 'Onay Bekliyor',
    tone: 'amber',
    nextAction: 'Onay Talep Et',
  },
  rapor_reddedildi: {
    id: 'rapor_reddedildi',
    label: 'Reddedildi',
    tone: 'red',
    nextAction: 'Revizyona başla veya yeniden onaya gönder',
  },
  revizyon_talep_edildi: {
    id: 'revizyon_talep_edildi',
    label: 'Revizyon Talep Edildi',
    tone: 'orange',
    nextAction: 'Revize raporu yazın',
  },
  onaylandi: {
    id: 'onaylandi',
    label: 'Onarım Aşamasında',
    tone: 'green',
    nextAction: 'Tedarikçi / onarım planı',
  },
  /** Hasar Tespit: onarım yoktur; rapor onaylanınca sıradaki iş hizmet bedeli ve faturadır. */
  tespit_onaylandi: {
    id: 'tespit_onaylandi',
    label: 'Tespit Raporu Onaylandı',
    tone: 'green',
    nextAction: 'Hizmet bedeli ve fatura',
  },
  onarim: {
    id: 'onarim',
    label: 'Onarım Aşamasında',
    tone: 'orange',
    nextAction: 'Onarımı tamamla',
  },
  fatura: {
    id: 'fatura',
    label: 'Finansa Aktarıldı',
    tone: 'purple',
    nextAction: 'Finansa aktar / fatura kes',
  },
  odeme: {
    id: 'odeme',
    label: 'Finansa Aktarıldı',
    tone: 'purple',
    nextAction: 'Tahsilatı takip et',
  },
  ek_onarim: {
    id: 'ek_onarim',
    label: 'Kapalı · Ek Onarım',
    tone: 'orange',
    nextAction: 'Ek onarım raporu ve onay',
  },
  dosya_kapandi: {
    id: 'dosya_kapandi',
    label: 'Dosya Kapatıldı',
    tone: 'green',
    nextAction: '—',
  },
  iptal: {
    id: 'iptal',
    label: 'Dosya İptal Edildi',
    tone: 'red',
    nextAction: '—',
  },
};

/** Acil yardım — tespit aşaması yok; sahada hizmet verildi. */
export const EMERGENCY_STATUS_PRODUCT_LABELS: Record<string, string> = {
  GELEN: 'Yeni İhbar',
  ATANDI: 'Yeni İhbar',
  SAHADA: 'Hizmet Verildi',
  COZULDU: 'Dosya Kapatıldı',
  FATURALANDILDI: 'Finansa Aktarıldı',
};

export function emergencyStatusProductLabel(code: string | null | undefined): string {
  if (!code) return '—';
  return EMERGENCY_STATUS_PRODUCT_LABELS[code] ?? code;
}

export type VerbalManualDecision = 'approve' | 'reject' | 'revise';

/** Acil not satırı: `[Manuel Red · …]` — son karar etiket için. */
export function parseLatestVerbalManualDecision(
  notes: string | null | undefined,
): VerbalManualDecision | null {
  const text = String(notes ?? '');
  let last: VerbalManualDecision | null = null;
  const re = /\[Manuel (Onay|Red|Revizyon)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    last = match[1] === 'Red' ? 'reject' : match[1] === 'Onay' ? 'approve' : 'revise';
  }
  return last;
}

/** Not veya bayrak — red, eski onay bayrağının altında kalmaz. */
export function isEmergencyManuallyRejected(input: {
  notes?: string | null;
  verbalDecision?: VerbalManualDecision | null;
}): boolean {
  if (input.verbalDecision === 'reject') return true;
  return parseLatestVerbalManualDecision(input.notes) === 'reject';
}

export function isEmergencyManuallyRevised(input: {
  notes?: string | null;
  verbalDecision?: VerbalManualDecision | null;
}): boolean {
  if (input.verbalDecision === 'revise') return true;
  return parseLatestVerbalManualDecision(input.notes) === 'revise';
}

/** Acil liste/detay Dosya Durumu — son işlem kapanışın üstüne yazılmaz. */
export function resolveEmergencyOperationLabel(input: {
  status?: string | null;
  notes?: string | null;
  verbalDecision?: VerbalManualDecision | null;
}): string {
  if (isEmergencyManuallyRejected(input)) return 'Reddedildi';
  if (isEmergencyManuallyRevised(input)) return 'Revizyon Talep Edildi';
  return emergencyStatusProductLabel(input.status);
}

export type AcilKpiFileInput = {
  status?: string | null;
  notes?: string | null;
  verbalDecision?: VerbalManualDecision | null;
  createdAt?: Date | string | null;
};

export type AcilOperationKpiTally = {
  openEmergency: number;
  openedTodayEmergency: number;
};

/**
 * Kart «Açık Dosya» (Acil): listedeki Dosya Durumu ile aynı.
 * Kapanış, finansa aktarım ve red açık iş sayılmaz. Revizyon açık kalır.
 */
export function isAcilWorkloadOpen(input: AcilKpiFileInput): boolean {
  if (isEmergencyManuallyRejected(input)) return false;
  if (isEmergencyManuallyRevised(input)) return true;
  const code = String(input.status ?? '').trim().toUpperCase();
  if (code === 'COZULDU' || code === 'FATURALANDILDI') return false;
  return true;
}

export function istanbulCivilDayRange(now = new Date()): { from: Date; to: Date } {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return {
    from: new Date(`${dateKey}T00:00:00+03:00`),
    to: new Date(`${dateKey}T23:59:59.999+03:00`),
  };
}

export function tallyAcilOperationKpis(
  files: AcilKpiFileInput[],
  todayRange: { from: Date; to: Date },
): AcilOperationKpiTally {
  const tally: AcilOperationKpiTally = { openEmergency: 0, openedTodayEmergency: 0 };
  for (const file of files) {
    if (isAcilWorkloadOpen(file)) tally.openEmergency += 1;
    if (!file.createdAt) continue;
    const created = typeof file.createdAt === 'string' ? new Date(file.createdAt) : file.createdAt;
    if (Number.isNaN(created.getTime())) continue;
    if (created >= todayRange.from && created <= todayRange.to) tally.openedTodayEmergency += 1;
  }
  return tally;
}

/** ClaimStatus.code → operasyon aşaması */
const CLAIM_CODE_TO_STAGE: Record<string, OperationStageId> = {
  new: 'ihbar_alindi',
  pre_review: 'on_inceleme',
  adjuster_assigned: 'eksper_atandi',
  site_visit_planned: 'saha_planlandi',
  site_visit_done: 'saha_tamamlandi',
  budget_preparing: 'rapor_yaziliyor',
  budget_submitted: 'onay_bekliyor',
  budget_revision_requested: 'revizyon_talep_edildi',
  budget_approved: 'onaylandi',
  repair_planning: 'onarim',
  repair_in_progress: 'onarim',
  repair_completed: 'fatura',
  invoice_pending: 'fatura',
  invoice_submitted: 'fatura',
  payment_pending: 'odeme',
  partially_collected: 'odeme',
  closed: 'dosya_kapandi',
  completed: 'dosya_kapandi',
  cancelled: 'iptal',
};

const REPORT_AWAITING = new Set<string>(APPROVAL_WAITING_REPORT_STATUSES);
const REPORT_APPROVED = new Set([
  'approved',
  'externally_approved',
]);
/** Taslak rapor — yazım aşaması. Red, ayrı «Reddedildi» aşamasıdır. */
const REPORT_WRITING = new Set(['draft']);
const REPORT_REJECTED = new Set(['rejected', 'externally_rejected']);

export type DeriveOperationStageInput = {
  claimStatusCode?: string | null;
  reportStatus?: string | null;
  /** Sözlü manuel red — açık rapor yoksa «Reddedildi» */
  verbalDecision?: VerbalManualDecision | null;
  /** Kapalı dosyada açık ek onarım — kapanış kaydı durur. */
  extraRepairOpen?: boolean | null;
  /** Hasar Tespit dosyasında saha kodu onarım yazılmaz. */
  serviceKind?: string | null;
};

export function deriveOperationStageId(input: DeriveOperationStageInput): OperationStageId {
  const claim = String(input.claimStatusCode ?? '').trim().toLowerCase();
  const report = String(input.reportStatus ?? '').trim().toLowerCase();

  if (claim === 'cancelled') return 'iptal';

  // Kapalı dosyadaki ek onarım kapanış ve rapor reddinin üstündedir; ilk onay durur.
  if (input.extraRepairOpen) return 'ek_onarim';

  // Son işlem (red / revizyon) kapanış kodunun altında kalmaz.
  if (REPORT_REJECTED.has(report)) return 'rapor_reddedildi';
  if (
    input.verbalDecision === 'reject' &&
    !REPORT_WRITING.has(report) &&
    !REPORT_AWAITING.has(report) &&
    !REPORT_APPROVED.has(report)
  ) {
    return 'rapor_reddedildi';
  }

  if (REPORT_AWAITING.has(report)) return 'onay_bekliyor';
  if (
    (input.verbalDecision === 'revise' || claim === 'budget_revision_requested') &&
    !REPORT_APPROVED.has(report)
  ) {
    return 'revizyon_talep_edildi';
  }

  if (claim === 'closed' || claim === 'completed') return 'dosya_kapandi';

  if (REPORT_APPROVED.has(report) && isInspectionServiceKind(input.serviceKind)) {
    return 'tespit_onaylandi';
  }
  if (REPORT_APPROVED.has(report) && !['repair_planning', 'repair_in_progress', 'repair_completed', 'invoice_pending', 'invoice_submitted', 'payment_pending', 'partially_collected'].includes(claim)) {
    return 'onaylandi';
  }
  if (REPORT_WRITING.has(report) || claim === 'budget_preparing') return 'rapor_yaziliyor';

  const mapped = CLAIM_CODE_TO_STAGE[claim] ?? 'ihbar_alindi';
  if (
    isInspectionServiceKind(input.serviceKind)
    && (mapped === 'saha_planlandi' || mapped === 'saha_tamamlandi')
  ) {
    return 'eksper_atandi';
  }
  return mapped;
}

export function deriveOperationStage(input: DeriveOperationStageInput): OperationStageMeta {
  return OPERATION_STAGES[deriveOperationStageId(input)];
}

/** Kart «Açık Dosya»: kapanmış, iptal, reddedilmiş dosya açık iş sayılmaz. */
const HASAR_KPI_NOT_OPEN_STAGES = new Set<OperationStageId>([
  'dosya_kapandi',
  'iptal',
  'rapor_reddedildi',
]);

export function isHasarWorkloadOpenStage(stageId: OperationStageId): boolean {
  return !HASAR_KPI_NOT_OPEN_STAGES.has(stageId);
}

export type HasarKpiFileInput = {
  createdAt?: Date | string | null;
  claimStatusCode?: string | null;
  newestReportStatus?: string | null;
  verbalDecision?: VerbalManualDecision | null;
  extraRepairOpen?: boolean | null;
};

export type HasarOperationKpiTally = {
  openClaims: number;
  reportWriting: number;
  approvalPending: number;
  reportApproval: number;
  openedTodayClaims: number;
};

/**
 * Hasar dosya sorumlusu kartları — listedeki Durum etiketiyle aynı aşama.
 * Kovalar örtüşebilir (açık iş içinde rapor yazımı da durur); red/kapanış açık sayılmaz.
 */
export function tallyHasarOperationKpis(
  files: HasarKpiFileInput[],
  todayRange: { from: Date; to: Date },
): HasarOperationKpiTally {
  const tally: HasarOperationKpiTally = {
    openClaims: 0,
    reportWriting: 0,
    approvalPending: 0,
    reportApproval: 0,
    openedTodayClaims: 0,
  };
  for (const file of files) {
    const stageId = deriveOperationStageId({
      claimStatusCode: file.claimStatusCode,
      reportStatus: file.newestReportStatus,
      verbalDecision: file.verbalDecision,
      extraRepairOpen: file.extraRepairOpen,
    });
    if (isHasarWorkloadOpenStage(stageId)) tally.openClaims += 1;
    if (stageId === 'rapor_yaziliyor') tally.reportWriting += 1;
    if (stageId === 'onay_bekliyor') {
      tally.approvalPending += 1;
      tally.reportApproval += 1;
    }
    if (!file.createdAt) continue;
    const created = typeof file.createdAt === 'string' ? new Date(file.createdAt) : file.createdAt;
    if (Number.isNaN(created.getTime())) continue;
    if (created >= todayRange.from && created <= todayRange.to) tally.openedTodayClaims += 1;
  }
  return tally;
}

export function resolveOperationStatusLabel(
  input: DeriveOperationStageInput & { approval72hExceeded?: boolean },
): string {
  // 72s aşımı Dosya Durumu metnini değiştirmez; aksiyon İşlemler / üst bantta kalır.
  void input.approval72hExceeded;
  return deriveOperationStage(input).label;
}

export function isApprovalWaitingReport(status?: string | null): boolean {
  return APPROVAL_WAITING_REPORT_STATUSES.includes(
    String(status ?? '').trim().toLowerCase() as (typeof APPROVAL_WAITING_REPORT_STATUSES)[number],
  );
}

/** Onay beklemeye düşüş anından itibaren geçen ms; eşik aşıldıysa true */
export function isApproval72hExceeded(awaitingSince: Date | string | null | undefined, now = new Date()): boolean {
  if (!awaitingSince) return false;
  const since = typeof awaitingSince === 'string' ? new Date(awaitingSince) : awaitingSince;
  if (Number.isNaN(since.getTime())) return false;
  return now.getTime() - since.getTime() >= APPROVAL_72H_MS;
}

export function hoursSince(awaitingSince: Date | string | null | undefined, now = new Date()): number | null {
  if (!awaitingSince) return null;
  const since = typeof awaitingSince === 'string' ? new Date(awaitingSince) : awaitingSince;
  if (Number.isNaN(since.getTime())) return null;
  return Math.floor((now.getTime() - since.getTime()) / (60 * 60 * 1000));
}

/** Operasyon «Gecikme Süresi» — onay bekleyen saate göre ürün dili */
export type ApprovalDelayDisplay = {
  text: string;
  suffix: '' | '🔴' | '🚨';
  level: 'none' | 'normal' | 'over72' | 'over96';
};

export function formatApprovalDelayLabel(
  hours: number | null | undefined,
): ApprovalDelayDisplay {
  if (hours == null || !Number.isFinite(hours) || hours < 0) {
    return { text: '—', suffix: '', level: 'none' };
  }
  const h = Math.floor(hours);
  if (h >= 96) return { text: '96+ Saat', suffix: '🚨', level: 'over96' };
  if (h >= 72) return { text: '72+ Saat', suffix: '🔴', level: 'over72' };
  return { text: `${h} Saat`, suffix: '', level: 'normal' };
}

export type OperationPreset =
  | 'approval_pending'
  | 'approval_72h'
  | 'report_writing'
  | 'report_approval'
  | 'finance_transfer'
  | 'delay_risk'
  | 'opened_today'
  | 'assigned_to_me'
  | 'urgent'
  | 'open';

export const OPERATION_PRESET_LABELS: Record<OperationPreset, string> = {
  approval_pending: 'Onay Bekleyen',
  approval_72h: '72s Geçen',
  report_writing: 'Rapor Yazım Aşamasında',
  report_approval: 'Rapor Onay',
  finance_transfer: 'Finansa Aktarılacak',
  delay_risk: 'Gecikme Riski',
  opened_today: 'Bugün Açılan',
  assigned_to_me: 'Bana Atanan',
  urgent: 'Acil',
  open: 'Açık',
};

/** Personel ekranında yasak — eski bütçe / eksper dili. Kodlar kalır, etiket basılmaz. */
export const FORBIDDEN_STAFF_CLAIM_STATUS_LABELS = [
  'Eksper Atandı',
  'Ön İnceleme',
  'Saha Ziyareti Planlandı',
  'Saha Ziyareti Tamamlandı',
  'Bütçe Hazırlanıyor',
  'Bütçe Sunuldu',
  'Bütçe Revize Talep Edildi',
  'Bütçe Onaylandı',
] as const;

export type ProductStageFilter = {
  id: string;
  sequenceNo: number;
  label: string;
  codes: readonly string[];
};

/** Hasar kuyruk filtresi — tek ürün dili, sıra numaralı. */
export const HASAR_PRODUCT_STAGE_FILTERS: readonly ProductStageFilter[] = [
  { id: 'ihbar', sequenceNo: 1, label: 'Yeni İhbar', codes: ['new'] },
  { id: 'tespit', sequenceNo: 2, label: 'Tespit Aşamasında', codes: ['pre_review', 'adjuster_assigned'] },
  { id: 'rapor_yazim', sequenceNo: 3, label: 'Rapor Yazım Aşamasında', codes: ['budget_preparing'] },
  { id: 'revizyon', sequenceNo: 4, label: 'Revizyon Talep Edildi', codes: ['budget_revision_requested'] },
  { id: 'onay_bekliyor', sequenceNo: 5, label: 'Onay Bekliyor', codes: ['budget_submitted'] },
  { id: 'onarim', sequenceNo: 6, label: 'Onarım Aşamasında', codes: ['site_visit_planned', 'site_visit_done', 'budget_approved', 'repair_planning', 'repair_in_progress'] },
  { id: 'finans', sequenceNo: 7, label: 'Finansa Aktarıldı', codes: ['repair_completed', 'invoice_pending', 'invoice_submitted', 'payment_pending', 'partially_collected'] },
  { id: 'kapandi', sequenceNo: 8, label: 'Dosya Kapatıldı', codes: ['closed', 'completed'] },
  { id: 'iptal', sequenceNo: 9, label: 'Dosya İptal Edildi', codes: ['cancelled'] },
];

/** Acil kuyruk — tespit yok; Onarım Aşamasında yerine Hizmet Verildi. */
export const ACIL_PRODUCT_STAGE_FILTERS: readonly ProductStageFilter[] = [
  { id: 'ihbar', sequenceNo: 1, label: 'Yeni İhbar', codes: ['GELEN', 'ATANDI'] },
  { id: 'hizmet', sequenceNo: 2, label: 'Hizmet Verildi', codes: ['SAHADA'] },
  { id: 'kapandi', sequenceNo: 3, label: 'Dosya Kapatıldı', codes: ['COZULDU'] },
  { id: 'finans', sequenceNo: 4, label: 'Finansa Aktarıldı', codes: ['FATURALANDILDI'] },
];

export const CLAIM_LIST_PRODUCT_STAGE_PREFIX = '__stage__';

export function hasarProductStageFilterValue(stageId: string): string {
  return `${CLAIM_LIST_PRODUCT_STAGE_PREFIX}${stageId}`;
}

export function parseHasarProductStageFilter(value: string): ProductStageFilter | null {
  const raw = String(value ?? '').trim();
  if (!raw.startsWith(CLAIM_LIST_PRODUCT_STAGE_PREFIX)) return null;
  const id = raw.slice(CLAIM_LIST_PRODUCT_STAGE_PREFIX.length);
  return HASAR_PRODUCT_STAGE_FILTERS.find((s) => s.id === id) ?? null;
}

export function hasarListStatusQuery(statusFilter: string): { statusCode?: string; slaExceeded?: boolean } {
  const raw = String(statusFilter ?? '').trim();
  if (raw === '__sla_exceeded__') return { slaExceeded: true };
  if (raw === '__open__') return { statusCode: 'open' };
  if (raw === '__closed__') return { statusCode: 'closed' };
  const stage = parseHasarProductStageFilter(raw);
  if (stage) return { statusCode: stage.codes.join(',') };
  return {};
}

const INSPECTION_SAHA_CODES = ['site_visit_planned', 'site_visit_done'] as const;

function sameCodeSet(left: string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((code, i) => code === b[i]);
}

/** Liste süzgeci: Hasar Tespit saha kodu Tespit’te kalır, Onarım’a düşmez. */
export function hasarProductStageClaimWhere(codes: string[]): Record<string, unknown> | null {
  const tespit = HASAR_PRODUCT_STAGE_FILTERS.find((s) => s.id === 'tespit');
  const onarim = HASAR_PRODUCT_STAGE_FILTERS.find((s) => s.id === 'onarim');
  if (tespit && sameCodeSet(codes, tespit.codes)) {
    return {
      OR: [
        { currentStatus: { code: { in: [...tespit.codes] } } },
        {
          AND: [
            { serviceKind: 'inspection' },
            { currentStatus: { code: { in: [...INSPECTION_SAHA_CODES] } } },
          ],
        },
      ],
    };
  }
  if (onarim && sameCodeSet(codes, onarim.codes)) {
    return {
      OR: [
        { currentStatus: { code: { in: ['repair_planning', 'repair_in_progress'] } } },
        {
          AND: [
            { currentStatus: { code: { in: ['budget_approved', ...INSPECTION_SAHA_CODES] } } },
            { NOT: { serviceKind: 'inspection' } },
          ],
        },
      ],
    };
  }
  return null;
}

export function findHasarProductStageByClaimCode(code: string | null | undefined): ProductStageFilter | null {
  const needle = String(code ?? '').trim().toLowerCase();
  if (!needle) return null;
  return HASAR_PRODUCT_STAGE_FILTERS.find((s) => s.codes.includes(needle)) ?? null;
}

/** Personel ekranı: kod varsa ürün aşaması; yasak eski ad düşmez. */
export function staffVisibleClaimStatusName(
  code?: string | null,
  fallbackName?: string | null,
  serviceKind?: string | null,
): string {
  const claim = String(code ?? '').trim().toLowerCase();
  if (CLAIM_CODE_TO_STAGE[claim]) {
    return OPERATION_STAGES[deriveOperationStageId({ claimStatusCode: claim, serviceKind })].label;
  }
  const fallback = String(fallbackName ?? '').trim();
  for (const forbidden of FORBIDDEN_STAFF_CLAIM_STATUS_LABELS) {
    if (fallback === forbidden) return deriveOperationStage({ claimStatusCode: claim }).label;
  }
  return fallback || '—';
}

export function overlayClaimStatusProductName<T extends { code?: string | null; name?: string | null }>(
  row: T,
  serviceKind?: string | null,
): T {
  return { ...row, name: staffVisibleClaimStatusName(row.code, row.name, serviceKind) };
}

export function claimStatusProductLabel(code: string | null | undefined, serviceKind?: string | null): string {
  return staffVisibleClaimStatusName(code, null, serviceKind);
}

export const CLOSED_CLAIM_STATUS_CODES = ['closed', 'cancelled', 'completed'] as const;

export const FINANCE_TRANSFER_STATUS_CODES = [
  'repair_completed',
  'invoice_pending',
  'invoice_submitted',
] as const;

export const BADGE_TONE_CLASS: Record<OperationStageMeta['tone'], string> = {
  gray: 'badge badge-gray',
  blue: 'badge badge-blue',
  amber: 'badge badge-amber',
  orange: 'badge badge-orange',
  green: 'badge badge-green',
  purple: 'badge badge-purple',
  red: 'badge badge-red',
};
