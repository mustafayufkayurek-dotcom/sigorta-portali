'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import axios from 'axios';
import { API, authHeader } from '@/utils/api';
import {
  HASAR_WA_TEMPLATE_TYPES,
  interpolateHasarTemplate,
  loadHasarWaTemplates,
  pickTemplate,
  templateTypeForRecipient,
  type HasarTemplateRecord,
} from './hasar-templates';
import { normalizeTrDateValue } from '@/utils/tr-date-input';
import { buildSupplierTaskMapFromNotes } from '@/utils/hasar-supplier-tasks';
import { resolveClaimDosyaKonusu } from '@/utils/text-helpers';
import { isLegacyOpsCatchupBypassActive } from '@/utils/whatsapp-sent-confirm-gate';
import { hasarCancelReasonOk, hasarRandevuAlici, isHasarDigitalApprovalRelaxed, serializeHasarKapanisButce, EMPTY_HASAR_KAPANIS_BUTCE, type HasarKapanisButce } from '@sigorta/shared';
import { reportCaughtError } from '@/utils/report-caught-error';
import { getApiErrorMessage } from '@/utils/api-error';
import { UI_ACTION_TIMEOUT_MS } from '@/utils/ui-action-timeout';
import { usePanelConfirm } from '@/components/ui/use-panel-confirm';
import { getMandatoryChecks, missingMandatoryKeys, missingMandatoryLabels } from './mandatory-fields';
import type { StepId } from './types';
import {
  previewSnapshot,
  type PlannerClaimSnapshot,
  type PlannerMode,
} from './claim-snapshot';
import {
  PLANNER_DEFAULT_APPROVAL_AUTHORITY,
  resolvePlannerApprovalParty,
} from './planner-approval-party';

export type SaveStepResult = {
  ok: boolean;
  message: string;
  missing?: string[];
};

type PlannerDraft = {
  mode: PlannerMode;
  canEdit: boolean;
  claim: PlannerClaimSnapshot;
  setClaim: (v: PlannerClaimSnapshot | ((p: PlannerClaimSnapshot) => PlannerClaimSnapshot)) => void;
  refreshClaim: () => Promise<void>;
  meetingNote: string;
  setMeetingNote: (v: string) => void;
  apptNote: string;
  setApptNote: (v: string) => void;
  inspectorNote: string;
  setInspectorNote: (v: string) => void;
  insuredApproved: boolean;
  setInsuredApproved: (v: boolean) => void;
  assignedInspectorId: string | null;
  setAssignedInspectorId: (v: string | null) => void;
  assignedSupplierIds: string[];
  setAssignedSupplierIds: (v: string[] | ((prev: string[]) => string[])) => void;
  removeAssignedSupplier: (vendorId: string) => Promise<{ ok: boolean; message: string }>;
  supplierTasks: Record<string, string>;
  setSupplierTasks: (
    v: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>),
  ) => void;
  waRecipientType: string;
  setWaRecipientType: (v: string) => void;
  waTemplateType: string;
  setWaTemplateType: (v: string) => void;
  waBody: string;
  setWaBody: (v: string) => void;
  digitalFormType: string;
  setDigitalFormType: (v: string) => void;
  approvalAuthority: string;
  setApprovalAuthority: (v: string) => void;
  emailTo: string;
  setEmailTo: (v: string) => void;
  emailSubject: string;
  setEmailSubject: (v: string) => void;
  approverType: string;
  setApproverType: (v: string) => void;
  approverName: string;
  setApproverName: (v: string) => void;
  meridyenNote: string;
  setMeridyenNote: (v: string) => void;
  templates: HasarTemplateRecord[];
  templatesFromSettings: boolean;
  templatesLoading: boolean;
  buildInsuredApptMessage: () => string;
  buildInspectorMessage: () => string;
  buildVendorTaskMessage: (vendorName: string, task: string) => string;
  applyWaTemplateForRecipient: (recipientType: string) => string;
  validateStep: (step: StepId) => { ok: boolean; missing: string[]; missingKeys: string[] };
  saveStep: (step: StepId) => Promise<SaveStepResult>;
  convertInspectionToRepair: () => Promise<SaveStepResult>;
  savePreApprovalChoice: (input: {
    hasPreApprovalWork: boolean | null;
    preApprovalJobs: Array<{ id: string; name: string }>;
  }) => Promise<SaveStepResult>;
  saveKapanisButce: (patch: Partial<HasarKapanisButce>) => Promise<SaveStepResult>;
  failedMandatoryKeys: string[];
  cancelOpenFile: (reason: string) => Promise<SaveStepResult>;
  recordWhatsAppContact: (input?: {
    status?: 'opened' | 'sent' | 'ready';
    recipientType?: 'insured' | 'adjuster' | 'vendor';
    recipientName?: string | null;
    phone?: string;
    message?: string;
    templateType?: string;
    purpose?: 'inspection' | 'repair';
  }) => Promise<SaveStepResult>;
  saving: boolean;
  onGoToReports: (() => void) | null;
};

