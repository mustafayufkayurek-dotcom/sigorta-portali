/**
 * Operasyon Planlayıcısı — canlı dosya anlık görüntüsü
 * Rapor yazım sayfasına dokunulmaz; yalnızca yönlendirme için raporlar sekmesi kullanılır.
 */

import type { StepId, StepStatus } from './types';
import { PLANNER_STEPS, PLANNER_VISIBLE_STEPS } from './types';
import {
  hasarCancelActorName,
  hasarOfficeCloseMissing,
  HASAR_TESPIT_REPORT_SENT_STATUSES,
  isInspectionServiceKind,
  isDigitalApprovalBundleReady,
  parseClaimServiceKind,
  parseHasPreApprovalWork,
  parsePreApprovalJobs,
  parseHasarKapanisButce,
  EMPTY_HASAR_KAPANIS_BUTCE,
  pickHasarCancelHistory,
  plannerStepHiddenForServiceKind,
  customerPhoneMayBeInsuredFallback,
  resolveDigitalApprovalInsuredPhone,
} from '@sigorta/shared';
import {
  computePlannerStepStatuses,
  formatLiveReportFinance,
  hasDocsUploadFromActivity,
  hasWaForKind,
  hasWhatsappSent,
  hasRepairWhatsappSent,
  hasClosureSurveyWa,
  plannerProgressText,
  repairWaSentLabels,
  reportPipelineFlags,
  resolvePlannerReadyChecks,
  type PlannerActivityItem,
} from './planner-live-rules';
import { PREVIEW } from './preview-data';
import { plannerMapsHref } from './planner-maps';
import { resolvePlannerExpertOffice } from './planner-approval-party';

export type PlannerMode = 'preview' | 'live';

export type PlannerInspector = {
  id: string;
  name: string;
  region: string;
  available: boolean;
  score: number;
  lastWork: string;
  completedJobs: number;
  phone: string;
  /** Meridyen saha personeli veya tespitçi olarak görevlendirilmiş tedarikçi */
  source: 'meridyen' | 'vendor';
};

export type PlannerSupplier = {
  id: string;
  name: string;
  serviceGroup: string;
  place: string;
  rating: string;
  avail: string;
  phone?: string;
  note?: string;
};

export type PlannerProgressLine = {
  state: 'done' | 'waiting' | 'future';
  text: string;
  when: string | null;
  step: StepId;
};

export type PlannerContactWa = {
  insured: boolean;
  inspector: boolean;
  vendor: boolean;
  repairTypes: string[];
};

