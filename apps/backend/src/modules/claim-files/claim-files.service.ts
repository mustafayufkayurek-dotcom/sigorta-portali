import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException, Optional, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import {
  applyClaimFileListScope,
  assertClaimFileAccess,
  mergeWhereAnd,
  normalizeRequestUser,
} from '@/common/helpers/claim-file-scope.helper';
import { canViewFileFinancials, normalizeFinancialVisibilityConfig, resolveFinancialVisibilityConfig, canManageFinancialVisibility } from '@/common/helpers/financial-visibility.helper';
import {
  HASAR_TESPIT_BEDEL_LOG_KIND,
  canSeeHasarTespitBedel,
  generalMailboxesFromContactInfos,
  isAcilInspectionPhotoNotes,
} from '@sigorta/shared';
import {
  claimFileChannelCreateFields,
  claimChannelFirmLabel,
  formatClaimNotificationAt,
  hasarTespitIlkMuhatap,
  HASAR_TESPIT_REPORT_SENT_STATUSES,
  isInspectionServiceKind,
  normalizeClaimNotificationDate,
  optionalClaimChannelCustomerId,
  CLAIM_LIST_PAGE_MAX,
  claimFileWhereForHizmet,
  claimFileWhereForMusteriKaynak,
  claimServiceKindFromConsultancyType,
  CONSULTANCY_SERVICE_FAMILY,
  departmentCodeForNewClaim,
  filterStaffByFileArea,
  HASAR_TESPIT_SERVICE_CODE,
  HASAR_TESPIT_SERVICE_NAME,
  INSPECTOR_ALREADY_ASSIGNED_MESSAGE,
  isHasarTespitClaim,
  isHasarTespitConsultancyType,
  OFFICE_SETTINGS_CATALOG_LIMIT,
  parseClaimServiceKind,
  buildClaimFileListSearchWhere,
  claimMailRouteJson,
  parseClaimMailRoute,
  resolveClaimMailRoute,
  findHizmetKarti,
  hizmetKartiCodeForClaim,
  hizmetRequiredPartyMessage,
  missingHizmetRequiredParty,
  customerContactCopyEmails,
  readOpenAddressPlace,
  resolveDigitalApprovalInsuredPhone,
  isUsableOutboundEmail,
  MISSING_EMAIL_SKIP_LOG,
} from '@sigorta/shared';
import { loadHizmetKartlari } from '@/common/hizmet-karti-store';
import { sanitizeSearchQuery } from '@/common/security/sanitize-search';
import { ClaimEventEmailService } from '@/modules/notifications/email/claim-event-email.service';
import { EmailService } from '@/modules/notifications/email/email.service';
import {
  buildFileClosureEmailHtml,
  buildFileClosureEmailPlaintext,
  closureCardGreeting,
  customerFirmTitle,
  isMeridyenInternalMailbox,
  type FileClosureAudience,
} from '@/modules/notifications/email/file-closure-email.template';
import { SmsService } from '@/modules/notifications/sms/sms.service';
import { MessageTemplateService, TEMPLATE_TYPES } from '@/modules/notifications/sms/message-template.service';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { CacheService } from '@/cache/cache.service';
import { ClaimResponsibilitiesService } from '@/modules/claim-responsibilities/claim-responsibilities.service';
import { OperationalAccessGrantsService } from '@/modules/operational-access-grants/operational-access-grants.service';
import { VendorIntelligenceProfileService } from '@/modules/vendor-intelligence-profile/vendor-intelligence-profile.service';
import { SurveysService } from '@/modules/surveys/surveys.service';
import {
  findClaimFileIdByCompactFileNo,
  findEmergencyCaseIdByCompactFileNo,
} from '@/common/utils/file-no-helpers';
import { buildWhatsAppMeUrl, normalizeWhatsAppPhone } from '@/common/utils/whatsapp-phone';
import { toTitleCaseTR } from '@/common/utils/text-helpers';
import { PROVINCES } from '@/common/data/turkey-locations';
import {
  buildVendorNearbyWhere,
  buildSupplierFallbackWhere,
  normalizeLocationLabel,
  resolveProvinceDistrictIds,
} from './vendor-area-match.util';
import { mergeAssignableStaffWithDelegates } from './assignable-file-owners';
import { resolveInsuranceCompanyIdsForCustomer } from '@/modules/customers/customer-file-stats';
import { resolveCityDistrictFromAddress } from '@/modules/operation-inbox/inbound-location.util';
import { ihbarCustomerSubjectLabel } from '@/modules/notifications/email/email.template';
import {
  buildHasarTespitAcilisEmailHtml,
  hasarTespitAcilisSubject,
} from '@/modules/notifications/email/hasar-tespit-acilis-email';
import {
  claimFileSubjectName,
  preserveChosenFileSubject,
  resolveClaimSubjectIdByLabel,
  sanitizeInboundLossType,
} from '@/common/helpers/ihbar-konusu.helper';
import { resolveDepartmentFileSubjectByLabel, settingsDefinedFileSubjectName } from '@/common/helpers/dosya-konusu.helper';
import {
  APPROVAL_WAITING_REPORT_STATUSES,
  claimStatusProductLabel,
  overlayClaimStatusProductName,
  CLOSED_CLAIM_STATUS_CODES,
  FINANCE_TRANSFER_STATUS_CODES,
  deriveOperationStage,
  deriveOperationStageId,
  hasarProductStageClaimWhere,
  hoursSince,
  isHasarWorkloadOpenStage,
  tallyHasarOperationKpis,
  tallyAcilOperationKpis,
  isApproval72hExceeded,
  buildApproval72hReminderRecipients,
  buildApproval72hOwnerDialogMessage,
  filterConfirmedApproval72hEmails,
  APPROVAL_72H_OWNER_PROMPT_TITLE,
  APPROVAL_72H_FROM_DISPLAY_NAME,
  APPROVAL_72H_REMINDER_SENT_TYPE,
  isApprovalWaitingReport,
  resolveOperationStatusLabel,
  SUPPLIER_CANNOT_BE_INSPECTOR_MESSAGE,
  supplierAssignConflictMessage,
  supplierAssignConflicts,
  vendorPaidFromOutgoingStatuses,
  parseCollectionParty,
  canToggleCollectionPartyLock,
  isCollectionPartyChangeBlocked,
  hasarOfficeCloseMissing,
  hasarCancelReasonOk,
  parseHasarKapanisButce,
  type OperationPreset,
  type VerbalManualDecision,
} from '@sigorta/shared';

const APPROVED_REPAIR_REPORT_STATUSES = ['approved', 'externally_approved'] as const;
const APPROVAL_72H_MS = 72 * 60 * 60 * 1000;

const LATEST_REPAIR_REPORT_SELECT = {
  id: true,
  claimFileId: true,
  reportNo: true,
  status: true,
  totalSalesAmount: true,
  totalSupplierCost: true,
  grossProfit: true,
  grossMarginPct: true,
  updatedAt: true,
  inspectorName: true,
  expertOffice: { select: { id: true, companyName: true } },
} as const;

function formatLatestRepairReport(report: {
  id: string;
  reportNo: string;
  status: string;
  totalSalesAmount: number;
  totalSupplierCost: number;
  grossProfit: number;
  grossMarginPct: number;
  updatedAt: Date;
  inspectorName?: string | null;
  expertOffice?: { id: string; companyName: string | null } | null;
}) {
  return {
    id: report.id,
    reportNo: report.reportNo,
    status: report.status,
    totalSalesAmount: report.totalSalesAmount,
    totalSupplierCost: report.totalSupplierCost,
    grossProfit: report.grossProfit,
    grossMarginPct: report.grossMarginPct,
    updatedAt: report.updatedAt,
    inspectorName: report.inspectorName ?? null,
    expertOffice: report.expertOffice ?? null,
  };
}

type LatestRepairReportRow = {
  id: string;
  claimFileId: string;
  reportNo: string;
  status: string;
  totalSalesAmount: number;
  totalSupplierCost: number;
  grossProfit: number;
  grossMarginPct: number;
  updatedAt: Date;
};

function pickPreferredRepairReport(reports: LatestRepairReportRow[]): LatestRepairReportRow | null {
  if (!reports.length) return null;
  const approved = reports.find((r) =>
    (APPROVED_REPAIR_REPORT_STATUSES as readonly string[]).includes(r.status),
  );
  return approved ?? reports[0];
}

/** updatedAt desc sırasındaki ilk kayıt = en güncel rapor (durum etiketi için). */
function pickNewestRepairReportsByClaim(
  reports: LatestRepairReportRow[],
): Map<string, LatestRepairReportRow> {
  const newest = new Map<string, LatestRepairReportRow>();
  for (const report of reports) {
    if (!newest.has(report.claimFileId)) newest.set(report.claimFileId, report);
  }
  return newest;
}

function pickPreferredRepairReportsByClaim(
  reports: LatestRepairReportRow[],
): Map<string, LatestRepairReportRow> {
  const byClaim = new Map<string, LatestRepairReportRow[]>();
  for (const report of reports) {
    const list = byClaim.get(report.claimFileId) ?? [];
    list.push(report);
    byClaim.set(report.claimFileId, list);
  }
  const result = new Map<string, LatestRepairReportRow>();
  for (const [claimId, claimReports] of byClaim) {
    const picked = pickPreferredRepairReport(claimReports);
    if (picked) result.set(claimId, picked);
  }
  return result;
}

// Valid forward transitions for each status code
const STATUS_TRANSITIONS: Record<string, string[]> = {
  new: ['in_progress', 'cancelled'],
  in_progress: ['pending_info', 'inspection', 'completed', 'cancelled'],
  pending_info: ['in_progress', 'cancelled'],
  inspection: ['in_progress', 'completed', 'cancelled'],
  completed: ['closed'],
  cancelled: [],
  closed: [],
};

const STATUS_CODE_LABELS: Record<string, string> = {
  SUPPLIER_ASSIGNED: 'Tedarikçi Atandı',
  APPOINTMENT_SCHEDULED: 'Randevu Planlandı',
  INSPECTION_DONE: 'Tespit Yapıldı',
  COST_REPORT_SUBMITTED: 'Maliyet Raporu Gönderildi',
};

const STATUS_CODE_COLORS: Record<string, string> = {
  SUPPLIER_ASSIGNED: '#8B5CF6',
  APPOINTMENT_SCHEDULED: '#3B82F6',
  INSPECTION_DONE: '#F59E0B',
  COST_REPORT_SUBMITTED: '#10B981',
};

function isFieldStaffRole(roleCode?: string | null): boolean {
  return String(roleCode ?? '').trim().toLowerCase() === 'field_staff';
}

@Injectable()
export class ClaimFilesService {
  private readonly logger = new Logger(ClaimFilesService.name);

  constructor(
    private prisma: PrismaService,
    private cache: CacheService,
    private readonly auditLogsService: AuditLogsService,
    @Optional() private readonly claimEventEmail?: ClaimEventEmailService,
    @Optional() private readonly emailService?: EmailService,
    @Optional() private readonly smsService?: SmsService,
    @Optional() private readonly templateService?: MessageTemplateService,
    @Optional() private readonly claimResponsibilities?: ClaimResponsibilitiesService,
    @Optional() private readonly operationalAccessGrants?: OperationalAccessGrantsService,
    @Optional() private readonly vendorProfile?: VendorIntelligenceProfileService,
    @Optional() private readonly surveys?: SurveysService,
  ) {}

  private async ensureHasarTespitServiceType() {
    const existing = await this.prisma.serviceType.findFirst({
      where: {
        OR: [{ code: HASAR_TESPIT_SERVICE_CODE }, { name: HASAR_TESPIT_SERVICE_NAME }],
      },
    });
    if (existing) {
      if (
        existing.family === CONSULTANCY_SERVICE_FAMILY
        && existing.code === HASAR_TESPIT_SERVICE_CODE
        && existing.isSystem
        && existing.isActive
      ) {
        return existing;
      }
      return this.prisma.serviceType.update({
        where: { id: existing.id },
        data: {
          name: HASAR_TESPIT_SERVICE_NAME,
          family: CONSULTANCY_SERVICE_FAMILY,
          code: HASAR_TESPIT_SERVICE_CODE,
          isSystem: true,
          isActive: true,
        },
      });
    }
    return this.prisma.serviceType.create({
      data: {
        name: HASAR_TESPIT_SERVICE_NAME,
        family: CONSULTANCY_SERVICE_FAMILY,
        code: HASAR_TESPIT_SERVICE_CODE,
        isSystem: true,
        isActive: true,
        sortOrder: 1,
      },
    });
  }

  private async resolveConsultancyServiceType(input: {
    serviceKind: ReturnType<typeof parseClaimServiceKind>;
    consultancyServiceTypeId?: unknown;
  }) {
    const requestedId = typeof input.consultancyServiceTypeId === 'string'
      ? input.consultancyServiceTypeId.trim()
      : '';
    if (input.serviceKind === 'repair') {
      return { serviceKind: input.serviceKind, consultancyServiceTypeId: null as string | null };
    }
    const tespi = await this.ensureHasarTespitServiceType();
    if (requestedId) {
      const row = await this.prisma.serviceType.findFirst({
        where: { id: requestedId, family: CONSULTANCY_SERVICE_FAMILY, isActive: true },
      });
      if (!row) throw new BadRequestException('Danışmanlık hizmet türü bulunamadı');
      return {
        serviceKind: claimServiceKindFromConsultancyType(row),
        consultancyServiceTypeId: row.id,
      };
    }
    if (input.serviceKind === 'inspection') {
      return { serviceKind: 'inspection' as const, consultancyServiceTypeId: tespi.id };
    }
    throw new BadRequestException('Danışmanlık hizmet türü zorunludur');
  }

  private isFinanceLikeRole(roleCode: string | null | undefined): boolean {
    const code = String(roleCode ?? '').trim().toLowerCase();
    return code === 'finance' || code === 'finans' || code === 'accountant';
  }

  private async assertHasarFileMutationAllowed(requestingUser?: {
    id?: string;
    userId?: string;
    roleCode?: string | null;
    role?: { code?: string };
  }) {
    const roleCode = requestingUser?.roleCode ?? requestingUser?.role?.code;
    if (!this.isFinanceLikeRole(roleCode)) return;
    const userId = requestingUser?.id ?? requestingUser?.userId;
    if (!userId || !this.operationalAccessGrants) {
      throw new ForbiddenException('Hasar dosyasında işlem için Hasar vekaleti gerekir');
    }
    const allowed = await this.operationalAccessGrants.hasFunctionDelegation(userId, 'hasar');
    if (!allowed) {
      throw new ForbiddenException('Hasar dosyasında işlem için Hasar vekaleti gerekir');
    }
  }

  private async resolveHasarDepartmentId(): Promise<string | null> {
    return (
      (await this.resolveDepartmentIdByCode('HASAR_ONARIM'))
      ?? (await this.resolveDepartmentIdByCode('hasar-onarim'))
    );
  }

  private async resolveDepartmentIdByCode(code: string): Promise<string | null> {
    const folded = code.trim();
    if (!folded) return null;
    const active = await this.prisma.department.findFirst({
      where: { status: 'active', code: { equals: folded, mode: 'insensitive' } },
      select: { id: true },
    });
    if (active) return active.id;
    const any = await this.prisma.department.findFirst({
      where: { code: { equals: folded, mode: 'insensitive' } },
      select: { id: true },
    });
    return any?.id ?? null;
  }

  private async ensureOzelMusteriInsuranceCompanyId(): Promise<string> {
    const existing = await this.prisma.insuranceCompany.findFirst({
      where: { OR: [{ code: 'OZEL-MUSTERI' }, { name: 'Özel Müşteri' }] },
      select: { id: true },
    });
    if (existing) return existing.id;
    const created = await this.prisma.insuranceCompany.create({
      data: { code: 'OZEL-MUSTERI', name: 'Özel Müşteri', status: 'active' },
    });
    return created.id;
  }

  private async notifyHasarOfficeOwnerAssigned(params: {
    actorId?: string | null;
    previousOfficeUserId?: string | null;
    officeUser?: {
      id: string;
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
    } | null;
    fileNo: string;
    customerName: string;
    claimFileId: string;
    insuranceCompanyName?: string | null;
    fileSubject?: string | null;
    insuredName?: string | null;
    city?: string | null;
    district?: string | null;
    address?: string | null;
    notificationAt?: Date | string | null;
    fileCreatedAt?: Date | string | null;
    brokerName?: string | null;
    agencyName?: string | null;
    expertOfficeShortName?: string | null;
    ihbarCustomerName?: string | null;
    /** Dosya sorumlusu değişince, işlemi yapan yeni sorumlu da mail alır. */
    forceNewOwner?: boolean;
  }) {
    if (!this.claimEventEmail) return;
    const u = params.officeUser;
    if (!u?.id || !u.email) return;
    if (params.previousOfficeUserId && params.previousOfficeUserId === u.id) return;
    if (!params.forceNewOwner && params.actorId && params.actorId === u.id) return;
    const name = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim();
    let assignedByJobTitle: string | null = null;
    if (params.actorId) {
      const actor = await this.prisma.user.findUnique({
        where: { id: params.actorId },
        select: { jobTitle: true },
      });
      assignedByJobTitle = actor?.jobTitle ?? null;
    }
    void this.claimEventEmail.onClaimAssigned({
      recipientEmail: u.email,
      recipientUserId: u.id,
      fileNo: params.fileNo,
      customer: params.customerName,
      assigneeName: name,
      claimFileId: params.claimFileId,
      insuranceCompanyName: params.insuranceCompanyName,
      fileSubject: params.fileSubject,
      insuredName: params.insuredName,
      city: params.city,
      district: params.district,
      address: params.address,
      notificationAt: params.notificationAt,
      fileCreatedAt: params.fileCreatedAt,
      brokerName: params.brokerName,
      agencyName: params.agencyName,
      expertOfficeShortName: params.expertOfficeShortName,
      ihbarCustomerName: params.ihbarCustomerName,
      assignedByJobTitle,
    });
  }

  private async notifyClaimFileInfoUpdated(params: {
    user?: {
      id: string;
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
    } | null;
    fileNo: string;
    customerName: string;
    claimFileId: string;
    insuranceCompanyName?: string | null;
    fileSubject?: string | null;
    insuredName?: string | null;
    city?: string | null;
    district?: string | null;
    address?: string | null;
    priority?: string | null;
    ownerName?: string | null;
    expertOfficeShortName?: string | null;
    notificationAt?: Date | string | null;
    fileCreatedAt?: Date | string | null;
    brokerName?: string | null;
    agencyName?: string | null;
  }) {
    if (!this.claimEventEmail) return;
    const user = params.user;
    if (!user?.id || !user.email) return;
    void this.claimEventEmail.onClaimFileInfoUpdated({
      recipientEmail: user.email,
      recipientUserId: user.id,
      fileNo: params.fileNo,
      customer: params.customerName,
      claimFileId: params.claimFileId,
      insuranceCompanyName: params.insuranceCompanyName,
      fileSubject: params.fileSubject,
      insuredName: params.insuredName,
      city: params.city,
      district: params.district,
      address: params.address,
      priority: params.priority,
      ownerName: params.ownerName,
      expertOfficeShortName: params.expertOfficeShortName,
      notificationAt: params.notificationAt,
      fileCreatedAt: params.fileCreatedAt,
      brokerName: params.brokerName,
      agencyName: params.agencyName,
    });
  }

  /** Bölge Hasar personeli: dosya sorumlusu başka olsa da bölge maili gider. İstisna yalnız konu. */
  private async notifyHasarRegionWatchers(params: {
    skipUserIds?: Array<string | null | undefined>;
    departmentId?: string | null;
    city?: string | null;
    district?: string | null;
    claimSubjectId?: string | null;
    claimSubjectName?: string | null;
    fileNo: string;
    claimFileId: string;
    customerLongName: string;
    insuranceCompanyName?: string | null;
    insuredName?: string | null;
    address?: string | null;
    notificationAt?: Date | string | null;
    fileCreatedAt?: Date | string | null;
    brokerName?: string | null;
    agencyName?: string | null;
    expertOfficeShortName?: string | null;
    ihbarCustomerName?: string | null;
  }) {
    if (!this.claimEventEmail || !this.claimResponsibilities) return;
    const city = params.city?.trim();
    if (!city) return;
    const departmentId = params.departmentId?.trim() || (await this.resolveHasarDepartmentId()) || '';
    if (!departmentId) return;
    const skip = new Set(
      (params.skipUserIds ?? []).map((id) => String(id ?? '').trim()).filter(Boolean),
    );
    const watchers = await this.claimResponsibilities.findMatchingResponsibleUsers({
      departmentId,
      city,
      district: params.district?.trim() || undefined,
      claimSubjectId: params.claimSubjectId ?? undefined,
      claimSubjectName: params.claimSubjectName ?? undefined,
    });
    for (const watcher of watchers) {
      if (!watcher.id || skip.has(watcher.id) || !watcher.email) continue;
      skip.add(watcher.id);
      void this.claimEventEmail.onNewClaimFile({
        recipientEmail: watcher.email,
        recipientUserId: watcher.id,
        fileNo: params.fileNo,
        claimFileId: params.claimFileId,
        customerLongName: params.customerLongName,
        insuranceCompanyName: params.insuranceCompanyName,
        fileSubject: params.claimSubjectName,
        insuredName: params.insuredName,
        city: params.city,
        district: params.district,
        address: params.address,
        notificationAt: params.notificationAt,
        fileCreatedAt: params.fileCreatedAt,
        brokerName: params.brokerName,
        agencyName: params.agencyName,
        expertOfficeShortName: params.expertOfficeShortName,
        ihbarCustomerName: params.ihbarCustomerName,
      });
      void this.createInAppNotification({
        userId: watcher.id,
        type: 'file_assignment',
        title: 'Yeni Dosya Atandı',
        body: `Bölge dosyası: ${params.fileNo} - ${params.customerLongName}`,
        relatedEntityId: params.claimFileId,
      });
    }
  }

