import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveAppUrl } from '@/common/utils/app-url';
import {
  buildPanelUrl,
  panelHasarDosyasiPath,
  panelOnarimRaporuPath,
  panelRevizyonTalebiPath,
} from '@/common/utils/panel-url';
import { EmailService } from './email.service';
import {
  claimFilePlaceLabel,
  filterRepairReportMailAttachments,
  formatEmergencyFileAddress,
  packInlineMailAttachments,
  repairCompletedMailCopy,
} from '@sigorta/shared';
import {
  buildApprovalReminderEmailHtml,
  buildApprovalReminderEmailSubject,
  buildApprovalReminderEmailText,
} from './approval-reminder-email.template';
import {
  buildNotificationEmailHtml,
  buildRaporOnaylandiEmailHtml,
  buildTransactionalEmailHtml,
  formatSnPersonGreeting,
  raporOnaylandiIntro,
  raporOnaylandiSubject,
  yeniIhbarSubject,
} from './email.template';
import { buildInboxIhbarEmailTemplate } from '@/modules/operation-inbox/inbox-ihbar-email';

function claimPriorityMailLabel(value?: string | null): string {
  const key = String(value ?? '').trim().toLowerCase();
  if (key === 'low' || key === 'dusuk') return 'Düşük';
  if (key === 'medium' || key === 'orta') return 'Orta';
  if (key === 'high' || key === 'yuksek') return 'Yüksek';
  if (key === 'critical' || key === 'kritik') return 'Kritik';
  return 'Normal';
}

@Injectable()
export class ClaimEventEmailService {
  private readonly appUrl: string;