const PlannerCtx = createContext<PlannerDraft | null>(null);

type ProviderProps = {
  children: ReactNode;
  mode?: PlannerMode;
  canEdit?: boolean;
  initialClaim?: PlannerClaimSnapshot;
  claimId?: string | null;
  onRefresh?: () => Promise<PlannerClaimSnapshot | void>;
  onGoToReports?: () => void;
};

export function PlannerProvider({
  children,
  mode = 'preview',
  canEdit = true,
  initialClaim,
  claimId = null,
  onRefresh,
  onGoToReports,
}: ProviderProps) {
  const { confirm, dialog } = usePanelConfirm();
  const [claim, setClaim] = useState<PlannerClaimSnapshot>(
    initialClaim ?? previewSnapshot(),
  );
  const [meetingNote, setMeetingNote] = useState(
    mode === 'preview' ? 'Sigortalı sabah saatini tercih etti.' : '',
  );
  const [apptNote, setApptNote] = useState(mode === 'preview' ? 'Kapı kodu: 4521' : '');
  const [inspectorNote, setInspectorNote] = useState('');
  const [insuredApproved, setInsuredApproved] = useState(claim.insuredApproval);
  const [assignedInspectorId, setAssignedInspectorId] = useState<string | null>(
    mode === 'preview' ? 'i1' : null,
  );
  const [assignedSupplierIds, setAssignedSupplierIds] = useState<string[]>([]);
  const [supplierTasks, setSupplierTasks] = useState<Record<string, string>>({});
  const [waRecipientType, setWaRecipientType] = useState('Sigortalı');
  const [waTemplateType, setWaTemplateType] = useState<string>(
    HASAR_WA_TEMPLATE_TYPES.insuredAppointment,
  );
  const [waBody, setWaBody] = useState('');
  const [digitalFormType, setDigitalFormType] = useState('Mutabakat / Muvafakat');
  const [approvalAuthority, setApprovalAuthorityState] = useState(PLANNER_DEFAULT_APPROVAL_AUTHORITY);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [approverType, setApproverType] = useState('Eksper');
  const [approverName, setApproverName] = useState('');
  const [meridyenNote, setMeridyenNote] = useState('');
  const [templates, setTemplates] = useState<HasarTemplateRecord[]>([]);
  const [templatesFromSettings, setTemplatesFromSettings] = useState(false);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [failedMandatoryKeys, setFailedMandatoryKeys] = useState<string[]>([]);
  const saveLock = useRef(false);

  /** Soft refresh’te form alanlarını sıfırlama — yalnızca dosya / ilk hydrate. */
  const formHydratedForClaim = useRef<string | null>(null);

  useEffect(() => {
    formHydratedForClaim.current = null;
  }, [claimId]);

  useEffect(() => {
    if (!initialClaim) return;
    setClaim(initialClaim);
    if (mode === 'live') {
      if (formHydratedForClaim.current === claimId) return;
      formHydratedForClaim.current = claimId;
      setAssignedSupplierIds(initialClaim.preAssignedSupplierIds);
      setAssignedInspectorId(initialClaim.preAssignedInspectorId);
      // Görev tanımlarını kayıtlı note’tan geri yükle (Kaydet sonrası boş kalmasın)
      setSupplierTasks(buildSupplierTaskMapFromNotes(initialClaim.suppliers));
      setApptNote('');
      setApprovalAuthorityState(PLANNER_DEFAULT_APPROVAL_AUTHORITY);
      const party = resolvePlannerApprovalParty(PLANNER_DEFAULT_APPROVAL_AUTHORITY, {
        expertOfficeName: initialClaim.expertOfficeName,
        expertOfficeEmail: initialClaim.expertOfficeEmail,
        insurerName: initialClaim.insurer,
        insurerEmail: initialClaim.insurerEmail,
      });
      setEmailTo(party.email);
      setEmailSubject(
        `${initialClaim.fileNo} — Onay Talebi Revizyon ${initialClaim.report.revision}`,
      );
    } else {
      setAssignedInspectorId(initialClaim.preAssignedInspectorId);
      const previewParty = resolvePlannerApprovalParty(PLANNER_DEFAULT_APPROVAL_AUTHORITY, {
        expertOfficeName: initialClaim.expertOfficeName,
        expertOfficeEmail: initialClaim.expertOfficeEmail,
        insurerName: initialClaim.insurer,
        insurerEmail: initialClaim.insurerEmail,
      });
      setEmailTo(previewParty.email);
    }
  }, [initialClaim, mode, claimId]);

  const baseVars = useMemo(
    () => ({
      musteriAdi: claim.insuredName,
      dosyaNo: claim.fileNo,
      sirketAdi: claim.insurer,
      hasarAdresi: claim.address,
      randevuTarih: claim.appointmentDate,
      randevuSaat: claim.appointmentTime,
      tahminiSure: claim.durationMinutes ? `${claim.durationMinutes} Dakika` : '',
      isTanimi: resolveClaimDosyaKonusu({ lossType: claim.lossType }),
    }),
    [claim],
  );

  const waSeededForClaim = useRef<string | null>(null);

  useEffect(() => {
    waSeededForClaim.current = null;
  }, [claimId]);

  useEffect(() => {
    let cancelled = false;
    setTemplatesLoading(true);
    loadHasarWaTemplates().then((result) => {
      if (cancelled) return;
      setTemplates(result.templates);
      setTemplatesFromSettings(result.fromSettings);
      setTemplatesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [claimId]);

  useEffect(() => {
    if (templatesLoading || templates.length === 0 || !claim.fileNo) return;
    if (waSeededForClaim.current === claimId) return;
    waSeededForClaim.current = claimId;
    const insured = pickTemplate(templates, HASAR_WA_TEMPLATE_TYPES.insuredAppointment);
    const alici = hasarRandevuAlici(claim);
    setWaBody(interpolateHasarTemplate(insured.content, { ...baseVars, musteriAdi: alici.name }));
  }, [templates, templatesLoading, claim.fileNo, claimId, baseVars, claim]);

  const refreshClaim = useCallback(async () => {
    if (onRefresh) {
      const next = await onRefresh();
      if (next) setClaim(next);
    }
  }, [onRefresh]);

  const buildInsuredApptMessage = useCallback(() => {
    const t = pickTemplate(templates, HASAR_WA_TEMPLATE_TYPES.insuredAppointment);
    const alici = hasarRandevuAlici(claim);
    return interpolateHasarTemplate(t.content, { ...baseVars, musteriAdi: alici.name });
  }, [templates, baseVars, claim]);

  const buildInspectorMessage = useCallback(() => {
    const t = pickTemplate(templates, HASAR_WA_TEMPLATE_TYPES.inspectorAppointment);
    return interpolateHasarTemplate(t.content, baseVars);
  }, [templates, baseVars]);

  const buildVendorTaskMessage = useCallback(
    (vendorName: string, task: string) => {
      const t = pickTemplate(templates, HASAR_WA_TEMPLATE_TYPES.vendorAssignment);
      return interpolateHasarTemplate(t.content, {
        ...baseVars,
        tedarikciAdi: vendorName,
        isTanimi: resolveClaimDosyaKonusu({ lossType: task || claim.lossType }),
      });
    },
    [templates, baseVars, claim.lossType],
  );

  const applyWaTemplateForRecipient = useCallback(
    (recipientType: string) => {
      const type = templateTypeForRecipient(recipientType);
      const t = pickTemplate(templates, type);
      if (recipientType === 'Sigortalı') {
        const alici = hasarRandevuAlici(claim);
        return interpolateHasarTemplate(t.content, { ...baseVars, musteriAdi: alici.name });
      }
      return interpolateHasarTemplate(t.content, baseVars);
    },
    [templates, baseVars, claim],
  );

  const resolveWaPhone = useCallback(() => {
    if (waRecipientType === 'Sigortalı') return hasarRandevuAlici(claim).phone;
    if (waRecipientType === 'Tespitçi') {
      const insp = claim.inspectors.find((i) => i.id === assignedInspectorId);
      return insp?.phone ?? '';
    }
    if (waRecipientType === 'Tedarikçi') {
      const first = claim.suppliers.find((s) => assignedSupplierIds.includes(s.id));
      return first?.phone ?? '';
    }
    return '';
  }, [waRecipientType, claim, assignedInspectorId, assignedSupplierIds]);

  const recordWhatsAppContact = useCallback(
    async (input?: {
      status?: 'opened' | 'sent' | 'ready';
      recipientType?: 'insured' | 'adjuster' | 'vendor';
      recipientName?: string | null;
      phone?: string;
      message?: string;
      templateType?: string;
      purpose?: 'inspection' | 'repair';
    }): Promise<SaveStepResult> => {
      if (mode === 'preview' || !claimId) {
        return { ok: true, message: 'Önizleme — WhatsApp kaydı yazılmaz.' };
      }
      if (!canEdit) {
        return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
      }
      const recipientMap: Record<string, 'insured' | 'adjuster' | 'vendor'> = {
        Sigortalı: 'insured',
        Tespitçi: 'adjuster',
        Tedarikçi: 'vendor',
      };
      const recipientType =
        input?.recipientType
        ?? recipientMap[waRecipientType]
        ?? 'insured';
      const recipientName =
        input?.recipientName
        ?? (waRecipientType === 'Sigortalı'
          ? hasarRandevuAlici(claim).name
          : waRecipientType === 'Tespitçi'
            ? claim.inspectors.find((i) => i.id === assignedInspectorId)?.name
            : claim.suppliers.find((s) => assignedSupplierIds.includes(s.id))?.name);
      try {
        await axios.post(
          `${API}/claim-operation-center/${claimId}/contact-events`,
          {
            channel: 'whatsapp',
            recipientType,
            recipientName,
            phone: input?.phone ?? resolveWaPhone(),
            templateType: input?.templateType ?? waTemplateType,
            message: input?.message ?? waBody,
            status: input?.status ?? 'opened',
            result: input?.status === 'sent' ? 'WhatsApp gönderildi' : 'WhatsApp açıldı',
            purpose: input?.purpose,
          },
          { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
        );
        await refreshClaim();
        return { ok: true, message: 'WhatsApp kaydı yazıldı.' };
      } catch (err) {
        reportCaughtError(err, 'WhatsApp kaydı yazılamadı; sohbet yine de açılıyor.', {
          toastType: 'warning',
        });
        return { ok: false, message: 'WhatsApp kaydı yazılamadı.' };
      }
    },
    [
      mode,
      claimId,
      canEdit,
      waRecipientType,
      waTemplateType,
      waBody,
      claim,
      assignedInspectorId,
      assignedSupplierIds,
      resolveWaPhone,
      refreshClaim,
    ],
  );

  const setApprovalAuthority = useCallback(
    (v: string) => {
      setApprovalAuthorityState(v);
      const party = resolvePlannerApprovalParty(v, {
        expertOfficeName: claim.expertOfficeName,
        expertOfficeEmail: claim.expertOfficeEmail,
        insurerName: claim.insurer,
        insurerEmail: claim.insurerEmail,
      });
      setEmailTo(party.email);
    },
    [claim.expertOfficeName, claim.expertOfficeEmail, claim.insurer, claim.insurerEmail],
  );

  const validateStep = useCallback(
    (step: StepId) => {
      if (step === 'report_writing' && isLegacyOpsCatchupBypassActive()) {
        return { ok: true, missing: [] as string[], missingKeys: [] as string[] };
      }
      const checks = getMandatoryChecks(step, claim, {
        meetingNote,
        apptNote,
        inspectorNote,
        insuredApproved,
        assignedInspectorId,
        assignedSupplierIds,
        supplierTasks,
        waRecipientType,
        waPhone: resolveWaPhone(),
        waBody,
        waTemplateType,
        digitalFormType,
        approvalAuthority,
        emailTo,
        emailSubject,
        approverType,
        approverName,
        meridyenNote,
      });
      const missing = missingMandatoryLabels(checks);
      const missingKeys = missingMandatoryKeys(checks);
      return { ok: missing.length === 0, missing, missingKeys };
    },
    [
      claim,
      meetingNote,
      apptNote,
      inspectorNote,
      insuredApproved,
      assignedInspectorId,
      assignedSupplierIds,
      supplierTasks,
      waRecipientType,
      resolveWaPhone,
      waBody,
      waTemplateType,
      digitalFormType,
      approvalAuthority,
      emailTo,
      emailSubject,
      approverType,
      approverName,
      meridyenNote,
    ],
  );

  const saveStep = useCallback(
    async (step: StepId): Promise<SaveStepResult> => {
      const result = validateStep(step);
      if (!result.ok) {
        setFailedMandatoryKeys(result.missingKeys ?? []);
        requestAnimationFrame(() => {
          document.querySelector('[data-mandatory-error="true"]')?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        });
        return {
          ok: false,
          message: `Zorunlu alanlar eksik: ${result.missing.join(', ')}. Kaydet yapılamaz.`,
          missing: result.missing,
        };
      }
      setFailedMandatoryKeys([]);

      if (mode === 'preview' || !claimId) {
        return {
          ok: false,
          message:
            'Lokal önizleme: Kaydet API bağlı değil. Sahte başarı yok. Operasyon geçmişi production bağında yazılacak.',
        };
      }

      if (!canEdit) {
        return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
      }

      if (saveLock.current) {
        return { ok: false, message: 'Kayıt sürüyor — tekrar gönderim engellendi.' };
      }

      saveLock.current = true;
      setSaving(true);
      try {
        switch (step) {
          case 'insured_appointment': {
            const isoDate = normalizeTrDateValue(claim.appointmentDate);
            const timePart = (claim.appointmentTime || '00:00').slice(0, 5);
            if (!isoDate || !/^\d{2}:\d{2}$/.test(timePart)) {
              return { ok: false, message: 'Randevu tarih/saat geçersiz.' };
            }
            const scheduledAt = new Date(`${isoDate}T${timePart}:00`);
            if (Number.isNaN(scheduledAt.getTime())) {
              return { ok: false, message: 'Randevu tarih/saat geçersiz.' };
            }
            await axios.put(
              `${API}/claim-operation-center/${claimId}/main-appointment`,
              {
                scheduledAt: scheduledAt.toISOString(),
                location: claim.address,
                locationUrl: claim.locationUrl || null,
                estimatedDurationMinutes: claim.durationMinutes
                  ? Number(claim.durationMinutes)
                  : null,
                notes: apptNote.trim() || null,
              },
              { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
            );
            await refreshClaim();
            return { ok: true, message: 'Ana randevu kaydedildi.' };
          }
          case 'inspector': {
            if (!assignedInspectorId) {
              return { ok: true, message: 'Tespitçi atanmadı. Gerektiğinde dosya sorumlusu atayabilir.' };
            }
            const selected = claim.inspectors.find((i) => i.id === assignedInspectorId);
            if (selected?.source === 'meridyen') {
              await axios.post(
                `${API}/claim-files/${claimId}/assign`,
                { assignedFieldUserId: assignedInspectorId },
                { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
              );
            } else {
              await axios.post(
                `${API}/claim-files/${claimId}/assign-inspector-vendor`,
                { vendorId: assignedInspectorId, note: inspectorNote || undefined },
                { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
              );
            }
            await refreshClaim();
            return { ok: true, message: 'Tespitçi ataması kaydedildi.' };
          }
          case 'supplier': {
            const supplierNotes: Record<string, string> = {};
            const ids = assignedSupplierIds.filter((id) => id !== assignedInspectorId);
            if (assignedInspectorId && assignedSupplierIds.includes(assignedInspectorId) && ids.length === 0) {
              return {
                ok: false,
                message: 'Tespitçi olan tedarikçi olamaz. Bu kişi dosyada tespitçi olarak atanmış.',
              };
            }
            for (const id of ids) {
              const t = (supplierTasks[id] || '').trim();
              if (t) supplierNotes[id] = t;
            }
            const removed = claim.preAssignedSupplierIds.filter(
              (id) => id && id !== assignedInspectorId && !ids.includes(id),
            );
            for (const vendorId of removed) {
              try {
                await axios.delete(
                  `${API}/claim-files/${claimId}/suppliers/${vendorId}`,
                  { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
                );
              } catch (error: unknown) {
                if (!(axios.isAxiosError(error) && error.response?.status === 404)) throw error;
              }
            }
            if (ids.length > 0) {
              await axios.post(
                `${API}/claim-files/${claimId}/assign-supplier`,
                {
                  supplierIds: ids,
                  supplierNotes,
                  note: Object.values(supplierNotes).join(' | ') || undefined,
                },
                { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
              );
            }
            await refreshClaim();
            if (assignedInspectorId && assignedSupplierIds.includes(assignedInspectorId)) {
              return {
                ok: true,
                message: 'Tedarikçi ataması kaydedildi. Tespitçi olan tedarikçi olamaz; tespitçi ayrı tutuldu.',
              };
            }
            return { ok: true, message: 'Tedarikçi ataması kaydedildi.' };
          }
          case 'whatsapp': {
            const recipientMap: Record<string, 'insured' | 'adjuster' | 'vendor'> = {
              Sigortalı: 'insured',
              Tespitçi: 'adjuster',
              Tedarikçi: 'vendor',
            };
            const recipientType = recipientMap[waRecipientType] ?? 'insured';
            await axios.post(
              `${API}/claim-operation-center/${claimId}/contact-events`,
              {
                channel: 'whatsapp',
                recipientType,
                recipientName:
                  waRecipientType === 'Sigortalı'
                    ? claim.insuredName
                    : waRecipientType === 'Tespitçi'
                      ? claim.inspectors.find((i) => i.id === assignedInspectorId)?.name
                      : claim.suppliers.find((s) => assignedSupplierIds.includes(s.id))?.name,
                phone: resolveWaPhone(),
                templateType: waTemplateType,
                message: waBody,
                status: 'ready',
              },
              { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
            );
            await refreshClaim();
            return {
              ok: true,
              message: 'WhatsApp kaydı yazıldı. Adım yeşile döner.',
            };
          }
          case 'digital_approval': {
            await axios.patch(
              `${API}/claim-files/${claimId}`,
              {
                hasPreApprovalWork: claim.hasPreApprovalWork,
                preApprovalWorkJson: JSON.stringify(claim.preApprovalJobs ?? []),
              },
              { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
            );
            await refreshClaim();
            return {
              ok: true,
              message: 'Dijital onay sigortalının belgeden onayından gelir. Bu ekrandan onay yazılmaz.',
            };
          }
          case 'report_writing':
            return {
              ok: false,
              message:
                'Rapor yazım sayfasına buradan müdahale edilmez. Rapora Git ile Raporlar sekmesine gidin.',
            };
          case 'sent_for_approval':
            return {
              ok: false,
              message:
                'Onaya gönderme bu ekrandan tetiklenmez (rapor yazım sayfasına dokunulmaz). Raporlar sekmesindeki mevcut akışı kullanın.',
            };
          case 'approved':
            return {
              ok: false,
              message:
                'Onay kaydı bu ekrandan yazılmaz. Rapor onay akışı mevcut Raporlar sekmesindedir.',
            };
          case 'repair_whatsapp': {
            await refreshClaim();
            return {
              ok: true,
              message: 'Onarım planı bu sayfadaki WhatsApp gönderiminden kayda alınır. Gönderilen alıcı yeniden seçilmez.',
            };
          }
          case 'muvafakat':
            if (!claim.flowFlags.muvafakatApproved && !isHasarDigitalApprovalRelaxed(claim.insuredName)) {
              return { ok: false, message: 'Sigortalı muvafakatnameyi dijital onaylamadan bu adım bitmez.' };
            }
            await refreshClaim();
            return { ok: true, message: 'Muvafakatname dijital onayı alındı.' };
          case 'repair_complete': {
            await axios.post(
              `${API}/claim-operation-center/${claimId}/complete-repair`,
              {},
              { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
            );
            await refreshClaim();
            return { ok: true, message: 'Onarım bitti. Yönetici ve finansa mail gitti. Fatura için dosya kapanmaz.' };
          }
          case 'closure_survey': {
            await axios.post(
              `${API}/claim-operation-center/${claimId}/contact-events`,
              {
                channel: 'whatsapp',
                recipientType: 'insured',
                recipientName: claim.insuredName,
                phone: claim.insuredPhone,
                templateType: 'whatsapp_hasar_kapanis_anket',
                message: waBody || 'Kapanış anketi',
                status: 'ready',
              },
              { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
            );
            await refreshClaim();
            return { ok: true, message: 'Kapanış anketi WhatsApp kaydı yazıldı.' };
          }
          case 'docs_upload':
            await refreshClaim();
            return { ok: true, message: 'Evraklar → Tespit Ve Onarım’da birikir.' };
          case 'file_close': {
            if (claim.fileCancelled) {
              await refreshClaim();
              return { ok: true, message: 'Dosya iptal edilmiş.' };
            }
            if (claim.fileClosed) {
              await refreshClaim();
              return { ok: true, message: 'Dosya zaten kapalı.' };
            }
            if (claim.closeMissing.length) {
              return {
                ok: false,
                message: `Dosya süreçleri tamamlanmadan kapatılamaz: ${claim.closeMissing.join(', ')}. Hizmet iptalse Dosyayı İptal Et kullanın.`,
              };
            }
            const closeOk = await confirm({
              title: 'Dosyayı Kapat',
              message: 'Tüm işlemler bitti. Dosya kapatılsın mı? Sigorta, eksper ve broker kapanış maili alır.',
              confirmLabel: 'Dosyayı Kapat',
              danger: false,
            });
            if (!closeOk) {
              return { ok: false, message: 'Kapatma iptal edildi.' };
            }
            await axios.post(
              `${API}/claim-files/${claimId}/office-close`,
              {},
              { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
            );
            await refreshClaim();
            return { ok: true, message: 'Dosya kapatıldı. Kapanış maili dış firmalara gider.' };
          }
          default:
            return { ok: false, message: 'Bu adım için kayıt tanımlı değil.' };
        }
      } catch (error: unknown) {
        return { ok: false, message: getApiErrorMessage(error, 'Kayıt başarısız.') };
      } finally {
        saveLock.current = false;
        setSaving(false);
      }
    },
    [
      validateStep,
      mode,
      claimId,
      canEdit,
      claim,
      meetingNote,
      apptNote,
      inspectorNote,
      assignedInspectorId,
      assignedSupplierIds,
      supplierTasks,
      waRecipientType,
      waTemplateType,
      waBody,
      digitalFormType,
      resolveWaPhone,
      refreshClaim,
      confirm,
    ],
  );

  const cancelOpenFile = useCallback(
    async (reason: string): Promise<SaveStepResult> => {
      if (mode === 'preview' || !claimId) {
        return { ok: false, message: 'Önizlemede iptal yazılmaz.' };
      }
      if (!canEdit) {
        return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
      }
      if (claim.fileCancelled) {
        return { ok: true, message: 'Dosya iptal edilmiş.' };
      }
      if (claim.fileClosed) {
        return { ok: false, message: 'Kapalı dosya iptal edilmez.' };
      }
      if (!hasarCancelReasonOk(reason)) {
        return { ok: false, message: 'İptal için açıklama yazınız.' };
      }
      const cancelOk = await confirm({
        title: 'Dosyayı İptal Et',
        message: 'Hizmet iptal. Dosya iptal edilsin mi?',
        confirmLabel: 'Dosyayı İptal Et',
      });
      if (!cancelOk) {
        return { ok: false, message: 'İptal işlemi durduruldu.' };
      }
      if (saveLock.current) {
        return { ok: false, message: 'Kayıt sürüyor — tekrar gönderim engellendi.' };
      }
      saveLock.current = true;
      setSaving(true);
      try {
        await axios.post(
          `${API}/claim-files/${claimId}/office-cancel`,
          { reason: reason.trim() },
          { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
        );
        await refreshClaim();
        return { ok: true, message: 'Dosya iptal edildi.' };
      } catch (error: unknown) {
        return { ok: false, message: getApiErrorMessage(error, 'İptal kaydedilemedi.') };
      } finally {
        saveLock.current = false;
        setSaving(false);
      }
    },
    [mode, claimId, canEdit, claim.fileCancelled, claim.fileClosed, refreshClaim, confirm],
  );

  const convertInspectionToRepair = useCallback(async (): Promise<SaveStepResult> => {
    if (mode === 'preview' || !claimId) {
      return { ok: false, message: 'Önizlemede onarıma çevirme yazılmaz.' };
    }
    if (!canEdit) {
      return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
    }
    try {
      await axios.post(
        `${API}/claim-files/${claimId}/convert-to-repair`,
        {},
        { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
      );
      await refreshClaim();
      return { ok: true, message: 'Onarım adımları açıldı.' };
    } catch (error: unknown) {
      return { ok: false, message: getApiErrorMessage(error, 'Onarıma çevrilemedi.') };
    }
  }, [mode, claimId, canEdit, refreshClaim]);

  const savePreApprovalChoice = useCallback(
    async (input: {
      hasPreApprovalWork: boolean | null;
      preApprovalJobs: Array<{ id: string; name: string }>;
    }): Promise<SaveStepResult> => {
      setClaim((prev) => ({
        ...prev,
        hasPreApprovalWork: input.hasPreApprovalWork,
        preApprovalJobs: input.hasPreApprovalWork === true ? input.preApprovalJobs : [],
      }));
      if (mode === 'preview' || !claimId) {
        return { ok: true, message: 'Ön onay seçimi bu oturumda durur.' };
      }
      if (!canEdit) {
        return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
      }
      try {
        await axios.patch(
          `${API}/claim-files/${claimId}`,
          {
            hasPreApprovalWork: input.hasPreApprovalWork,
            preApprovalWorkJson: JSON.stringify(
              input.hasPreApprovalWork === true ? input.preApprovalJobs : [],
            ),
          },
          { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
        );
        await refreshClaim();
        return { ok: true, message: 'Ön onay seçimi kaydedildi.' };
      } catch (error: unknown) {
        return { ok: false, message: getApiErrorMessage(error, 'Ön onay kaydedilemedi.') };
      }
    },
    [mode, claimId, canEdit, refreshClaim, setClaim],
  );

  const saveKapanisButce = useCallback(
    async (patch: Partial<HasarKapanisButce>): Promise<SaveStepResult> => {
      const next = { ...EMPTY_HASAR_KAPANIS_BUTCE, ...claim.kapanisButce, ...patch };
      if (patch.remainingRepairDropped === false) {
        next.hasBillable = null;
        next.customerAgreed = false;
        next.infoWhatsappAt = null;
        next.closeBudgetStartedAt = null;
      }
      setClaim((prev) => ({ ...prev, kapanisButce: next }));
      if (mode === 'preview' || !claimId) {
        return { ok: true, message: 'Kapanış bütçesi bu oturumda durur.' };
      }
      if (!canEdit) {
        return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
      }
      try {
        await axios.patch(
          `${API}/claim-files/${claimId}`,
          { kapanisButceJson: serializeHasarKapanisButce(next) },
          { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
        );
        await refreshClaim();
        return { ok: true, message: 'Kapanış bütçesi kaydedildi.' };
      } catch (error: unknown) {
        return { ok: false, message: getApiErrorMessage(error, 'Kapanış bütçesi kaydedilemedi.') };
      }
    },
    [mode, claimId, canEdit, refreshClaim, setClaim, claim.kapanisButce],
  );

  const removeAssignedSupplier = useCallback(
    async (vendorId: string) => {
      const dropLocal = () => setAssignedSupplierIds((current) => current.filter((id) => id !== vendorId));
      if (mode === 'preview' || !claimId) {
        dropLocal();
        return { ok: true, message: 'Tedarikçi dosyadan kaldırıldı.' };
      }
      if (!canEdit) return { ok: false, message: 'Bu işlem için yetkiniz yok.' };
      const persisted = claim.preAssignedSupplierIds.includes(vendorId);
      if (!persisted) {
        dropLocal();
        return { ok: true, message: 'Tedarikçi dosyadan kaldırıldı.' };
      }
      try {
        await axios.delete(
          `${API}/claim-files/${claimId}/suppliers/${vendorId}`,
          { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
        );
        dropLocal();
        await refreshClaim();
        return { ok: true, message: 'Tedarikçi dosyadan kaldırıldı.' };
      } catch (error: unknown) {
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          dropLocal();
          return { ok: true, message: 'Tedarikçi dosyadan kaldırıldı.' };
        }
        return { ok: false, message: getApiErrorMessage(error, 'Tedarikçi kaldırılamadı.') };
      }
    },
    [mode, claimId, canEdit, claim.preAssignedSupplierIds, refreshClaim],
  );

  const value: PlannerDraft = {
    mode,
    canEdit,
    claim,
    setClaim,
    refreshClaim,
    meetingNote,
    setMeetingNote,
    apptNote,
    setApptNote,
    inspectorNote,
    setInspectorNote,
    insuredApproved,
    setInsuredApproved,
    assignedInspectorId,
    setAssignedInspectorId,
    assignedSupplierIds,
    setAssignedSupplierIds,
    removeAssignedSupplier,
    supplierTasks,
    setSupplierTasks,
    waRecipientType,
    setWaRecipientType,
    waTemplateType,
    setWaTemplateType,
    waBody,
    setWaBody,
    digitalFormType,
    setDigitalFormType,
    approvalAuthority,
    setApprovalAuthority,
    emailTo,
    setEmailTo,
    emailSubject,
    setEmailSubject,
    approverType,
    setApproverType,
    approverName,
    setApproverName,
    meridyenNote,
    setMeridyenNote,
    templates,
    templatesFromSettings,
    templatesLoading,
    buildInsuredApptMessage,
    buildInspectorMessage,
    buildVendorTaskMessage,
    applyWaTemplateForRecipient,
    validateStep,
    saveStep,
    convertInspectionToRepair,
    savePreApprovalChoice,
    saveKapanisButce,
    failedMandatoryKeys,
    cancelOpenFile,
    recordWhatsAppContact,
    saving,
    onGoToReports: onGoToReports ?? null,
  };

  return (
    <PlannerCtx.Provider value={value}>
      {dialog}
      {children}
    </PlannerCtx.Provider>
  );
}

export function usePlanner() {
  const ctx = useContext(PlannerCtx);
  if (!ctx) throw new Error('usePlanner PlannerProvider içinde kullanılmalı');
  return ctx;
}