export type PlannerClaimSnapshot = {
  claimId: string | null;
  fileNo: string;
  statusLabel: string;
  insuredName: string;
  insuredPhone: string;
  insurer: string;
  insurerEmail: string;
  /** İhbarı yapan eksper ofisi — sigorta şirketi değil */
  expertOfficeName: string;
  expertOfficeEmail: string;
  expertOfficePhone: string;
  lossType: string;
  noticeAt: string;
  appointmentDate: string;
  appointmentTime: string;
  appointmentAt: string;
  durationMinutes: string;
  locationUrl: string;
  address: string;
  district: string;
  owner: string;
  insuredApproval: boolean;
  inspectors: PlannerInspector[];
  suppliers: PlannerSupplier[];
  /** Alternatif öneriler — canlıda boş veya API; Google etiketi yok */
  alternativeSuppliers: Array<{ name: string; place: string; rating: string }>;
  progressLines: PlannerProgressLine[];
  risks: Array<{ tone: 'critical' | 'info'; text: string; step: StepId }>;
  people: Array<{
    initials: string;
    name: string;
    role: string;
    status: 'Atandı' | 'Atanmadı' | string;
  }>;
  notes: Array<{ who: string; when: string; text: string }>;
  report: {
    id: string | null;
    number: string;
    revision: string | number;
    status: string;
    owner: string;
    updatedAt: string;
    total: string;
    totalAmount: number;
    supplierCost: string;
    supplierCostAmount: number;
    actualExpense: string;
    expectedIncome: string;
    profit: string;
    margin: string;
    vatNote: string;
    missingDocs: number;
    photoCount: number;
    readyChecks: {
      reportComplete: boolean;
      docsComplete: boolean;
      photosComplete: boolean;
      financeReady: boolean;
      revisionOk: boolean;
    };
  };
  revisions: Array<{
    n: number;
    date: string;
    by: string;
    reason: string;
    note: string;
    active: boolean;
  }>;
  waHistory: Array<{
    when: string;
    by: string;
    recipient: string;
    template: string;
    status: string;
  }>;
  contactWa: PlannerContactWa;
  completedCount: number;
  totalCount: number;
  completionPct: number;
  eta: string;
  stepStatuses: Record<StepId, StepStatus>;
  preAssignedInspectorId: string | null;
  preAssignedSupplierIds: string[];
  flowFlags: {
    muvafakatApproved: boolean;
    preMuvafakatApproved: boolean;
    repairCompleted: boolean;
    repairPhotosReady: boolean;
    missingPhotoVendorIds: string[];
    canInvoice: boolean;
  };
  collectionParty: string | null;
  insuranceCompanyId: string | null;
  fileClosed: boolean;
  fileCancelled: boolean;
  statusCode: string | null;
  closeMissing: string[];
  cancelRecord: { at: string; by: string; reason: string } | null;
  serviceKind: string | null;
  consultancyServiceType: { code?: string | null; name?: string | null } | null;
  siteContactName: string;
  siteContactPhone: string;
  siteContactEmail: string;
  hasPreApprovalWork: boolean | null;
  preApprovalJobs: Array<{ id: string; name: string }>;
  kapanisButce: {
    remainingRepairDropped: boolean;
    hasBillable: boolean | null;
    customerAgreed: boolean;
    infoWhatsappAt: string | null;
    closeBudgetStartedAt: string | null;
  };
  hasInvoiceRequest: boolean;
};