  private async fallbackHasarOfficeUserId(): Promise<string | null> {
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: 'hasar@safranbh.com', mode: 'insensitive' },
        status: 'active',
      },
      select: { id: true },
    });
    return user?.id ?? null;
  }

  private async userMatchesInsuranceScope(userId: string, insuranceCompanyId: string): Promise<boolean> {
    const scopes = await this.getInsuranceScopes(userId);
    if (scopes.length === 0) return true;
    return scopes.includes(insuranceCompanyId);
  }

  /** Eksper portal ihbarında ofis sorumlusu: önce sorumluluk kuralı, yoksa hasar@ yedeği. */
  private async resolveExpertPortalOfficeUserId(params: {
    insuranceCompanyId: string;
    city?: string;
    district?: string;
    departmentId?: string | null;
    claimSubjectId?: string | null;
  }): Promise<{ officeUserId: string | null; departmentId: string | null }> {
    let departmentId = params.departmentId ?? null;
    if (!departmentId) {
      departmentId = await this.resolveHasarDepartmentId();
    }

    const city = params.city?.trim() || 'Belirtilmemiş';
    const district = params.district?.trim() || undefined;

    if (departmentId && this.claimResponsibilities) {
      const responsible = await this.claimResponsibilities.findResponsibleUser({
        departmentId,
        city,
        district,
        claimSubjectId: params.claimSubjectId ?? undefined,
      });
      if (responsible?.id && await this.userMatchesInsuranceScope(responsible.id, params.insuranceCompanyId)) {
        return { officeUserId: responsible.id, departmentId };
      }
    }

    const fallbackId = await this.fallbackHasarOfficeUserId();
    if (fallbackId && await this.userMatchesInsuranceScope(fallbackId, params.insuranceCompanyId)) {
      return { officeUserId: fallbackId, departmentId };
    }

    return { officeUserId: null, departmentId };
  }

  private async createInAppNotification(params: {
    userId: string;
    type: string;
    title: string;
    body: string;
    relatedEntityId?: string;
  }): Promise<void> {
    try {
      await this.prisma.notification.create({
        data: {
          userId: params.userId,
          type: params.type,
          title: params.title,
          body: params.body,
          channel: 'in_app',
          status: 'unread',
          relatedEntityType: params.relatedEntityId ? 'claim_file' : null,
          relatedEntityId: params.relatedEntityId ?? null,
        },
      });
    } catch (err: any) {
      this.logger.warn(`[ClaimFiles] In-app bildirim oluşturulamadı: ${err?.message}`);
    }
  }

  async findStatuses() {
    const rows = await this.prisma.claimStatus.findMany({
      orderBy: { sequenceNo: 'asc' },
    });
    return rows.map((row) => ({
      ...row,
      name: claimStatusProductLabel(row.code),
    }));
  }

  /**
   * Müşteri detay sayfası için zorunlu customerId kapsamlı liste.
   * Generic GET /claim-files yerine bu metot kullanılmalıdır.
   */
  async findAllForCustomer(
    customerId: string,
    params?: {
      page?: number;
      limit?: number;
      statusId?: string;
      insuranceCompanyId?: string;
      assignedFieldUserId?: string;
      assignedOfficeUserId?: string;
      assignedAdjusterId?: string;
      insuranceCompanyIds?: string[];
      invoiceStatus?: string;
      repairReportStatus?: string;
    },
    requestingUser?: { id: string; roleCode: string },
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        taxNumber: true,
        companyName: true,
        fullName: true,
        shortName: true,
        subType: true,
      },
    });
    if (!customer) {
      throw new NotFoundException('Müşteri bulunamadı');
    }

    const linkedInsuranceCompanyIds = await resolveInsuranceCompanyIdsForCustomer(
      this.prisma,
      customer,
    );

    return this.findAll(
      { ...params, customerId, linkedInsuranceCompanyIds },
      requestingUser,
    );
  }

  private startOfUtcDay(dateStr?: string): Date {
    if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return new Date(`${dateStr}T00:00:00.000Z`);
    }
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }

  private endOfUtcDay(dateStr?: string): Date {
    const start = this.startOfUtcDay(dateStr);
    return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  }

  /** İstanbul takvim günü — canlı sunucu UTC olsa da "bugün" operasyon gününe hizalı. */
  private istanbulDayRange(now = new Date()): { from: Date; to: Date; dateKey: string } {
    const dateKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    // Türkiye sabit UTC+3 (yaz saati yok)
    const from = new Date(`${dateKey}T00:00:00+03:00`);
    const to = new Date(`${dateKey}T23:59:59.999+03:00`);
    return { from, to, dateKey };
  }

  private parseSort(sort?: string): Record<string, 'asc' | 'desc'> {
    const raw = String(sort ?? 'createdAt:desc').trim();
    const [fieldRaw, dirRaw] = raw.split(':');
    const dir = dirRaw === 'asc' ? 'asc' : 'desc';
    const field = fieldRaw === 'lossDate' ? 'incidentDate' : fieldRaw;
    const allowed = new Set(['createdAt', 'updatedAt', 'fileNo', 'notificationDate', 'incidentDate', 'priority']);
    if (!allowed.has(field)) return { createdAt: 'desc' };
    return { [field]: dir };
  }

  private applyOpsPresetWhere(
    baseWhere: Record<string, unknown>,
    preset: OperationPreset | string | undefined,
    requestingUser?: { id: string; roleCode: string },
  ): void {
    if (!preset) return;
    const now = new Date();
    const seventyTwoAgo = new Date(now.getTime() - APPROVAL_72H_MS);
    const awaitingReport = {
      some: { status: { in: [...APPROVAL_WAITING_REPORT_STATUSES] } },
    };

    switch (preset) {
      case 'approval_pending':
      case 'report_approval':
        baseWhere.repairReports = awaitingReport;
        break;
      case 'approval_72h':
        baseWhere.repairReports = {
          some: {
            status: { in: [...APPROVAL_WAITING_REPORT_STATUSES] },
            updatedAt: { lte: seventyTwoAgo },
          },
        };
        break;
      case 'report_writing':
        // Reddedilen raporlar bu kovaya girmez — durum etiketi «Reddedildi»
        baseWhere.OR = [
          {
            AND: [
              { currentStatus: { code: 'budget_preparing' } },
              { NOT: { repairReports: { some: { status: { in: ['rejected', 'externally_rejected'] } } } } },
            ],
          },
          { repairReports: { some: { status: 'draft' } } },
        ];
        break;
      case 'finance_transfer':
        baseWhere.currentStatus = { code: { in: [...FINANCE_TRANSFER_STATUS_CODES] } };
        break;
      case 'delay_risk':
        baseWhere.OR = [
          { slaDueAt: { lt: now } },
          {
            repairReports: {
              some: {
                status: { in: [...APPROVAL_WAITING_REPORT_STATUSES] },
                updatedAt: { lte: seventyTwoAgo },
              },
            },
          },
        ];
        break;
      case 'opened_today': {
        const { from, to } = this.istanbulDayRange();
        baseWhere.createdAt = { gte: from, lte: to };
        break;
      }
      case 'assigned_to_me':
        if (requestingUser?.id) {
          baseWhere.OR = [
            { assignedOfficeUserId: requestingUser.id },
            { assignedFieldUserId: requestingUser.id },
            { currentResponsibleUserId: requestingUser.id },
          ];
        }
        break;
      case 'urgent':
        baseWhere.priority = { in: ['urgent', 'high', 'acil'] };
        break;
      case 'open':
        baseWhere.currentStatus = { isClosedState: false };
        break;
      case 'closed':
        baseWhere.currentStatus = { isClosedState: true };
        break;
      default:
        break;
    }
  }

  async findAll(params?: {
    page?: number;
    limit?: number;
    customerId?: string;
    statusId?: string;
    statusCode?: string;
    insuranceCompanyId?: string;
    assignedFieldUserId?: string;
    assignedOfficeUserId?: string;
    assignedAdjusterId?: string;
    insuranceCompanyIds?: string[];
    assistantCustomerIds?: string[];
    linkedInsuranceCompanyIds?: string[];
    invoiceStatus?: string;
    repairReportStatus?: string;
    dateFrom?: string;
    dateTo?: string;
    slaExceeded?: string | boolean;
    sort?: string;
    opsPreset?: string;
    search?: string;
    hizmet?: string;
    kaynak?: string;
  }, requestingUser?: { id: string; roleCode: string; vendorId?: string | null }) {
    const page = Number(params?.page) || 1;
    const limit = Math.min(Math.max(Number(params?.limit) || 20, 1), CLAIM_LIST_PAGE_MAX);
    const skip = (page - 1) * limit;

    const baseWhere: Record<string, unknown> = {};
    if (params?.customerId && params.linkedInsuranceCompanyIds?.length) {
      baseWhere.OR = [
        { customerId: params.customerId },
        { insuranceCompanyId: { in: params.linkedInsuranceCompanyIds } },
      ];
    } else if (params?.customerId) {
      baseWhere.customerId = params.customerId;
    }
    if (params?.statusId) baseWhere.currentStatusId = params.statusId;
    if (params?.insuranceCompanyId) baseWhere.insuranceCompanyId = params.insuranceCompanyId;
    if (params?.assignedFieldUserId) baseWhere.assignedFieldUserId = params.assignedFieldUserId;
    if (params?.assignedOfficeUserId) baseWhere.assignedOfficeUserId = params.assignedOfficeUserId;
    if (params?.assignedAdjusterId && requestingUser?.roleCode !== 'expert') {
      baseWhere.assignedAdjusterId = params.assignedAdjusterId;
    }
    if (params?.insuranceCompanyIds?.length) {
      baseWhere.insuranceCompanyId = { in: params.insuranceCompanyIds };
    }
    if (params?.assistantCustomerIds?.length) {
      baseWhere.customerId = { in: params.assistantCustomerIds };
    }
    if (params?.invoiceStatus) {
      if (params.invoiceStatus === 'none') {
        baseWhere.invoices = { none: {} };
      } else {
        baseWhere.invoices = { some: { status: params.invoiceStatus } };
      }
    }
    if (params?.repairReportStatus) {
      baseWhere.repairReports = { some: { status: params.repairReportStatus } };
    }
    const hizmetWhere = claimFileWhereForHizmet(params?.hizmet);
    if (hizmetWhere) {
      const prevAnd = baseWhere.AND;
      const extra = Array.isArray(prevAnd) ? prevAnd : prevAnd ? [prevAnd] : [];
      baseWhere.AND = [...extra, hizmetWhere];
    }
    const kaynakWhere = claimFileWhereForMusteriKaynak(params?.kaynak);
    if (kaynakWhere) Object.assign(baseWhere, kaynakWhere);

    const statusCode = String(params?.statusCode ?? '').trim();
    const statusCodeLower = statusCode.toLowerCase();
    if (statusCodeLower === 'open') {
      // Kapalı olmayan tüm operasyon durumları (pre_review vb.) — tek koda fuzzy bağlanmaz
      baseWhere.currentStatus = { isClosedState: false };
    } else if (statusCodeLower === 'closed') {
      baseWhere.currentStatus = { isClosedState: true };
    } else if (statusCode.includes(',')) {
      const codes = statusCode
        .split(',')
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean);
      const stageWhere = hasarProductStageClaimWhere(codes);
      if (stageWhere) {
        const prevAnd = baseWhere.AND;
        const extra = Array.isArray(prevAnd) ? prevAnd : prevAnd ? [prevAnd] : [];
        baseWhere.AND = [...extra, stageWhere];
      } else if (codes.length) {
        baseWhere.currentStatus = { code: { in: codes } };
      }
    } else if (statusCode) {
      baseWhere.currentStatus = { code: statusCodeLower };
    }

    if (params?.dateFrom || params?.dateTo) {
      const createdAt: Record<string, Date> = {};
      if (params.dateFrom) createdAt.gte = this.startOfUtcDay(params.dateFrom);
      if (params.dateTo) createdAt.lte = this.endOfUtcDay(params.dateTo);
      baseWhere.createdAt = createdAt;
    }

    const slaFlag = params?.slaExceeded === true || params?.slaExceeded === 'true' || params?.slaExceeded === '1';
    if (slaFlag) {
      baseWhere.slaDueAt = { lt: new Date() };
    }

    const searchQ = sanitizeSearchQuery(params?.search);
    if (searchQ) {
      const prevAnd = baseWhere.AND;
      const extra = Array.isArray(prevAnd) ? prevAnd : prevAnd ? [prevAnd] : [];
      baseWhere.AND = [...extra, buildClaimFileListSearchWhere(searchQ)];
    }

    this.applyOpsPresetWhere(baseWhere, params?.opsPreset, requestingUser);

    const normalizedUser = normalizeRequestUser(requestingUser);
    let scopedWhere: Record<string, unknown> = { ...baseWhere };
    if (normalizedUser && this.operationalAccessGrants?.isDelegationScopedRole(normalizedUser.roleCode)) {
      const delegationWhere = await this.operationalAccessGrants.buildClaimFileDelegationScope(
        normalizedUser.id,
        normalizedUser.roleCode,
      );
      scopedWhere = mergeWhereAnd(scopedWhere, delegationWhere);
    }

    const expertOfficeCustomerIds =
      normalizedUser?.roleCode === 'expert' || normalizedUser?.roleCode === 'adjuster'
        ? await this.getExpertOfficeCustomerIds(normalizedUser.id)
        : normalizedUser?.roleCode === 'broker_user'
          ? await this.getBrokerOfficeCustomerIds(normalizedUser.id)
          : undefined;

    let where = applyClaimFileListScope(
      scopedWhere,
      normalizedUser,
      params?.insuranceCompanyIds,
      params?.assistantCustomerIds,
      expertOfficeCustomerIds,
    ) as Record<string, unknown>;

    if (statusCodeLower === 'open' && params?.assignedOfficeUserId) {
      const excludedIds = await this.claimFileIdsNotWorkloadOpen(where);
      if (excludedIds.length) {
        where = mergeWhereAnd(where, { id: { notIn: excludedIds } });
      }
    }

    const orderBy = this.parseSort(params?.sort);

    // select: yerel DB’de henüz migrate edilmemiş skaler kolonlara (ör. assigned_inspector_vendor_id) dayanmamak için
    const [data, total] = await Promise.all([
      this.prisma.claimFile.findMany({
        where: where as any,
        skip,
        take: limit,
        select: {
          id: true,
          fileNo: true,
          claimNo: true,
          policyNo: true,
          insuredName: true,
          insuredPhone: true,
          priority: true,
          lossType: true,
          productBranch: true,
          sourceChannel: true,
          serviceKind: true,
          mailRouteJson: true,
          consultancyServiceType: { select: { code: true, name: true } },
          notificationDate: true,
          incidentDate: true,
          createdAt: true,
          updatedAt: true,
          lastActivityAt: true,
          statusChangedAt: true,
          slaDueAt: true,
          invoicedAmount: true,
          insuranceCompany: { select: { id: true, name: true, contactEmail: true } },
          channelAgencyCustomer: { select: { id: true, email: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true } },
          channelBrokerCustomer: { select: { id: true, email: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true } },
          channelExpertCustomer: { select: { id: true, email: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true } },
          currentStatus: { select: { id: true, code: true, name: true, color: true } },
          propertyAddress: { select: { city: true, district: true, addressLine: true } },
          customer: {
            select: {
              id: true,
              shortName: true,
              fullName: true,
              companyName: true,
              firstName: true,
              lastName: true,
              email: true,
              entityType: true,
              subType: true,
            },
          },
          assignedBranch: { select: { id: true, name: true } },
          claimSubject: { select: { id: true, name: true } },
          departmentFileSubject: { select: { id: true, name: true } },
          assignedFieldUser: { select: { id: true, firstName: true, lastName: true, phone: true } },
          assignedOfficeUser: { select: { id: true, firstName: true, lastName: true, phone: true } },
          currentResponsibleUser: { select: { id: true, firstName: true, lastName: true, phone: true } },
          assignedAdjuster: {
            select: {
              id: true, firstName: true, lastName: true,
              adjuster: { select: { id: true, name: true, company: true } },
            },
          },
          /** Liste «Tedarikçi» sütunu — eksper (assignedAdjuster) değil */
          assignedSupplier: { select: { id: true, name: true } },
          supplierAssignments: {
            orderBy: [{ sortOrder: 'asc' as const }, { assignedAt: 'asc' as const }],
            take: 5,
            select: {
              vendorId: true,
              note: true,
              assignedAt: true,
              vendor: { select: { id: true, name: true } },
            },
          },
          statusHistory: {
            take: 1,
            orderBy: { changedAt: 'asc' },
            select: {
              changedAt: true,
              changedByUser: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  role: { select: { code: true, name: true } },
                },
              },
            },
          },
          invoices: {
            select: { id: true, status: true, invoiceType: true, totalAmount: true },
          },
        },
        orderBy,
      }),
      this.prisma.claimFile.count({ where: where as any }),
    ]);

    const dataWithReports = await this.attachLatestRepairReports(data);
    const dataWithExtra = await this.attachExtraRepair(dataWithReports);
    const enriched = await this.enrichOperationFields(dataWithExtra);
    const withInspection = await this.enrichInspectionStatus(enriched);
    const withVendorPay = await this.attachVendorPaid(withInspection);

    return {
      data: withVendorPay,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Liste Ödemeler sütunu — giden tedarikçi ödemesi; vade yok. */
  private async attachVendorPaid<T extends { id: string }>(
    claims: T[],
  ): Promise<Array<T & { vendorPaid: boolean | null }>> {
    if (claims.length === 0) {
      return claims.map((c) => ({ ...c, vendorPaid: null }));
    }
    const rows = await this.prisma.payment.findMany({
      where: {
        claimFileId: { in: claims.map((c) => c.id) },
        paymentType: 'outgoing',
        payerType: 'vendor',
        status: { in: ['pending', 'completed'] },
      },
      select: { claimFileId: true, status: true },
    });
    const byFile = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.claimFileId) continue;
      const list = byFile.get(row.claimFileId) ?? [];
      list.push(row.status);
      byFile.set(row.claimFileId, list);
    }
    return claims.map((c) => ({
      ...c,
      vendorPaid: vendorPaidFromOutgoingStatuses(byFile.get(c.id) ?? []),
    }));
  }

  /**
   * Saha liste/detay: Tespit Yapıldı + tarih (migration yok).
   * Kaynak: INSPECTION_DONE activity → inspection note → statusChangedAt (status hâlâ INSPECTION_DONE).
   */
  private async enrichInspectionStatus<
    T extends {
      id: string;
      currentStatus?: { code?: string | null } | null;
      statusChangedAt?: Date | string | null;
    },
  >(rows: T[]): Promise<Array<T & { inspectionDone: boolean; inspectionDoneAt: string | null }>> {
    if (rows.length === 0) {
      return rows.map((r) => ({ ...r, inspectionDone: false, inspectionDoneAt: null }));
    }
    const ids = rows.map((r) => r.id);

    const [activities, notes] = await Promise.all([
      this.prisma.fileActivityLog.findMany({
        where: { claimFileId: { in: ids }, action: 'INSPECTION_DONE' },
        select: { claimFileId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.note.findMany({
        where: { claimFileId: { in: ids }, noteType: 'inspection' },
        select: { claimFileId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const activityAt = new Map<string, Date>();
    for (const a of activities) {
      if (!activityAt.has(a.claimFileId)) activityAt.set(a.claimFileId, a.createdAt);
    }
    const noteAt = new Map<string, Date>();
    for (const n of notes) {
      if (!noteAt.has(n.claimFileId)) noteAt.set(n.claimFileId, n.createdAt);
    }

    return rows.map((row) => {
      const fromActivity = activityAt.get(row.id) ?? null;
      const fromNote = noteAt.get(row.id) ?? null;
      const statusIsDone = (row.currentStatus?.code ?? '').toUpperCase() === 'INSPECTION_DONE';
      const fromStatus =
        statusIsDone && row.statusChangedAt
          ? row.statusChangedAt instanceof Date
            ? row.statusChangedAt
            : new Date(row.statusChangedAt)
          : null;

      const candidates = [fromActivity, fromNote, fromStatus].filter((d): d is Date => d != null);
      const doneAt =
        candidates.length > 0
          ? new Date(Math.max(...candidates.map((d) => d.getTime())))
          : null;
      const inspectionDone = doneAt != null || statusIsDone;

      return {
        ...row,
        inspectionDone,
        inspectionDoneAt: doneAt ? doneAt.toISOString() : null,
      };
    });
  }

  private async applyClaimFileDelegationScope(
    baseWhere: Record<string, unknown>,
    requestingUser?: { id: string; roleCode: string },
  ): Promise<Record<string, unknown>> {
    const normalizedUser = normalizeRequestUser(requestingUser);
    let where: Record<string, unknown> = { ...baseWhere };
    if (normalizedUser && this.operationalAccessGrants?.isDelegationScopedRole(normalizedUser.roleCode)) {
      const delegationWhere = await this.operationalAccessGrants.buildClaimFileDelegationScope(
        normalizedUser.id,
        normalizedUser.roleCode,
      );
      where = mergeWhereAnd(where, delegationWhere);
    }
    const expertOfficeCustomerIds =
      normalizedUser?.roleCode === 'expert' || normalizedUser?.roleCode === 'adjuster'
        ? await this.getExpertOfficeCustomerIds(normalizedUser.id)
        : normalizedUser?.roleCode === 'broker_user'
          ? await this.getBrokerOfficeCustomerIds(normalizedUser.id)
          : undefined;
    return applyClaimFileListScope(
      where,
      normalizedUser,
      undefined,
      undefined,
      expertOfficeCustomerIds,
    ) as Record<string, unknown>;
  }

  /** Listedeki Durum ile aynı: red / kapanış / iptal açık iş kuyruğuna girmez. */
  private async claimFileIdsNotWorkloadOpen(scopeWhere: Record<string, unknown>): Promise<string[]> {
    const rows = await this.prisma.claimFile.findMany({
      where: scopeWhere as any,
      select: {
        id: true,
        currentStatus: { select: { code: true } },
        repairReports: {
          orderBy: { updatedAt: 'desc' as const },
          take: 1,
          select: { status: true },
        },
        extraWorkItems: {
          where: { kind: 'extra_repair', status: { in: ['draft', 'approved'] } },
          take: 1,
          select: { id: true },
        },
      },
    });
    const verbalByClaim = await this.latestVerbalDecisions(rows.map((row) => row.id));
    const excluded: string[] = [];
    for (const row of rows) {
      const stageId = deriveOperationStageId({
        claimStatusCode: row.currentStatus?.code,
        reportStatus: row.repairReports[0]?.status ?? null,
        verbalDecision: verbalByClaim.get(row.id) ?? null,
        extraRepairOpen: row.extraWorkItems.length > 0,
        serviceKind: (row as { serviceKind?: string | null }).serviceKind,
      });
      if (!isHasarWorkloadOpenStage(stageId)) excluded.push(row.id);
    }
    return excluded;
  }

  private async countForOpsPreset(
    opsPreset: OperationPreset,
    requestingUser?: { id: string; roleCode: string },
    extraWhere: Record<string, unknown> = {},
  ): Promise<number> {
    const baseWhere: Record<string, unknown> = { ...extraWhere };
    this.applyOpsPresetWhere(baseWhere, opsPreset, requestingUser);
    const where = await this.applyClaimFileDelegationScope(baseWhere, requestingUser);
    return this.prisma.claimFile.count({ where: where as any });
  }

  /** Operasyon KPI — Hasar ve Acil kartları listedeki Durum etiketiyle aynı kuraldan sayılır. */
  async getOperationStats(
    requestingUser?: { id: string; roleCode: string; vendorId?: string | null },
    params?: { assignedOfficeUserId?: string; hizmet?: string; kaynak?: string },
  ) {
    const todayRange = this.istanbulDayRange();

    const extraWhere: Record<string, unknown> = {};
    if (
      requestingUser?.id
      && params?.assignedOfficeUserId
      && params.assignedOfficeUserId === requestingUser.id
    ) {
      extraWhere.assignedOfficeUserId = requestingUser.id;
    }

    let emergencyScope: Record<string, unknown> = {};
    if (
      requestingUser
      && this.operationalAccessGrants?.isDelegationScopedRole(requestingUser.roleCode)
    ) {
      emergencyScope = await this.operationalAccessGrants.buildEmergencyDelegationScope(
        requestingUser.id,
        requestingUser.roleCode,
      );
    }

    const claimScopeWhere = await this.applyClaimFileDelegationScope(extraWhere, requestingUser);
    // Kartlar listenin hizmet / müşteri kaynağı süzgeciyle aynı dosyaları sayar.
    const listFilters = [
      claimFileWhereForHizmet(params?.hizmet),
      claimFileWhereForMusteriKaynak(params?.kaynak),
    ].filter((w): w is Record<string, unknown> => Boolean(w));
    const stageWhere = listFilters.length
      ? { AND: [claimScopeWhere, ...listFilters] }
      : claimScopeWhere;

    const [
      stageRows,
      priorityUrgentClaims,
      financeTransfer,
      delayRisk,
      approval72h,
      emergencyRows,
    ] = await Promise.all([
      this.prisma.claimFile.findMany({
        where: stageWhere as any,
        select: {
          id: true,
          createdAt: true,
          currentStatus: { select: { code: true } },
          repairReports: {
            orderBy: { updatedAt: 'desc' as const },
            take: 1,
            select: { status: true },
          },
          extraWorkItems: {
            where: { kind: 'extra_repair', status: { in: ['draft', 'approved'] } },
            take: 1,
            select: { id: true },
          },
        },
      }),
      this.countForOpsPreset('urgent', requestingUser, extraWhere),
      this.countForOpsPreset('finance_transfer', requestingUser, extraWhere),
      this.countForOpsPreset('delay_risk', requestingUser, extraWhere),
      this.countForOpsPreset('approval_72h', requestingUser, extraWhere),
      this.prisma.emergencyCase.findMany({
        where: emergencyScope as any,
        select: { createdAt: true, status: true, notes: true },
      }),
    ]);

    const verbalByClaim = await this.latestVerbalDecisions(stageRows.map((row) => row.id));
    const stageTally = tallyHasarOperationKpis(
      stageRows.map((row) => ({
        createdAt: row.createdAt,
        claimStatusCode: row.currentStatus?.code,
        newestReportStatus: row.repairReports[0]?.status ?? null,
        verbalDecision: verbalByClaim.get(row.id) ?? null,
        extraRepairOpen: row.extraWorkItems.length > 0,
      })),
      todayRange,
    );

    const {
      openClaims,
      openedTodayClaims,
      approvalPending,
      reportWriting,
      reportApproval,
    } = stageTally;
    const { openEmergency, openedTodayEmergency } = tallyAcilOperationKpis(
      emergencyRows.map((row) => ({
        status: row.status,
        notes: row.notes,
        createdAt: row.createdAt,
      })),
      todayRange,
    );

    return {
      openClaims,
      openedTodayClaims,
      /** Açık hasar + açık acil */
      open: openClaims + openEmergency,
      /**
       * UI etiketi "Acil Dosya" — acil yardım dosyası stoku.
       * (Hasar önceliği "acil/high" ayrı tutulur; ürün dili Tür=Acil.)
       */
      urgent: openEmergency,
      priorityUrgentClaims,
      openedToday: openedTodayClaims + openedTodayEmergency,
      approvalPending,
      reportWriting,
      reportApproval,
      financeTransfer,
      delayRisk,
      approval72h,
      openEmergency,
      openedTodayEmergency,
    };
  }

  private async enrichOperationFields<T extends { id: string; currentStatus?: { code?: string; name?: string } | null; priority?: string | null; slaDueAt?: Date | null; assignedOfficeUser?: { firstName?: string; lastName?: string } | null; assignedFieldUser?: { firstName?: string; lastName?: string } | null; currentResponsibleUser?: { firstName?: string; lastName?: string } | null; latestRepairReport?: { status?: string; updatedAt?: Date | string } | null; updatedAt?: Date }>(
    claims: T[],
  ) {
    if (!claims.length) return claims;
    const now = new Date();
    const reportIds = claims
      .map((c) => (c as any).latestRepairReport?.id as string | undefined)
      .filter((id): id is string => Boolean(id));

    const awaitingByReport = new Map<string, Date>();
    if (reportIds.length) {
      const histories = await this.prisma.reportApprovalHistory.findMany({
        where: {
          reportId: { in: reportIds },
          action: { in: ['pending_approval', 'submitted'] },
        },
        orderBy: { createdAt: 'desc' },
        select: { reportId: true, createdAt: true },
      });
      for (const h of histories) {
        if (!awaitingByReport.has(h.reportId)) awaitingByReport.set(h.reportId, h.createdAt);
      }
    }

    const verbalByClaim = await this.latestVerbalDecisions(claims.map((c) => c.id));

    return claims.map((claim) => {
      const report = (claim as any).latestRepairReport as { id?: string; status?: string; updatedAt?: Date | string } | null;
      const newestStatus = (claim as any).newestRepairReportStatus as string | null | undefined;
      const claimCode = claim.currentStatus?.code ?? null;
      const stage = deriveOperationStage({
        claimStatusCode: claimCode,
        reportStatus: newestStatus ?? report?.status ?? null,
        verbalDecision: verbalByClaim.get(claim.id) ?? null,
        extraRepairOpen: Boolean((claim as { extraRepairOpen?: boolean }).extraRepairOpen),
        serviceKind: (claim as { serviceKind?: string | null }).serviceKind,
      });
      const awaitingSince =
        report?.id && isApprovalWaitingReport(report.status)
          ? (awaitingByReport.get(report.id) ?? (report.updatedAt ? new Date(report.updatedAt) : null))
          : null;
      const approval72hExceeded = Boolean(
        awaitingSince && isApproval72hExceeded(awaitingSince, now),
      );
      const approvalWaitingHours = hoursSince(awaitingSince, now);
      const assignee =
        claim.assignedOfficeUser
          ? `${claim.assignedOfficeUser.firstName ?? ''} ${claim.assignedOfficeUser.lastName ?? ''}`.trim()
          : claim.currentResponsibleUser
            ? `${claim.currentResponsibleUser.firstName ?? ''} ${claim.currentResponsibleUser.lastName ?? ''}`.trim()
            : claim.assignedFieldUser
              ? `${claim.assignedFieldUser.firstName ?? ''} ${claim.assignedFieldUser.lastName ?? ''}`.trim()
              : null;
      const delayRisk =
        approval72hExceeded
        || (claim.slaDueAt != null && new Date(claim.slaDueAt).getTime() < now.getTime());

      return {
        ...claim,
        currentStatus: claim.currentStatus
          ? { ...claim.currentStatus, name: stage.label }
          : claim.currentStatus,
        operationStage: stage,
        // 72s aşımı Dosya Durumu etiketini bozmaz; aksiyon nextAction’da kalır, satırda pulse ile görünür.
        operationStatusLabel: stage.label,
        nextAction: approval72hExceeded ? 'Onay Talep Et' : stage.nextAction,
        approval72hExceeded,
        approvalWaitingHours,
        assigneeName: assignee || null,
        delayRisk,
      };
    });
  }

  private async latestVerbalDecisions(
    claimFileIds: string[],
  ): Promise<Map<string, VerbalManualDecision>> {
    const result = new Map<string, VerbalManualDecision>();
    if (!claimFileIds.length) return result;
    const logs = await this.prisma.fileActivityLog.findMany({
      where: {
        claimFileId: { in: claimFileIds },
        action: 'NOTE_ADDED',
        metadata: { path: ['kind'], equals: 'manual_decision' },
      },
      orderBy: { createdAt: 'desc' },
      select: { claimFileId: true, metadata: true },
    });
    for (const log of logs) {
      if (result.has(log.claimFileId)) continue;
      const action = String((log.metadata as { action?: string } | null)?.action ?? '');
      if (action === 'reject' || action === 'approve' || action === 'revise') {
        result.set(log.claimFileId, action);
      }
    }
    return result;
  }

  private async attachLatestRepairReports<T extends { id: string }>(claims: T[]) {
    if (!claims.length) return claims;
    const ids = claims.map((c) => c.id);
    const reports = await this.prisma.repairReport.findMany({
      where: { claimFileId: { in: ids } },
      orderBy: { updatedAt: 'desc' },
      select: LATEST_REPAIR_REPORT_SELECT,
    });
    const latestByClaim = pickPreferredRepairReportsByClaim(reports);
    const newestByClaim = pickNewestRepairReportsByClaim(reports);
    return claims.map((claim) => {
      const latest = latestByClaim.get(claim.id);
      const newest = newestByClaim.get(claim.id);
      return {
        ...claim,
        latestRepairReport: latest ? formatLatestRepairReport(latest) : null,
        newestRepairReportStatus: newest?.status ?? null,
      };
    });
  }

  private async attachExtraRepair<T extends { id: string }>(claims: T[]) {
    if (!claims.length) return claims.map((claim) => ({ ...claim, extraRepair: null, extraRepairOpen: false }));
    const rows = await this.prisma.extraWorkItem.findMany({
      where: {
        claimFileId: { in: claims.map((c) => c.id) },
        kind: 'extra_repair',
        status: { in: ['draft', 'approved'] },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        claimFileId: true,
        title: true,
        description: true,
        status: true,
        kind: true,
        estimatedAmount: true,
        repairReportId: true,
        createdAt: true,
        agreedAt: true,
      },
    });
    const byClaim = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      if (!byClaim.has(row.claimFileId)) byClaim.set(row.claimFileId, row);
    }
    return claims.map((claim) => {
      const extraRepair = byClaim.get(claim.id) ?? null;
      return { ...claim, extraRepair, extraRepairOpen: Boolean(extraRepair) };
    });
  }

  async findOne(
    id: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    const claimFile = await this.prisma.claimFile.findUnique({
      where: { id },
      include: {
        insuranceCompany: true,
        currentStatus: true,
        customer: true,
        channelAgencyCustomer: {
          select: {
            id: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true, email: true,
            contacts: { select: { email: true, isPrimary: true } },
            contactInfos: { select: { type: true, label: true, value: true } },
          },
        },
        channelBrokerCustomer: {
          select: {
            id: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true, email: true,
            contacts: { select: { email: true, isPrimary: true } },
            contactInfos: { select: { type: true, label: true, value: true } },
          },
        },
        channelExpertCustomer: {
          select: {
            id: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true, email: true,
            contacts: { select: { email: true, isPrimary: true } },
            contactInfos: { select: { type: true, label: true, value: true } },
          },
        },
        propertyAddress: true,
        assignedBranch: true,
        assignedFieldUser: { select: { id: true, firstName: true, lastName: true } },
        assignedOfficeUser: { select: { id: true, firstName: true, lastName: true } },
        assignedSupplier: { select: { id: true, name: true, city: true, district: true, type: true, phone: true, authorizedPhone: true } },
        supplierAssignments: {
          orderBy: [{ sortOrder: 'asc' }, { assignedAt: 'asc' }],
          include: {
            vendor: {
              select: {
                id: true, name: true, city: true, district: true, type: true,
                phone: true, authorizedPhone: true,
              },
            },
          },
        },
        assignedInspectorVendor: {
          select: {
            id: true, name: true, city: true, district: true, type: true,
            phone: true, authorizedPhone: true, canActAsInspector: true,
          },
        },
        currentResponsibleUser: { select: { id: true, firstName: true, lastName: true } },
        assignedAdjuster: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            adjuster: { select: { id: true, name: true, company: true, email: true, phone: true } },
          },
        },
        department: { select: { id: true, code: true, name: true, reportFormat: true, color: true } },
        consultancyServiceType: { select: { id: true, code: true, name: true } },
        claimSubject: { select: { id: true, name: true } },
        departmentFileSubject: { select: { id: true, name: true } },
        statusHistory: {
          include: {
            fromStatus: true,
            toStatus: true,
            changedByUser: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { changedAt: 'desc' },
          take: 10,
        },
        financialSummary: {
          select: {
            actualCost: true,
            totalCost: true,
            actualRevenue: true,
            totalRevenue: true,
            totalCollected: true,
            extraWorkRevenue: true,
            fileFeeRevenue: true,
            totalVariableCost: true,
            vendorCost: true,
            fieldExpenseCost: true,
            materialCost: true,
            communicationCost: true,
            otherVariableCost: true,
          },
        },
      },
    });

    if (!claimFile) {
      throw new NotFoundException('Hasar dosyası bulunamadı');
    }

    const tespiType = (claimFile as { consultancyServiceType?: { code?: string | null; name?: string | null } | null })
      .consultancyServiceType;
    if (
      parseClaimServiceKind((claimFile as { serviceKind?: string | null }).serviceKind) !== 'inspection'
      && isHasarTespitConsultancyType(tespiType ?? {})
    ) {
      try {
        await this.prisma.claimFile.update({
          where: { id: claimFile.id },
          data: { serviceKind: 'inspection' },
        });
        (claimFile as { serviceKind?: string }).serviceKind = 'inspection';
      } catch (err) {
        this.logger.warn(
          `Hasar Tespit hizmet türü dosyaya yazılamadı (${claimFile.id}): ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    const normalizedUser = normalizeRequestUser(requestingUser);
    let insuranceCompanyIds: string[] | undefined;
    let assistantCustomerIds: string[] | undefined;
    if (normalizedUser && normalizedUser.roleCode === 'insurance_company_user') {
      insuranceCompanyIds = await this.getInsuranceScopes(normalizedUser.id);
    }
    if (normalizedUser && normalizedUser.roleCode === 'assistance_company_user') {
      assistantCustomerIds = await this.getAssistantCustomerScopes(normalizedUser.id);
    }
    assertClaimFileAccess(claimFile, normalizedUser, insuranceCompanyIds, assistantCustomerIds);

    if (normalizedUser && this.operationalAccessGrants?.isDelegationScopedRole(normalizedUser.roleCode)) {
      const assignedId = claimFile.assignedOfficeUserId;
      if (assignedId && assignedId !== normalizedUser.id) {
        const viaDelegation = await this.operationalAccessGrants.canAccessAssignedUserViaDelegation(
          normalizedUser.id,
          assignedId,
          'hasar',
        );
        if (!viaDelegation) {
          throw new ForbiddenException('Bu dosyaya erişim izniniz bulunmamaktadır');
        }
      } else if (!assignedId) {
        const createdBySelf = await this.prisma.claimStatusHistory.findFirst({
          where: {
            claimFileId: claimFile.id,
            changedByUserId: normalizedUser.id,
            note: 'Dosya oluşturuldu',
          },
          select: { id: true },
        });
        if (!createdBySelf) {
          throw new ForbiddenException('Bu dosyaya erişim izniniz bulunmamaktadır');
        }
      }
    }

    if (normalizedUser?.roleCode === 'expert' || normalizedUser?.roleCode === 'adjuster') {
      const officeIds = await this.getExpertOfficeCustomerIds(normalizedUser.id);
      const viaOffice =
        Boolean(claimFile.customerId) && officeIds.includes(String(claimFile.customerId));
      const hasExpertAccess =
        claimFile.assignedAdjusterId === normalizedUser.id
        || viaOffice
        || (claimFile.sourceChannel === 'expert_portal'
          && (await this.prisma.repairReport.findFirst({
            where: { claimFileId: id, createdByUserId: normalizedUser.id },
            select: { id: true },
          })));
      if (!hasExpertAccess) {
        throw new ForbiddenException('Bu dosyaya erişim izniniz bulunmamaktadır');
      }
    }

    if (normalizedUser?.roleCode === 'broker_user') {
      const officeIds = await this.getBrokerOfficeCustomerIds(normalizedUser.id);
      const viaBrokerChannel =
        Boolean((claimFile as { channelBrokerCustomerId?: string | null }).channelBrokerCustomerId)
        && officeIds.includes(String((claimFile as { channelBrokerCustomerId?: string | null }).channelBrokerCustomerId));
      const viaCustomer =
        Boolean(claimFile.customerId) && officeIds.includes(String(claimFile.customerId));
      if (!viaBrokerChannel && !viaCustomer) {
        throw new ForbiddenException('Bu dosyaya erişim izniniz bulunmamaktadır');
      }
    }

    const [reports, extraWorkCostAgg] = await Promise.all([
      this.prisma.repairReport.findMany({
        where: { claimFileId: id },
        orderBy: { updatedAt: 'desc' },
        select: LATEST_REPAIR_REPORT_SELECT,
      }),
      this.prisma.expense.aggregate({
        where: { fileCaseId: id, expensePlan: 'EKSTRA_SATIS_MASRAFI' },
        _sum: { amount: true },
      }),
    ]);
    const latestReport = pickPreferredRepairReport(reports);
    const newestReport = reports[0] ?? null;
    const verbalByClaim = await this.latestVerbalDecisions([id]);
    const verbalDecision = verbalByClaim.get(id) ?? null;

    const activeDelegation = normalizedUser && this.operationalAccessGrants
      ? await this.operationalAccessGrants.resolveDelegationBanner(
          normalizedUser.id,
          claimFile.assignedOfficeUserId,
          'hasar',
        )
      : null;

    const earliestInbound = await this.prisma.inboundMessage.findFirst({
      where: { claimFileId: id },
      orderBy: { receivedAt: 'asc' },
      select: { receivedAt: true },
    });

    const [withInspection] = await this.enrichInspectionStatus([claimFile]);

    const overlayHistory = (withInspection.statusHistory ?? []).map((h) => ({
      ...h,
      fromStatus: h.fromStatus ? overlayClaimStatusProductName(h.fromStatus, claimFile.serviceKind) : h.fromStatus,
      toStatus: h.toStatus ? overlayClaimStatusProductName(h.toStatus, claimFile.serviceKind) : h.toStatus,
    }));

    const extraRepair = await this.prisma.extraWorkItem.findFirst({
      where: {
        claimFileId: id,
        kind: 'extra_repair',
        status: { in: ['draft', 'approved'] },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        claimFileId: true,
        title: true,
        description: true,
        status: true,
        kind: true,
        estimatedAmount: true,
        repairReportId: true,
        createdAt: true,
        agreedAt: true,
      },
    });
    const extraRepairOpen = Boolean(extraRepair);

    const operationStatusLabel = resolveOperationStatusLabel({
      claimStatusCode: claimFile.currentStatus?.code ?? null,
      reportStatus: newestReport?.status ?? null,
      verbalDecision,
      extraRepairOpen,
      serviceKind: claimFile.serviceKind,
    });

    let approval72hExceeded = false;
    if (latestReport && isApprovalWaitingReport(latestReport.status)) {
      const awaitingHistory = await this.prisma.reportApprovalHistory.findFirst({
        where: { reportId: latestReport.id, action: { in: ['pending_approval', 'submitted'] } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const awaitingSince = awaitingHistory?.createdAt ?? latestReport.updatedAt ?? null;
      approval72hExceeded = Boolean(awaitingSince && isApproval72hExceeded(awaitingSince));
    }

    return {
      ...withInspection,
      currentStatus: withInspection.currentStatus
        ? { ...overlayClaimStatusProductName(withInspection.currentStatus, claimFile.serviceKind), name: operationStatusLabel }
        : withInspection.currentStatus,
      statusHistory: overlayHistory,
      financialSummary: {
        ...(withInspection.financialSummary ?? {}),
        extraWorkCost: extraWorkCostAgg._sum.amount ?? 0,
      },
      assignedSuppliers: (claimFile.supplierAssignments ?? []).map((s) => s.vendor),
      inboundReceivedAt: earliestInbound?.receivedAt ?? null,
      latestRepairReport: latestReport ? formatLatestRepairReport(latestReport) : null,
      newestRepairReportStatus: newestReport?.status ?? null,
      extraRepair,
      extraRepairOpen,
      operationStatusLabel,
      approval72hExceeded,
      activeDelegation,
      financialVisibilityConfig: resolveFinancialVisibilityConfig(claimFile),
      canViewFinancials: requestingUser
        ? canViewFileFinancials(requestingUser, claimFile)
        : true,
      canManageFinancialVisibility: requestingUser
        ? canManageFinancialVisibility(requestingUser.roleCode)
        : false,
    };
  }

  async sendResponsibleEmail(
    id: string,
    message: string,
    requestingUser: { id: string; roleCode: string },
  ) {
    const content = message?.trim();
    if (!content) throw new BadRequestException('E-posta içeriği zorunludur.');

    await this.findOne(id, requestingUser);

    const claimFile = await this.prisma.claimFile.findUnique({
      where: { id },
      select: {
        fileNo: true,
        assignedOfficeUser: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
    });
    if (!claimFile) throw new NotFoundException('Dosya bulunamadı.');

    const responsible = claimFile.assignedOfficeUser;
    if (!responsible?.email) {
      throw new BadRequestException('Meridyen dosya sorumlusunun kayıtlı e-posta adresi bulunamadı.');
    }
    if (!this.emailService) {
      throw new BadRequestException('E-posta servisi kullanılamıyor.');
    }

    const escapeHtml = (value: string) =>
      value.replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
      })[char] ?? char);
    const safeMessage = escapeHtml(content).replace(/\n/g, '<br />');
    const result = await this.emailService.sendEmail(
      responsible.email,
      `${claimFile.fileNo} Dosya Notu`,
      `<p>${safeMessage}</p><p><strong>Dosya:</strong> ${escapeHtml(claimFile.fileNo)}</p>`,
      { text: `${content}\n\nDosya: ${claimFile.fileNo}` },
    );
    if (!result.sent) {
      throw new BadRequestException(result.errorMsg || 'E-posta gönderilemedi.');
    }

    return {
      sent: true,
      recipientName: `${responsible.firstName ?? ''} ${responsible.lastName ?? ''}`.trim(),
    };
  }

  /**
   * Eksper bağımsız silme yapamaz — yöneticiye in-app bildirim + not + aktivite.
   * outcome=requested → talep iletildi
   * outcome=cancelled → vazgeçildi (yine admin bilgilendirilir)
   */
  async notifyAdminDeleteIntent(
    id: string,
    requestingUser: { id: string; roleCode?: string },
    outcome: 'requested' | 'cancelled',
  ) {
    if (!requestingUser?.id) {
      throw new BadRequestException('Kullanıcı bilgisi bulunamadı.');
    }

    await this.findOne(id, {
      id: requestingUser.id,
      roleCode: requestingUser.roleCode ?? 'expert',
    });

    const claimFile = await this.prisma.claimFile.findUnique({
      where: { id },
      select: { fileNo: true },
    });
    if (!claimFile) throw new NotFoundException('Dosya bulunamadı.');

    const actor = await this.prisma.user.findUnique({
      where: { id: requestingUser.id },
      select: { firstName: true, lastName: true, email: true },
    });
    const actorName =
      `${actor?.firstName ?? ''} ${actor?.lastName ?? ''}`.trim() ||
      actor?.email ||
      'Eksper';

    const admins = await this.prisma.user.findMany({
      where: {
        status: 'active',
        role: { code: { in: ['admin', 'ADMIN', 'ops_manager', 'manager'] } },
      },
      select: { id: true },
    });

    const isRequest = outcome === 'requested';
    const title = isRequest ? 'Dosya Silme Talebi' : 'Dosya Silme Talebi İptal';
    const body = isRequest
      ? `${actorName}, ${claimFile.fileNo} dosyası için silme talebi gönderdi.`
      : `${actorName}, ${claimFile.fileNo} dosyası için silme talebinden vazgeçti.`;

    if (admins.length > 0) {
      await this.prisma.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: isRequest ? 'expert_delete_request' : 'expert_delete_request_cancelled',
          title,
          body,
          channel: 'in_app',
          status: 'pending',
          relatedEntityType: 'claim_file',
          relatedEntityId: id,
        })),
      });
    }

    await this.prisma.note.create({
      data: {
        claimFileId: id,
        noteType: isRequest ? 'delete_request' : 'delete_request_cancelled',
        content: body,
        isPrivate: false,
        authorUserId: requestingUser.id,
      },
    });

    await this.logActivity({
      claimFileId: id,
      action: 'NOTE_ADDED',
      actorId: requestingUser.id,
      actorRole: requestingUser.roleCode ?? 'expert',
      description: body,
      metadata: { kind: 'expert_delete_intent', outcome },
    });

    return {
      outcome,
      notifiedCount: admins.length,
      fileNo: claimFile.fileNo,
    };
  }

  private async resolveInsuredNameForCreate(
    explicit: string | null,
    customerId: string | null,
  ): Promise<string | null> {
    const trimmed = explicit?.trim();
    if (trimmed) return trimmed;

    if (!customerId) return null;

    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { entityType: true, fullName: true, firstName: true, lastName: true },
    });
    if (!customer) return null;

    const entityType = String(customer.entityType ?? '').trim().toLowerCase();
    if (entityType === 'corporate') return null;

    const composed = [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim()
      || customer.fullName?.trim()
      || '';
    return composed || null;
  }

  async create(
    data: any,
    requestingUser?: { id?: string; userId?: string; roleCode?: string; role?: { code?: string } },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser);
    const { fileNo: userFileNo, propertyAddress: _pa, city: _city, district: _district, sendOpeningNotice: sendOpeningNoticeRaw, ...rest } = data;
    const sendOpeningNotice = sendOpeningNoticeRaw === true;
    const fileNo = (typeof userFileNo === 'string' && userFileNo.trim()) ? userFileNo.trim() : '';

    if (!fileNo) {
      throw new BadRequestException('Dosya numarası zorunludur');
    }

    // currentStatusId yoksa otomatik 'new' durumunu bul
    let currentStatusId = rest.currentStatusId;
    if (!currentStatusId) {
      const defaultStatus = await this.prisma.claimStatus.findFirst({
        where: { code: 'new' },
      });
      if (!defaultStatus) {
        throw new BadRequestException('Varsayılan durum (new) bulunamadı. Lütfen sistem yöneticisiyle iletişime geçin.');
      }
      currentStatusId = defaultStatus.id;
    }

    // Dosya numarası benzersizlik kontrolü
    const existingFile = await this.prisma.claimFile.findUnique({ where: { fileNo } });
    if (existingFile) {
      throw new BadRequestException('Bu dosya numarası zaten kullanılıyor');
    }

    const insuranceCompanyIdRaw = typeof rest.insuranceCompanyId === 'string' ? rest.insuranceCompanyId.trim() : '';
    const customerSourceRaw = rest.customerSource;
    const customerSource = customerSourceRaw === 'private'
      ? 'private'
      : customerSourceRaw === 'broker'
        ? 'broker'
        : customerSourceRaw === 'insurance'
          ? 'insurance'
          : 'expert';
    const requireOfficeOwner = customerSource === 'private' || customerSource === 'expert' || customerSource === 'broker' || customerSource === 'insurance';
    delete rest.customerSource;
    const consultancyServiceTypeIdRaw = rest.consultancyServiceTypeId;
    delete rest.consultancyServiceTypeId;
    const resolvedService = await this.resolveConsultancyServiceType({
      serviceKind: parseClaimServiceKind(rest.serviceKind),
      consultancyServiceTypeId: consultancyServiceTypeIdRaw,
    });
    const serviceKind = resolvedService.serviceKind;
    const consultancyServiceTypeId = resolvedService.consultancyServiceTypeId;
    delete rest.serviceKind;
    const siteContactName =
      typeof rest.siteContactName === 'string' ? rest.siteContactName.trim() || null : null;
    delete rest.siteContactName;
    const siteContactPhoneRaw =
      typeof rest.siteContactPhone === 'string' ? rest.siteContactPhone.replace(/\D/g, '') : '';
    const siteContactPhone = siteContactPhoneRaw || null;
    delete rest.siteContactPhone;
    const siteContactEmailRaw =
      typeof rest.siteContactEmail === 'string' ? rest.siteContactEmail.trim().toLowerCase() : '';
    const siteContactEmail =
      siteContactEmailRaw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(siteContactEmailRaw)
        ? siteContactEmailRaw
        : null;
    delete rest.siteContactEmail;
    if (rest.notificationDate !== undefined) {
      rest.notificationDate = normalizeClaimNotificationDate(rest.notificationDate) ?? undefined;
    }
    const channelFields = claimFileChannelCreateFields(rest);
    const hizmetCards = await loadHizmetKartlari(this.prisma);
    const typeForCard = consultancyServiceTypeId
      ? await this.prisma.serviceType.findUnique({
        where: { id: consultancyServiceTypeId },
        select: { code: true, name: true },
      })
      : null;
    const hizmetCard = findHizmetKarti(hizmetCards, hizmetKartiCodeForClaim({
      serviceKind,
      consultancyServiceType: typeForCard,
    }));
    const missingParty = missingHizmetRequiredParty(hizmetCard, {
      insurance: insuranceCompanyIdRaw,
      broker: channelFields.channelBrokerCustomerId,
      expert: channelFields.channelExpertCustomerId,
    });
    if (missingParty && !(missingParty === 'insurance' && customerSource === 'private')) {
      throw new BadRequestException(hizmetRequiredPartyMessage(missingParty));
    }
    delete rest.channelAgencyCustomerId;
    delete rest.channelBrokerCustomerId;
    delete rest.channelExpertCustomerId;
    const incomingMailRoute = rest.mailRoute;
    delete rest.mailRoute;
    let sourceChannel = typeof rest.sourceChannel === 'string' ? rest.sourceChannel.trim() : '';
    const earlyRoleCode = String(requestingUser?.roleCode ?? requestingUser?.role?.code ?? '').trim();
    if (earlyRoleCode === 'insurance_company_user' && !sourceChannel) {
      sourceChannel = 'insurance_portal';
    }
    let policyNo = typeof rest.policyNo === 'string' ? rest.policyNo.trim() : '';
    const claimNo = typeof rest.claimNo === 'string' ? rest.claimNo.trim() : '';
    const productBranch = typeof rest.productBranch === 'string' ? rest.productBranch.trim() : '';
    let lossType = typeof rest.lossType === 'string' ? rest.lossType.trim() : '';
    const chosenLossType = lossType;
    lossType = preserveChosenFileSubject(chosenLossType, sanitizeInboundLossType(lossType));

    // Domain Ayrıştırma: claimSubjectId tercih, departmentFileSubjectId backward-compat
    let claimSubjectId = rest.claimSubjectId ?? null;
    let departmentFileSubjectId = rest.departmentFileSubjectId ?? null;
    const departmentId = rest.departmentId ?? null;

    let insuranceCompanyId = insuranceCompanyIdRaw;
    if (!insuranceCompanyId && customerSource === 'insurance' && rest.customerId) {
      const card = await this.prisma.customer.findUnique({
        where: { id: String(rest.customerId) },
        select: { insuranceCompanyId: true, companyName: true, shortName: true },
      });
      insuranceCompanyId = String(card?.insuranceCompanyId ?? '').trim();
      if (!insuranceCompanyId && card) {
        const name = String(card.shortName || card.companyName || '').trim();
        if (name) {
          const company = await this.prisma.insuranceCompany.findFirst({
            where: { name: { equals: name, mode: 'insensitive' } },
            select: { id: true },
          });
          insuranceCompanyId = company?.id ?? '';
        }
      }
    }
    if (!insuranceCompanyId) {
      if (customerSource === 'private') {
        insuranceCompanyId = await this.ensureOzelMusteriInsuranceCompanyId();
      } else if (customerSource === 'insurance') {
        throw new BadRequestException('Sigorta kartı şirket listesine bağlı değil.');
      } else {
        throw new BadRequestException('Sigorta şirketi zorunludur');
      }
    }
    if (!policyNo) {
      if (sourceChannel === 'expert_portal' || sourceChannel === 'insurance_portal') {
        policyNo = 'Belirtilmedi';
      } else {
        throw new BadRequestException('Poliçe numarası zorunludur');
      }
    }
    if (!claimNo) throw new BadRequestException('Hasar numarası zorunludur');
    if (!productBranch) throw new BadRequestException('Ürün branşı zorunludur');
    if (!lossType) throw new BadRequestException('Hasar türü zorunludur');
    const rawPriority = typeof rest.priority === 'string' ? rest.priority.trim().toLowerCase() : '';
    const priorityAllowed = new Set(['low', 'normal', 'medium', 'high', 'critical']);
    if (sourceChannel !== 'email_inbox' && !priorityAllowed.has(rawPriority)) {
      throw new BadRequestException('Öncelik zorunludur');
    }
    if (priorityAllowed.has(rawPriority)) rest.priority = rawPriority;

    if (!claimSubjectId && lossType !== 'Belirtilmemiş') {
      claimSubjectId = await resolveClaimSubjectIdByLabel(this.prisma, lossType);
    }

    const insuredName = await this.resolveInsuredNameForCreate(
      typeof rest.insuredName === 'string' ? rest.insuredName : null,
      rest.customerId ?? null,
    );
    if (sourceChannel !== 'expert_portal' && sourceChannel !== 'insurance_portal' && !insuredName) {
      throw new BadRequestException('Sigortalı adı soyadı zorunludur');
    }

    let propertyAddressId = rest.propertyAddressId ?? null;
    const propertyAddressText = typeof data.propertyAddress === 'string' ? data.propertyAddress.trim() : '';
    if (!propertyAddressId && propertyAddressText) {
      const city = typeof data.city === 'string' ? data.city.trim() || '' : '';
      const district = typeof data.district === 'string' ? data.district.trim() || '' : '';
      const place = readOpenAddressPlace(propertyAddressText, PROVINCES, { city, district });
      if (place.conflict) throw new BadRequestException(place.conflict);
      const address = await this.prisma.address.create({
        data: {
          city: city || 'Belirtilmemiş',
          district: district || undefined,
          addressLine: propertyAddressText,
        },
      });
      propertyAddressId = address.id;
    }

    try {
      const expertUserId = requestingUser?.id ?? requestingUser?.userId;
      const roleCode = requestingUser?.roleCode ?? requestingUser?.role?.code;

      if (roleCode === 'insurance_company_user') {
        const scopes = await this.getInsuranceScopes(String(expertUserId ?? ''));
        if (!scopes.length || !scopes.includes(insuranceCompanyId)) {
          throw new ForbiddenException('Bu sigorta şirketi için dosya oluşturma yetkiniz yok');
        }
        if (sourceChannel && sourceChannel !== 'insurance_portal') {
          throw new BadRequestException('Sigorta portalı ihbarı için geçersiz kaynak kanalı');
        }
        sourceChannel = 'insurance_portal';
      }

      const assignedAdjusterId =
        sourceChannel === 'expert_portal' && roleCode === 'expert' && expertUserId
          ? expertUserId
          : rest.assignedAdjusterId ?? null;

      let assignedOfficeUserId = rest.assignedOfficeUserId ?? null;
      let resolvedDepartmentId = departmentId ?? null;
      if (!resolvedDepartmentId && sourceChannel !== 'expert_portal' && sourceChannel !== 'insurance_portal') {
        const deptCode = departmentCodeForNewClaim({
          customerSource,
          serviceKind,
          consultancyServiceType: typeForCard,
        });
        resolvedDepartmentId = await this.resolveDepartmentIdByCode(deptCode);
        if (!resolvedDepartmentId && deptCode === 'hasar-tespit') {
          resolvedDepartmentId = await this.resolveDepartmentIdByCode('hasar-onarim');
        }
      }

      if (
        requireOfficeOwner
        && !assignedOfficeUserId
        && sourceChannel !== 'expert_portal'
        && sourceChannel !== 'insurance_portal'
      ) {
        throw new BadRequestException('Dosya sorumlusu zorunludur');
      }

      const normalizedRoleCode = String(roleCode ?? '').trim().toLowerCase();
      if (
        !assignedOfficeUserId
        && !rest.assignedFieldUserId
        && expertUserId
        && this.operationalAccessGrants?.isDelegationScopedRole(normalizedRoleCode)
      ) {
        assignedOfficeUserId = expertUserId;
      }

      if (
        (sourceChannel === 'expert_portal' || sourceChannel === 'insurance_portal')
        && !assignedOfficeUserId
        && !rest.assignedFieldUserId
      ) {
        const city = typeof data.city === 'string' ? data.city.trim() : '';
        const district = typeof data.district === 'string' ? data.district.trim() : undefined;
        const resolved = await this.resolveExpertPortalOfficeUserId({
          insuranceCompanyId,
          city,
          district,
          departmentId: resolvedDepartmentId,
          claimSubjectId,
        });
        assignedOfficeUserId = resolved.officeUserId;
        if (!resolvedDepartmentId && resolved.departmentId) {
          resolvedDepartmentId = resolved.departmentId;
        }
      }

      if (!departmentFileSubjectId && lossType !== 'Belirtilmemiş') {
        const deptSubject = await resolveDepartmentFileSubjectByLabel(
          this.prisma,
          lossType,
          resolvedDepartmentId,
        );
        if (deptSubject) {
          departmentFileSubjectId = deptSubject.id;
          lossType = deptSubject.name;
          if (!claimSubjectId) {
            claimSubjectId = await resolveClaimSubjectIdByLabel(this.prisma, lossType);
          }
        }
      }

      const mailRoute = parseClaimMailRoute(incomingMailRoute);

      const created = await this.prisma.claimFile.create({
        data: {
          ...rest,
          insuredName,
          assignedAdjusterId,
          assignedOfficeUserId,
          insuranceCompanyId,
          policyNo,
          claimNo,
          productBranch,
          lossType,
          propertyAddressId,
          fileNo,
          currentStatusId,
          claimSubjectId,
          departmentFileSubjectId,
          departmentId: resolvedDepartmentId,
          serviceKind,
          consultancyServiceTypeId,
          siteContactName,
          siteContactPhone,
          siteContactEmail,
          mailRouteJson: claimMailRouteJson(mailRoute),
          ...channelFields,
          currentResponsibleRole: assignedOfficeUserId ? 'operasyon_sorumlusu' : null,
          currentResponsibleUserId: assignedOfficeUserId ?? null,
          lastActivityAt: new Date(),
          lastHumanActionAt: new Date(),
        },
        include: {
          insuranceCompany: true,
          currentStatus: true,
          customer: true,
          channelAgencyCustomer: {
            select: {
              id: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true, email: true,
              contacts: { select: { email: true, isPrimary: true } },
              contactInfos: { select: { type: true, label: true, value: true } },
            },
          },
          channelBrokerCustomer: {
            select: {
              id: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true, email: true,
              contacts: { select: { email: true, isPrimary: true } },
              contactInfos: { select: { type: true, label: true, value: true } },
            },
          },
          channelExpertCustomer: {
            select: {
              id: true, companyName: true, shortName: true, fullName: true, firstName: true, lastName: true, email: true,
              contacts: { select: { email: true, isPrimary: true } },
              contactInfos: { select: { type: true, label: true, value: true } },
            },
          },
          propertyAddress: true,
          claimSubject: { select: { name: true } },
          departmentFileSubject: { select: { name: true } },
          assignedFieldUser: { select: { id: true, firstName: true, lastName: true, email: true } },
          assignedOfficeUser: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });

      const historyUserId =
        expertUserId ?? created.assignedOfficeUserId ?? created.assignedFieldUserId ?? null;
      if (historyUserId) {
        await this.prisma.claimStatusHistory.create({
          data: {
            claimFileId: created.id,
            toStatusId: currentStatusId,
            changedByUserId: historyUserId,
            note:
              sourceChannel === 'expert_portal'
                ? 'Eksper portal ihbarı ile açıldı'
                : sourceChannel === 'insurance_portal'
                  ? 'Sigorta portalı ihbarı ile açıldı'
                  : 'Dosya oluşturuldu',
          },
        });
        if ((sourceChannel === 'expert_portal' || sourceChannel === 'insurance_portal') && expertUserId) {
          await this.logActivity({
            claimFileId: created.id,
            action: 'STATUS_CHANGED',
            actorId: expertUserId,
            actorRole: roleCode ?? 'expert',
            description:
              sourceChannel === 'insurance_portal'
                ? 'Sigorta portalından yeni ihbar kaydı açıldı.'
                : 'Eksper portalından yeni ihbar kaydı açıldı.',
          });
        }
      }

      // In-app bildirim: Yeni dosya oluşturuldu, saha/ofis personeline bildir
      const customerName =
        (created.customer as any)?.fullName ??
        (created.customer as any)?.companyName ??
        'Bilinmiyor';
      const addressText = (created as any)?.propertyAddress?.addressLine ?? '';
      const notifTitle =
        sourceChannel === 'expert_portal'
          ? 'Eksper Portal İhbarı'
          : sourceChannel === 'insurance_portal'
            ? 'Sigorta Portal İhbarı'
            : 'Yeni Dosya Atandı';
      const notifBody =
        sourceChannel === 'expert_portal'
          ? `Eksper portalından yeni ihbar: ${created.fileNo} - ${customerName}${addressText ? ' - ' + addressText : ''}`
          : sourceChannel === 'insurance_portal'
            ? `Sigorta portalından yeni ihbar: ${created.fileNo} - ${customerName}${addressText ? ' - ' + addressText : ''}`
            : `Yeni dosya atandı: ${created.fileNo} - ${customerName}${addressText ? ' - ' + addressText : ''}`;

      const notifTargets: Array<{ id: string }> = [];
      if (created.assignedFieldUserId) notifTargets.push({ id: created.assignedFieldUserId });
      if (created.assignedOfficeUserId && created.assignedOfficeUserId !== created.assignedFieldUserId) {
        notifTargets.push({ id: created.assignedOfficeUserId });
      }
      for (const t of notifTargets) {
        void this.createInAppNotification({
          userId: t.id,
          type: 'file_assignment',
          title: notifTitle,
          body: notifBody,
          relatedEntityId: created.id,
        });
      }

      // Email: Gelen kutu kendi kartını gönderir. Dosya sorumlusuna atama yazısı gider.
      if (this.claimEventEmail && sourceChannel !== 'email_inbox') {
        const recipients: Array<{ id: string; email: string }> = [];
        if (created.assignedFieldUser && (created.assignedFieldUser as any).email) {
          recipients.push({ id: created.assignedFieldUserId!, email: (created.assignedFieldUser as any).email });
        }
        const customerLongName = (
          (created.customer as any)?.companyName
          || (created.customer as any)?.fullName
          || ''
        ).trim();
        const expertOfficeShortName = await this.resolveExpertOfficeShortName({
          customer: created.customer,
          assignedAdjusterId: created.assignedAdjusterId,
        });
        for (const r of recipients) {
          void this.claimEventEmail.onNewClaimFile({
            recipientEmail: r.email,
            recipientUserId: r.id,
            fileNo: created.fileNo,
            claimFileId: created.id,
            customerLongName,
            insuranceCompanyName: created.insuranceCompany?.name ?? null,
            fileSubject: claimFileSubjectName(created),
            insuredName: created.insuredName,
            city: (created as any)?.propertyAddress?.city ?? null,
            district: (created as any)?.propertyAddress?.district ?? null,
            address: (created as any)?.propertyAddress?.addressLine ?? null,
            notificationAt: created.notificationDate,
          fileCreatedAt: created.createdAt,
          brokerName: created.channelBrokerCustomer ? claimChannelFirmLabel(created.channelBrokerCustomer) : null,
          agencyName: created.channelAgencyCustomer ? claimChannelFirmLabel(created.channelAgencyCustomer) : null,
          ihbarCustomerName: ihbarCustomerSubjectLabel(created.customer as any, created.insuranceCompany?.name),
            expertOfficeShortName,
          });
        }
        this.notifyHasarOfficeOwnerAssigned({
          actorId: String(requestingUser?.id ?? requestingUser?.userId ?? '').trim() || null,
          officeUser: created.assignedOfficeUser as {
            id: string;
            email?: string | null;
            firstName?: string | null;
            lastName?: string | null;
          } | null,
          fileNo: created.fileNo,
          customerName: customerLongName || customerName,
          claimFileId: created.id,
          insuranceCompanyName: created.insuranceCompany?.name ?? null,
          fileSubject: claimFileSubjectName(created),
          insuredName: created.insuredName,
          city: (created as any)?.propertyAddress?.city ?? null,
          district: (created as any)?.propertyAddress?.district ?? null,
          address: (created as any)?.propertyAddress?.addressLine ?? null,
          notificationAt: created.notificationDate,
          fileCreatedAt: created.createdAt,
          brokerName: created.channelBrokerCustomer ? claimChannelFirmLabel(created.channelBrokerCustomer) : null,
          agencyName: created.channelAgencyCustomer ? claimChannelFirmLabel(created.channelAgencyCustomer) : null,
          ihbarCustomerName: ihbarCustomerSubjectLabel(created.customer as any, created.insuranceCompany?.name),
          expertOfficeShortName,
        });
        this.notifyHasarRegionWatchers({
          skipUserIds: [
            created.assignedOfficeUserId,
            created.assignedFieldUserId,
          ],
          departmentId: created.departmentId,
          city: (created as any)?.propertyAddress?.city ?? null,
          district: (created as any)?.propertyAddress?.district ?? null,
          claimSubjectId: created.claimSubjectId,
          claimSubjectName: (created as any).claimSubject?.name || created.lossType,
          fileNo: created.fileNo,
          claimFileId: created.id,
          customerLongName: customerLongName || customerName,
          insuranceCompanyName: created.insuranceCompany?.name ?? null,
          insuredName: created.insuredName,
          address: (created as any)?.propertyAddress?.addressLine ?? null,
          notificationAt: created.notificationDate,
          fileCreatedAt: created.createdAt,
          brokerName: created.channelBrokerCustomer ? claimChannelFirmLabel(created.channelBrokerCustomer) : null,
          agencyName: created.channelAgencyCustomer ? claimChannelFirmLabel(created.channelAgencyCustomer) : null,
          ihbarCustomerName: ihbarCustomerSubjectLabel(created.customer as any, created.insuranceCompany?.name),
          expertOfficeShortName,
        });
      }

      if (sendOpeningNotice && created.serviceKind === 'inspection') {
        void this.sendHasarTespitOpeningNotice(created, requestingUser).catch((err) => {
          this.logger.warn(`Hasar Tespit açılış bildirimi: ${err instanceof Error ? err.message : String(err)}`);
        });
      }

      this.cache.invalidatePattern('cache:dashboard:*').catch(() => {});
      return created;
    } catch (err: any) {
      if (err?.code === 'P2002' && err?.meta?.target?.includes('file_no')) {
        throw new BadRequestException('Bu dosya numarası zaten kullanılıyor');
      }
      throw err;
    }
  }

  async update(
    id: string,
    data: any,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser);
    const existing = await this.findOne(id, requestingUser);
    const existingAny = existing as {
      departmentId?: string | null;
      propertyAddressId?: string | null;
      propertyAddress?: {
        id: string;
        city?: string | null;
        district?: string | null;
        addressLine?: string | null;
      } | null;
      assignedOfficeUserId?: string | null;
      collectionParty?: string | null;
      collectionPartyLocked?: boolean;
      customerSource?: string | null;
      serviceKind?: string | null;
      consultancyServiceType?: { code?: string | null; name?: string | null } | null;
    };

    const {
      city: rawCity,
      district: rawDistrict,
      propertyAddress: rawPropertyAddress,
      addressLine: rawAddressLine,
      ...rest
    } = data ?? {};

    if (rest.financialVisibilityConfig !== undefined) {
      if (!canManageFinancialVisibility(requestingUser?.roleCode)) {
        throw new ForbiddenException('Finansal görünürlük ayarını yalnızca yönetici değiştirebilir');
      }
      rest.financialVisibilityConfig = normalizeFinancialVisibilityConfig(rest.financialVisibilityConfig);
      rest.hideFinancialFromAssignees = false;
    }

    if (rest.hideFinancialFromAssignees !== undefined && rest.hideFinancialFromAssignees !== false) {
      if (!canManageFinancialVisibility(requestingUser?.roleCode)) {
        throw new ForbiddenException('Finansal görünürlük ayarını yalnızca yönetici değiştirebilir');
      }
    }

    if (rest.collectionPartyLocked !== undefined) {
      if (!canToggleCollectionPartyLock(requestingUser?.roleCode)) {
        throw new ForbiddenException('Tahsilat kilidini yalnız yönetici açıp kapatabilir');
      }
      rest.collectionPartyLocked = Boolean(rest.collectionPartyLocked);
    }

    if (rest.collectionParty !== undefined) {
      const parsed = parseCollectionParty(rest.collectionParty);
      if (!parsed) {
        throw new BadRequestException('Tahsilat tarafı Sigorta Şirketi veya Sigortalı ödemeli olmalıdır');
      }
      const isAdmin = canToggleCollectionPartyLock(requestingUser?.roleCode);
      const unlocking = rest.collectionPartyLocked === false;
      const current = parseCollectionParty(existingAny.collectionParty) ?? 'insurance_company';
      const changing = parsed !== current;
      if (
        changing
        && isCollectionPartyChangeBlocked({
          locked: Boolean(existingAny.collectionPartyLocked),
          isAdmin,
          unlocking,
        })
      ) {
        throw new BadRequestException(
          'Tahsilat tarafı kilitli. Yönetici Dosya Bilgileri içinde kilidi açmalıdır.',
        );
      }
      rest.collectionParty = parsed;
      if (changing && isAdmin) {
        rest.collectionPartyLocked = true;
      }
    }

    // fileNo değiştirilmeye çalışılıyorsa çakışma kontrolü
    if (rest.fileNo?.trim()) {
      const { exists } = await this.checkFileNo(rest.fileNo.trim(), id, 'hasar');
      if (exists) {
        throw new ConflictException('Bu dosya numarası zaten kullanılıyor');
      }
    }

    if (typeof rest.insuredName === 'string') {
      const trimmed = rest.insuredName.trim();
      rest.insuredName = trimmed || null;
    }

    if (typeof rest.insuredPhone === 'string') {
      const digits = rest.insuredPhone.replace(/\D/g, '');
      rest.insuredPhone = digits || null;
    }

    if (typeof rest.policyNo === 'string') {
      rest.policyNo = rest.policyNo.trim();
    }

    if (typeof rest.description === 'string') {
      rest.description = rest.description.trim() || null;
    }

    if (rest.priority !== undefined) {
      const p = String(rest.priority ?? '').trim().toLowerCase();
      if (!new Set(['low', 'normal', 'medium', 'high', 'critical']).has(p)) {
        throw new BadRequestException('Öncelik zorunludur');
      }
      rest.priority = p;
    }

    if (typeof rest.serviceKind === 'string') {
      rest.serviceKind = parseClaimServiceKind(rest.serviceKind);
    }
    if (typeof rest.siteContactName === 'string') {
      rest.siteContactName = rest.siteContactName.trim() || null;
    }
    if (typeof rest.siteContactPhone === 'string') {
      rest.siteContactPhone = rest.siteContactPhone.replace(/\D/g, '') || null;
    }
    if (typeof rest.siteContactEmail === 'string') {
      const email = rest.siteContactEmail.trim().toLowerCase();
      rest.siteContactEmail = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
    }
    if (rest.hasPreApprovalWork === true || rest.hasPreApprovalWork === false) {
      rest.hasPreApprovalWork = Boolean(rest.hasPreApprovalWork);
    }
    if (typeof rest.preApprovalWorkJson === 'string') {
      rest.preApprovalWorkJson = rest.preApprovalWorkJson.trim() || null;
    }
    if (Array.isArray(rest.preApprovalJobs)) {
      rest.preApprovalWorkJson = JSON.stringify(rest.preApprovalJobs);
      delete rest.preApprovalJobs;
    }
    if (typeof rest.kapanisButceJson === 'string') {
      rest.kapanisButceJson = rest.kapanisButceJson.trim() || null;
    }
    if (rest.kapanisButce && typeof rest.kapanisButce === 'object') {
      rest.kapanisButceJson = JSON.stringify(parseHasarKapanisButce(rest.kapanisButce));
      delete rest.kapanisButce;
    }

    if (typeof rest.lossType === 'string') {
      const chosenLossType = rest.lossType.trim();
      rest.lossType = preserveChosenFileSubject(chosenLossType, sanitizeInboundLossType(chosenLossType));
      // Konu değişince eski Tadilat (yanlış department) kaydı ekranda kalmasın.
      if (rest.lossType && rest.lossType !== 'Belirtilmemiş') {
        const source = String(existingAny.customerSource ?? 'expert');
        const customerSource = source === 'private' || source === 'broker' || source === 'insurance'
          ? source
          : 'expert';
        const deptCode = departmentCodeForNewClaim({
          customerSource,
          serviceKind: parseClaimServiceKind(rest.serviceKind ?? existingAny.serviceKind),
          consultancyServiceType: existingAny.consultancyServiceType ?? null,
        });
        let subjectDeptId = await this.resolveDepartmentIdByCode(deptCode);
        if (!subjectDeptId && deptCode === 'hasar-tespit') {
          subjectDeptId = await this.resolveDepartmentIdByCode('hasar-onarim');
        }
        let deptSubject = await resolveDepartmentFileSubjectByLabel(
          this.prisma,
          rest.lossType,
          subjectDeptId,
        );
        if (!deptSubject) {
          deptSubject = await resolveDepartmentFileSubjectByLabel(this.prisma, rest.lossType, null);
        }
        rest.departmentFileSubjectId = deptSubject?.id ?? null;
        if (deptSubject) rest.lossType = deptSubject.name;
        rest.claimSubjectId = await resolveClaimSubjectIdByLabel(this.prisma, rest.lossType);
      } else {
        rest.departmentFileSubjectId = null;
        rest.claimSubjectId = null;
      }
    }

    const addressTouched =
      rawCity !== undefined || rawDistrict !== undefined || rawPropertyAddress !== undefined || rawAddressLine !== undefined;
    if (addressTouched) {
      const nextCity =
        typeof rawCity === 'string'
          ? rawCity.trim()
          : (existingAny.propertyAddress?.city ?? '');
      const nextDistrict =
        typeof rawDistrict === 'string'
          ? rawDistrict.trim() || null
          : (existingAny.propertyAddress?.district ?? null);
      const nextLineRaw =
        typeof rawPropertyAddress === 'string'
          ? rawPropertyAddress
          : typeof rawAddressLine === 'string'
            ? rawAddressLine
            : (existingAny.propertyAddress?.addressLine ?? '');
      const nextLine = String(nextLineRaw).trim();
      const place = readOpenAddressPlace(nextLine, PROVINCES, {
        city: nextCity,
        district: nextDistrict,
      });
      if (place.conflict) throw new BadRequestException(place.conflict);

      if (existingAny.propertyAddressId) {
        await this.prisma.address.update({
          where: { id: existingAny.propertyAddressId },
          data: {
            city: nextCity || 'Belirtilmemiş',
            district: nextDistrict || null,
            ...(nextLine ? { addressLine: nextLine } : {}),
          },
        });
      } else if (nextLine || nextCity) {
        const createdAddress = await this.prisma.address.create({
          data: {
            city: nextCity || 'Belirtilmemiş',
            district: nextDistrict || undefined,
            addressLine: nextLine || [nextCity, nextDistrict].filter(Boolean).join(' / ') || 'Belirtilmemiş',
          },
        });
        rest.propertyAddressId = createdAddress.id;
      }
    }

    if (rest.assignedOfficeUserId !== undefined) {
      const officeId =
        typeof rest.assignedOfficeUserId === 'string' && rest.assignedOfficeUserId.trim()
          ? rest.assignedOfficeUserId.trim()
          : null;
      rest.assignedOfficeUserId = officeId;
      if (officeId && officeId !== existingAny.assignedOfficeUserId) {
        rest.currentResponsibleRole = 'operasyon_sorumlusu';
        rest.currentResponsibleUserId = officeId;
      }
    }

    if (rest.customerId !== undefined) {
      rest.customerId =
        typeof rest.customerId === 'string' && rest.customerId.trim()
          ? rest.customerId.trim()
          : null;
    }

    if (rest.estimatedRepairEndAt !== undefined) {
      if (rest.estimatedRepairEndAt === null || rest.estimatedRepairEndAt === '') {
        rest.estimatedRepairEndAt = null;
      } else {
        const parsed = new Date(String(rest.estimatedRepairEndAt));
        if (Number.isNaN(parsed.getTime())) {
          throw new BadRequestException('Tahmini onarım bitiş tarihi geçersiz');
        }
        rest.estimatedRepairEndAt = parsed;
      }
    }

    // Eşzamanlı düzenleme koruması (optimistic concurrency)
    const expectedUpdatedAt = rest.expectedUpdatedAt ?? rest.expected_updated_at;
    delete rest.expectedUpdatedAt;
    delete rest.expected_updated_at;
    if (expectedUpdatedAt) {
      const expectedMs = new Date(String(expectedUpdatedAt)).getTime();
      const currentMs = new Date((existing as { updatedAt?: Date }).updatedAt as Date).getTime();
      if (!Number.isNaN(expectedMs) && currentMs !== expectedMs) {
        throw new ConflictException(
          'Bu dosya başka bir kullanıcı tarafından güncellendi. Sayfayı yenileyip tekrar deneyin.',
        );
      }
    }

    // Prisma'ya gitmeyen / sahte alanları temizle
    delete rest.approvalStatus;
    delete rest.rejectionReason;
    delete rest.propertyAddress;
    delete rest.customer;
    delete rest.assignedOfficeUser;
    delete rest.claimSubject;
    delete rest.departmentFileSubject;
    delete rest.currentStatus;
    const notifyFileOwner = rest.notifyFileOwner === true;
    delete rest.notifyFileOwner;
    if (rest.insuranceCompanyId !== undefined) {
      const icId = typeof rest.insuranceCompanyId === 'string' ? rest.insuranceCompanyId.trim() : '';
      if (!icId) throw new BadRequestException('Sigorta şirketi zorunludur');
      rest.insuranceCompanyId = icId;
    }
    for (const key of ['channelAgencyCustomerId', 'channelBrokerCustomerId', 'channelExpertCustomerId'] as const) {
      if (rest[key] !== undefined) rest[key] = optionalClaimChannelCustomerId(rest[key]);
    }

    const previousOfficeUserId = existingAny.assignedOfficeUserId ?? null;
    const updated = await this.prisma.claimFile.update({
      where: { id },
      data: rest,
      include: {
        currentStatus: true,
        propertyAddress: true,
        customer: true,
        assignedOfficeUser: { select: { id: true, firstName: true, lastName: true, email: true } },
        insuranceCompany: { select: { id: true, name: true } },
        channelAgencyCustomer: { select: { id: true, shortName: true, companyName: true, fullName: true, firstName: true, lastName: true } },
        channelBrokerCustomer: { select: { id: true, shortName: true, companyName: true, fullName: true, firstName: true, lastName: true } },
        channelExpertCustomer: { select: { id: true, shortName: true, companyName: true, fullName: true, firstName: true, lastName: true } },
        claimSubject: { select: { id: true, name: true } },
        departmentFileSubject: { select: { id: true, name: true } },
      },
    });
    this.cache.invalidatePattern('cache:dashboard:*').catch(() => {});
    const customerName =
      (updated as any).customer?.fullName
      ?? (updated as any).customer?.companyName
      ?? 'Bilinmiyor';
    const nextOffice = (updated as any).assignedOfficeUser as {
      id: string;
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
    } | null;
    const nextOfficeId = (updated as any).assignedOfficeUserId ?? null;
    const ownerChanged = (previousOfficeUserId ?? null) !== (nextOfficeId ?? null);
    const fileSubject = claimFileSubjectName(updated as any);
    const expertOfficeShortName = await this.resolveExpertOfficeShortName({
      customer: (updated as any).customer,
      assignedAdjusterId: (updated as any).assignedAdjusterId ?? null,
    });
    const brokerCustomer = (updated as any).channelBrokerCustomer;
    const agencyCustomer = (updated as any).channelAgencyCustomer;
    const ownerName = `${nextOffice?.firstName ?? ''} ${nextOffice?.lastName ?? ''}`.trim() || null;
    const mailFacts = {
      fileNo: (updated as any).fileNo,
      customerName,
      claimFileId: id,
      insuranceCompanyName: (updated as any).insuranceCompany?.name ?? null,
      fileSubject,
      insuredName: (updated as any).insuredName ?? null,
      city: (updated as any).propertyAddress?.city ?? null,
      district: (updated as any).propertyAddress?.district ?? null,
      address: (updated as any).propertyAddress?.addressLine ?? null,
      notificationAt: (updated as any).notificationDate ?? null,
      fileCreatedAt: (updated as any).createdAt ?? null,
      brokerName: brokerCustomer ? claimChannelFirmLabel(brokerCustomer) : null,
      agencyName: agencyCustomer ? claimChannelFirmLabel(agencyCustomer) : null,
      expertOfficeShortName,
      ihbarCustomerName: ihbarCustomerSubjectLabel((updated as any).customer, (updated as any).insuranceCompany?.name),
    };
    this.notifyHasarOfficeOwnerAssigned({
      actorId: requestingUser?.id ?? null,
      previousOfficeUserId,
      forceNewOwner: ownerChanged,
      officeUser: nextOffice,
      ...mailFacts,
    });
    if (notifyFileOwner && !(ownerChanged && !previousOfficeUserId)) {
      const infoUser = ownerChanged && previousOfficeUserId && previousOfficeUserId !== nextOfficeId
        ? await this.prisma.user.findUnique({
          where: { id: previousOfficeUserId },
          select: { id: true, email: true, firstName: true, lastName: true },
        })
        : nextOffice;
      void this.notifyClaimFileInfoUpdated({
        user: infoUser,
        ...mailFacts,
        priority: (updated as any).priority ?? null,
        ownerName,
      });
    }
    return updated;
  }

  async remove(
    id: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.findOne(id, requestingUser);
    throw new BadRequestException(
      'Hasar dosyası kalıcı olarak silinemez. Dosyayı kapatma veya iptal durum akışı ile pasifleştirin.',
    );
  }

  async assign(
    id: string,
    dto: any,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser);
    const claimFile = await this.findOne(id, requestingUser);

    const updateData: any = {};
    if (dto.assignedFieldUserId !== undefined) {
      if (dto.assignedFieldUserId && (claimFile as any).assignedFieldUserId === dto.assignedFieldUserId) {
        throw new BadRequestException(INSPECTOR_ALREADY_ASSIGNED_MESSAGE);
      }
      updateData.assignedFieldUserId = dto.assignedFieldUserId;
      if (dto.assignedFieldUserId) {
        updateData.assignedInspectorVendorId = null;
        updateData.inspectorAssignedAt = null;
      }
    }
    if (dto.assignedOfficeUserId !== undefined) {
      updateData.assignedOfficeUserId = dto.assignedOfficeUserId;
      if (dto.assignedOfficeUserId) {
        updateData.currentResponsibleRole = 'operasyon_sorumlusu';
        updateData.currentResponsibleUserId = dto.assignedOfficeUserId;
      }
    }
    if (dto.assignedAdjusterId !== undefined) updateData.assignedAdjusterId = dto.assignedAdjusterId;
    if (dto.assignedBranchId !== undefined) updateData.assignedBranchId = dto.assignedBranchId;

    const updated = await this.prisma.claimFile.update({
      where: { id },
      data: updateData,
      include: {
        customer: true,
        assignedFieldUser: { select: { id: true, firstName: true, lastName: true, email: true } },
        assignedOfficeUser: { select: { id: true, firstName: true, lastName: true, email: true } },
        assignedAdjuster: { select: { id: true, firstName: true, lastName: true, email: true } },
        assignedBranch: true,
      },
    });
    this.auditLogsService.log({
      entityType: 'DamageFile',
      entityId: id,
      action: 'UPDATE',
      oldValue: {
        assignedFieldUserId: (claimFile as any).assignedFieldUserId ?? null,
        assignedOfficeUserId: (claimFile as any).assignedOfficeUserId ?? null,
        assignedAdjusterId: (claimFile as any).assignedAdjusterId ?? null,
      },
      newValue: {
        assignedFieldUserId: (updated as any).assignedFieldUserId ?? null,
        assignedOfficeUserId: (updated as any).assignedOfficeUserId ?? null,
        assignedAdjusterId: (updated as any).assignedAdjusterId ?? null,
      },
      userId: dto.userId ?? 'system',
    });

    // In-app bildirim: Saha/ofis personeline atama bildirimi
    {
      const customerName =
        (updated.customer as any)?.fullName ??
        (updated.customer as any)?.companyName ??
        'Bilinmiyor';
      const propertyAddr = (updated as any)?.propertyAddress?.addressLine ?? '';
      const fileNo = (updated as any).fileNo ?? (claimFile as any).fileNo;
      const notifBody = `Yeni dosya atandı: ${fileNo} - ${customerName}${propertyAddr ? ' - ' + propertyAddr : ''}`;

      if (dto.assignedFieldUserId && updated.assignedFieldUser) {
        void this.createInAppNotification({
          userId: (updated.assignedFieldUser as any).id,
          type: 'file_assignment',
          title: 'Yeni Dosya Atandı',
          body: notifBody,
          relatedEntityId: id,
        });
      }
      if (dto.assignedOfficeUserId && updated.assignedOfficeUser) {
        void this.createInAppNotification({
          userId: (updated.assignedOfficeUser as any).id,
          type: 'file_assignment',
          title: 'Dosya Atandı',
          body: notifBody,
          relatedEntityId: id,
        });
      }
    }

    // Email: Atama bildirimi
    if (this.claimEventEmail) {
      const customerName =
        (updated.customer as any)?.fullName ??
        (updated.customer as any)?.companyName ??
        'Bilinmiyor';

      const newAssignees: Array<{ id: string; email: string; name: string }> = [];
      if (
        dto.assignedFieldUserId
        && updated.assignedFieldUser
        && dto.assignedFieldUserId !== (claimFile as any).assignedFieldUserId
      ) {
        const u = updated.assignedFieldUser as any;
        if (u.email) newAssignees.push({ id: u.id, email: u.email, name: `${u.firstName} ${u.lastName}` });
      }

      for (const a of newAssignees) {
        void this.claimEventEmail.onClaimAssigned({
          recipientEmail: a.email,
          recipientUserId: a.id,
          fileNo: (claimFile as any).fileNo,
          customer: customerName,
          assigneeName: a.name,
          claimFileId: id,
        });
      }

      this.notifyHasarOfficeOwnerAssigned({
        actorId: requestingUser?.id ?? null,
        previousOfficeUserId: (claimFile as any).assignedOfficeUserId ?? null,
        officeUser: updated.assignedOfficeUser as {
          id: string;
          email?: string | null;
          firstName?: string | null;
          lastName?: string | null;
        } | null,
        fileNo: (claimFile as any).fileNo,
        customerName,
        claimFileId: id,
        insuranceCompanyName: (claimFile as any).insuranceCompany?.name ?? null,
        fileSubject: claimFileSubjectName(claimFile as any),
        insuredName: (claimFile as any).insuredName ?? null,
        city: (claimFile as any).propertyAddress?.city ?? null,
        district: (claimFile as any).propertyAddress?.district ?? null,
        address: (claimFile as any).propertyAddress?.addressLine ?? null,
        notificationAt: (claimFile as any).notificationDate ?? null,
        fileCreatedAt: (claimFile as any).createdAt ?? null,
        brokerName: (claimFile as any).channelBrokerCustomer
          ? claimChannelFirmLabel((claimFile as any).channelBrokerCustomer)
          : null,
        agencyName: (claimFile as any).channelAgencyCustomer
          ? claimChannelFirmLabel((claimFile as any).channelAgencyCustomer)
          : null,
        ihbarCustomerName: ihbarCustomerSubjectLabel((claimFile as any).customer, (claimFile as any).insuranceCompany?.name),
      });
    }

    // SMS: Sigortalıya atama bildirim SMS'i gönder (eksper/ofis kartı numarası gitmez)
    if (this.smsService && this.templateService) {
      const customer = updated.customer as any;
      const insuredSmsPhone = resolveDigitalApprovalInsuredPhone({
        insuredPhone: (updated as any).insuredPhone,
        customerPhone: customer?.phone,
        customer,
      });

      if (insuredSmsPhone) {
        void (async () => {
          try {
            const template = await this.templateService!.getByType(TEMPLATE_TYPES.SMS_ASSIGNMENT);

            if (template.isActive) {
              // Şirket bilgilerini SystemSettings'den al (varsa)
              const companySetting = await this.prisma.systemSetting.findUnique({
                where: { key: 'company_info' },
              });
              const companyInfo = (companySetting?.value ?? {}) as Record<string, string>;

              const customerName2 =
                String((updated as any).insuredName ?? '').trim()
                || (customer?.fullName ??
                `${customer?.firstName ?? ''} ${customer?.lastName ?? ''}`.trim())
                || 'Sayın Müşteri';

              const message = this.templateService!.interpolate(template.content, {
                musteriAdi: customerName2,
                dosyaNo: (updated as any).fileNo,
                sirketAdi: companyInfo['name'] ?? 'Şirketimiz',
                sirketTelefon: companyInfo['phone'] ?? '',
              });

              await this.smsService!.sendCustomerAssignmentSms({
                to: insuredSmsPhone,
                claimFileId: id,
                templateContent: message,
              });
            }
          } catch (err: any) {
            this.logger.warn(`[ClaimFiles] Atama SMS tetikleyici hatası: ${err?.message}`);
          }
        })();
      }
    }

    this.cache.invalidatePattern('cache:dashboard:*').catch(() => {});
    return updated;
  }

  async changeStatus(
    id: string,
    dto: { toStatusId: string; note?: string },
    userId: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser ?? { id: userId });
    const claimFile = await this.findOne(id, requestingUser);

    const fromStatus = claimFile.currentStatus as any;
    const toStatus = await this.prisma.claimStatus.findUnique({
      where: { id: dto.toStatusId },
    });

    if (!toStatus) {
      throw new BadRequestException('Hedef durum bulunamadı');
    }

    if (fromStatus.isClosedState && toStatus.code === 'closed') {
      return claimFile;
    }
    if (fromStatus.code === 'cancelled' && toStatus.code === 'cancelled') {
      return claimFile;
    }

    const roleCode = requestingUser?.roleCode ?? null;
    if (toStatus.isClosedState && isFieldStaffRole(roleCode)) {
      throw new ForbiddenException(
        'Saha tespit dosyayı kapatamaz. Kapatma dosya sorumlusundadır.',
      );
    }

    if (toStatus.code === 'closed') {
      await this.assertOfficeCloseReady(id);
    }
    if (toStatus.code === 'cancelled') {
      const reason = String(dto.note ?? '').trim();
      if (!hasarCancelReasonOk(reason)) {
        throw new BadRequestException('İptal için açıklama yazınız.');
      }
    }

    const allowedTransitions = STATUS_TRANSITIONS[fromStatus.code] ?? [];
    const officeClosing =
      toStatus.code === 'closed' && toStatus.isClosedState && fromStatus.code !== 'cancelled';
    const officeCancelling =
      toStatus.code === 'cancelled' && fromStatus.code !== 'closed';
    if (!allowedTransitions.includes(toStatus.code) && !officeClosing && !officeCancelling) {
      throw new BadRequestException(
        `'${fromStatus.name}' durumundan '${toStatus.name}' durumuna geçiş yapılamaz`,
      );
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.claimFile.update({
        where: { id },
        data: {
          currentStatusId: dto.toStatusId,
          ...(toStatus.isClosedState ? { closedAt: new Date() } : {}),
        },
        include: { currentStatus: true },
      }),
      this.prisma.claimStatusHistory.create({
        data: {
          claimFileId: id,
          fromStatusId: fromStatus.id,
          toStatusId: dto.toStatusId,
          changedByUserId: userId,
          note: dto.note,
        },
      }),
    ]);
    this.auditLogsService.log({
      entityType: 'DamageFile',
      entityId: id,
      action: 'STATUS_CHANGE',
      oldValue: { statusId: fromStatus.id, statusCode: fromStatus.code, statusName: fromStatus.name },
      newValue: { statusId: toStatus.id, statusCode: toStatus.code, statusName: toStatus.name, note: dto.note ?? null },
      userId,
    });

    // Email: yalnız gerçek kapanış (iptal bu görseli göndermez)
    if (toStatus.code === 'closed' && this.claimEventEmail) {
      const fullFile = claimFile as any;
      const closedAt = new Date().toLocaleDateString('tr-TR');

      // Yönetici ve atanmış personele bildirim
      const emailTargets: Array<{ userId: string; email: string }> = [];
      if (fullFile.assignedOfficeUser?.email) {
        emailTargets.push({ userId: fullFile.assignedOfficeUserId, email: fullFile.assignedOfficeUser.email });
      }
      if (fullFile.assignedFieldUser?.email) {
        emailTargets.push({ userId: fullFile.assignedFieldUserId, email: fullFile.assignedFieldUser.email });
      }

      const customerName =
        fullFile.customer?.fullName ?? fullFile.customer?.companyName ?? 'Bilinmiyor';

      for (const target of emailTargets) {
        void this.claimEventEmail.onClaimClosed({
          recipientEmail: target.email,
          recipientUserId: target.userId,
          fileNo: (claimFile as any).fileNo,
          customer: customerName,
          closedAt,
          claimFileId: id,
        });
      }

      // Dış partiler (sigorta, eksper, broker, asistans): kapanış görseli. Meridyen personele gitmez.
      void this.sendHasarFileClosureMails(id, fullFile).catch((err) =>
        this.logger.warn(`[Kapanış maili] ${err?.message}`),
      );

      // In-app bildirim: Atanmış personele dosya kapandı bildirimi
      const fileNo = (claimFile as any).fileNo;
      const closeNotifBody = `Dosya kapatıldı: ${fileNo} - ${customerName}`;
      const closeNotifTargets: string[] = [];
      if (fullFile.assignedFieldUserId) closeNotifTargets.push(fullFile.assignedFieldUserId);
      if (fullFile.assignedOfficeUserId) closeNotifTargets.push(fullFile.assignedOfficeUserId);
      for (const uid of [...new Set(closeNotifTargets)]) {
        void this.createInAppNotification({
          userId: uid,
          type: 'file_closed',
          title: 'Dosya Kapatıldı',
          body: closeNotifBody,
          relatedEntityId: id,
        });
      }

      void this.vendorProfile?.onFileCompleted({ type: 'claim_file', id }).catch((err) =>
        this.logger.warn(`[VendorIntelligenceProfile] Kapanış hook: ${err?.message}`),
      );

      // Anket zorunlu değil; kapanışta kampanya oluşur, WhatsApp linki gönderilmez.
      void this.surveys?.ensureCampaignForClaimFile(id).catch((err) =>
        this.logger.warn(`[Survey] Kapanış kampanyası: ${err?.message}`),
      );
    }

    return updated;
  }

  /**
   * Dosya sorumlusu kapatır. Saha field-close bunu çağırmaz.
   */
  async officeClose(
    id: string,
    userId: string,
    requestingUser?: { id: string; roleCode?: string | null },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser ?? { id: userId });
    if (isFieldStaffRole(requestingUser?.roleCode)) {
      throw new ForbiddenException(
        'Saha tespit dosyayı kapatamaz. Kapatma dosya sorumlusundadır.',
      );
    }
    const closed = await this.prisma.claimStatus.findFirst({
      where: { code: 'closed' },
    });
    if (!closed?.isClosedState) {
      throw new BadRequestException('Kapalı dosya durumu bulunamadı');
    }
    return this.changeStatus(
      id,
      { toStatusId: closed.id, note: 'Dosya kapatıldı' },
      userId,
      requestingUser,
    );
  }

  /**
   * Hizmet iptal: açıklama zorunlu. Saha iptal edemez.
   */
  async officeCancel(
    id: string,
    userId: string,
    reason: string,
    requestingUser?: { id: string; roleCode?: string | null },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser ?? { id: userId });
    if (isFieldStaffRole(requestingUser?.roleCode)) {
      throw new ForbiddenException(
        'Saha tespit dosyayı iptal edemez. İptal dosya sorumlusundadır.',
      );
    }
    const note = String(reason ?? '').trim();
    if (!hasarCancelReasonOk(note)) {
      throw new BadRequestException('İptal için açıklama yazınız.');
    }
    const cancelled = await this.prisma.claimStatus.findFirst({
      where: { code: 'cancelled' },
    });
    if (!cancelled) {
      throw new BadRequestException('İptal dosya durumu bulunamadı');
    }
    return this.changeStatus(
      id,
      { toStatusId: cancelled.id, note },
      userId,
      requestingUser,
    );
  }

  private async assertOfficeCloseReady(claimFileId: string) {
    const [file, report, invoice, sentReport] = await Promise.all([
      this.prisma.claimFile.findUnique({
        where: { id: claimFileId },
        select: {
          currentStatus: { select: { code: true } },
          kapanisButceJson: true,
          serviceKind: true,
        },
      }),
      this.prisma.repairReport.findFirst({
        where: { claimFileId, status: { in: [...APPROVED_REPAIR_REPORT_STATUSES] } },
        select: { id: true },
      }),
      this.prisma.invoiceRequest.findFirst({
        where: {
          claimFileId,
          status: { in: ['pending', 'approved', 'invoiced'] },
        },
        select: { id: true },
      }),
      this.prisma.repairReport.findFirst({
        where: { claimFileId, status: { in: [...HASAR_TESPIT_REPORT_SENT_STATUSES] } },
        select: { id: true },
      }),
    ]);
    const kapanis = parseHasarKapanisButce(file?.kapanisButceJson);
    const missing = hasarOfficeCloseMissing({
      inspection: isInspectionServiceKind(file?.serviceKind),
      reportSentToCustomer: Boolean(sentReport),
      statusCode: file?.currentStatus?.code,
      hasApprovedReport: Boolean(report),
      remainingRepairDropped: kapanis.remainingRepairDropped,
      hasBillable: kapanis.hasBillable,
      customerAgreed: kapanis.customerAgreed,
      infoWhatsappAt: kapanis.infoWhatsappAt,
      closeBudgetStartedAt: kapanis.closeBudgetStartedAt,
      hasInvoiceRequest: Boolean(invoice),
    });
    if (missing.length) {
      throw new BadRequestException(
        `Dosya süreçleri tamamlanmadan kapatılamaz: ${missing.join(', ')}. Hizmet iptalse Dosyayı İptal Et kullanın.`,
      );
    }
  }

  private async resolveExpertOfficeShortName(params: {
    customer?: {
      subType?: string | null;
      shortName?: string | null;
      companyName?: string | null;
      fullName?: string | null;
    } | null;
    assignedAdjusterId?: string | null;
  }): Promise<string> {
    const sub = String(params.customer?.subType || '');
    if (sub === 'eksper_firmasi' || sub === 'eksper') {
      return String(params.customer?.shortName || '').trim();
    }
    if (!params.assignedAdjusterId) return '';
    const user = await this.prisma.user.findUnique({
      where: { id: params.assignedAdjusterId },
      select: { adjuster: { select: { company: true } } },
    });
    const company = String(user?.adjuster?.company || '').trim();
    if (!company) return '';
    const office = await this.prisma.customer.findFirst({
      where: {
        status: 'active',
        subType: { in: ['eksper_firmasi', 'eksper'] },
        OR: [{ companyName: company }, { fullName: company }, { shortName: company }],
      },
      select: { shortName: true },
    });
    return String(office?.shortName || '').trim();
  }

  /**
   * Hasar dosya kapanışı — sigorta, eksper, broker, asistans.
   * Meridyen personeline bu görsel gitmez (onlar onClaimClosed alır).
   */
  private async sendHasarFileClosureMails(claimFileId: string, claimFile: any) {
    const mailer = this.emailService;
    if (!mailer) return;

    const departmentName = String(claimFile.department?.name || 'Hasar Onarım').trim() || 'Hasar Onarım';
    const fileNo = String(claimFile.fileNo || '').trim();
    const insuranceCompanyName = String(claimFile.insuranceCompany?.name || '').trim();
    const fileSubject = String(
      claimFile.claimSubject?.name
      || claimFile.departmentFileSubject?.name
      || '',
    ).trim()
      || await settingsDefinedFileSubjectName(
        this.prisma,
        claimFile.lossType,
        claimFile.departmentId,
      );
    const insuredName = String(claimFile.insuredName || '').trim();
    const insuredPhone = String(claimFile.insuredPhone || '').trim();
    const notificationAt = claimFile.notificationDate || null;
    const fileCreatedAt = claimFile.createdAt || null;
    const closedAt = claimFile.closedAt || new Date();

    const inspectionFile = isInspectionServiceKind(claimFile.serviceKind);
    let fileFeeAmount = Number(claimFile.financialSummary?.fileFeeRevenue || 0);
    if (inspectionFile) {
      // Hasar Tespit: bedel dosyaya girilen hizmet bedelidir (KDV hariç); rapor toplamı tespit edilen hasardır.
      const fees = await this.prisma.claimFileRevenue.findMany({
        where: { claimFileId, revenueType: 'file_fee', status: { not: 'cancelled' } },
        select: { amount: true },
      });
      fileFeeAmount = fees.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    } else if (!(fileFeeAmount > 0)) {
      const approved = await this.prisma.repairReport.findFirst({
        where: {
          claimFileId,
          status: { in: [...APPROVED_REPAIR_REPORT_STATUSES] },
        },
        orderBy: { updatedAt: 'desc' },
        select: { totalSalesAmount: true },
      });
      fileFeeAmount = Number(approved?.totalSalesAmount || 0);
    }

    type Dispatch = { email: string; organizationName: string; audience: FileClosureAudience; greeting: string };
    const seen = new Set<string>();
    const dispatches: Dispatch[] = [];
    const add = (
      raw: string | null | undefined,
      organizationName: string,
      audience: FileClosureAudience,
      greeting = 'Sn. Yetkili,',
    ) => {
      const email = String(raw || '').trim().toLowerCase();
      if (!isUsableOutboundEmail(email)) {
        this.logger.warn(`${MISSING_EMAIL_SKIP_LOG}${raw ? `: ${organizationName}` : ''}`);
        return;
      }
      if (seen.has(email) || isMeridyenInternalMailbox(email)) return;
      seen.add(email);
      dispatches.push({ email, organizationName: organizationName.trim(), audience, greeting });
    };

    const serviceRoute = await loadHizmetKartlari(this.prisma).then((cards) => {
      const card = findHizmetKarti(cards, hizmetKartiCodeForClaim({
        serviceKind: claimFile.serviceKind,
        consultancyServiceType: claimFile.consultancyServiceType,
      }));
      return card
        ? { approval: card.approvalParties, correspondence: card.correspondenceParties }
        : null;
    });
    const route = resolveClaimMailRoute({
      serviceKind: claimFile.serviceKind,
      consultancyServiceType: claimFile.consultancyServiceType,
      mailRouteJson: claimFile.mailRouteJson,
      serviceMailRoute: serviceRoute,
    });
    if (route) {
      const lane = new Set(route.correspondence);
      const partyIds = [
        lane.has('broker') ? claimFile.channelBrokerCustomerId : null,
        lane.has('agency') ? claimFile.channelAgencyCustomerId : null,
        lane.has('expert') ? claimFile.channelExpertCustomerId : null,
      ].filter((id): id is string => Boolean(id));
      const cards = partyIds.length
        ? await this.prisma.customer.findMany({
          where: { id: { in: partyIds } },
          select: {
            id: true,
            email: true,
            companyName: true,
            fullName: true,
            shortName: true,
            contactFirstName: true,
            contactLastName: true,
            firstName: true,
            lastName: true,
            authorizedPerson: true,
          },
        })
        : [];
      const cardOf = (id?: string | null) => cards.find((row) => row.id === id);
      if (lane.has('insurance')) add(claimFile.insuranceCompany?.contactEmail, insuranceCompanyName, 'other');
      for (const party of ['broker', 'agency', 'expert'] as const) {
        if (!lane.has(party)) continue;
        const id = party === 'broker' ? claimFile.channelBrokerCustomerId
          : party === 'agency' ? claimFile.channelAgencyCustomerId
            : claimFile.channelExpertCustomerId;
        const card = cardOf(id);
        add(card?.email, customerFirmTitle(card), 'other', closureCardGreeting(card));
      }
    } else {
    add(claimFile.insuranceCompany?.contactEmail, insuranceCompanyName, 'other');

    const expertOfficeRows = await this.prisma.repairReport.findMany({
      where: { claimFileId, expertOfficeId: { not: null } },
      select: {
        expertOffice: {
          select: {
            email: true,
            companyName: true,
            fullName: true,
            shortName: true,
            contactFirstName: true,
            contactLastName: true,
            firstName: true,
            lastName: true,
            authorizedPerson: true,
          },
        },
      },
      take: 20,
    });
    for (const row of expertOfficeRows) {
      add(
        row.expertOffice?.email,
        customerFirmTitle(row.expertOffice),
        'other',
        closureCardGreeting(row.expertOffice),
      );
    }
    add(
      claimFile.assignedAdjuster?.email || claimFile.assignedAdjuster?.adjuster?.email,
      String(claimFile.assignedAdjuster?.adjuster?.company || '').trim()
        || `${claimFile.assignedAdjuster?.firstName || ''} ${claimFile.assignedAdjuster?.lastName || ''}`.trim(),
      'other',
      closureCardGreeting(null, `${claimFile.assignedAdjuster?.firstName || ''} ${claimFile.assignedAdjuster?.lastName || ''}`.trim()),
    );

    const customerSubType = String(claimFile.customer?.subType || '').trim();
    const customerTitle = customerFirmTitle(claimFile.customer);
    const customerGreeting = closureCardGreeting(claimFile.customer);
    if (customerSubType === 'asistan_firmasi') {
      add(claimFile.customer?.email, customerTitle, 'assistance', customerGreeting);
    } else if (customerSubType === 'broker_firmasi') {
      add(claimFile.customer?.email, customerTitle, 'other', customerGreeting);
    } else if (customerSubType === 'eksper_firmasi' || customerSubType === 'eksper') {
      add(claimFile.customer?.email, customerTitle, 'other', customerGreeting);
    }

    const contacts = claimFile.customer?.id
      ? await this.prisma.customerContact.findMany({
          where: { customerId: claimFile.customer.id, email: { not: null } },
          select: { email: true, name: true },
          take: 10,
        })
      : [];
    if (customerSubType === 'asistan_firmasi' || customerSubType === 'broker_firmasi'
      || customerSubType === 'eksper_firmasi' || customerSubType === 'eksper') {
      const audience: FileClosureAudience = customerSubType === 'asistan_firmasi' ? 'assistance' : 'other';
      for (const contact of contacts) {
        add(contact.email, customerTitle, audience, closureCardGreeting(claimFile.customer, contact.name));
      }
      const channels = claimFile.customer?.id
        ? await this.prisma.contactInfo.findMany({
            where: { customerId: claimFile.customer.id, type: 'email' },
            select: { type: true, label: true, value: true },
          })
        : [];
      for (const mailbox of generalMailboxesFromContactInfos(channels)) {
        add(mailbox, customerTitle, audience, customerGreeting);
      }
    }
    }

    if (!dispatches.length) {
      this.logger.warn(`[Kapanış maili] ${fileNo}: dış alıcı yok`);
      return;
    }

    if (inspectionFile && dispatches.length === 0) {
      // Hasar Tespit ilk muhatap: Sigorta → Broker → Eksper (kartta adres olan ilk taraf).
      const partyCards = await this.prisma.customer.findMany({
        where: {
          id: {
            in: [claimFile.channelBrokerCustomerId, claimFile.channelExpertCustomerId].filter(
              (id): id is string => Boolean(id),
            ),
          },
        },
        select: {
          id: true,
          email: true,
          companyName: true,
          fullName: true,
          shortName: true,
          contactFirstName: true,
          contactLastName: true,
          firstName: true,
          lastName: true,
          authorizedPerson: true,
        },
      });
      const broker = partyCards.find((row) => row.id === claimFile.channelBrokerCustomerId);
      const expert = partyCards.find((row) => row.id === claimFile.channelExpertCustomerId);
      const first = hasarTespitIlkMuhatap({
        insurance: { name: insuranceCompanyName, email: claimFile.insuranceCompany?.contactEmail },
        broker: broker ? { name: customerFirmTitle(broker), email: broker.email } : null,
        expert: expert ? { name: customerFirmTitle(expert), email: expert.email } : null,
      });
      if (first) {
        const card = first.party === 'broker' ? broker : first.party === 'expert' ? expert : null;
        add(first.email, first.name, 'other', card ? closureCardGreeting(card) : 'Sn. Yetkili,');
      }
    }

    const subject = `Dosya Kapanışı – ${fileNo}`;
    const infoCopyRows = claimFile.customer?.id
      ? await this.prisma.customerContact.findMany({
        where: { customerId: claimFile.customer.id },
        select: { email: true, mailCopyInfo: true },
      })
      : [];
    const infoCopies = customerContactCopyEmails(infoCopyRows, 'info')
      .filter((email) => !dispatches.some((item) => item.email === email) && !isMeridyenInternalMailbox(email));
    for (let index = 0; index < dispatches.length; index += 1) {
      const item = dispatches[index];
      const data = {
        departmentName,
        organizationName: item.organizationName,
        greeting: item.greeting,
        fileNo,
        insuranceCompanyName,
        fileSubject,
        insuredName,
        insuredPhone,
        notificationAt,
        fileCreatedAt,
        closedAt,
        fileFeeAmount: fileFeeAmount > 0 ? fileFeeAmount : null,
        audience: item.audience,
        nextStepText: 'Dosya kapatılmıştır. Sorularınız için bizimle iletişime geçebilirsiniz.',
      };
      const result = await mailer.sendEmail(
        item.email,
        subject,
        buildFileClosureEmailHtml(data),
        {
          text: buildFileClosureEmailPlaintext(data),
          mailbox: 'HASAR',
          cc: index === 0 ? infoCopies.map((email) => ({ email })) : undefined,
        },
      );
      if (!result.sent || result.via !== 'graph') {
        this.logger.warn(
          `[Kapanış maili] ${fileNo} → ${item.email} gitmedi: ${result.errorMsg || result.via || 'graph yok'}`,
        );
      }
    }
  }

  async getTimeline(
    id: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    const file = await this.findOne(id, requestingUser);

    const history = await this.prisma.claimStatusHistory.findMany({
      where: { claimFileId: id },
      include: {
        fromStatus: true,
        toStatus: true,
        changedByUser: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { changedAt: 'asc' },
    });

    return history.map((h) => ({
      ...h,
      fromStatus: h.fromStatus ? overlayClaimStatusProductName(h.fromStatus, file.serviceKind) : h.fromStatus,
      toStatus: h.toStatus ? overlayClaimStatusProductName(h.toStatus, file.serviceKind) : h.toStatus,
    }));
  }

  async suggestAssigneesByRegion(
    city: string,
    district?: string,
    roleCode: 'office_staff' | 'field_staff' = 'office_staff',
  ) {
    const province = await this.prisma.province.findFirst({
      where: { name: { equals: city, mode: 'insensitive' } },
    });
    if (!province) return [];

    let districtRecord: { id: string } | null = null;
    if (district) {
      districtRecord = await this.prisma.district.findFirst({
        where: {
          provinceId: province.id,
          name: { equals: district, mode: 'insensitive' },
        },
      });
    }

    const serviceAreaWhere: any = { provinceId: province.id };
    if (districtRecord) {
      serviceAreaWhere.OR = [{ districtId: districtRecord.id }, { districtId: null }];
    } else {
      serviceAreaWhere.districtId = null;
    }

    const countKey = roleCode === 'field_staff' ? 'assignedFieldClaimFiles' : 'assignedOfficeClaimFiles';

    const serviceAreas = await this.prisma.userServiceArea.findMany({
      where: serviceAreaWhere,
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            role: { select: { id: true, name: true, code: true } },
            _count: {
              select: {
                assignedFieldClaimFiles: {
                  where: { currentStatus: { isClosedState: false } },
                },
                assignedOfficeClaimFiles: {
                  where: { currentStatus: { isClosedState: false } },
                },
              },
            },
          },
        },
        province: { select: { id: true, name: true } },
        district: { select: { id: true, name: true } },
      },
    });

    const userMap = new Map<string, typeof serviceAreas[number]>();
    for (const sa of serviceAreas) {
      const userRole = (sa.user.role?.code ?? '').toLowerCase().replace(/-/g, '_');
      if (userRole !== roleCode) continue;
      const existing = userMap.get(sa.userId);
      if (!existing || (sa.districtId !== null && existing.districtId === null)) {
        userMap.set(sa.userId, sa);
      }
    }

    // Saha personeli: hiç hizmet bölgesi yoksa Türkiye geneli kabul edilir
    if (roleCode === 'field_staff') {
      const nationwide = await this.prisma.user.findMany({
        where: {
          status: { notIn: ['inactive', 'INACTIVE', 'archived', 'ARCHIVED'] },
          role: { code: { in: ['field_staff', 'FIELD_STAFF'] } },
          serviceAreas: { none: {} },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          role: { select: { id: true, name: true, code: true } },
          _count: {
            select: {
              assignedFieldClaimFiles: {
                where: { currentStatus: { isClosedState: false } },
              },
              assignedOfficeClaimFiles: {
                where: { currentStatus: { isClosedState: false } },
              },
            },
          },
        },
        take: 50,
      });
      for (const user of nationwide) {
        if (userMap.has(user.id)) continue;
        userMap.set(user.id, {
          userId: user.id,
          provinceId: province.id,
          districtId: null,
          user,
          province: { id: province.id, name: province.name },
          district: null,
        } as typeof serviceAreas[number]);
      }
    }

    return Array.from(userMap.values())
      .sort((a, b) => {
        const aLoad = a.user._count?.[countKey] ?? 0;
        const bLoad = b.user._count?.[countKey] ?? 0;
        return aLoad - bLoad;
      })
      .slice(0, 5)
      .map((sa) => ({
        user: sa.user,
        province: sa.province,
        district: sa.district,
        activeFileCount: sa.user._count?.[countKey] ?? 0,
      }));
  }

  private async suggestAssigneesFallback(roleCode: 'office_staff' | 'field_staff', limit = 5) {
    const countKey = roleCode === 'field_staff' ? 'assignedFieldClaimFiles' : 'assignedOfficeClaimFiles';
    const roleCodes =
      roleCode === 'field_staff'
        ? ['field_staff', 'FIELD_STAFF']
        : ['office_staff', 'OFFICE_STAFF'];

    const users = await this.prisma.user.findMany({
      where: {
        status: { notIn: ['inactive', 'INACTIVE', 'archived', 'ARCHIVED'] },
        role: { code: { in: roleCodes } },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: { select: { id: true, name: true, code: true } },
        _count: {
          select: {
            assignedFieldClaimFiles: {
              where: { currentStatus: { isClosedState: false } },
            },
            assignedOfficeClaimFiles: {
              where: { currentStatus: { isClosedState: false } },
            },
          },
        },
      },
      take: 50,
    });

    return users
      .sort((a, b) => (a._count[countKey] ?? 0) - (b._count[countKey] ?? 0))
      .slice(0, limit)
      .map((user) => ({
        user,
        province: null,
        district: null,
        activeFileCount: user._count[countKey] ?? 0,
      }));
  }

  async getAssignableStaff(
    role: 'office_staff' | 'field_staff' = 'office_staff',
    includeDelegates?: 'acil_yardim' | 'hasar' | 'both',
    area?: { city?: string; district?: string },
  ) {
    const roleCodes =
      role === 'field_staff'
        ? ['field_staff', 'FIELD_STAFF']
        : ['office_staff', 'OFFICE_STAFF'];

    const staff = await this.prisma.user.findMany({
      where: {
        status: { notIn: ['inactive', 'INACTIVE', 'archived', 'ARCHIVED'] },
        role: { code: { in: roleCodes } },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: { select: { id: true, name: true, code: true } },
        serviceAreas: {
          select: {
            province: { select: { name: true } },
            district: { select: { name: true } },
          },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: OFFICE_SETTINGS_CATALOG_LIMIT,
    });

    const mappedStaff = staff.map((user) => ({
      ...user,
      serviceAreas: (user.serviceAreas ?? []).map((sa) => ({
        provinceName: sa.province?.name ?? null,
        districtName: sa.district?.name ?? null,
      })),
    }));

    if (role === 'field_staff' && (area?.city !== undefined || area?.district !== undefined)) {
      return filterStaffByFileArea(mappedStaff, area.city, area.district);
    }

    if (role === 'field_staff' || !includeDelegates || !this.operationalAccessGrants) {
      return mappedStaff;
    }

    const delegates = await this.operationalAccessGrants.listActiveFunctionDelegates(includeDelegates);
    const extraIds = delegates
      .map((d) => d.id)
      .filter((id) => !staff.some((s) => s.id === id));
    if (extraIds.length === 0) return mappedStaff;

    const extra = await this.prisma.user.findMany({
      where: {
        id: { in: extraIds },
        status: { notIn: ['inactive', 'INACTIVE', 'archived', 'ARCHIVED'] },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: { select: { id: true, name: true, code: true } },
      },
    });

    return mergeAssignableStaffWithDelegates(mappedStaff, extra);
  }

  async convertInspectionToRepair(
    id: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.assertHasarFileMutationAllowed(requestingUser);
    const file = await this.findOne(id, requestingUser);
    if (!isHasarTespitClaim({
      serviceKind: (file as { serviceKind?: string | null }).serviceKind,
      consultancyServiceType: (file as {
        consultancyServiceType?: { code?: string | null; name?: string | null } | null;
      }).consultancyServiceType,
    })) {
      return file;
    }
    return this.update(id, { serviceKind: 'repair', consultancyServiceTypeId: null }, requestingUser);
  }

  async suggestResponsible(claimFileId: string, role: 'office_staff' | 'field_staff' = 'office_staff') {
    const claimFile = await this.prisma.claimFile.findUnique({
      where: { id: claimFileId },
      include: {
        propertyAddress: true,
      },
    });

    if (!claimFile) throw new NotFoundException('Hasar dosyası bulunamadı');

    let suggestions: Awaited<ReturnType<typeof this.suggestAssigneesByRegion>> = [];
    if (claimFile.propertyAddress) {
      suggestions = await this.suggestAssigneesByRegion(
        claimFile.propertyAddress.city,
        claimFile.propertyAddress.district ?? undefined,
        role,
      );
    }

    if (suggestions.length > 0) return suggestions.slice(0, 3);
    return this.suggestAssigneesFallback(role, 5);
  }

  async getInsuranceScopes(userId: string): Promise<string[]> {
    const scopes = await this.prisma.userInsuranceCompanyScope.findMany({
      where: { userId },
      select: { insuranceCompanyId: true },
    });
    return scopes.map((s) => s.insuranceCompanyId);
  }

  async getAssistantCustomerScopes(userId: string): Promise<string[]> {
    const scopes = await this.prisma.userAssistantCustomerScope.findMany({
      where: { userId },
      select: { customerId: true },
    });
    return scopes.map((s) => s.customerId);
  }

  /**
   * Eksper kullanıcının bağlı ekspertiz firması müşteri id'leri.
   * Gelen kutudan açılan hasarlarda customerId = ekspertiz firması olur.
   */
  async getExpertOfficeCustomerIds(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        portalCustomerId: true,
        adjuster: { select: { company: true, email: true } },
      },
    });
    if (!user) return [];

    if (user.portalCustomerId) {
      return [user.portalCustomerId];
    }

    const company = user.adjuster?.company?.trim();
    const emails = [user.email, user.adjuster?.email]
      .map((e) => e?.trim().toLowerCase())
      .filter((e): e is string => Boolean(e));

    const or: Array<Record<string, unknown>> = [];
    if (company) {
      or.push({ companyName: { equals: company, mode: 'insensitive' } });
      or.push({ fullName: { equals: company, mode: 'insensitive' } });
    }
    for (const email of emails) {
      or.push({ email: { equals: email, mode: 'insensitive' } });
    }
    if (!or.length) return [];

    const rows = await this.prisma.customer.findMany({
      where: {
        status: 'active',
        entityType: 'corporate',
        subType: { in: ['eksper_firmasi', 'eksper'] },
        OR: or,
      },
      select: { id: true },
      take: 20,
    });
    return rows.map((r) => r.id);
  }

  /** Broker kullanıcının bağlı broker firması müşteri id’leri. */
  async getBrokerOfficeCustomerIds(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { portalCustomerId: true },
    });
    if (!user?.portalCustomerId) return [];
    return [user.portalCustomerId];
  }

  /**
   * Sigorta / asistans portalı Canlı İzle — pin + dosya özeti alanları.
   * Kapsam JWT / insuranceCompanyIds / assistantCustomerIds ile sınırlanır.
   */
  async getLiveMap(
    params: {
      claimSubjectId?: string;
      city?: string;
      statusGroup?: string;
      assignedOfficeUserId?: string;
      insuranceCompanyIds?: string[];
      assistantCustomerIds?: string[];
      limit?: number;
    },
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    const limit = Math.min(Math.max(Number(params?.limit) || 500, 1), 1000);
    const statusGroup = String(params?.statusGroup ?? 'all').trim().toLowerCase();
    const allowClosedFallback =
      statusGroup === 'open' || statusGroup === 'all' || statusGroup === '';

    const buildWhere = (closed: boolean) => {
      const baseWhere: Record<string, unknown> = closed
        ? {
            currentStatus: { isClosedState: true },
            updatedAt: { gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) },
          }
        : {
            currentStatus: { code: { notIn: [...CLOSED_CLAIM_STATUS_CODES] } },
          };

      if (params?.insuranceCompanyIds?.length) {
        baseWhere.insuranceCompanyId = { in: params.insuranceCompanyIds };
      }
      if (params?.assistantCustomerIds?.length) {
        baseWhere.customerId = { in: params.assistantCustomerIds };
      }
      if (params?.claimSubjectId?.trim()) {
        baseWhere.claimSubjectId = params.claimSubjectId.trim();
      }
      if (params?.assignedOfficeUserId?.trim()) {
        baseWhere.assignedOfficeUserId = params.assignedOfficeUserId.trim();
      }

      const city = params?.city?.trim();
      if (city && city.toLocaleLowerCase('tr-TR') !== 'all') {
        baseWhere.OR = [
          { propertyAddress: { city: { equals: city, mode: 'insensitive' } } },
          { customer: { city: { equals: city, mode: 'insensitive' } } },
        ];
      }

      if (!closed) {
        if (statusGroup === 'in_repair') {
          baseWhere.currentStatus = {
            code: { in: ['repair_in_progress', 'repair_planning', 'supplier_assigned'] },
          };
        } else if (statusGroup === 'approval_pending') {
          delete baseWhere.currentStatus;
          baseWhere.repairReports = {
            some: { status: { in: [...APPROVAL_WAITING_REPORT_STATUSES] } },
          };
        }
      }

      return applyClaimFileListScope(
        baseWhere,
        normalizeRequestUser(requestingUser),
        params?.insuranceCompanyIds,
        params?.assistantCustomerIds,
      ) as any;
    };

    const liveMapSelect = {
      id: true,
      fileNo: true,
      lossType: true,
      productBranch: true,
      propertyType: true,
      slaDueAt: true,
      supplierAssignedAt: true,
      estimatedRepairEndAt: true,
      claimSubjectId: true,
      assignedOfficeUserId: true,
      currentStatus: { select: { id: true, code: true, name: true, color: true } },
      claimSubject: { select: { id: true, name: true } },
      propertyAddress: {
        select: {
          city: true,
          district: true,
          latitude: true,
          longitude: true,
          addressLine: true,
        },
      },
      customer: {
        select: {
          city: true,
          latitude: true,
          longitude: true,
        },
      },
      assignedOfficeUser: {
        select: { id: true, firstName: true, lastName: true },
      },
      vendorContracts: {
        where: { status: { notIn: ['cancelled'] } },
        orderBy: { createdAt: 'desc' as const },
        take: 1,
        select: { startDate: true, deliveryDate: true, status: true },
      },
      repairReports: {
        orderBy: { createdAt: 'desc' as const },
        take: 8,
        select: {
          id: true,
          status: true,
          externalApprovals: {
            where: { status: 'approved' },
            orderBy: { respondedAt: 'desc' as const },
            take: 1,
            select: { respondedAt: true },
          },
        },
      },
    };

    let rows = await this.prisma.claimFile.findMany({
      where: buildWhere(false),
      take: limit,
      orderBy: { updatedAt: 'desc' },
      select: liveMapSelect,
    });

    if (rows.length === 0 && allowClosedFallback) {
      rows = await this.prisma.claimFile.findMany({
        where: buildWhere(true),
        take: limit,
        orderBy: { updatedAt: 'desc' },
        select: liveMapSelect,
      });
    }

    const now = Date.now();
    const data = rows.map((row) => {
      const contract = row.vendorContracts[0] ?? null;
      let approvedAt: Date | null = null;
      for (const report of row.repairReports) {
        const hit = report.externalApprovals[0]?.respondedAt;
        if (hit) {
          approvedAt = hit;
          break;
        }
      }
      const delayRisk = row.slaDueAt != null && new Date(row.slaDueAt).getTime() < now;
      const repairStartAt = contract?.startDate ?? row.supplierAssignedAt ?? null;
      const estimatedRepairEndAt = contract?.deliveryDate ?? row.estimatedRepairEndAt ?? null;
      const inRepair = ['repair_in_progress', 'repair_planning', 'supplier_assigned'].includes(
        row.currentStatus?.code ?? '',
      );

      return {
        id: row.id,
        fileNo: row.fileNo,
        lossType: row.lossType,
        productBranch: row.productBranch,
        propertyType: row.propertyType,
        claimSubjectId: row.claimSubjectId,
        claimSubject: row.claimSubject,
        currentStatus: row.currentStatus,
        propertyAddress: row.propertyAddress,
        customer: row.customer,
        assignedOfficeUserId: row.assignedOfficeUserId,
        assignedOfficeUser: row.assignedOfficeUser,
        slaDueAt: row.slaDueAt,
        delayRisk,
        inRepair,
        approvedAt,
        repairStartAt,
        estimatedRepairEndAt,
        contractDeliveryDate: contract?.deliveryDate ?? null,
        manualEstimatedRepairEndAt: row.estimatedRepairEndAt,
      };
    });

    return {
      data,
      meta: {
        total: data.length,
        delayed: data.filter((d) => d.delayRisk).length,
        inRepair: data.filter((d) => d.inRepair).length,
      },
    };
  }

  async checkFileNo(
    fileNo: string,
    excludeId?: string,
    excludeType?: 'hasar' | 'acil',
  ): Promise<{ exists: boolean; usedBy: 'hasar' | 'acil' | null; matchedRecord?: { id: string; status?: string } | null }> {
    const trimmed = fileNo.trim();
    const claimExcludeId = excludeType === 'hasar' ? excludeId : undefined;
    const emergencyExcludeId = excludeType === 'acil' ? excludeId : undefined;

    const existingClaimId = await findClaimFileIdByCompactFileNo(this.prisma, trimmed, claimExcludeId);
    if (existingClaimId) {
      return { exists: true, usedBy: 'hasar', matchedRecord: { id: existingClaimId } };
    }

    const existingEmergencyId = await findEmergencyCaseIdByCompactFileNo(
      this.prisma,
      trimmed,
      emergencyExcludeId,
    );
    if (existingEmergencyId) {
      return { exists: true, usedBy: 'acil', matchedRecord: { id: existingEmergencyId } };
    }

    return { exists: false, usedBy: null, matchedRecord: null };
  }

  // ── Ofis-Saha İş Akışı ────────────────────────────────────────────────────

  private async applyWorkflowStatus(
    fileId: string,
    statusCode: string,
    userId: string,
    options?: { note?: string; responsibleRole?: string },
  ) {
    const file = await this.prisma.claimFile.findUnique({
      where: { id: fileId },
      select: { currentStatusId: true },
    });
    if (!file) return null;

    const seedCodeMap: Record<string, string> = {
      SUPPLIER_ASSIGNED: 'pre_review',
      APPOINTMENT_SCHEDULED: 'site_visit_planned',
      INSPECTION_DONE: 'site_visit_done',
      COST_REPORT_SUBMITTED: 'budget_submitted',
    };
    const lookupCode = seedCodeMap[statusCode] ?? statusCode;
    let status = await this.prisma.claimStatus.findFirst({ where: { code: lookupCode } });
    if (!status) {
      const dynamicId = await this.getOrCreateStatusByCode(statusCode);
      if (!dynamicId) return null;
      status = await this.prisma.claimStatus.findUnique({ where: { id: dynamicId } });
    }
    if (!status || file.currentStatusId === status.id) return status?.id ?? null;

    await this.prisma.$transaction([
      this.prisma.claimFile.update({
        where: { id: fileId },
        data: {
          currentStatusId: status.id,
          lastActivityAt: new Date(),
          lastHumanActionAt: new Date(),
          ...(options?.responsibleRole ? { currentResponsibleRole: options.responsibleRole } : {}),
        },
      }),
      this.prisma.claimStatusHistory.create({
        data: {
          claimFileId: fileId,
          fromStatusId: file.currentStatusId,
          toStatusId: status.id,
          changedByUserId: userId,
          note: options?.note,
        },
      }),
    ]);
    return status.id;
  }

  /** Formda «Açılış Bildirimi Gönder» seçilirse ilk muhataba (Sigorta → Broker → Eksper) Hasar kutusundan gider. */
  private async sendHasarTespitOpeningNotice(
    created: any,
    requestingUser?: { id?: string; userId?: string; roleCode?: string; role?: { code?: string } },
  ) {
    const actorId = String(requestingUser?.id ?? requestingUser?.userId ?? created.assignedOfficeUserId ?? '').trim();
    const actorRole = String(requestingUser?.roleCode ?? requestingUser?.role?.code ?? 'office_staff');
    const log = (description: string, metadata: Record<string, unknown>) =>
      actorId
        ? this.logActivity({
          claimFileId: created.id,
          action: 'NOTE_ADDED',
          actorId,
          actorRole,
          description,
          metadata: { kind: 'hasar_tespit_opening_notice', ...metadata },
        }).catch(() => undefined)
        : Promise.resolve();

    const cardEmail = (c: any): string | null => {
      if (!c) return null;
      const direct = String(c.email ?? '').trim();
      if (direct) return direct;
      const contacts = Array.isArray(c.contacts) ? c.contacts : [];
      const primary = contacts.find((row: any) => row?.isPrimary && String(row?.email ?? '').trim());
      const any = primary ?? contacts.find((row: any) => String(row?.email ?? '').trim());
      return any ? String(any.email).trim() : null;
    };
    const muhatap = hasarTespitIlkMuhatap({
      insurance: { name: created.insuranceCompany?.name, email: created.insuranceCompany?.contactEmail },
      broker: created.channelBrokerCustomer
        ? { name: claimChannelFirmLabel(created.channelBrokerCustomer), email: cardEmail(created.channelBrokerCustomer) }
        : null,
      expert: created.channelExpertCustomer
        ? { name: claimChannelFirmLabel(created.channelExpertCustomer), email: cardEmail(created.channelExpertCustomer) }
        : null,
    });
    if (!muhatap || !this.emailService) {
      await log('Açılış bildirimi gönderilmedi: sigorta, broker ve eksperde e-posta yok.', { status: 'skipped' });
      return;
    }

    const owner = created.assignedOfficeUserId
      ? await this.prisma.user.findUnique({
        where: { id: created.assignedOfficeUserId },
        select: { firstName: true, lastName: true, phone: true, email: true },
      })
      : null;
    const html = buildHasarTespitAcilisEmailHtml({
      organizationName: muhatap.name,
      recipientParty: muhatap.party,
      insuranceCompanyName: created.insuranceCompany?.name ?? null,
      fileNo: created.fileNo,
      insuredName: created.insuredName ?? null,
      fileSubject: claimFileSubjectName(created),
      city: created.propertyAddress?.city ?? null,
      district: created.propertyAddress?.district ?? null,
      notificationAtLabel: formatClaimNotificationAt(created.notificationDate, created.createdAt),
      openedAt: created.createdAt,
      ownerName: owner ? `${owner.firstName ?? ''} ${owner.lastName ?? ''}`.trim() : null,
      ownerPhone: owner?.phone ?? null,
      ownerEmail: owner?.email ?? null,
    });
    const result = await this.emailService.sendEmail(
      muhatap.email,
      hasarTespitAcilisSubject(created.insuranceCompany?.name, created.fileNo),
      html,
    );
    const sent = Boolean(result?.sent);
    await log(
      sent
        ? `Açılış bildirimi ${muhatap.name || 'ilk muhatap'} adresine gitti (${muhatap.email}).`
        : `Açılış bildirimi gönderilemedi (${muhatap.email}).`,
      {
        status: sent ? 'sent' : 'failed',
        to: muhatap.email,
        party: muhatap.party,
        errorMsg: sent ? null : (result as { errorMsg?: string })?.errorMsg ?? null,
      },
    );
  }

  private async logActivity(params: {
    claimFileId: string;
    action: 'SUPPLIER_ASSIGNED' | 'SUPPLIER_REMOVED' | 'APPOINTMENT_SCHEDULED' | 'APPOINTMENT_UPDATED' | 'INSPECTION_DONE' | 'COST_REPORT_SUBMITTED' | 'ATTACHMENT_ADDED' | 'STATUS_CHANGED' | 'NOTE_ADDED';
    actorId: string;
    actorRole: string;
    description: string;
    metadata?: Record<string, any>;
  }) {
    await this.prisma.fileActivityLog.create({
      data: {
        claimFileId: params.claimFileId,
        action: params.action as any,
        actorId: params.actorId,
        actorRole: params.actorRole,
        description: params.description,
        metadata: params.metadata ?? {},
      },
    });
  }

  private async getOrCreateStatusByCode(code: string): Promise<string | null> {
    const status = await this.prisma.claimStatus.findFirst({ where: { code } });
    if (status) return status.id;
    // Create missing workflow status on the fly
    const newStatus = await this.prisma.claimStatus.create({
      data: {
        code,
        name: STATUS_CODE_LABELS[code] ?? code,
        sequenceNo: 100,
        color: STATUS_CODE_COLORS[code] ?? '#6B7280',
      },
    });
    return newStatus.id;
  }

  async assignInspectorVendor(fileId: string, vendorId: string, actor: any, note?: string) {
    const file = await this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: { supplierAssignments: { select: { vendorId: true } } },
    });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');

    if (file.assignedInspectorVendorId === vendorId) {
      throw new BadRequestException(INSPECTOR_ALREADY_ASSIGNED_MESSAGE);
    }

    if (file.supplierAssignments.some((s) => s.vendorId === vendorId)) {
      throw new BadRequestException(SUPPLIER_CANNOT_BE_INSPECTOR_MESSAGE);
    }

    const vendor = await this.prisma.vendor.findFirst({
      where: { id: vendorId, status: 'active', canActAsInspector: true },
    });
    if (!vendor) throw new BadRequestException('Seçilen tedarikçi tespitçi olarak görevlendirilmemiş veya aktif değil.');

    await this.prisma.claimFile.update({
      where: { id: fileId },
      data: {
        assignedInspectorVendorId: vendorId,
        inspectorAssignedAt: new Date(),
        assignedFieldUserId: null,
      },
    });

    await this.prisma.repairReport.updateMany({
      where: { claimFileId: fileId, status: 'draft' },
      data: { inspectorName: vendor.name },
    });

    const updated = await this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: {
        assignedInspectorVendor: {
          select: {
            id: true, name: true, city: true, district: true, type: true,
            phone: true, authorizedPhone: true, canActAsInspector: true,
          },
        },
        currentStatus: true,
      },
    });
    if (!updated) throw new NotFoundException('Dosya bulunamadı.');

    await this.logActivity({
      claimFileId: fileId,
      action: 'NOTE_ADDED',
      actorId: actor.id,
      actorRole: actor.role?.code ?? 'unknown',
      description: `Tespitçi (tedarikçi) "${vendor.name}" atandı.`,
      metadata: { vendorId, vendorName: vendor.name, note },
    });

    return updated;
  }

  private readonly supplierVendorSelect = {
    id: true,
    name: true,
    city: true,
    district: true,
    type: true,
    phone: true,
    authorizedPhone: true,
  } as const;

  private supplierAssignmentsInclude() {
    return {
      orderBy: [{ sortOrder: 'asc' as const }, { assignedAt: 'asc' as const }],
      include: { vendor: { select: this.supplierVendorSelect } },
    };
  }

  /** Birincil alan (assignedSupplierId) = join’deki ilk tedarikçi */
  private async syncPrimarySupplier(fileId: string) {
    const first = await this.prisma.claimFileSupplier.findFirst({
      where: { claimFileId: fileId },
      orderBy: [{ sortOrder: 'asc' }, { assignedAt: 'asc' }],
    });
    await this.prisma.claimFile.update({
      where: { id: fileId },
      data: {
        assignedSupplierId: first?.vendorId ?? null,
        supplierAssignedAt: first?.assignedAt ?? null,
      },
    });
  }

  private async loadClaimWithSuppliers(fileId: string) {
    return this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: {
        assignedSupplier: { select: this.supplierVendorSelect },
        supplierAssignments: this.supplierAssignmentsInclude(),
        currentStatus: true,
        propertyAddress: true,
      },
    });
  }

  /**
   * Dosyaya bir veya birden fazla tedarikçi ekler (teklif toplama).
   * Geriye uyum: supplierId tekil; supplierIds çoklu. İkisi birleştirilir.
   */
  async assignSupplier(
    fileId: string,
    supplierIdOrIds: string | string[],
    actor: any,
    note?: string,
    supplierNotes?: Record<string, string>,
  ) {
    const supplierIds = (Array.isArray(supplierIdOrIds) ? supplierIdOrIds : [supplierIdOrIds])
      .map((id) => String(id ?? '').trim())
      .filter(Boolean);
    const uniqueIds = [...new Set(supplierIds)];
    if (uniqueIds.length === 0) {
      throw new BadRequestException('En az bir tedarikçi seçiniz.');
    }

    const noteFor = (vendorId: string): string | null => {
      const per = supplierNotes?.[vendorId];
      if (typeof per === 'string' && per.trim()) return per.trim();
      if (typeof note === 'string' && note.trim()) return note.trim();
      return null;
    };

    const file = await this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: {
        assignedSupplier: true,
        propertyAddress: true,
        claimSubject: { select: { name: true } },
        supplierAssignments: { select: { vendorId: true, sortOrder: true } },
      },
    });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');

    const vendors = await this.prisma.vendor.findMany({
      where: { id: { in: uniqueIds } },
      select: { ...this.supplierVendorSelect, status: true },
    });
    if (vendors.length !== uniqueIds.length) {
      throw new NotFoundException('Bir veya daha fazla tedarikçi bulunamadı.');
    }

    const existingIds = new Set(file.supplierAssignments.map((s) => s.vendorId));
    const inspectorVendorId = (file as { assignedInspectorVendorId?: string | null }).assignedInspectorVendorId ?? null;
    const conflicts = supplierAssignConflicts({
      vendorIds: uniqueIds,
      existingSupplierIds: existingIds,
      inspectorVendorId,
    });
    const conflictIds = new Set(conflicts.map((c) => c.vendorId));
    const toAdd = vendors.filter((v) => !conflictIds.has(v.id));
    const toUpdateNotes = vendors.filter((v) => existingIds.has(v.id) && noteFor(v.id) != null);
    const maxSort = file.supplierAssignments.reduce((m, s) => Math.max(m, s.sortOrder), -1);
    const now = new Date();

    if (toAdd.length === 0 && toUpdateNotes.length === 0 && conflicts.length > 0) {
      throw new BadRequestException(supplierAssignConflictMessage(conflicts));
    }

    // Mevcut atamada görev tanımı kaydı sessizce düşmesin
    for (const v of toUpdateNotes) {
      await this.prisma.claimFileSupplier.updateMany({
        where: { claimFileId: fileId, vendorId: v.id },
        data: { note: noteFor(v.id) },
      });
    }

    if (toAdd.length > 0) {
      await this.prisma.claimFileSupplier.createMany({
        data: toAdd.map((v, i) => ({
          claimFileId: fileId,
          vendorId: v.id,
          assignedAt: now,
          note: noteFor(v.id),
          sortOrder: maxSort + 1 + i,
        })),
        skipDuplicates: true,
      });
      await this.syncPrimarySupplier(fileId);

      const names = toAdd.map((v) => v.name).join(', ');
      await this.applyWorkflowStatus(fileId, 'SUPPLIER_ASSIGNED', actor.id, {
        note: toAdd.length === 1
          ? `Tedarikçi atandı: ${names}`
          : `Tedarikçiler atandı: ${names}`,
        responsibleRole: 'saha_personeli',
      });

      await this.logActivity({
        claimFileId: fileId,
        action: 'SUPPLIER_ASSIGNED',
        actorId: actor.id,
        actorRole: actor.role?.code ?? 'unknown',
        description: toAdd.length === 1
          ? `Tedarikçi "${names}" atandı.`
          : `${toAdd.length} tedarikçi atandı: ${names}.`,
        metadata: {
          supplierIds: toAdd.map((v) => v.id),
          supplierNames: toAdd.map((v) => v.name),
          note,
          supplierNotes,
        },
      });
    } else if (toUpdateNotes.length > 0) {
      await this.logActivity({
        claimFileId: fileId,
        action: 'SUPPLIER_ASSIGNED',
        actorId: actor.id,
        actorRole: actor.role?.code ?? 'unknown',
        description: 'Tedarikçi görev tanımı güncellendi.',
        metadata: {
          supplierIds: toUpdateNotes.map((v) => v.id),
          supplierNotes,
          note,
        },
      });
    }

    const updated = await this.loadClaimWithSuppliers(fileId);
    if (!updated) throw new NotFoundException('Dosya bulunamadı.');

    let assignmentWhatsApp: { phone: string | null; message: string; url: string } | null = null;
    const assignmentWhatsApps: { vendorId: string; vendorName: string; phone: string | null; message: string; url: string }[] = [];
    if (this.templateService && toAdd.length > 0) {
      try {
        const template = await this.templateService.getByType(TEMPLATE_TYPES.WHATSAPP_VENDOR_ASSIGNMENT);
        if (template.isActive) {
          const addr = file.propertyAddress;
          const hasarAdresi = [
            addr?.addressLine,
            addr?.district,
            addr?.city,
          ].filter(Boolean).join(', ') || 'Adres dosyada tanımlı değil';
          for (const vendor of toAdd) {
            const message = this.templateService.interpolate(template.content, {
              musteriAdi: file.insuredName?.trim() || '—',
              dosyaNo: file.fileNo,
              tedarikciAdi: vendor.name,
              isTanimi: file.claimSubject?.name ?? file.lossType ?? 'Hasar Onarım',
              hasarAdresi,
            });
            const rawPhone = vendor.authorizedPhone ?? vendor.phone ?? '';
            const url = buildWhatsAppMeUrl(rawPhone, message) ?? '';
            const phone = normalizeWhatsAppPhone(rawPhone);
            const item = { vendorId: vendor.id, vendorName: vendor.name, phone, message, url };
            assignmentWhatsApps.push(item);
            if (!assignmentWhatsApp) assignmentWhatsApp = { phone: item.phone, message: item.message, url: item.url };
          }
        }
      } catch (err: any) {
        this.logger.warn(`[ClaimFiles] Tedarikçi WhatsApp şablonu: ${err?.message}`);
      }
    }

    const assignedSuppliers = updated.supplierAssignments.map((s) => s.vendor);
    return {
      ...updated,
      assignedSuppliers,
      newlyAssignedCount: toAdd.length,
      alreadyAssignedCount: conflicts.length,
      alreadyAssignedMessage: conflicts.length > 0 ? supplierAssignConflictMessage(conflicts) : null,
      assignmentWhatsApp,
      assignmentWhatsApps,
    };
  }

  async removeSupplier(fileId: string, vendorId: string, actor: any) {
    const file = await this.prisma.claimFile.findUnique({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');

    const link = await this.prisma.claimFileSupplier.findUnique({
      where: { claimFileId_vendorId: { claimFileId: fileId, vendorId } },
      include: { vendor: { select: { id: true, name: true } } },
    });
    if (!link) throw new NotFoundException('Bu tedarikçi dosyaya atanmamış.');

    await this.prisma.claimFileSupplier.delete({ where: { id: link.id } });
    await this.syncPrimarySupplier(fileId);

    await this.logActivity({
      claimFileId: fileId,
      action: 'SUPPLIER_REMOVED',
      actorId: actor.id,
      actorRole: actor.role?.code ?? 'unknown',
      description: `Tedarikçi "${link.vendor.name}" dosyadan kaldırıldı.`,
      metadata: { supplierId: vendorId, supplierName: link.vendor.name },
    });

    const updated = await this.loadClaimWithSuppliers(fileId);
    if (!updated) throw new NotFoundException('Dosya bulunamadı.');
    return {
      ...updated,
      assignedSuppliers: updated.supplierAssignments.map((s) => s.vendor),
    };
  }

  async createFileAppointment(fileId: string, body: { scheduledDate: string; notes?: string }, actor: any) {
    const file = await this.prisma.claimFile.findUnique({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');

    const appointment = await this.prisma.fileAppointment.create({
      data: {
        claimFileId: fileId,
        scheduledDate: new Date(body.scheduledDate),
        notes: body.notes,
        status: 'planned',
        createdByUserId: actor.id,
      },
      include: { createdBy: { select: { id: true, firstName: true, lastName: true } } },
    });

    const statusId = await this.getOrCreateStatusByCode('APPOINTMENT_SCHEDULED');
    if (statusId) {
      await this.applyWorkflowStatus(fileId, 'APPOINTMENT_SCHEDULED', actor.id, {
        note: body.notes,
        responsibleRole: 'saha_personeli',
      });
    }

    await this.logActivity({
      claimFileId: fileId,
      action: 'APPOINTMENT_SCHEDULED',
      actorId: actor.id,
      actorRole: actor.role?.code ?? 'unknown',
      description: `Randevu planlandı: ${new Date(body.scheduledDate).toLocaleString('tr-TR')}`,
      metadata: { appointmentId: appointment.id, scheduledDate: body.scheduledDate },
    });

    this.cache.invalidatePattern('cache:dashboard:*').catch(() => {});
    return appointment;
  }

  async getFileAppointments(
    fileId: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.findOne(fileId, requestingUser);
    return this.prisma.fileAppointment.findMany({
      where: { claimFileId: fileId },
      include: { createdBy: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { scheduledDate: 'asc' },
    });
  }

  async getActivityLog(
    fileId: string,
    requestingUser?: { id: string; roleCode?: string | null; vendorId?: string | null },
  ) {
    await this.findOne(fileId, requestingUser);
    const rows = await this.prisma.fileActivityLog.findMany({
      where: { claimFileId: fileId },
      include: { actor: { select: { id: true, firstName: true, lastName: true, role: { select: { name: true, code: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    if (canSeeHasarTespitBedel(requestingUser?.roleCode)) return rows;
    return rows.map((row) => {
      const kind = (row.metadata as { kind?: string } | null)?.kind;
      return kind === HASAR_TESPIT_BEDEL_LOG_KIND ? { ...row, metadata: { kind } } : row;
    });
  }

  async addInspectionNote(fileId: string, body: { note: string; estimatedCost?: number }, actor: any) {
    const file = await this.prisma.claimFile.findUnique({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');
    await this.assertFieldInspectionReady(fileId);

    const note = await this.prisma.note.create({
      data: {
        claimFileId: fileId,
        noteType: 'inspection',
        content: toTitleCaseTR(String(body.note ?? '').trim()) || String(body.note ?? '').trim(),
        isPrivate: false,
        authorUserId: actor.id,
      },
    });

    const statusId = await this.getOrCreateStatusByCode('INSPECTION_DONE');
    const updateData: any = {};
    if (body.estimatedCost !== undefined) updateData.estimatedCostAmount = body.estimatedCost;
    if (Object.keys(updateData).length) {
      await this.prisma.claimFile.update({ where: { id: fileId }, data: updateData });
    }
    if (statusId) {
      await this.applyWorkflowStatus(fileId, 'INSPECTION_DONE', actor.id, {
        note: body.note,
        responsibleRole: 'operasyon_sorumlusu',
      });
    }

    await this.logActivity({
      claimFileId: fileId,
      action: 'INSPECTION_DONE',
      actorId: actor.id,
      actorRole: actor.role?.code ?? 'unknown',
      description: 'Saha tespiti yapıldı ve not eklendi.',
      metadata: { noteId: note.id, estimatedCost: body.estimatedCost },
    });

    return note;
  }

  /** Fotoğraf ve saha notu yoksa tespit bitmez. Sonlandırma notu bu kontrolden sonra yazılır. */
  private async assertFieldInspectionReady(fileId: string) {
    const [docs, fieldNote] = await Promise.all([
      this.prisma.entityDocument.findMany({
        where: { entityType: 'claim_file', entityId: fileId },
        select: { mimeType: true, notes: true, fileName: true },
      }),
      this.prisma.note.findMany({
        where: {
          claimFileId: fileId,
          noteType: { in: ['field', 'field_correction'] },
        },
        select: { content: true },
      }),
    ]);
    const hasPhoto = docs.some((doc) => {
      const mime = doc.mimeType || '';
      const looksImage =
        mime.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(doc.fileName || '');
      return looksImage && isAcilInspectionPhotoNotes(doc.notes);
    });
    const hasNote = fieldNote.some((note) => Boolean(note.content?.trim()));
    if (!hasPhoto || !hasNote) {
      throw new BadRequestException('Tespit fotoğrafı ve tespit notu zorunludur.');
    }
  }

  /**
   * Saha «Dosyayı Kapat» / field-close tespiti sonlandırır.
   * Dosya dosya sorumlusuna açık düşer; kapatma onda.
   */
  async closeAfterFieldInspection(
    fileId: string,
    actor: { id: string; role?: { code?: string } | null; roleCode?: string },
    note?: string,
  ) {
    const file = await this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: { currentStatus: true },
    });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');
    if (file.currentStatus?.isClosedState) {
      return file;
    }
    const already = await this.prisma.fileActivityLog.findFirst({
      where: { claimFileId: fileId, action: 'INSPECTION_DONE' },
      select: { id: true },
    });
    if (already) {
      return file;
    }
    await this.addInspectionNote(
      fileId,
      { note: note?.trim() || 'Saha tespiti tamamlandı.' },
      actor,
    );
    return this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: { currentStatus: true },
    });
  }

  async submitCostReport(fileId: string, body: { totalCost: number; description: string; storageKey?: string }, actor: any) {
    const file = await this.prisma.claimFile.findUnique({ where: { id: fileId } });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');

    const statusId = await this.getOrCreateStatusByCode('COST_REPORT_SUBMITTED');
    await this.prisma.claimFile.update({
      where: { id: fileId },
      data: {
        estimatedCostAmount: body.totalCost,
      },
    });
    if (statusId) {
      await this.applyWorkflowStatus(fileId, 'COST_REPORT_SUBMITTED', actor.id, {
        note: body.description,
        responsibleRole: 'operasyon_sorumlusu',
      });
    }

    await this.logActivity({
      claimFileId: fileId,
      action: 'COST_REPORT_SUBMITTED',
      actorId: actor.id,
      actorRole: actor.role?.code ?? 'unknown',
      description: `Maliyet raporu gönderildi: ${body.totalCost.toLocaleString('tr-TR')} TL`,
      metadata: { totalCost: body.totalCost, description: body.description, storageKey: body.storageKey },
    });

    return { fileId, totalCost: body.totalCost, submittedAt: new Date() };
  }

  async getNearbyVendors(fileId: string, purpose: 'supplier' | 'inspector' = 'supplier') {
    const file = await this.prisma.claimFile.findUnique({
      where: { id: fileId },
      include: { propertyAddress: true },
    });
    if (!file) throw new NotFoundException('Dosya bulunamadı.');

    let city = normalizeLocationLabel(file.propertyAddress?.city);
    let districtName = normalizeLocationLabel(file.propertyAddress?.district);
    const addressLine = file.propertyAddress?.addressLine?.trim() || '';

    // city placeholder / boşsa adres satırından il-ilçe parse (v331 backfill kaçırılan dosyalar)
    if ((!city || !districtName) && addressLine) {
      const parsed = await resolveCityDistrictFromAddress(this.prisma, addressLine);
      if (!city && parsed.city) city = parsed.city;
      if (!districtName && parsed.district) districtName = parsed.district;

      // Kalıcı iyileştirme: Belirtilmemiş / boş city'yi parse sonucuna yaz
      if (
        file.propertyAddress
        && parsed.city
        && !normalizeLocationLabel(file.propertyAddress.city)
      ) {
        try {
          await this.prisma.address.update({
            where: { id: file.propertyAddress.id },
            data: {
              city: parsed.city,
              ...(parsed.district && !normalizeLocationLabel(file.propertyAddress.district)
                ? { district: parsed.district }
                : {}),
            },
          });
        } catch (err: any) {
          this.logger.warn(`[ClaimFiles] Adres bölge backfill başarısız: ${err?.message}`);
        }
      }
    }

    const { provinceId, districtId } = await resolveProvinceDistrictIds(
      this.prisma,
      city,
      districtName,
    );

    const where = buildVendorNearbyWhere({
      provinceId,
      districtId,
      city,
      districtName,
      purpose,
    });

    const vendorSelect = {
      id: true, name: true, type: true, phone: true, email: true, authorizedPhone: true,
      city: true, district: true, category: true, canActAsInspector: true, createdAt: true,
      serviceAreas: { include: { province: true, district: true } },
    } as const;

    // Ada göre ilk 100 kesilmez: yeni kayıt (createdAt) pencerede kalır.
    let vendors = await this.prisma.vendor.findMany({
      where,
      select: vendorSelect,
      take: 500,
      orderBy: { createdAt: 'desc' },
    });

    if (vendors.length === 0 && purpose !== 'inspector') {
      vendors = await this.prisma.vendor.findMany({
        where: buildSupplierFallbackWhere(['hasar', 'her_ikisi']),
        select: vendorSelect,
        take: 500,
        orderBy: { createdAt: 'desc' },
      });
    }

    if (city && vendors.length > 1) {
      const cityLower = city.toLocaleLowerCase('tr-TR');
      vendors = [...vendors].sort((a, b) => {
        const aCity = (a.city ?? '').toLocaleLowerCase('tr-TR') === cityLower ? 0 : 1;
        const bCity = (b.city ?? '').toLocaleLowerCase('tr-TR') === cityLower ? 0 : 1;
        if (aCity !== bCity) return aCity - bCity;
        return a.name.localeCompare(b.name, 'tr');
      });
    }

    return vendors;
  }

  private async loadApproval72hReminderClaim(claimFileId: string) {
    const claim = await this.prisma.claimFile.findUnique({
      where: { id: claimFileId },
      select: {
        id: true,
        fileNo: true,
        insuredName: true,
        serviceKind: true,
        mailRouteJson: true,
        assignedOfficeUserId: true,
        currentResponsibleUserId: true,
        propertyAddress: { select: { city: true, district: true } },
        insuranceCompany: { select: { id: true, name: true, contactEmail: true } },
        consultancyServiceType: { select: { code: true, name: true } },
        channelAgencyCustomer: {
          select: {
            id: true,
            email: true,
            companyName: true,
            shortName: true,
            fullName: true,
            firstName: true,
            lastName: true,
            contacts: { select: { id: true, name: true, email: true, isPrimary: true }, take: 20 },
            contactInfos: { select: { type: true, label: true, value: true }, take: 20 },
          },
        },
        channelBrokerCustomer: {
          select: {
            id: true,
            email: true,
            companyName: true,
            shortName: true,
            fullName: true,
            firstName: true,
            lastName: true,
            contacts: { select: { id: true, name: true, email: true, isPrimary: true }, take: 20 },
            contactInfos: { select: { type: true, label: true, value: true }, take: 20 },
          },
        },
        channelExpertCustomer: {
          select: {
            id: true,
            email: true,
            companyName: true,
            shortName: true,
            fullName: true,
            firstName: true,
            lastName: true,
            contacts: { select: { id: true, name: true, email: true, isPrimary: true }, take: 20 },
            contactInfos: { select: { type: true, label: true, value: true }, take: 20 },
          },
        },
        repairReports: {
          orderBy: [{ versionNo: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: {
            id: true,
            updatedAt: true,
            expertOffice: {
              select: {
                id: true,
                email: true,
                companyName: true,
                shortName: true,
                fullName: true,
                firstName: true,
                lastName: true,
                contacts: { select: { id: true, name: true, email: true, isPrimary: true }, take: 20 },
                contactInfos: { select: { type: true, label: true, value: true }, take: 20 },
              },
            },
          },
        },
      },
    });
    if (!claim) throw new NotFoundException('Dosya bulunamadı.');
    return claim;
  }

  private assertApproval72hReminderActor(
    claim: { assignedOfficeUserId?: string | null; currentResponsibleUserId?: string | null },
    actor: { id?: string; userId?: string; roleCode?: string; role?: { code?: string } },
  ) {
    const actorId = actor?.id ?? actor?.userId;
    const role = String(actor?.roleCode ?? actor?.role?.code ?? '').toLowerCase();
    const isAdmin = role === 'admin' || role === 'manager' || role === 'ops_manager';
    if (isAdmin) return;
    if (!actorId) throw new ForbiddenException('İşlemi yapan kullanıcı bulunamadı.');
    const owners = [claim.assignedOfficeUserId, claim.currentResponsibleUserId].filter(Boolean);
    if (!owners.includes(actorId)) {
      throw new ForbiddenException('Onay hatırlatması yalnız dosya sorumlusu tarafından gönderilir.');
    }
  }

  async getApproval72hReminderOptions(
    claimFileId: string,
    actor: { id?: string; userId?: string; roleCode?: string; role?: { code?: string } },
  ) {
    const claim = await this.loadApproval72hReminderClaim(claimFileId);
    this.assertApproval72hReminderActor(claim, actor);
    const recipients = buildApproval72hReminderRecipients({
      serviceKind: claim.serviceKind,
      consultancyServiceType: claim.consultancyServiceType,
      mailRouteJson: claim.mailRouteJson,
      insuranceCompany: claim.insuranceCompany,
      channelAgencyCustomer: claim.channelAgencyCustomer,
      channelBrokerCustomer: claim.channelBrokerCustomer,
      channelExpertCustomer: claim.channelExpertCustomer,
      expertOffice: claim.repairReports[0]?.expertOffice ?? null,
    });
    return {
      claimFileId: claim.id,
      fileNo: claim.fileNo,
      insuredName: claim.insuredName ?? null,
      title: APPROVAL_72H_OWNER_PROMPT_TITLE,
      message: buildApproval72hOwnerDialogMessage({
        fileNo: claim.fileNo,
        insuredName: claim.insuredName,
      }),
      fromDisplayName: APPROVAL_72H_FROM_DISPLAY_NAME,
      recipients,
      preferredEmails: recipients.filter((r) => r.preferred).map((r) => r.email),
    };
  }

  async sendApproval72hReminder(
    claimFileId: string,
    selectedEmails: string[],
    actor: { id?: string; userId?: string; roleCode?: string; role?: { code?: string } },
  ) {
    const claim = await this.loadApproval72hReminderClaim(claimFileId);
    this.assertApproval72hReminderActor(claim, actor);
    const recipients = buildApproval72hReminderRecipients({
      serviceKind: claim.serviceKind,
      consultancyServiceType: claim.consultancyServiceType,
      mailRouteJson: claim.mailRouteJson,
      insuranceCompany: claim.insuranceCompany,
      channelAgencyCustomer: claim.channelAgencyCustomer,
      channelBrokerCustomer: claim.channelBrokerCustomer,
      channelExpertCustomer: claim.channelExpertCustomer,
      expertOffice: claim.repairReports[0]?.expertOffice ?? null,
    });
    const confirmed = filterConfirmedApproval72hEmails(selectedEmails ?? [], recipients);
    if (!confirmed.length) {
      throw new BadRequestException('Hatırlatma için onay muhatabı seçilmedi veya adres izinli listede değil.');
    }
    if (!this.claimEventEmail) {
      throw new BadRequestException('Mail servisi hazır değil.');
    }

    const city = String(claim.propertyAddress?.city ?? '').trim();
    const district = String(claim.propertyAddress?.district ?? '').trim();
    const cityDistrict = city && district ? `${city} / ${district}` : city || district;
    const insuranceCompanyName = String(claim.insuranceCompany?.name ?? '').trim();
    const insuredName = String(claim.insuredName ?? '').trim();
    if (!insuranceCompanyName || !insuredName || !cityDistrict) {
      throw new BadRequestException('Dosya özeti eksik — hatırlatma gönderilemez.');
    }

    const report = claim.repairReports[0];
    const awaitingHistory = report
      ? await this.prisma.reportApprovalHistory.findFirst({
          where: { reportId: report.id, action: { in: ['pending_approval', 'submitted'] } },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        })
      : null;
    const awaitingSince = awaitingHistory?.createdAt ?? report?.updatedAt ?? new Date();
    const hoursWaiting = hoursSince(awaitingSince) ?? 72;

    const byEmail = new Map(recipients.map((r) => [r.email.trim().toLowerCase(), r]));
    const sentTo: string[] = [];
    const errors: string[] = [];
    for (const email of confirmed) {
      const row = byEmail.get(email.trim().toLowerCase());
      const result = await this.claimEventEmail.onApproval72hCustomerReminder({
        recipientEmail: email,
        recipientName: row?.name ?? null,
        fileNo: claim.fileNo,
        customerName: row?.name || row?.role || 'Onay Muhatabı',
        insuranceCompanyName,
        insuredName,
        cityDistrict,
        hoursWaiting,
        claimFileId: claim.id,
      });
      if (result.sent) sentTo.push(email);
      else errors.push(result.errorMsg ?? email);
    }

    if (!sentTo.length) {
      throw new BadRequestException(errors[0] || 'Hatırlatma maili gönderilemedi.');
    }

    const actorId = actor?.id ?? actor?.userId;
    if (actorId) {
      await this.prisma.notification.create({
        data: {
          userId: actorId,
          type: APPROVAL_72H_REMINDER_SENT_TYPE,
          title: 'Onay Hatırlatması Gönderildi',
          body: `${claim.fileNo} → ${sentTo.join(', ')}`,
          channel: 'email',
          status: 'read',
          relatedEntityType: 'claim_file',
          relatedEntityId: claim.id,
        },
      });
    }

    return { sentTo, skipped: errors };
  }
}