  constructor(
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {
    this.appUrl = resolveAppUrl(this.config);
  }

  /** 1. Yeni dosya oluşturuldu */
  async onNewClaimFile(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    claimFileId: string;
    customerLongName?: string | null;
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
  }) {
    const actionUrl = buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId));
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'newClaimFile',
      params.recipientEmail,
      yeniIhbarSubject(params.ihbarCustomerName || params.expertOfficeShortName, params.fileSubject),
      buildInboxIhbarEmailTemplate({
        fileType: 'hasar',
        fileNo: params.fileNo,
        notificationAt: params.notificationAt,
        fileCreatedAt: params.fileCreatedAt,
        brokerName: params.brokerName,
        agencyName: params.agencyName,
        customerLongName: params.customerLongName,
        insuranceCompanyName: params.insuranceCompanyName,
        fileSubject: params.fileSubject,
        insuredName: params.insuredName,
        city: params.city,
        district: params.district,
        address: params.address,
        actionUrl,
        portalUrl: this.appUrl,
      }),
    );
  }

  /** 2. Dosya atama — aynı Yeni İhbar kabuğu; başlıkta yönetici ataması */
  async onClaimAssigned(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    customer: string;
    assigneeName: string;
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
    assignedByJobTitle?: string | null;
  }) {
    const actionUrl = buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId));
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'claimAssignment',
      params.recipientEmail,
      yeniIhbarSubject(params.ihbarCustomerName || params.expertOfficeShortName, params.fileSubject),
      buildInboxIhbarEmailTemplate({
        fileType: 'hasar',
        fileNo: params.fileNo,
        notificationAt: params.notificationAt,
        fileCreatedAt: params.fileCreatedAt,
        brokerName: params.brokerName,
        agencyName: params.agencyName,
        customerLongName: params.customer,
        insuranceCompanyName: params.insuranceCompanyName,
        fileSubject: params.fileSubject,
        insuredName: params.insuredName,
        city: params.city,
        district: params.district,
        address: params.address,
        actionUrl,
        portalUrl: this.appUrl,
        assignedByJobTitle: params.assignedByJobTitle,
      }),
    );
  }

  /** Dosya bilgisi kaydı — güncel kart dosya sorumlusuna gider. */
  async onClaimFileInfoUpdated(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    customer: string;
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
    ihbarCustomerName?: string | null;
    notificationAt?: Date | string | null;
    fileCreatedAt?: Date | string | null;
    brokerName?: string | null;
    agencyName?: string | null;
  }) {
    const actionUrl = buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId));
    const template = buildInboxIhbarEmailTemplate({
      fileType: 'hasar',
      title: 'Dosya Bilgileri Güncellendi',
      fileNo: params.fileNo,
      notificationAt: params.notificationAt,
      fileCreatedAt: params.fileCreatedAt,
      brokerName: params.brokerName,
      agencyName: params.agencyName,
      customerLongName: params.customer,
      insuranceCompanyName: params.insuranceCompanyName,
      fileSubject: params.fileSubject,
      insuredName: params.insuredName,
      city: params.city,
      district: params.district,
      address: params.address,
      actionUrl,
      portalUrl: this.appUrl,
    });
    template.rows = [
      ...template.rows,
      { label: 'Öncelik', value: claimPriorityMailLabel(params.priority) },
      ...(params.expertOfficeShortName?.trim()
        ? [{ label: 'Eksper Ofisi', value: params.expertOfficeShortName.trim() }]
        : []),
      { label: 'Dosya Sorumlusu', value: params.ownerName?.trim() || '—' },
    ];
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'claimAssignment',
      params.recipientEmail,
      `Dosya Bilgileri Güncellendi: ${params.fileNo}`,
      template,
    );
  }

  /** 3. Rapor onaylandı */
  async onReportApproved(params: {
    recipientEmail: string;
    recipientUserId: string;
    reportNo: string;
    fileNo: string;
    insuranceCompanyName?: string | null;
    approvedBy: string;
    claimFileId: string;
    reportId: string;
    recipientFirstName?: string | null;
    recipientLastName?: string | null;
    expertOfficeName?: string | null;
    inspection?: boolean;
  }) {
    await this.email.sendEmail(
      params.recipientEmail,
      raporOnaylandiSubject(params.insuranceCompanyName, params.fileNo, params.expertOfficeName),
      buildRaporOnaylandiEmailHtml({
        insuranceCompanyName: params.insuranceCompanyName,
        fileNo: params.fileNo,
        approvedBy: params.approvedBy,
        greeting: formatSnPersonGreeting(params.recipientFirstName, params.recipientLastName),
        intro: raporOnaylandiIntro(Boolean(params.inspection)),
        actionUrl: buildPanelUrl(this.appUrl, panelOnarimRaporuPath(params.claimFileId, params.reportId)),
        portalUrl: this.appUrl,
      }),
      {
        text: `${raporOnaylandiIntro(Boolean(params.inspection)).replace('\n', ' ')} Dosya: ${params.fileNo}`,
        mailbox: 'HASAR',
      },
    );
  }

  /** 4. Rapor reddedildi */
  async onReportRejected(params: {
    recipientEmail: string;
    recipientUserId: string;
    reportNo: string;
    fileNo: string;
    rejectionReason: string;
    claimFileId: string;
    reportId: string;
  }) {
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'reportRejected',
      params.recipientEmail,
      `Rapor Reddedildi: ${params.reportNo}`,
      {
        title: 'Rapor Reddedildi',
        preheader: `${params.reportNo} numaralı rapor reddedildi.`,
        rows: [
          { label: 'Rapor No', value: params.reportNo },
          { label: 'Dosya No', value: params.fileNo },
          { label: 'Red Sebebi', value: params.rejectionReason },
        ],
        actionUrl: buildPanelUrl(this.appUrl, panelOnarimRaporuPath(params.claimFileId, params.reportId)),
        actionLabel: 'Raporu Görüntüle',
      },
    );
  }

  /** 5. SLA uyarısı (yaklaşma) */
  async onSlaWarning(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    remainingDays: number;
    slaDueAt: string;
    claimFileId: string;
  }) {
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'slaWarning',
      params.recipientEmail,
      `SLA Uyarısı: ${params.fileNo} — ${params.remainingDays} gün kaldı`,
      {
        title: 'SLA Uyarısı',
        preheader: `${params.fileNo} numaralı dosyanın SLA süresi yaklaşıyor.`,
        rows: [
          { label: 'Dosya No', value: params.fileNo },
          { label: 'Kalan Süre', value: `${params.remainingDays} gün` },
          { label: 'SLA Tarihi', value: params.slaDueAt },
        ],
        actionUrl: buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId)),
        actionLabel: 'Dosyayı Görüntüle',
      },
    );
  }

  /** 6. SLA aşıldı */
  async onSlaViolation(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    daysOverdue: number;
    slaDueAt: string;
    claimFileId: string;
  }) {
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'slaViolation',
      params.recipientEmail,
      `SLA Aşıldı: ${params.fileNo} — ${params.daysOverdue} gün gecikme`,
      {
        title: 'SLA İhlali',
        preheader: `${params.fileNo} numaralı dosya SLA süresini aştı.`,
        rows: [
          { label: 'Dosya No', value: params.fileNo },
          { label: 'Gecikme', value: `${params.daysOverdue} gün` },
          { label: 'SLA Tarihi', value: params.slaDueAt },
        ],
        actionUrl: buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId)),
        actionLabel: 'Dosyayı Görüntüle',
      },
    );
  }

  /** 7. Revizyon talebi */
  async onRevisionRequest(params: {
    recipientEmail: string;
    recipientUserId: string;
    reportNo: string;
    fileNo: string;
    reason: string;
    deadline?: string;
    claimFileId: string;
    revisionId: string;
  }) {
    const rows: Array<{ label: string; value: string }> = [
      { label: 'Rapor No', value: params.reportNo },
      { label: 'Dosya No', value: params.fileNo },
      { label: 'Sebep', value: params.reason },
    ];
    if (params.deadline) rows.push({ label: 'Deadline', value: params.deadline });

    await this.email.sendIfPreferred(
      params.recipientUserId,
      'revisionRequest',
      params.recipientEmail,
      `Revizyon Talebi: ${params.reportNo}`,
      {
        title: 'Revizyon Talebi',
        preheader: `${params.reportNo} numaralı rapor için revizyon talep edildi.`,
        rows,
        actionUrl: buildPanelUrl(this.appUrl, panelRevizyonTalebiPath(params.revisionId)),
        actionLabel: 'Talebi Görüntüle',
      },
    );
  }

  /** 8. Yönetici talimatı */
  async onManagerInstruction(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    instruction: string;
    fromManager: string;
    claimFileId: string;
  }) {
    await this.email.sendIfPreferred(
      params.recipientUserId,
      'managerInstruction',
      params.recipientEmail,
      `Yönetici Talimatı: ${params.fileNo}`,
      {
        title: 'Yönetici Talimatı',
        preheader: `${params.fileNo} numaralı dosya için yeni talimat.`,
        rows: [
          { label: 'Dosya No', value: params.fileNo },
          { label: 'Yönetici', value: params.fromManager },
          { label: 'Talimat', value: params.instruction },
        ],
        actionUrl: buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId)),
        actionLabel: 'Dosyayı Görüntüle',
      },
    );
  }

  /** 9. Dosya kapandı */
  async onClaimClosed(params: {
    recipientEmail: string;
    recipientUserId: string;
    fileNo: string;
    customer: string;
    closedAt: string;
    summary?: string;
    claimFileId: string;
  }) {
    const rows: Array<{ label: string; value: string }> = [
      { label: 'Dosya No', value: params.fileNo },
      { label: 'Müşteri', value: params.customer },
      { label: 'Kapanma Tarihi', value: params.closedAt },
    ];
    if (params.summary) rows.push({ label: 'Özet', value: params.summary });

    await this.email.sendIfPreferred(
      params.recipientUserId,
      'claimClosed',
      params.recipientEmail,
      `Dosya Kapatıldı: ${params.fileNo}`,
      {
        title: 'Dosya Kapatıldı',
        preheader: `${params.fileNo} numaralı hasar dosyası kapatıldı.`,
        rows,
        actionUrl: buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId)),
        actionLabel: 'Dosyayı Görüntüle',
      },
    );
  }

  /**
   * 72s onay hatırlatması — dosya sorumlusu onayından sonra muhataba.
   * Atama mailinden ayrı şablon (turuncu / charcoal). Otomatik müşteri gönderimi yok.
   */
  async onApproval72hCustomerReminder(params: {
    recipientEmail: string;
    recipientName?: string | null;
    fileNo: string;
    customerName: string;
    insuranceCompanyName?: string | null;
    insuredName?: string | null;
    cityDistrict?: string | null;
    hoursWaiting: number;
    claimFileId: string;
  }) {
    const to = params.recipientEmail?.trim();
    const fileNo = params.fileNo?.trim();
    const customerName = params.customerName?.trim();
    const insuranceCompanyName = params.insuranceCompanyName?.trim();
    const insuredName = params.insuredName?.trim();
    const cityDistrict = params.cityDistrict?.trim();

    // İkinci kapı — scheduler dışında çağrı olsa bile eksik/yanlış içerik gitmez
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { sent: false as const, errorMsg: 'Alıcı e-postası yok veya geçersiz' };
    }
    if (!fileNo || !customerName || !insuranceCompanyName || !insuredName || !cityDistrict) {
      return { sent: false as const, errorMsg: 'Dosya özeti eksik — mail gönderilmedi' };
    }
    if (!params.claimFileId?.trim()) {
      return { sent: false as const, errorMsg: 'Dosya kimliği yok' };
    }

    const actionUrl = buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId));
    const payload = {
      recipientName: params.recipientName,
      fileNo,
      customerName,
      insuranceCompanyName,
      insuredName,
      cityDistrict,
      hoursWaiting: params.hoursWaiting,
      actionUrl,
      portalUrl: this.appUrl,
    };
    return this.email.sendEmail(
      to,
      buildApprovalReminderEmailSubject(insuranceCompanyName, fileNo),
      buildApprovalReminderEmailHtml(payload),
      { text: buildApprovalReminderEmailText(payload) },
    );
  }

  /**
   * Sözlü (manuel) onay / red / revizyon — yönetici ve müşteriye.
   * Sigorta şirketi fallback yok.
   */
  async onManualDecision(params: {
    action: 'approve' | 'reject' | 'revise';
    fileNo: string;
    reason: string;
    actorName: string;
    claimFileId?: string | null;
    emergencyCaseId?: string | null;
    customerName?: string | null;
    customerEmail?: string | null;
    managerEmails: string[];
  }) {
    const actionLabel =
      params.action === 'approve'
        ? 'Manuel Onay'
        : params.action === 'reject'
          ? 'Manuel Red'
          : 'Manuel Revizyon';
    const subject = `${actionLabel} — ${params.fileNo}`;
    const path = params.claimFileId
      ? panelHasarDosyasiPath(params.claimFileId)
      : params.emergencyCaseId
        ? `/panel/acil-yardim/${params.emergencyCaseId}`
        : '/panel';
    const actionUrl = buildPanelUrl(this.appUrl, path);
    const html = buildNotificationEmailHtml({
      title: actionLabel,
      preheader: `${params.fileNo} için ${actionLabel.toLowerCase()} kaydı oluşturuldu.`,
      rows: [
        { label: 'Müşteri', value: params.customerName?.trim() || '—' },
        { label: 'Dosya No', value: params.fileNo },
        { label: 'İşlem', value: actionLabel },
        { label: 'Kaydeden', value: params.actorName || '—' },
        { label: 'Açıklama', value: params.reason },
        { label: 'Kanal', value: 'Sözlü (Manuel Karar)' },
      ],
      actionUrl,
      actionLabel: 'Dosyayı Görüntüle',
    });

    const results: Array<{ to: string; sent: boolean }> = [];
    const customerTo = params.customerEmail?.trim() ?? '';
    if (customerTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerTo)) {
      const res = await this.email.sendEmail(customerTo, subject, html);
      results.push({ to: customerTo, sent: !!res.sent });
    }

    const seen = new Set<string>(customerTo ? [customerTo.toLowerCase()] : []);
    for (const raw of params.managerEmails) {
      const to = (raw ?? '').trim();
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) continue;
      if (seen.has(to.toLowerCase())) continue;
      seen.add(to.toLowerCase());
      const res = await this.email.sendEmail(to, subject, html);
      results.push({ to, sent: !!res.sent });
    }

    return { sentCount: results.filter((x) => x.sent).length, results };
  }

  /** Tespit planı — yalnız dosyadaki irtibat kutusuna. Tercih kapısı yok. */
  async onInspectionPlanned(params: {
    recipientEmail: string;
    recipientName?: string | null;
    fileNo: string;
    customerName: string;
    insuredName: string;
    scheduledLabel: string;
    location: string;
    claimFileId: string;
  }) {
    const to = params.recipientEmail?.trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { sent: false as const, errorMsg: 'İrtibat e-postası yok veya geçersiz' };
    }
    return this.email.sendTemplateEmail(
      to,
      `Tespit planlandı: ${params.fileNo}`,
      {
        title: 'Tespit Planlaması',
        preheader: `${params.fileNo} için tespit randevusu netleşti.`,
        greeting: params.recipientName ? `Sayın ${params.recipientName},` : undefined,
        bodyNote: 'Bu mail irtibat kurulacak kişiye gider. Kutu yoksa gönderilmez.',
        rows: [
          { label: 'Dosya No', value: params.fileNo },
          { label: 'Müşteri', value: params.customerName },
          { label: 'Sigortalı', value: params.insuredName },
          { label: 'Randevu', value: params.scheduledLabel },
          { label: 'Adres', value: formatEmergencyFileAddress({ address: params.location }) },
        ],
        actionUrl: buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId)),
        actionLabel: 'Dosyayı Görüntüle',
      },
    );
  }

  /** Yönetici onayı — özet + resim ekleri. Hasar Tespit: yalnız Dosya No + Müşteri Bilgileri. */
  async onManagerApprovalRequested(params: {
    recipientEmail: string;
    recipientName?: string | null;
    fileNo: string;
    reportNo: string;
    claimFileId: string;
    reportId: string;
    lineSummary: string;
    salesLabel: string;
    costLabel: string;
    profitLabel: string;
    /** Hasar Tespit dosyası — onarım satış/maliyet satırları basılmaz */
    inspection?: boolean;
    customerName?: string | null;
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
  }) {
    const to = params.recipientEmail?.trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { sent: false as const, errorMsg: 'Yönetici e-postası yok' };
    }
    const inspection = Boolean(params.inspection);
    const customerLabel = String(params.customerName ?? '').trim() || '—';
    const html = buildNotificationEmailHtml({
      title: inspection ? 'Rapor İncelemenizi Bekliyor' : 'Rapor onayınızı bekliyor',
      preheader: inspection
        ? `${params.fileNo} inceleme kuyruğunda.`
        : `${params.reportNo} onay kuyruğunda.`,
      greeting: params.recipientName ? `Sayın ${params.recipientName},` : undefined,
      bodyNote: inspection
        ? 'Özet aşağıda. Rapor paneldedir; incelemenizi bekliyor.'
        : 'Özet aşağıda. İç rapor PDF ve resimler ekte; yoksa panelden bakın.',
      rows: inspection
        ? [
            { label: 'Dosya No', value: params.fileNo },
            { label: 'Müşteri Bilgileri', value: customerLabel },
          ]
        : [
            { label: 'Dosya No', value: params.fileNo },
            { label: 'Rapor No', value: params.reportNo },
            { label: 'Satış', value: params.salesLabel },
            { label: 'Maliyet', value: params.costLabel },
            { label: 'Kâr', value: params.profitLabel },
            { label: 'İş kalemleri', value: params.lineSummary || '—' },
          ],
      actionUrl: buildPanelUrl(this.appUrl, panelOnarimRaporuPath(params.claimFileId, params.reportId)),
      actionLabel: 'Raporu Aç',
    });
    const attachments = packInlineMailAttachments(
      filterRepairReportMailAttachments(to, params.attachments ?? []),
    ).map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType,
    }));
    const subject = inspection
      ? `Rapor İncelemenizi Bekliyor: ${params.fileNo}`
      : `Onay bekleyen rapor: ${params.reportNo}`;
    return this.email.sendEmail(to, subject, html, {
      attachments,
    });
  }

  /** Onarım veya ön onaylı iş bitti — yönetici ve finans. */
  async onRepairCompleted(params: {
    recipientEmail: string;
    recipientName?: string | null;
    fileNo: string;
    claimFileId: string;
    vendorNames: string;
    insuredName?: string | null;
    city?: string | null;
    district?: string | null;
    hasPreApprovalWork?: boolean;
  }) {
    const to = params.recipientEmail?.trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { sent: false as const, errorMsg: 'Alıcı e-postası yok' };
    }
    const copy = repairCompletedMailCopy({
      fileNo: params.fileNo,
      hasPreApprovalWork: Boolean(params.hasPreApprovalWork),
    });
    return this.email.sendTemplateEmail(to, copy.subject, {
      title: copy.title,
      badgeLabel: copy.badgeLabel,
      preheader: copy.preheader,
      greeting: params.recipientName ? `Sayın ${params.recipientName},` : undefined,
      bodyNote: copy.bodyNote,
      rows: [
        { label: 'Dosya No', value: params.fileNo },
        { label: 'Sigortalı', value: String(params.insuredName ?? '').trim() || '—' },
        { label: 'İl / İlçe', value: claimFilePlaceLabel(params.city, params.district) },
        { label: 'Tedarikçiler', value: params.vendorNames || '—' },
      ],
      actionUrl: buildPanelUrl(this.appUrl, panelHasarDosyasiPath(params.claimFileId)),
      actionLabel: 'Dosyayı Aç',
      nextStepTitle: 'Sıradaki iş',
      nextStepText: copy.nextStepText,
    });
  }

  /**
   * Broker / eksper mutabakatı sonrası — müşteriye «dosyanıza onay alınmıştır».
   * Hasar kutusundan gider.
   */
  async onCustomerFileApprovalNotice(params: {
    customerEmail: string;
    customerName?: string | null;
    fileNo: string;
    /** Sigortalı / dosya adı */
    fileName?: string | null;
    /** İlçe · İl */
    placeLabel?: string | null;
    approvedAmountLabel: string;
    claimFileId: string;
    insuranceCompanyName?: string | null;
    fileSubject?: string | null;
  }) {
    const to = params.customerEmail?.trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { sent: false as const, errorMsg: 'Müşteri e-postası yok' };
    }
    const fileNo = String(params.fileNo ?? '').trim() || '—';
    const fileName = String(params.fileName ?? '').trim() || '—';
    const placeLabel = String(params.placeLabel ?? '').trim() || '—';
    const amount = String(params.approvedAmountLabel ?? '').trim() || '—';
    const subject = `Dosyanıza Onay Alınmıştır — ${fileNo}`;
    const greetingName = String(params.customerName ?? '').trim();
    const html = buildTransactionalEmailHtml({
      title: 'Dosyanıza Onay Alınmıştır',
      greeting: greetingName ? `Sayın ${greetingName},` : 'Sayın Yetkili,',
      intro:
        `Dosyanız için broker / eksper mutabakatı tamamlanmış ve onay alınmıştır.\n\n`
        + `Onaylanan bedel: ${amount}`,
      bodyHtml: `
        <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:14px;color:#334155;">
          <tr><td style="padding:4px 0;"><strong>Dosya No</strong></td><td style="padding:4px 0;">${escapeBasic(fileNo)}</td></tr>
          <tr><td style="padding:4px 0;"><strong>Dosya Adı</strong></td><td style="padding:4px 0;">${escapeBasic(fileName)}</td></tr>
          <tr><td style="padding:4px 0;"><strong>İl / İlçe</strong></td><td style="padding:4px 0;">${escapeBasic(placeLabel)}</td></tr>
          <tr><td style="padding:4px 0;"><strong>Onaylanan Bedel</strong></td><td style="padding:4px 0;">${escapeBasic(amount)}</td></tr>
          <tr><td style="padding:4px 0;"><strong>Sigorta Şirketi</strong></td><td style="padding:4px 0;">${escapeBasic(String(params.insuranceCompanyName ?? '').trim() || '—')}</td></tr>
          <tr><td style="padding:4px 0;"><strong>Dosya Konusu</strong></td><td style="padding:4px 0;">${escapeBasic(String(params.fileSubject ?? '').trim() || '—')}</td></tr>
        </table>`,
      portalUrl: this.appUrl,
      footerNote: 'Bu yazı bilgilendirme amaçlıdır.',
    });
    return this.email.sendEmail(to, subject, html, { mailbox: 'HASAR' });
  }
}

function escapeBasic(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