function fmtDateTime(iso: string | null | undefined): { date: string; time: string; at: string } {
  if (!iso) return { date: '', time: '', at: '—' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '', at: '—' };
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  const date = `${dd}.${mm}.${yyyy}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return { date, time, at: `${date} ${time}` };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

/** Lokal önizleme anlık görüntüsü */
export function previewSnapshot(): PlannerClaimSnapshot {
  const stepStatuses = Object.fromEntries(
    PLANNER_STEPS.map((s) => [s.id, s.status]),
  ) as Record<StepId, StepStatus>;
  return {
    claimId: null,
    fileNo: PREVIEW.fileNo,
    statusLabel: PREVIEW.statusLabel,
    insuredName: PREVIEW.insuredName,
    insuredPhone: PREVIEW.insuredPhone,
    insurer: PREVIEW.insurer,
    insurerEmail: 'hasar@anadolu.example',
    expertOfficeName: 'Kadıköy Eksper',
    expertOfficeEmail: 'onay@kadikoy-eksper.example',
    expertOfficePhone: '0216 555 11 22',
    lossType: PREVIEW.lossType,
    noticeAt: PREVIEW.noticeAt,
    appointmentDate: PREVIEW.appointmentDate,
    appointmentTime: PREVIEW.appointmentTime,
    appointmentAt: PREVIEW.appointmentAt,
    durationMinutes: PREVIEW.durationMinutes,
    locationUrl: PREVIEW.locationUrl,
    address: PREVIEW.address,
    district: PREVIEW.district,
    owner: PREVIEW.owner,
    insuredApproval: PREVIEW.insuredApproval,
    inspectors: PREVIEW.inspectors,
    suppliers: PREVIEW.suppliers,
    alternativeSuppliers: PREVIEW.googleAlternatives.map((g) => ({
      name: g.name,
      place: g.place,
      rating: g.rating,
    })),
    progressLines: PREVIEW.progressLines,
    risks: PREVIEW.risks,
    people: PREVIEW.people,
    notes: PREVIEW.notes,
    report: PREVIEW.report,
    revisions: PREVIEW.revisions,
    waHistory: PREVIEW.waHistory,
    contactWa: { insured: false, inspector: false, vendor: false, repairTypes: [] },
    completedCount: PREVIEW.completedCount,
    totalCount: PREVIEW.totalCount,
    completionPct: PREVIEW.completionPct,
    eta: PREVIEW.eta,
    stepStatuses,
    preAssignedInspectorId: 'i1',
    preAssignedSupplierIds: [],
    flowFlags: {
      muvafakatApproved: false,
      preMuvafakatApproved: false,
      repairCompleted: false,
      repairPhotosReady: false,
      missingPhotoVendorIds: [],
      canInvoice: false,
    },
    collectionParty: null,
    insuranceCompanyId: null,
    fileClosed: false,
    fileCancelled: false,
    statusCode: null,
    closeMissing: ['Onaylı rapor', 'Onarım bitişi'],
    cancelRecord: null,
    serviceKind: 'repair',
    consultancyServiceType: null,
    siteContactName: '',
    siteContactPhone: '',
    siteContactEmail: '',
    hasPreApprovalWork: false,
    preApprovalJobs: [],
    kapanisButce: { ...EMPTY_HASAR_KAPANIS_BUTCE },
    hasInvoiceRequest: false,
  };
}

type OperationCenterPayload = {
  claim: {
    id: string;
    fileNo: string;
    insuredName: string | null;
    insuredPhone: string | null;
    lossType: string | null;
    serviceGroup: string | null;
    address: string | null;
    city: string | null;
    district: string | null;
    locationUrl: string | null;
  };
  mainAppointment: {
    scheduledAt: string;
    location: string | null;
    locationUrl: string | null;
    estimatedDurationMinutes: number | null;
    notes: string | null;
  } | null;
  assignedInspector: {
    id: string;
    name?: string | null;
    companyName?: string | null;
    phone?: string | null;
  } | null;
  assignedSuppliers: Array<{
    id: string;
    name?: string | null;
    companyName?: string | null;
    phone?: string | null;
    city?: string | null;
    district?: string | null;
    workGroups?: Array<{ name: string }>;
    /** Görev tanımı / talimat (claim_file_suppliers.note) */
    note?: string | null;
  }>;
  activity: Array<{
    id: string;
    action: string;
    description: string;
    createdAt: string;
    metadata?: Record<string, unknown> | null;
    actor?: { firstName: string; lastName: string } | null;
  }>;
  flowFlags?: {
    muvafakatApproved?: boolean;
    preMuvafakatApproved?: boolean;
    repairCompleted?: boolean;
    repairPhotosReady?: boolean;
    missingPhotoVendorIds?: string[];
    canInvoice?: boolean;
    hasClosureDocuments?: boolean;
  };
};

type ClaimFileLite = {
  id: string;
  fileNo?: string;
  status?: string;
  insuredName?: string | null;
  insuredPhone?: string | null;
  lossType?: string | null;
  collectionParty?: string | null;
  insuranceCompanyId?: string | null;
  insuranceCompany?: { id?: string; name?: string; contactEmail?: string | null } | null;
  customer?: {
    fullName?: string | null;
    companyName?: string | null;
    shortName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
    email?: string | null;
    type?: string | null;
    entityType?: string | null;
    subType?: string | null;
  } | null;
  assignedAdjuster?: {
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    adjuster?: {
      name?: string | null;
      company?: string | null;
      email?: string | null;
      phone?: string | null;
    } | null;
  } | null;
  assignedUser?: { firstName?: string; lastName?: string } | null;
  assignedOfficeUser?: { firstName?: string; lastName?: string } | null;
  assignedFieldUser?: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
  } | null;
  assignedFieldUserId?: string | null;
  assignedInspectorVendorId?: string | null;
  latestRepairReport?: {
    id?: string | null;
    reportNo?: string | null;
    status?: string | null;
    revisionNo?: number | null;
    createdBy?: { firstName?: string; lastName?: string } | null;
    totalSalesAmount?: number | null;
    totalSupplierCost?: number | null;
    grossProfit?: number | null;
    grossMarginPct?: number | null;
    updatedAt?: string | null;
    imageCount?: number | null;
    _count?: { images?: number | null } | null;
  } | null;
  approvedBudgetAmount?: number | null;
  estimatedCostAmount?: number | null;
  createdAt?: string;
  closedAt?: string | null;
  serviceKind?: string | null;
  consultancyServiceType?: { code?: string | null; name?: string | null } | null;
  siteContactName?: string | null;
  siteContactPhone?: string | null;
  siteContactEmail?: string | null;
  hasPreApprovalWork?: boolean | null;
  preApprovalWorkJson?: string | null;
  kapanisButceJson?: string | null;
  invoiceRequests?: Array<{ id?: string; status?: string | null }> | null;
  currentStatus?: { code?: string | null; isClosedState?: boolean | null } | null;
  statusHistory?: Array<{
    changedAt?: string | Date | null;
    note?: string | null;
    toStatus?: { code?: string | null } | null;
    changedByUser?: { firstName?: string | null; lastName?: string | null } | null;
  }> | null;
};

export function mapLiveSnapshot(
  op: OperationCenterPayload,
  claimFile?: ClaimFileLite | null,
  candidateInspectors: PlannerInspector[] = [],
  candidateSuppliers: PlannerSupplier[] = [],
): PlannerClaimSnapshot {
  const appt = fmtDateTime(op.mainAppointment?.scheduledAt);
  const notice = fmtDateTime(claimFile?.createdAt);
  const fieldInspectorName = claimFile?.assignedFieldUser
    ? `${claimFile.assignedFieldUser.firstName ?? ''} ${claimFile.assignedFieldUser.lastName ?? ''}`.trim()
    : '';
  const inspectorName =
    op.assignedInspector?.name ??
    op.assignedInspector?.companyName ??
    (fieldInspectorName || null);
  const ownerName = claimFile?.assignedOfficeUser
    ? `${claimFile.assignedOfficeUser.firstName ?? ''} ${claimFile.assignedOfficeUser.lastName ?? ''}`.trim()
    : claimFile?.assignedUser
      ? `${claimFile.assignedUser.firstName ?? ''} ${claimFile.assignedUser.lastName ?? ''}`.trim()
      : '—';

  const hasAppt = Boolean(op.mainAppointment?.scheduledAt);
  const hasInspector = Boolean(
    op.assignedInspector?.id || claimFile?.assignedFieldUserId || claimFile?.assignedFieldUser?.id,
  );
  const hasSupplier = op.assignedSuppliers.length > 0;
  const activity = (op.activity ?? []) as PlannerActivityItem[];
  const flags = op.flowFlags ?? {};
  const hasWhatsapp = hasWhatsappSent(activity);
  const hasPreApprovalWork = parseHasPreApprovalWork(claimFile?.hasPreApprovalWork);
  const preApprovalJobs = parsePreApprovalJobs(claimFile?.preApprovalWorkJson);
  const kapanisButce = parseHasarKapanisButce(claimFile?.kapanisButceJson);
  const hasInvoiceRequest = (claimFile?.invoiceRequests ?? []).some((row) =>
    ['pending', 'approved', 'invoiced'].includes(String(row.status ?? '').toLowerCase()),
  );
  const hasDigitalApproval = isDigitalApprovalBundleReady({
    hasPre: hasPreApprovalWork,
    jobs: preApprovalJobs,
    generalApproved: Boolean(flags.muvafakatApproved),
    preApproved: Boolean(flags.preMuvafakatApproved),
    insuredName: claimFile?.insuredName ?? op.claim.insuredName,
    remainingRepairDropped: kapanisButce.remainingRepairDropped,
  });
  const pipeline = reportPipelineFlags(
    claimFile?.latestRepairReport?.status,
    claimFile?.latestRepairReport?.reportNo,
  );
  const hasDocsUpload =
    Boolean(flags.hasClosureDocuments) || hasDocsUploadFromActivity(activity);
  const statusCode = claimFile?.currentStatus?.code ?? null;
  const fileCancelled = String(statusCode ?? '').toLowerCase() === 'cancelled';
  const fileClosed = Boolean(!fileCancelled && (claimFile?.currentStatus?.isClosedState || claimFile?.closedAt || statusCode === 'closed'));
  const closeMissing = hasarOfficeCloseMissing({
    inspection: isInspectionServiceKind(claimFile?.serviceKind),
    reportSentToCustomer: (HASAR_TESPIT_REPORT_SENT_STATUSES as readonly string[]).includes(
      String(claimFile?.latestRepairReport?.status ?? ''),
    ),
    statusCode,
    hasApprovedReport: pipeline.hasApproved,
    remainingRepairDropped: kapanisButce.remainingRepairDropped,
    hasBillable: kapanisButce.hasBillable,
    customerAgreed: kapanisButce.customerAgreed,
    infoWhatsappAt: kapanisButce.infoWhatsappAt,
    closeBudgetStartedAt: kapanisButce.closeBudgetStartedAt,
    hasInvoiceRequest,
  });
  const cancelRow = pickHasarCancelHistory(claimFile?.statusHistory ?? []);
  const cancelAt = fmtDateTime(cancelRow?.changedAt ? String(cancelRow.changedAt) : null);
  const cancelRecord = fileCancelled && cancelRow
    ? {
        at: cancelAt.at,
        by: hasarCancelActorName(cancelRow.changedByUser),
        reason: String(cancelRow.note ?? '').trim(),
      }
    : null;
  const plannerServiceKind = parseClaimServiceKind(claimFile?.serviceKind);
  const stepStatuses = computePlannerStepStatuses({
    hasAppointment: hasAppt,
    hasInspector,
    hasSupplier,
    hasWhatsapp,
    hasDigitalApproval,
    hasReport: pipeline.hasReport,
    hasSentForApproval: pipeline.hasSentForApproval,
    hasApproved: pipeline.hasApproved,
    hasRepairWhatsapp: kapanisButce.remainingRepairDropped || hasRepairWhatsappSent(activity),
    hasMuvafakat: kapanisButce.remainingRepairDropped || Boolean(flags.muvafakatApproved),
    hasRepairComplete: kapanisButce.remainingRepairDropped || Boolean(flags.repairCompleted),
    hasClosureSurvey: hasClosureSurveyWa(activity),
    hasDocsUpload,
    hasFileClosed: fileClosed || fileCancelled,
  }, (id) => plannerStepHiddenForServiceKind(id, plannerServiceKind, claimFile?.consultancyServiceType));

  const serviceKind = parseClaimServiceKind(claimFile?.serviceKind);
  const visibleSteps = PLANNER_VISIBLE_STEPS.filter(
    (s) => !plannerStepHiddenForServiceKind(s.id, serviceKind, claimFile?.consultancyServiceType),
  );
  const completedCount = visibleSteps.filter((s) => stepStatuses[s.id] === 'done').length;
  const totalCount = visibleSteps.length;

  const suppliersFromAssigned: PlannerSupplier[] = op.assignedSuppliers.map((s) => ({
    id: s.id,
    name: s.name ?? s.companyName ?? 'Tedarikçi',
    serviceGroup:
      (s.workGroups ?? [])
        .map((w) => w.name)
        .filter(Boolean)
        .join(', ') ||
      op.claim.serviceGroup ||
      'Hizmet',
    place: [s.district, s.city].filter(Boolean).join(' / ') || '—',
    rating: '—',
    avail: 'Müsait' as const,
    phone: s.phone ?? undefined,
    note: typeof s.note === 'string' ? s.note : undefined,
  }));

  const inspectors =
    candidateInspectors.length > 0
      ? candidateInspectors
      : op.assignedInspector
        ? [
            {
              id: op.assignedInspector.id,
              name: inspectorName ?? 'Tespitçi',
              region: op.claim.district ?? '—',
              available: true,
              score: 0,
              lastWork: '—',
              completedJobs: 0,
              phone: op.assignedInspector.phone ?? '',
              source: 'vendor' as const,
            },
          ]
        : claimFile?.assignedFieldUser
          ? [
              {
                id: claimFile.assignedFieldUser.id,
                name: fieldInspectorName || 'Tespitçi',
                region: op.claim.district ?? '—',
                available: true,
                score: 0,
                lastWork: '—',
                completedJobs: 0,
                phone: claimFile.assignedFieldUser.phone ?? '',
                source: 'meridyen' as const,
              },
            ]
          : [];

  const suppliers =
    candidateSuppliers.length > 0
      ? [
          ...suppliersFromAssigned,
          ...candidateSuppliers.filter((c) => !suppliersFromAssigned.some((a) => a.id === c.id)),
        ]
      : suppliersFromAssigned.length > 0
        ? suppliersFromAssigned
        : [];

  const rr = claimFile?.latestRepairReport;
  const photoCount = rr?._count?.images ?? rr?.imageCount ?? null;
  const ready = resolvePlannerReadyChecks({
    report: rr,
    claim: claimFile,
    missingDocs: [],
    photoCount,
  });
  const finance = formatLiveReportFinance(rr);
  const report = {
    ...PREVIEW.report,
    id: rr?.id ?? null,
    number: rr?.reportNo ?? '—',
    status: rr?.status ?? 'Taslak',
    revision: rr?.revisionNo != null ? `R${rr.revisionNo}` : 0,
    owner: rr?.createdBy
      ? `${rr.createdBy.firstName ?? ''} ${rr.createdBy.lastName ?? ''}`.trim()
      : ownerName,
    updatedAt: rr?.updatedAt ? fmtDateTime(rr.updatedAt).at : '—',
    ...finance,
    missingDocs: ready.missingDocs,
    photoCount: ready.photoCount,
    readyChecks: ready.readyChecks,
  };

  const progressLines: PlannerProgressLine[] = (
    [
      'insured_appointment',
      'inspector',
      'supplier',
      'approved',
      'digital_approval',
      'repair_whatsapp',
      'repair_complete',
      'docs_upload',
      'file_close',
    ] as const
  ).map((step) => ({
    state: stepStatuses[step],
    text: plannerProgressText(step, stepStatuses[step]),
    when: step === 'insured_appointment' && hasAppt ? appt.at : null,
    step,
  }));

  const waHistory = activity
    .filter((a) => {
      const action = String(a.action ?? '');
      return action === 'WHATSAPP_STATUS_RECORDED' || action === 'APPOINTMENT_NOTIFICATION_RECORDED';
    })
    .slice(0, 8)
    .map((a) => {
      const meta = (a.metadata ?? {}) as Record<string, unknown>;
      const who = a.actor
        ? `${a.actor.firstName ?? ''} ${a.actor.lastName ?? ''}`.trim()
        : 'Sistem';
      return {
        when: fmtDateTime(a.createdAt).at,
        by: who || 'Sistem',
        recipient: String(meta.recipientName ?? meta.recipientType ?? '—'),
        template: String(meta.templateType ?? meta.template ?? 'WhatsApp'),
        status: String(meta.status ?? 'kaydedildi'),
      };
    });

  const notes = op.activity.slice(0, 5).map((a) => ({
    who: a.actor
      ? `${a.actor.firstName} ${a.actor.lastName}`.trim()
      : 'Sistem',
    when: fmtDateTime(a.createdAt).at,
    text: a.description,
  }));

  const expertOffice = resolvePlannerExpertOffice(claimFile);

  return {
    claimId: op.claim.id,
    fileNo: op.claim.fileNo,
    statusLabel: claimFile?.status ?? 'Açık',
    insuredName:
      op.claim.insuredName ??
      claimFile?.insuredName ??
      claimFile?.customer?.fullName ??
      (customerPhoneMayBeInsuredFallback(claimFile?.customer)
        ? claimFile?.customer?.companyName
        : null) ??
      '—',
    insuredPhone: resolveDigitalApprovalInsuredPhone({
      insuredPhone: (op.claim.insuredPhone ?? '').trim() || (claimFile?.insuredPhone ?? '').trim(),
      customerPhone: claimFile?.customer?.phone,
      customer: claimFile?.customer,
    }),
    insurer: claimFile?.insuranceCompany?.name ?? '—',
    insurerEmail: (claimFile?.insuranceCompany?.contactEmail ?? '').trim(),
    expertOfficeName: expertOffice.name,
    expertOfficeEmail: expertOffice.email,
    expertOfficePhone: expertOffice.phone,
    lossType: op.claim.lossType ?? claimFile?.lossType ?? '—',
    noticeAt: notice.at,
    appointmentDate: appt.date,
    appointmentTime: appt.time,
    appointmentAt: appt.at,
    durationMinutes: op.mainAppointment?.estimatedDurationMinutes
      ? String(op.mainAppointment.estimatedDurationMinutes)
      : '',
    address: op.mainAppointment?.location ?? op.claim.address ?? '—',
    locationUrl: plannerMapsHref(
      op.mainAppointment?.locationUrl ?? op.claim.locationUrl,
      op.mainAppointment?.location ?? op.claim.address,
    ),
    district: op.claim.district ?? '',
    owner: ownerName || '—',
    insuredApproval: false,
    inspectors,
    suppliers,
    alternativeSuppliers: [],
    progressLines,
    risks: hasSupplier
      ? []
      : [{ tone: 'critical' as const, text: 'Tedarikçi ataması bekleniyor.', step: 'supplier' as const }],
    people: [
      {
        initials: initials(ownerName || 'OP'),
        name: ownerName || '—',
        role: 'Dosya Sorumlusu',
        status: ownerName ? ('Atandı' as const) : ('Atanmadı' as const),
      },
      {
        initials: inspectorName ? initials(inspectorName) : 'T',
        name: inspectorName ?? '—',
        role: 'Tespitçi',
        status: hasInspector ? ('Atandı' as const) : ('Atanmadı' as const),
      },
      ...op.assignedSuppliers
        .filter((s) => s.id && s.id !== op.assignedInspector?.id)
        .slice(0, 2)
        .map((s) => {
        const n = s.name ?? s.companyName ?? 'Tedarikçi';
        return {
          initials: initials(n),
          name: n,
          role: 'Tedarikçi',
          status: 'Atandı' as const,
        };
      }),
    ],
    notes: notes.length > 0 ? notes : [],
    report,
    revisions: PREVIEW.revisions,
    waHistory,
    contactWa: {
      insured: hasWaForKind(activity, 'insured'),
      inspector: hasWaForKind(activity, 'adjuster'),
      vendor: hasWaForKind(activity, 'vendor'),
      repairTypes: repairWaSentLabels(activity),
    },
    completedCount,
    totalCount,
    completionPct: totalCount ? Math.round((completedCount / totalCount) * 100) : 0,
    eta: '—',
    stepStatuses,
    preAssignedInspectorId:
      op.assignedInspector?.id ??
      claimFile?.assignedFieldUserId ??
      claimFile?.assignedFieldUser?.id ??
      null,
    preAssignedSupplierIds: op.assignedSuppliers.map((s) => s.id),
    flowFlags: {
      muvafakatApproved: Boolean(flags.muvafakatApproved),
      preMuvafakatApproved: Boolean(flags.preMuvafakatApproved),
      repairCompleted: Boolean(flags.repairCompleted),
      repairPhotosReady: Boolean(flags.repairPhotosReady),
      missingPhotoVendorIds: flags.missingPhotoVendorIds ?? [],
      canInvoice: Boolean(flags.canInvoice),
    },
    collectionParty: claimFile?.collectionParty ?? null,
    insuranceCompanyId: claimFile?.insuranceCompanyId ?? claimFile?.insuranceCompany?.id ?? null,
    fileClosed,
    fileCancelled,
    statusCode,
    closeMissing,
    cancelRecord,
    serviceKind,
    consultancyServiceType: claimFile?.consultancyServiceType ?? null,
    siteContactName: String(claimFile?.siteContactName ?? '').trim(),
    siteContactPhone: String(claimFile?.siteContactPhone ?? '').trim(),
    siteContactEmail: String(claimFile?.siteContactEmail ?? '').trim(),
    hasPreApprovalWork,
    preApprovalJobs,
    kapanisButce,
    hasInvoiceRequest,
  };
}
