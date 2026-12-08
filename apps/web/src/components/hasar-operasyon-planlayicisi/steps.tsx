'use client';

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileText,
  History,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Phone,
  PhoneCall,
  RefreshCcw,
  Send,
  Star,
  UserCog,
  UserRound,
  UserRoundCheck,
  WalletCards,
  Wrench,
} from 'lucide-react';
import { TrDateInput } from '@/components/ui/TrDateInput';
import { FieldHelpTip } from '@/components/ui/FieldHelpTip';
import {
  INSPECTOR_ALREADY_ASSIGNED_MESSAGE,
  PRE_APPROVAL_DIGITAL_KIND,
  PRE_APPROVAL_OTHER_JOB_ID,
  SUPPLIER_ALREADY_ASSIGNED_MESSAGE,
  CLOSE_BILLABLE_QUESTION,
  buildKapanisTahsilatWhatsAppMessage,
  filePreApprovalItemChoices,
  hasarCancelReasonOk,
  hasarRandevuAlici,
  isHasarDigitalApprovalRelaxed,
  isInspectorAlreadyAssigned,
  isInspectionServiceKind,
  isPreApprovalOtherJob,
  preApprovalJobsSelectionOk,
  preApprovalOtherTextOk,
} from '@sigorta/shared';
import { openWhatsAppChat, toWhatsAppLink } from '@/utils/date-helpers';
import {
  isLegacyOpsCatchupBypassActive,
  LEGACY_OPS_CATCHUP_BYPASS_NOTE,
} from '@/utils/whatsapp-sent-confirm-gate';
import { isoToTrDateDisplay } from '@/utils/tr-date-input';
import type { StepId } from './types';
import FileDocumentPanel from '@/components/file-documents/FileDocumentPanel';
import { API, authHeader } from '@/utils/api';
import axios from 'axios';
import { ClaimManualDocumentsPanel } from '@/components/file-documents/ClaimManualDocumentsPanel';
import { VendorRepairPhotosPanel } from '@/components/field-survey/VendorRepairPhotosPanel';
import { PlannerVendorContractGuide } from './PlannerVendorContractGuide';
import { OpsFirstRunNotice } from '@/components/operasyon/OpsFirstRunNotice';
import { OPS_NOTICE } from '@/utils/ops-first-run-notice';
import SpeechToText from '@/components/SpeechToText';
import { HasarSalesInvoiceRequestCard } from './HasarSalesInvoiceRequestCard';
import { PlannerFileCostEntry } from './PlannerFileCostEntry';
import { openPlannerMap, plannerMapsHref } from './planner-maps';
import { usePlanner } from './planner-context';
import { sendPlannerApprovalMail } from './planner-send-approval-mail';
import { repairReportStatusLabel } from '@/utils/repair-report-status';
import {
  plannerApprovalPartyLabel,
  resolvePlannerApprovalParty,
} from './planner-approval-party';
import { resolveClaimDosyaKonusu, toTitleCaseTR } from '@/utils/text-helpers';
import {
  HASAR_WA_TEMPLATE_TYPES,
  interpolateHasarTemplate,
  pickTemplate,
  templateTypeForRecipient,
  type HasarWaTemplateType,
} from './hasar-templates';

function openNativePicker(el: HTMLInputElement | null) {
  if (!el) return;
  try {
    if (typeof el.showPicker === 'function') {
      el.showPicker();
    } else {
      el.click();
    }
  } catch {
    el.click();
  }
}

/** Eski model: mesaj hazır gelir; kopyala butonu yok. */
function WhatsAppOpenButton({
  phone,
  message,
  label = "WhatsApp'ta Aç Ve Gönder",
  className = '',
  onOpened,
}: {
  phone: string;
  message?: string;
  label?: string;
  className?: string;
  onOpened?: () => void;
}) {
  const url = toWhatsAppLink(phone, message);
  if (!url) {
    return (
      <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[10px] text-red-700">
        Telefon numarası bulunmadan WhatsApp açılamaz.
      </p>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        e.preventDefault();
        openWhatsAppChat(phone, message);
        onOpened?.();
      }}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-emerald-700 ${className}`}
    >
      <MessageCircle className="h-3.5 w-3.5" />
      {label}
    </a>
  );
}

function Field({
  label,
  children,
  icon: Icon,
  invalid,
}: {
  label: string;
  children: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  invalid?: boolean;
}) {
  return (
    <div
      data-mandatory-error={invalid ? 'true' : undefined}
      className={invalid ? 'rounded-lg border-2 border-red-400 bg-red-50/70 p-2' : undefined}
    >
      <p className={`mb-1 flex items-center gap-1 text-[11px] font-semibold ${invalid ? 'text-red-700' : 'text-slate-600'}`}>
        {Icon ? <Icon className="h-3 w-3 text-slate-400" /> : null}
        {label}
      </p>
      {children}
    </div>
  );
}

function Input({
  value,
  onChange,
  readOnly,
  type = 'text',
}: {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  type?: string;
}) {
  const shared =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400 read-only:bg-slate-50';
  return (
    <input
      type={type}
      value={value}
      readOnly={readOnly || !onChange}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      className={shared}
    />
  );
}

function TextArea({
  value,
  onChange,
  rows = 3,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={rows}
      placeholder={placeholder}
      className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-blue-400"
    />
  );
}

function Btn({
  children,
  tone = 'secondary',
  onClick,
  disabled,
  className = '',
}: {
  children: ReactNode;
  tone?: 'primary' | 'secondary' | 'danger' | 'ghost';
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const styles =
    tone === 'primary'
      ? 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-slate-300'
      : tone === 'danger'
        ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
        : tone === 'ghost'
          ? 'text-blue-700 hover:underline'
          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:cursor-not-allowed ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

function Card({
  title,
  icon: Icon,
  children,
  invalid,
  help,
}: {
  title?: string;
  icon?: ComponentType<{ className?: string }>;
  children: ReactNode;
  invalid?: boolean;
  help?: string;
}) {
  return (
    <div
      data-mandatory-error={invalid ? 'true' : undefined}
      className={`rounded-xl border bg-white p-3 shadow-sm ${
        invalid ? 'border-2 border-red-400 bg-red-50/50' : 'border-slate-200'
      }`}
    >
      {title ? (
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
          {Icon ? <Icon className="h-3.5 w-3.5 text-slate-500" /> : null}
          <span>{title}</span>
          {help ? <FieldHelpTip text={help} /> : null}
        </p>
      ) : null}
      {children}
    </div>
  );
}

function ApiNote({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10px] leading-relaxed text-amber-800">
      {text}
    </p>
  );
}

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: 'green' | 'orange' | 'gray' | 'blue';
}) {
  const cls =
    tone === 'green'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : tone === 'orange'
        ? 'bg-amber-50 text-amber-700 ring-amber-200'
        : tone === 'blue'
          ? 'bg-blue-50 text-blue-700 ring-blue-200'
          : 'bg-slate-100 text-slate-600 ring-slate-200';
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${cls}`}>
      {label}
    </span>
  );
}

function VoiceNoteField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <TextArea value={value} onChange={onChange} placeholder={placeholder} rows={3} />
        </div>
        <SpeechToText
          size="sm"
          onTranscript={(t) => onChange([value, t].filter(Boolean).join(' ').trim())}
        />
      </div>
      <p className="mt-1 text-[10px] text-slate-500">Mikrofon metne çevirir; ses kaydı tutulmaz.</p>
    </Field>
  );
}

function TemplatePreview({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
      <p className="text-[10px] font-semibold text-slate-500">{title}</p>
      <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-700">{text}</p>
    </div>
  );
}

/* ─── 1. Sigortalı ve Randevu ─── */
export function StepInsuredAppointment() {
  const {
    claim,
    setClaim,
    canEdit,
    mode,
    apptNote,
    setApptNote,
    insuredApproved,
    setInsuredApproved,
    buildInsuredApptMessage,
    templatesFromSettings,
    recordWhatsAppContact,
    failedMandatoryKeys,
  } = usePlanner();
  const persistedSent = claim.contactWa.insured;
  const [sent, setSent] = useState(persistedSent);
  const apptDateWrapRef = useRef<HTMLDivElement>(null);
  const apptTimeRef = useRef<HTMLInputElement>(null);
  const waText = buildInsuredApptMessage();
  const randevuAlici = hasarRandevuAlici(claim);
  const apptEditable = canEdit;

  useEffect(() => {
    setSent(persistedSent);
  }, [persistedSent]);

  const focusAppointmentEditors = () => {
    const dateInput = apptDateWrapRef.current?.querySelector('input');
    if (dateInput instanceof HTMLInputElement) {
      dateInput.focus();
      dateInput.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    apptTimeRef.current?.focus();
  };

  return (
    <div className="mt-3 space-y-3">
      <Card title="Sigortalı Bilgileri" icon={UserRound}>
        <div className="space-y-2">
          <Field label="Sigortalı Adı Soyadı" invalid={failedMandatoryKeys.includes('insured_name')}>
            <Input value={claim.insuredName} readOnly />
          </Field>
          <Field label="Telefon" icon={Phone} invalid={failedMandatoryKeys.includes('insured_phone')}>
            <Input value={claim.insuredPhone} readOnly />
          </Field>
          {claim.siteContactName || claim.siteContactPhone || claim.siteContactEmail ? (
            <Field label="İrtibat">
              <Input
                value={[claim.siteContactName, claim.siteContactPhone, claim.siteContactEmail].filter(Boolean).join(' · ')}
                readOnly
              />
            </Field>
          ) : null}
          <Field label="Adres" icon={MapPin} invalid={failedMandatoryKeys.includes('address')}>
            <Input value={claim.address} readOnly />
          </Field>
          <Field label="Konum Bağlantısı" icon={Link2}>
            <div className="flex gap-2">
              <Input value={plannerMapsHref(claim.locationUrl, claim.address) || 'Adresten harita açılır'} readOnly />
              <Btn
                tone="secondary"
                className="shrink-0"
                onClick={() => openPlannerMap(claim.locationUrl, claim.address)}
              >
                <ExternalLink className="h-3 w-3" /> Aç
              </Btn>
            </div>
          </Field>
        </div>
      </Card>

      <Card title="Randevu" icon={CalendarDays}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Randevu Tarihi" icon={CalendarDays} invalid={failedMandatoryKeys.includes('appt_date')}>
            <div ref={apptDateWrapRef}>
              {apptEditable ? (
                <TrDateInput
                  value={claim.appointmentDate}
                  onChange={(value) =>
                    setClaim((prev) => ({
                      ...prev,
                      appointmentDate: isoToTrDateDisplay(value) || value,
                      appointmentAt:
                        `${isoToTrDateDisplay(value) || value} ${prev.appointmentTime}`.trim() ||
                        prev.appointmentAt,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400"
                  aria-label="Randevu Tarihi"
                />
              ) : (
                <Input value={claim.appointmentDate} readOnly />
              )}
            </div>
          </Field>
          <Field label="Randevu Saati" icon={Clock3} invalid={failedMandatoryKeys.includes('appt_time')}>
            {apptEditable ? (
              <input
                ref={apptTimeRef}
                type="time"
                value={claim.appointmentTime}
                onChange={(e) =>
                  setClaim((prev) => ({
                    ...prev,
                    appointmentTime: e.target.value,
                    appointmentAt: `${prev.appointmentDate} ${e.target.value}`.trim() || prev.appointmentAt,
                  }))
                }
                onClick={(e) => openNativePicker(e.currentTarget)}
                onFocus={(e) => openNativePicker(e.currentTarget)}
                className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400"
                aria-label="Randevu Saati"
              />
            ) : (
              <Input value={claim.appointmentTime} readOnly />
            )}
          </Field>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <a href={randevuAlici.phone ? `tel:${randevuAlici.phone.replace(/\s/g, '')}` : undefined}>
            <Btn tone="secondary" disabled={!randevuAlici.phone}>
              <PhoneCall className="h-3 w-3" /> Ara
            </Btn>
          </a>
          <Btn tone="secondary" onClick={focusAppointmentEditors} disabled={!apptEditable}>
            Randevuyu Düzenle
          </Btn>
          <Btn tone="secondary" onClick={() => openPlannerMap(claim.locationUrl, claim.address)}>
            <MapPin className="h-3 w-3" /> Konumu Doğrula
          </Btn>
        </div>
        {mode === 'preview' ? (
          <ApiNote text="Lokal önizlemede Kaydet API’ye yazılmaz; sahte başarı gösterilmez." />
        ) : null}
      </Card>

      <Card title="Randevu Notu" icon={MessageSquareText}>
        <VoiceNoteField
          label="Randevu Notu"
          value={apptNote}
          onChange={setApptNote}
          placeholder="Kapı kodu, kat, ulaşım notu…"
        />
      </Card>

      <Card title="Sigortalı Onayı" icon={CheckCircle2}>
        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={insuredApproved}
            onChange={(e) => setInsuredApproved(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Sigortalı randevuyu onayladı
        </label>
        <StatusPill
          label={insuredApproved ? 'Onaylandı' : 'Onay Bekleniyor'}
          tone={insuredApproved ? 'green' : 'orange'}
        />
      </Card>

      <Card title="WhatsApp Randevu Bildirimi" icon={MessageCircle} invalid={failedMandatoryKeys.includes('insured_wa')}>
        <p className="mb-2 text-[10px] text-slate-500">
          Şablon: Ayarlar › Mesaj Şablonları › Hasar
          {templatesFromSettings ? ' (canlı şablon)' : ' (varsayılan)'}
        </p>
        <TemplatePreview title="Gönderilecek şablon" text={waText} />
        <p className="mt-2 text-[11px] font-medium text-amber-800">
          {randevuAlici.viaIrtibat
            ? 'Randevu WhatsApp’ı irtibat kurulacak kişiye gider.'
            : 'Sigortalıya WhatsApp gönderimi zorunlu.'}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <WhatsAppOpenButton
            phone={randevuAlici.phone}
            message={waText}
            onOpened={() => {
              void recordWhatsAppContact({
                status: 'opened',
                recipientType: 'insured',
                recipientName: randevuAlici.name,
                phone: randevuAlici.phone,
                message: waText,
                templateType: 'randevu',
              }).then((res) => {
                if (res.ok) setSent(true);
              });
            }}
          />
          <Btn
            tone="secondary"
            onClick={() => {
              void recordWhatsAppContact({
                status: 'sent',
                recipientType: 'insured',
                recipientName: randevuAlici.name,
                phone: randevuAlici.phone,
                message: waText,
                templateType: 'randevu',
              }).then((res) => {
                if (res.ok) setSent(true);
              });
            }}
            disabled={sent}
          >
            <CheckCircle2 className="h-3 w-3" />
            {sent ? 'Gönderildi' : 'Gönderildi Olarak İşaretle'}
          </Btn>
        </div>
      </Card>
    </div>
  );
}

/* ─── 2. Tespitçi Ataması — ekran görüntüsü referansı ─── */
export function StepInspector() {
  const {
    claim,
    assignedInspectorId,
    setAssignedInspectorId,
    buildInspectorMessage,
    templatesFromSettings,
    inspectorNote,
    setInspectorNote,
    recordWhatsAppContact,
  } = usePlanner();
  const assigned = claim.inspectors.find((i) => i.id === assignedInspectorId) ?? null;
  const assignedWaMessage = buildInspectorMessage();
  const inspectorSent = claim.contactWa.inspector;
  const [inspectorQuery, setInspectorQuery] = useState('');
  const [inspectorWarn, setInspectorWarn] = useState('');
  const inspectorNeedle = inspectorQuery.trim().toLocaleLowerCase('tr-TR');
  const visibleInspectors = claim.inspectors.filter((ins) => {
    if (!inspectorNeedle) return true;
    const hay = `${ins.name} ${ins.region} ${ins.phone}`.toLocaleLowerCase('tr-TR');
    return hay.includes(inspectorNeedle);
  });

  return (
    <div className="mt-3 space-y-3">
      <Card title="Ana Randevu (Dosyadan)" icon={CalendarDays} help="Yeni randevu oluşturulmaz; ana randevu kullanılır.">
        <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
          <p>
            <span className="font-semibold text-slate-500">Tarih:</span> {claim.appointmentDate}
          </p>
          <p>
            <span className="font-semibold text-slate-500">Saat:</span> {claim.appointmentTime}
          </p>
        </div>
        <p className="mt-2 text-xs text-slate-700">
          <span className="font-semibold text-slate-500">Adres:</span> {claim.address}
        </p>
        <p className="mt-1 text-xs text-slate-700">
          <span className="font-semibold text-slate-500">Konum:</span>{' '}
          <a
            href={plannerMapsHref(claim.locationUrl, claim.address)}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-medium text-brand-600 hover:underline"
          >
            {plannerMapsHref(claim.locationUrl, claim.address) || 'Harita yok'}
          </a>
        </p>
        <p className="mt-1 text-xs text-slate-700">
          <span className="font-semibold text-slate-500">Hasar Türü:</span> {claim.lossType}
        </p>
        <p className="mt-1 text-xs text-slate-700">
          <span className="font-semibold text-slate-500">Bölge:</span> {claim.district}
        </p>
      </Card>

      {assigned ? (
        <Card title="Atanan Tespitçi" icon={UserRoundCheck}>
          <p className="text-sm font-semibold text-slate-900">{assigned.name}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            {assigned.region} · ★ {assigned.score} · {assigned.completedJobs} İş
          </p>
          <p className="mt-1 text-[11px] text-slate-600">{assigned.phone}</p>
          <div className="mt-2">
            <VoiceNoteField
              label="Tespitçiye not"
              value={inspectorNote}
              onChange={setInspectorNote}
              placeholder="Tespitçiye iletilecek not…"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Btn tone="secondary" onClick={() => setAssignedInspectorId(null)}>
              Değiştir
            </Btn>
            <Btn tone="danger" onClick={() => setAssignedInspectorId(null)}>
              Kaldır
            </Btn>
          </div>
          <div className="mt-2 space-y-2">
            <TemplatePreview title="Tespitçi WhatsApp şablonu" text={assignedWaMessage} />
            <p className="text-[11px] font-medium text-slate-600">Görev ve randevu mesajı gönderilebilir.</p>
            <WhatsAppOpenButton
              phone={assigned.phone}
              message={[assignedWaMessage, inspectorNote].filter(Boolean).join('\n\n')}
              label="Görev Ve Randevu Mesajı"
              className="w-full"
              onOpened={() => {
                void recordWhatsAppContact({
                  status: 'opened',
                  recipientType: 'adjuster',
                  recipientName: assigned.name,
                  phone: assigned.phone,
                  message: [assignedWaMessage, inspectorNote].filter(Boolean).join('\n\n'),
                  templateType: 'whatsapp_hasar_randevu_tespitci',
                });
              }}
            />
            {inspectorSent ? (
              <p className="text-[10px] text-emerald-700">WhatsApp kaydı var.</p>
            ) : null}
          </div>
          <p className="mt-1 text-[10px] text-slate-500">
            Şablon: Ayarlar › Mesaj Şablonları › Tespitçi Randevu
            {templatesFromSettings ? ' (canlı)' : ' (varsayılan)'}
          </p>
          <div className="mt-2">
            <ApiNote text="Kalıcı atama: claim-files inspector-vendor assign API. Lokal önizleme yalnızca UI durumudur." />
          </div>
        </Card>
      ) : (
        <ApiNote text="Tespitçi zorunlu değil. Gerektiğinde dosya sorumlusu atar." />
      )}

      <Card title="Kayıtlı Tespitçi Listesi" icon={UserCog}>
        <p className="mb-2 text-[10px] leading-relaxed text-slate-500">
          Gerektiğinde Meridyen saha tespitçisi atanır. Saha personeli gidemiyorsa mevcut listeden
          «Tespitçi Olarak Görevlendir» işaretli kayıt seçilir. Tedarikçi ataması ayrıdır. Liste dosyanın
          ili ve ilçesine göredir.
        </p>
        <input
          type="search"
          value={inspectorQuery}
          onChange={(e) => setInspectorQuery(e.target.value)}
          placeholder="Ad, il, ilçe ara…"
          className="mb-2 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-400"
          data-testid="tespitci-arama"
        />
        {inspectorWarn ? (
          <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
            {inspectorWarn}
          </p>
        ) : null}
        <div className="space-y-2">
          {claim.inspectors.length === 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800">
              Bu bölgede tespitçi yok. Kullanıcılar’da saha hizmet bölgesi veya Tedarikçiler’de
              «Tespitçi Olarak Görevlendir» kayıtlarını kontrol edin.
            </p>
          ) : visibleInspectors.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
              Aramaya uyan tespitçi yok.
            </p>
          ) : null}
          {visibleInspectors.map((ins) => {
            const wa = toWhatsAppLink(ins.phone);
            return (
              <div
                key={`${ins.source}-${ins.id}`}
                className="rounded-xl border border-slate-200 px-3 py-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">{ins.name}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {ins.region} · Son Çalışma: {ins.lastWork}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusPill
                        label={ins.source === 'meridyen' ? 'Meridyen Saha' : 'Tedarikçi Tespitçi'}
                        tone={ins.source === 'meridyen' ? 'blue' : 'green'}
                      />
                      <StatusPill
                        label={ins.available ? 'Müsait' : 'Meşgul'}
                        tone={ins.available ? 'green' : 'orange'}
                      />
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-600">
                        <Star className="h-3 w-3 text-status-warning" /> {ins.score}
                      </span>
                      <span className="text-[10px] text-slate-500">{ins.completedJobs} İş</span>
                    </div>
                    <p className="mt-1 text-[10px] text-slate-600">{ins.phone}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-1.5">
                    <Btn
                      tone="primary"
                      disabled={!ins.available}
                      onClick={() => {
                        if (isInspectorAlreadyAssigned(ins.id, assignedInspectorId)) {
                          setInspectorWarn(INSPECTOR_ALREADY_ASSIGNED_MESSAGE);
                          return;
                        }
                        setInspectorWarn('');
                        setAssignedInspectorId(ins.id);
                      }}
                    >
                      Ata
                    </Btn>
                    {wa ? (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        WhatsApp
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ─── 3. Tedarikçi Ataması ─── */
export function StepSupplier() {
  const [sub, setSub] = useState<'kayitli' | 'alternatif'>('kayitli');
  const {
    claim,
    assignedSupplierIds: assigned,
    setAssignedSupplierIds: setAssigned,
    removeAssignedSupplier,
    assignedInspectorId,
    supplierTasks: tasks,
    setSupplierTasks: setTasks,
    buildVendorTaskMessage,
    templatesFromSettings,
    recordWhatsAppContact,
  } = usePlanner();
  const [assignWarn, setAssignWarn] = useState('');
  const [supplierQuery, setSupplierQuery] = useState('');
  const inspectorVendorId = assignedInspectorId || claim.preAssignedInspectorId || null;
  const supplierNeedle = supplierQuery.trim().toLocaleLowerCase('tr-TR');
  const visibleSuppliers = claim.suppliers.filter((s) => {
    if (assigned.includes(s.id)) return true;
    if (!supplierNeedle) return true;
    return s.name.toLocaleLowerCase('tr-TR').includes(supplierNeedle);
  });

  const assignedRows = useMemo(
    () => claim.suppliers.filter((s) => assigned.includes(s.id)),
    [assigned, claim.suppliers],
  );
  const dropSupplier = (vendorId: string) => {
    void removeAssignedSupplier(vendorId).then((result) => {
      setAssignWarn(result.ok ? '' : result.message);
    });
  };

  return (
    <div className="mt-3 space-y-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
        <span>Tedarikçi Atama</span>
        <FieldHelpTip text="Hasar türüne uygun tedarikçileri seçin. Atanınca görev ve WhatsApp bu adımda iletilir. Tespitçi olan tedarikçi olamaz." />
      </p>
      {assignedRows.length > 0 ? (
        <Card title="Atama Özeti" icon={Wrench}>
          <div className="space-y-3">
            {assignedRows.map((s) => {
              const key = s.id || s.name;
              const task = tasks[key] ?? '';
              const waText = buildVendorTaskMessage(s.name, task);
              const waHit = claim.waHistory.find(
                (h) =>
                  String(h.recipient).toLowerCase().includes(s.name.toLowerCase()) ||
                  /tedarikci|tedarikçi|vendor/i.test(String(h.template)),
              );
              return (
                <div key={key} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
                  <p className="text-xs font-semibold text-slate-900">{s.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600">İş grubu: {s.serviceGroup}</p>
                  {s.phone ? <p className="text-[11px] text-slate-600">Telefon: {s.phone}</p> : null}
                  <div className="mt-2">
                    <VoiceNoteField
                      label="Görev Notu *"
                      value={task}
                      onChange={(v) => setTasks((t) => ({ ...t, [key]: v }))}
                      placeholder="Bu tedarikçiye iletilecek görev notu…"
                    />
                  </div>
                  <div className="mt-2">
                    <TemplatePreview title="WhatsApp şablonu" text={waText} />
                  </div>
                  <div className="mt-2">
                    <WhatsAppOpenButton
                      phone={s.phone || ''}
                      message={waText}
                      label="WhatsApp Görev Mesajı"
                      onOpened={() => {
                        void recordWhatsAppContact({
                          status: 'opened',
                          recipientType: 'vendor',
                          recipientName: s.name,
                          phone: s.phone,
                          message: waText,
                          templateType: 'whatsapp_hasar_randevu_tedarikci',
                        });
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {waHit ? `WhatsApp: ${waHit.status} · ${waHit.when}` : 'Atanınca WhatsApp bu sayfadan gönderilir.'}
                    {templatesFromSettings ? ' · Canlı şablon' : ''}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
      {assignWarn ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          {assignWarn}
        </p>
      ) : null}

      <>
          <div className="grid grid-cols-1 gap-2">
            <Field label="Randevu Tarih Ve Saati" icon={CalendarDays}>
              <Input value={`${claim.appointmentDate} - ${claim.appointmentTime}`} readOnly />
            </Field>
          </div>

          <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
            {(
              [
                ['kayitli', 'Kayıtlı Tedarikçiler'],
                ['alternatif', 'Alternatif Öneriler'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSub(id)}
                className={`flex-1 rounded-md px-2 py-1.5 text-[10px] font-semibold ${
                  sub === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {sub === 'kayitli' ? (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-700">Önerilen Tedarikçiler</p>
              <input
                type="search"
                value={supplierQuery}
                onChange={(e) => setSupplierQuery(e.target.value)}
                placeholder="Örn. tedarikçi adı"
                aria-label="Tedarikçi Ara"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400"
              />
              {visibleSuppliers.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Bu isimde tedarikçi yok. Kayıt Tedarikçiler ekranından açılır; bölge eşleşince burada durur.
                </p>
              ) : null}
              {visibleSuppliers.map((s) => {
                const isOn = assigned.includes(s.id);
                const isInspector = Boolean(inspectorVendorId && s.id === inspectorVendorId);
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <Wrench className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{s.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {s.serviceGroup} · {s.place} · ★ {s.rating}
                        </p>
                        <StatusPill
                          label={isInspector ? 'Tespitçi — tedarikçi olamaz' : s.avail}
                          tone={isInspector ? 'orange' : s.avail === 'Müsait' ? 'green' : 'orange'}
                        />
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      {isInspector ? (
                        <Btn
                          tone="secondary"
                          onClick={() => {
                            setAssignWarn('Tespitçi olan tedarikçi olamaz. Bu kişi dosyada tespitçi olarak atanmış.');
                          }}
                        >
                          Ata
                        </Btn>
                      ) : isOn ? (
                        <>
                          <Btn tone="secondary" onClick={() => { void dropSupplier(s.id); }}>
                            Değiştir
                          </Btn>
                          <Btn tone="danger" onClick={() => { void dropSupplier(s.id); }}>
                            Kaldır
                          </Btn>
                        </>
                      ) : (
                        <Btn
                          tone="primary"
                          onClick={() => {
                            if (assigned.includes(s.id)) {
                              setAssignWarn(SUPPLIER_ALREADY_ASSIGNED_MESSAGE);
                              return;
                            }
                            setAssignWarn('');
                            setAssigned((a) => [...a, s.id]);
                          }}
                        >
                          Ata
                        </Btn>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <ApiNote text="Harici isimler doğrudan dosyaya atanamaz. Önce Tedarikçiler’den kayıt açılır; sonra bu adımda Önerilen Tedarikçiler listesinde çıkar." />
              {claim.alternativeSuppliers.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Bölgede kayıtlı aday yoksa tedarikçi kaydı{' '}
                  <a href="/panel/tedarikciler" className="font-semibold text-slate-800 underline">
                    Tedarikçiler
                  </a>{' '}
                  ekranından yapılır.
                </p>
              ) : (
                claim.alternativeSuppliers.map((g) => (
                  <div
                    key={g.name}
                    className="rounded-xl border border-dashed border-slate-300 px-3 py-2.5"
                  >
                    <p className="text-xs font-semibold text-slate-900">{g.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {g.place} · ★ {g.rating}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      Bu satır havuza yazılmaz. Atamak için önce tedarikçi kaydı gerekir.
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </>
    </div>
  );
}

/* ─── 4. WhatsApp Bilgilendirme ─── */
export function StepWhatsApp({
  lockSentRecipients = [],
  purpose,
}: {
  lockSentRecipients?: string[];
  purpose?: 'inspection' | 'repair';
} = {}) {
  const {
    claim,
    waRecipientType: recipientType,
    setWaRecipientType: setRecipientType,
    waTemplateType: templateType,
    setWaTemplateType: setTemplateType,
    waBody: body,
    setWaBody: setBody,
    templates,
    templatesFromSettings,
    templatesLoading,
    applyWaTemplateForRecipient,
    assignedInspectorId,
    assignedSupplierIds,
    recordWhatsAppContact,
    failedMandatoryKeys,
  } = usePlanner();
  const persistedMarked = claim.stepStatuses.whatsapp === 'done';
  const [marked, setMarked] = useState(persistedMarked);
  const currentLocked = lockSentRecipients.includes(recipientType);

  useEffect(() => {
    setMarked(persistedMarked);
  }, [persistedMarked]);

  useEffect(() => {
    if (!lockSentRecipients.includes(recipientType)) return;
    const next = ['Sigortalı', 'Tespitçi', 'Tedarikçi'].find((t) => !lockSentRecipients.includes(t));
    if (!next) return;
    setRecipientType(next);
    const type = templateTypeForRecipient(next);
    setTemplateType(type);
    setBody(applyWaTemplateForRecipient(next));
  }, [
    lockSentRecipients,
    recipientType,
    setRecipientType,
    setTemplateType,
    setBody,
    applyWaTemplateForRecipient,
  ]);

  const assignedInspector = claim.inspectors.find((i) => i.id === assignedInspectorId);
  const assignedSupplier = claim.suppliers.find((s) => assignedSupplierIds.includes(s.id));

  const randevuAlici = hasarRandevuAlici(claim);
  const recipientName =
    recipientType === 'Sigortalı'
      ? randevuAlici.name
      : recipientType === 'Tespitçi'
        ? assignedInspector?.name ?? 'Tespitçi Seçilmedi'
        : recipientType === 'Tedarikçi'
          ? assignedSupplier?.name ?? 'Tedarikçi Seçilmedi'
          : recipientType === 'Eksper Ofisi'
            ? claim.expertOfficeName || 'Eksper Ofisi Tanımlanmamış'
            : claim.insurer;

  const phone =
    recipientType === 'Sigortalı'
      ? randevuAlici.phone
      : recipientType === 'Tespitçi'
        ? assignedInspector?.phone ?? ''
          : recipientType === 'Tedarikçi'
          ? assignedSupplier?.phone ?? ''
          : recipientType === 'Eksper Ofisi'
            ? claim.expertOfficePhone
            : '';

  const hasarTemplates = templates.length
    ? templates
    : Object.values(HASAR_WA_TEMPLATE_TYPES).map((type) => pickTemplate([], type));

  return (
    <div className="mt-3 space-y-3">
      <Card title="Alıcı" icon={UserRound}>
        <Field label="Alıcı Türü *" invalid={failedMandatoryKeys.includes('recipient_type')}>
          <select
            value={recipientType}
            onChange={(e) => {
              const next = e.target.value;
              if (lockSentRecipients.includes(next)) return;
              setRecipientType(next);
              const type = templateTypeForRecipient(next);
              setTemplateType(type);
              setBody(applyWaTemplateForRecipient(next));
            }}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
          >
            {['Sigortalı', 'Tespitçi', 'Tedarikçi'].map((t) => (
              <option key={t} value={t} disabled={lockSentRecipients.includes(t)}>
                {lockSentRecipients.includes(t) ? `${t} (gönderildi)` : t}
              </option>
            ))}
          </select>
        </Field>
        <div className="mt-2 grid grid-cols-1 gap-2">
          <Field label="Alıcı Adı">
            <Input value={recipientName} readOnly />
          </Field>
          <Field label="Telefon *" icon={Phone} invalid={failedMandatoryKeys.includes('phone')}>
            <Input value={phone} readOnly />
          </Field>
        </div>
      </Card>

      <Card title="Şablon Ve Mesaj" icon={MessageCircle}>
        <Field label="Şablon Seçimi *" invalid={failedMandatoryKeys.includes('template')}>
          <select
            value={templateType}
            onChange={(e) => {
              const type = e.target.value as HasarWaTemplateType;
              setTemplateType(type);
              const t = pickTemplate(templates, type);
              setBody(
                interpolateHasarTemplate(t.content, {
                  musteriAdi: claim.insuredName,
                  dosyaNo: claim.fileNo,
                  sirketAdi: claim.insurer,
                  hasarAdresi: claim.address,
                  randevuTarih: claim.appointmentDate,
                  randevuSaat: claim.appointmentTime,
                  tahminiSure: `${claim.durationMinutes} Dakika`,
                  isTanimi: resolveClaimDosyaKonusu({ lossType: claim.lossType }),
                }),
              );
            }}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
            disabled={templatesLoading}
          >
            {hasarTemplates.map((t) => (
              <option key={t.type} value={t.type}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="mt-1 text-[10px] text-slate-500">
          Kaynak: Ayarlar › Mesaj Şablonları › Hasar
          {templatesFromSettings
            ? ' — canlı şablon yüklendi.'
            : ' — oturum/API yok; Ayarlar varsayılanı kullanılıyor.'}
        </p>
        <div className="mt-2">
          <Field label="Mesaj Önizlemesi / Düzenleme *" invalid={failedMandatoryKeys.includes('body')}>
            <TextArea value={body} onChange={setBody} rows={4} />
          </Field>
        </div>
        {currentLocked ? (
          <p className="mt-2 text-[11px] font-medium text-amber-800">
            Bu alıcıya onarım mesajı gönderildi; yeniden seçilmez.
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!currentLocked ? (
          <WhatsAppOpenButton
            phone={phone}
            message={body}
            onOpened={() => {
              void recordWhatsAppContact({
                status: 'opened',
                phone,
                message: body,
                purpose,
              }).then((res) => {
                if (res.ok) setMarked(true);
              });
            }}
          />
          ) : null}
          <Btn
            tone="secondary"
            onClick={() => {
              if (currentLocked) return;
              void recordWhatsAppContact({
                status: 'sent',
                phone,
                message: body,
                purpose,
              }).then((res) => {
                if (res.ok) setMarked(true);
              });
            }}
            disabled={marked || currentLocked}
          >
            <CheckCircle2 className="h-3 w-3" /> {marked ? 'Gönderildi' : 'Gönderildi Olarak İşaretle'}
          </Btn>
          <Btn tone="secondary">
            <RefreshCcw className="h-3 w-3" /> Tekrar Gönder
          </Btn>
        </div>
      </Card>

      <Card title="Gönderim Geçmişi" icon={History}>
        <div className="space-y-2">
          {claim.waHistory.map((h) => (
            <div key={h.when} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
              <p className="text-[11px] font-semibold text-slate-800">{h.recipient}</p>
              <p className="text-[10px] text-slate-500">{h.template}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {h.when} · {h.by} · {h.status}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

type OnayTeslimYolu = 'digital' | 'physical';

function loadOnayTeslimYolu(claimId?: string | null): OnayTeslimYolu | null {
  if (typeof window === 'undefined' || !claimId) return null;
  const raw = sessionStorage.getItem(`hasar-onay-teslim:${claimId}`);
  return raw === 'digital' || raw === 'physical' ? raw : null;
}

/* ─── Dijital Onay — mutabakat / muvafakat; ön iş varsa ikinci belge ─── */
export function StepDigitalApproval() {
  const { claim, canEdit, savePreApprovalChoice, failedMandatoryKeys, setClaim, refreshClaim } = usePlanner();
  const [fileItems, setFileItems] = useState<Array<{ id: string; name: string }>>([]);
  const [hasMmWork, setHasMmWork] = useState(false);
  const [itemError, setItemError] = useState('');
  const [itemsLoading, setItemsLoading] = useState(false);
  const otherSaved = claim.preApprovalJobs.find((j) => isPreApprovalOtherJob(j));
  const [otherDraft, setOtherDraft] = useState(otherSaved?.name ?? '');
  const [onayYolu, setOnayYolu] = useState<OnayTeslimYolu | null>(() => loadOnayTeslimYolu(claim.claimId));

  useEffect(() => {
    setOnayYolu(loadOnayTeslimYolu(claim.claimId));
  }, [claim.claimId]);

  const chooseOnayYolu = (yol: OnayTeslimYolu) => {
    setOnayYolu(yol);
    if (claim.claimId && typeof window !== 'undefined') {
      sessionStorage.setItem(`hasar-onay-teslim:${claim.claimId}`, yol);
    }
  };

  useEffect(() => {
    setOtherDraft(otherSaved?.name ?? '');
  }, [otherSaved?.name]);

  useEffect(() => {
    const reportId = claim.report.id;
    if (!reportId) {
      setFileItems([]);
      setHasMmWork(false);
      setItemError('');
      setItemsLoading(false);
      return;
    }
    let cancelled = false;
    setItemsLoading(true);
    axios
      .get(`${API}/repair-reports/${reportId}`, { headers: authHeader() })
      .then((res) => {
        if (cancelled) return;
        const raw = res.data?.data ?? res.data ?? {};
        const items = Array.isArray(raw.items) ? raw.items : [];
        setFileItems(filePreApprovalItemChoices(items).map((row) => ({
          ...row,
          name: toTitleCaseTR(row.name),
        })));
        setHasMmWork(items.some((row: { damageCategory?: string | null }) => row.damageCategory === 'mm'));
        setItemError('');
      })
      .catch(() => {
        if (!cancelled) {
          setHasMmWork(false);
          setItemError('Dosya kalemleri yüklenemedi. Sayfayı yenileyin.');
        }
      })
      .finally(() => {
        if (!cancelled) setItemsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [claim.report.id]);

  if (!claim.claimId) {
    return <p className="mt-3 text-xs text-slate-500">Dosya bağlı değil.</p>;
  }

  const relaxed = isHasarDigitalApprovalRelaxed(claim.insuredName);
  const hasPre = claim.hasPreApprovalWork;
  const selectedIds = new Set(claim.preApprovalJobs.map((j) => j.id));
  const otherOn = Boolean(otherSaved);
  const jobsOk = preApprovalJobsSelectionOk(hasPre, claim.preApprovalJobs);
  const needTwo = !relaxed && hasPre === true && jobsOk;

  if (relaxed) {
    return (
      <div className="mt-3 space-y-3">
        <p className="text-xs font-medium text-slate-800">
          Bu dosyada onarımdan çekildi. Sigortalıdan dijital onay istenmez.
        </p>
        <p className="text-xs text-slate-600">
          WhatsApp onay linki açılmaz. Diğer dosyalarda dijital onay aynı kalır.
        </p>
      </div>
    );
  }

  const saveJobs = (next: Array<{ id: string; name: string }>) => {
    void savePreApprovalChoice({ hasPreApprovalWork: true, preApprovalJobs: next });
  };

  const toggleJob = (job: { id: string; name: string }) => {
    const named = { id: job.id, name: toTitleCaseTR(job.name) };
    const next = selectedIds.has(job.id)
      ? claim.preApprovalJobs.filter((j) => j.id !== job.id)
      : [...claim.preApprovalJobs, named];
    saveJobs(next);
  };

  const toggleOther = (checked: boolean) => {
    const without = claim.preApprovalJobs.filter((j) => !isPreApprovalOtherJob(j));
    if (!checked) {
      setOtherDraft('');
      saveJobs(without);
      return;
    }
    saveJobs([...without, { id: PRE_APPROVAL_OTHER_JOB_ID, name: otherDraft.trim() }]);
  };

  const commitOtherText = (raw: string) => {
    const name = toTitleCaseTR(raw).trim();
    setOtherDraft(name);
    const without = claim.preApprovalJobs.filter((j) => !isPreApprovalOtherJob(j));
    saveJobs([...without, { id: PRE_APPROVAL_OTHER_JOB_ID, name }]);
  };

  return (
    <div className="mt-3 space-y-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
        <span>Dijital Onay Sözleşmeleri</span>
        <FieldHelpTip text="Mutabakat ve muvafakat bu adımda istenir. Sigortalı WhatsApp linkinden dijital onaylar. Tedarikçi sözleşmesi burada sorulmaz." />
      </p>
      <Card title="Ön Onaylı İş" invalid={failedMandatoryKeys.includes('pre_choice')} help="Hayır: tek dijital onay. Evet: ön işler tek belgede, asıl onarım ayrı belgede.">
        <p className="text-xs text-slate-700">Bu dosyada ön onaylı iş var mı?</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {([
            [true, 'Evet'],
            [false, 'Hayır'],
          ] as const).map(([value, label]) => (
            <button
              key={label}
              type="button"
              disabled={!canEdit}
              onClick={() => {
                void savePreApprovalChoice({
                  hasPreApprovalWork: value,
                  preApprovalJobs: value ? claim.preApprovalJobs : [],
                });
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                hasPre === value
                  ? 'border-brand-400 bg-brand-50 text-brand-800'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      {hasPre === true ? (
        <Card
          title="Ön Onayı Alınan İşler"
          invalid={failedMandatoryKeys.includes('pre_jobs')}
          help="Bu dosyanın rapor kalemleridir. Raporda yoksa Diğer’i işaretleyip yazın."
        >
          {itemError ? <p className="text-xs text-status-danger">{itemError}</p> : null}
          {itemsLoading ? <p className="text-xs text-slate-500">Kalemler yükleniyor…</p> : null}
          {!itemsLoading && fileItems.length === 0 && !itemError ? (
            <p className="text-xs text-slate-600">Bu dosyada henüz rapor kalemi yok.</p>
          ) : null}
          <div className="space-y-1.5">
            {fileItems.map((g) => (
              <label key={g.id} className="flex items-center gap-2 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={selectedIds.has(g.id)}
                  disabled={!canEdit}
                  onChange={() => toggleJob(g)}
                  className="h-4 w-4 rounded border-slate-300"
                  data-testid={`hasar-on-onay-kalem-${g.id}`}
                />
                {toTitleCaseTR(g.name)}
              </label>
            ))}
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={otherOn}
                disabled={!canEdit}
                onChange={(e) => toggleOther(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
                data-testid="hasar-on-onay-diger"
              />
              Diğer
            </label>
            {otherOn ? (
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                  <span>Diğer İş</span>
                  <FieldHelpTip text="Raporda durmayan işi buraya yazın. Boş bırakılmaz." />
                </label>
                <input
                  type="text"
                  value={otherDraft}
                  disabled={!canEdit}
                  placeholder="Örn. enkaz kaldırma"
                  data-testid="hasar-on-onay-diger-metin"
                  onChange={(e) => {
                    const v = e.target.value;
                    setOtherDraft(v);
                    setClaim((prev) => ({
                      ...prev,
                      preApprovalJobs: [
                        ...prev.preApprovalJobs.filter((j) => !isPreApprovalOtherJob(j)),
                        { id: PRE_APPROVAL_OTHER_JOB_ID, name: v.trim() },
                      ],
                    }));
                  }}
                  onBlur={() => commitOtherText(otherDraft)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-800"
                />
                {!preApprovalOtherTextOk(claim.preApprovalJobs) ? (
                  <p className="mt-1 text-xs text-status-danger">Diğer seçildi. Açıklama yazın.</p>
                ) : null}
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      {needTwo ? (
        <p className="text-xs font-medium text-slate-800">
          Bu dosyada iki onay belgesi durur: önce ön iş, sonra asıl onarım.
        </p>
      ) : null}

      {hasPre === true && !jobsOk ? (
        <p className="text-xs font-medium text-amber-800">
          Ön onayı alınan işi dosya kaleminden seçin. Diğer işaretliyse açıklama yazın.
        </p>
      ) : null}

      <div
        className="rounded-xl border border-slate-200 bg-white px-3 py-3"
        data-testid="hasar-onay-teslim-yolu"
      >
        <p className="text-[13px] font-medium text-slate-800">Onay Nasıl Alınacak?</p>
        <p className="mt-1 text-xs text-slate-600">
          Fiziki evrak alındıysa dijital WhatsApp göndermeyin; sigortalıyı karıştırır.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canEdit}
            data-testid="hasar-onay-yolu-dijital"
            onClick={() => chooseOnayYolu('digital')}
            className={`rounded-lg px-3 py-1.5 text-[13px] font-medium ${
              onayYolu === 'digital'
                ? 'bg-brand-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Dijital (WhatsApp)
          </button>
          <button
            type="button"
            disabled={!canEdit}
            data-testid="hasar-onay-yolu-fiziki"
            onClick={() => chooseOnayYolu('physical')}
            className={`rounded-lg px-3 py-1.5 text-[13px] font-medium ${
              onayYolu === 'physical'
                ? 'bg-brand-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Fiziki / Manuel Evrak
          </button>
        </div>
      </div>

      {!onayYolu ? (
        <p className="text-xs font-medium text-amber-800">
          Önce onay yolunu seçin. Sonra belge adımı açılır.
        </p>
      ) : null}

      {onayYolu && needTwo ? (
        <div
          data-mandatory-error={failedMandatoryKeys.includes('pre_muvafakat') ? 'true' : undefined}
          className={failedMandatoryKeys.includes('pre_muvafakat') ? 'rounded-lg border-2 border-red-400 p-2' : undefined}
        >
          <p className="mb-1 text-[11px] font-semibold text-slate-700">
            1 / 2 · Ön İş ({claim.preApprovalJobs.map((j) => toTitleCaseTR(j.name) || 'Diğer').join(', ')})
          </p>
          {claim.flowFlags.preMuvafakatApproved ? (
            <p className="mb-2 text-xs font-medium text-emerald-800">
              {onayYolu === 'physical' ? 'Ön iş fiziki evrakı alındı.' : 'Ön iş dijital onayı alındı.'}
            </p>
          ) : (
            <p className="mb-2 text-xs font-medium text-amber-800">
              Ön iş onayı gelmeden söküm / enkaz başlamaz.
            </p>
          )}
          <FileDocumentPanel
            entityType="claim_file"
            entityId={claim.claimId}
            documentKind={PRE_APPROVAL_DIGITAL_KIND}
            defaultPhone={claim.insuredPhone}
            deliveryMode={onayYolu}
            onConditionsMet={() => {
              void refreshClaim();
            }}
          />
        </div>
      ) : null}

      {onayYolu && needTwo && !claim.flowFlags.preMuvafakatApproved ? (
        <div
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3"
          data-testid="hasar-asil-onarim-onay-pasif"
        >
          <p className="text-[11px] font-semibold text-slate-500">2 / 2 · Asıl Onarım Onayı</p>
          <p className="mt-1 text-xs text-slate-500">Ön iş onayı gelince açılır.</p>
        </div>
      ) : null}

      {onayYolu && (hasPre === false || (needTwo && claim.flowFlags.preMuvafakatApproved)) ? (
        <div
          data-mandatory-error={failedMandatoryKeys.includes('muvafakat') ? 'true' : undefined}
          className={failedMandatoryKeys.includes('muvafakat') ? 'rounded-lg border-2 border-red-400 p-2' : undefined}
        >
          <p className="mb-1 text-[11px] font-semibold text-slate-700">
            {needTwo ? '2 / 2 · Asıl Onarım Onayı' : 'Onay Belgesi'}
          </p>
          {claim.flowFlags.muvafakatApproved ? (
            <p className="mb-2 text-xs font-medium text-emerald-800">
              {onayYolu === 'physical' ? 'Fiziki / manuel evrak alındı.' : 'Dijital onay alındı.'}
            </p>
          ) : (
            <p className="mb-2 text-xs font-medium text-amber-800">Onay gelmeden onarım bitişi kaydedilmez.</p>
          )}
          {hasMmWork ? (
            <p className="mb-2 text-xs text-slate-600" data-testid="hasar-mm-muvafakat-notu">
              Bu dosyada mali mesuliyet işi var. Muvafakatta mağdur bilgisi durur.
            </p>
          ) : null}
          <FileDocumentPanel
            entityType="claim_file"
            entityId={claim.claimId}
            documentKind="muvafakatname"
            defaultPhone={claim.insuredPhone}
            deliveryMode={onayYolu}
            onConditionsMet={() => {
              void refreshClaim();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ─── 6. Rapor Yazım Aşamasında ─── */
export function StepReportWriting() {
  const { claim, onGoToReports, mode } = usePlanner();
  const r = claim.report;
  const catchup = isLegacyOpsCatchupBypassActive();
  const checksReady =
    r.readyChecks.reportComplete &&
    r.readyChecks.docsComplete &&
    r.readyChecks.photosComplete &&
    r.readyChecks.financeReady &&
    r.readyChecks.revisionOk;
  const ready = checksReady || catchup;

  const checks: { key: keyof typeof r.readyChecks; label: string }[] = [
    { key: 'reportComplete', label: 'Rapor tamam mı?' },
    { key: 'docsComplete', label: 'Zorunlu evraklar tamam mı?' },
    { key: 'photosComplete', label: 'Fotoğraflar tamam mı?' },
    { key: 'financeReady', label: 'Finansal özet hazır mı?' },
    { key: 'revisionOk', label: 'Revizyon durumu uygun mu?' },
  ];

  return (
    <div className="mt-3 space-y-3">
      <Card title="Rapor Kimliği" icon={FileText}>
        <div className="space-y-1 text-xs text-slate-700">
          <p>Rapor Numarası: <span className="font-semibold">{r.number}</span></p>
          <p>Aktif Revizyon: <span className="font-semibold">Revizyon {r.revision}</span></p>
          <p>Rapor Durumu: <StatusPill label={repairReportStatusLabel(r.status)} tone="orange" /></p>
          <p>Rapor Sorumlusu: {r.owner}</p>
          <p className="flex items-center gap-1">
            <Clock3 className="h-3 w-3" /> Son Güncelleme: {r.updatedAt}
          </p>
        </div>
      </Card>

      <Card title="Revizyon Takibi" icon={History}>
        <div className="space-y-2">
          {claim.revisions.map((rev) => (
            <div
              key={rev.n}
              className={`rounded-lg border px-2.5 py-2 ${
                rev.active ? 'border-blue-300 bg-blue-50/50 ring-1 ring-blue-200' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-900">Revizyon {rev.n}</p>
                {rev.active ? <StatusPill label="Aktif Sürüm" tone="blue" /> : null}
              </div>
              <p className="mt-1 text-[10px] text-slate-600">Tarih: {rev.date}</p>
              <p className="text-[10px] text-slate-600">İsteyen: {rev.by}</p>
              <p className="text-[10px] text-slate-600">Neden: {rev.reason}</p>
              <p className="text-[10px] text-slate-600">Not: {rev.note}</p>
            </div>
          ))}
        </div>
        <div className="mt-2">
          <Btn tone="secondary">
            <History className="h-3 w-3" /> Önceki Sürümleri Görüntüle
          </Btn>
        </div>
      </Card>

      <Card title="Finansal Özet" icon={WalletCards}>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <p className="rounded-lg bg-slate-50 px-2 py-1.5">
            <span className="block text-slate-500">Rapor Toplamı</span>
            <span className="font-bold text-slate-900">{r.total}</span>
          </p>
          <p className="rounded-lg bg-slate-50 px-2 py-1.5">
            <span className="block text-slate-500">Tedarikçi Maliyeti</span>
            <span className="font-bold text-slate-900">{r.supplierCost}</span>
          </p>
          <p className="rounded-lg bg-slate-50 px-2 py-1.5">
            <span className="block text-slate-500">Fiili Gider</span>
            <span className="font-bold text-slate-900">{r.actualExpense}</span>
          </p>
          <p className="rounded-lg bg-slate-50 px-2 py-1.5">
            <span className="block text-slate-500">Beklenen Gelir</span>
            <span className="font-bold text-slate-900">{r.expectedIncome}</span>
          </p>
          <p className="rounded-lg bg-emerald-50 px-2 py-1.5">
            <span className="block text-emerald-700">Kâr Tutarı</span>
            <span className="font-bold text-emerald-800">{r.profit}</span>
          </p>
          <p className="rounded-lg bg-emerald-50 px-2 py-1.5">
            <span className="block text-emerald-700">Kâr Marjı</span>
            <span className="font-bold text-emerald-800">{r.margin}</span>
          </p>
        </div>
        <p className="mt-2 text-[10px] text-slate-500">{r.vatNote} · mevcut yapıdan okunur.</p>
        <Btn tone="ghost" className="mt-1 !px-0">
          Finans Detayına Git →
        </Btn>
      </Card>

      <Card title="Rapor İşlemleri" icon={FileText}>
        <ul className="space-y-1 text-xs text-slate-700">
          <li>Eksik Evraklar: <span className="font-semibold">{r.missingDocs}</span></li>
          <li>Fotoğraf Sayısı: <span className="font-semibold">{r.photoCount}</span></li>
          <li>Tespit Bulguları: Ön izleme notları hazır</li>
          <li>Rapor Notları: Yazım devam ediyor</li>
        </ul>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Btn tone="secondary">Rapor Önizleme</Btn>
          <Btn
            tone="primary"
            onClick={() => {
              if (onGoToReports) onGoToReports();
            }}
            disabled={!onGoToReports && mode === 'live'}
          >
            <FileText className="h-3 w-3" />
            Rapora Git
            <ArrowRight className="h-3 w-3" />
          </Btn>
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          {mode === 'live'
            ? 'Raporlar sekmesine yönlendirir. Rapor yazım sayfasına dokunulmaz.'
            : 'Lokal önizleme: canlıda Raporlar sekmesine gider (rapor yazım sayfasına dokunulmaz).'}
        </p>
      </Card>

      <Card title="Onaya Hazırlık Kontrolü" icon={CheckCircle2}>
        <ul className="space-y-1.5">
          {checks.map((c) => (
            <li key={c.key} className="flex items-center justify-between text-xs text-slate-700">
              <span>{c.label}</span>
              <StatusPill
                label={r.readyChecks[c.key] ? 'Evet' : 'Hayır'}
                tone={r.readyChecks[c.key] ? 'green' : 'orange'}
              />
            </li>
          ))}
          <li className="flex items-center justify-between text-xs font-semibold text-slate-800">
            <span>Onaya göndermeye hazır mı?</span>
            <StatusPill label={ready ? 'Evet' : 'Hayır'} tone={ready ? 'green' : 'orange'} />
          </li>
        </ul>
        <div className="mt-2">
          <Btn
            tone="primary"
            disabled={!ready}
            onClick={() => {
              if (onGoToReports) onGoToReports();
            }}
          >
            <Send className="h-3 w-3" /> Onaya Gönder
          </Btn>
        </div>
        <p className="mt-1 text-[10px] text-slate-500">
          Muvafakatname ve anket onaydan sonra istenir; onaya göndermeyi kilitlemez.
        </p>
        {catchup && !checksReady ? (
          <p className="mt-1 text-[10px] text-amber-700">
            {LEGACY_OPS_CATCHUP_BYPASS_NOTE}
          </p>
        ) : !ready ? (
          <p className="mt-1 text-[10px] text-amber-700">
            Eksikler giderilmeden Onaya Gönder aktif olmaz.
          </p>
        ) : null}
      </Card>
    </div>
  );
}

/* ─── 7. Onaya Gönderildi ─── */
export function StepSentForApproval() {
  const {
    claim,
    approvalAuthority: authority,
    setApprovalAuthority,
    emailTo,
    setEmailTo,
    emailSubject,
    setEmailSubject,
  } = usePlanner();
  const [emailResult, setEmailResult] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const party = resolvePlannerApprovalParty(authority, {
    expertOfficeName: claim.expertOfficeName,
    expertOfficeEmail: claim.expertOfficeEmail,
    insurerName: claim.insurer === '—' ? '' : claim.insurer,
    insurerEmail: claim.insurerEmail,
  });
  const relatedCustomer = plannerApprovalPartyLabel(party);
  const [emailBody, setEmailBody] = useState(
    `Sayın yetkili,\n\n${claim.fileNo} dosyası rapor onayı için iletilmiştir.\nRevizyon: ${claim.report.revision}\n\nSaygılarımızla.`,
  );

  const sendApprovalMail = async () => {
    setEmailBusy(true);
    setEmailResult(null);
    const result = await sendPlannerApprovalMail({
      reportId: String(claim.report.id ?? ''),
      to: emailTo,
      subject: emailSubject,
      approverType: party.kind === 'insurer' ? 'insurance_company' : 'expert',
      approverName: relatedCustomer,
    });
    setEmailResult(result.message);
    setEmailBusy(false);
  };

  return (
    <div className="mt-3 space-y-3">
      <Card title="Gönderim Bilgileri" icon={Send}>
        <div className="space-y-1 text-xs text-slate-700">
          <p className="flex items-center gap-1">
            <CalendarDays className="h-3 w-3" /> Onaya Gönderim Tarihi: 20.07.2026
          </p>
          <p className="flex items-center gap-1">
            <Clock3 className="h-3 w-3" /> Onaya Gönderim Saati: 09:15
          </p>
          <p className="flex items-center gap-1">
            <UserCog className="h-3 w-3" /> Gönderen: Ayşe Operatör
          </p>
          <p>Onay Mercii: {authority}</p>
          <p>Gönderilen Revizyon: Revizyon {claim.report.revision}</p>
          <p>Gönderim Yöntemi: E-posta + Panel</p>
          <p>Bekleme Süresi: 1 gün 4 saat</p>
        </div>
      </Card>

      <Card title="Onay Mercii" icon={Building2}>
        <Field label="Seçim (Dosya Ayarına Göre)">
          <select
            value={authority}
            onChange={(e) => {
              const v = e.target.value as 'Eksper' | 'Sigorta şirketi';
              setApprovalAuthority(v);
            }}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
          >
            <option value="Eksper">Eksper</option>
            <option value="Sigorta şirketi">Sigorta Şirketi</option>
          </select>
        </Field>
      </Card>

      <Card title="E-posta Gönderimi" icon={Mail}>
        <div className="space-y-2">
          <Field label="İlgili Müşteri" icon={Building2}>
            <Input value={relatedCustomer} readOnly />
          </Field>
          <Field label="Alıcı Kişi / Personel" icon={UserRound}>
            <Input value="Onay Birimi" readOnly />
          </Field>
          <Field label="E-posta Adresi *">
            <Input value={emailTo} onChange={setEmailTo} />
          </Field>
          {!emailTo.includes('@') ? (
            <p className="text-[10px] text-amber-700">
              {party.kind === 'expert_office'
                ? 'Eksper ofisi kartında e-posta yok. Ofis kaydına e-posta eklenince burası otomatik dolar.'
                : 'Sigorta şirketi kartında e-posta yok.'}
            </p>
          ) : null}
          <Field label="Konu *">
            <Input value={emailSubject} onChange={setEmailSubject} />
          </Field>
          <Field label="Mesaj Önizlemesi">
            <TextArea value={emailBody} onChange={setEmailBody} rows={4} />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            <StatusPill label="Rapor Pdf Eki" tone="blue" />
            <StatusPill label="Ek Belgeler (2)" tone="gray" />
          </div>
          <Btn
            tone="primary"
            disabled={emailBusy}
            onClick={() => void sendApprovalMail()}
          >
            <Mail className="h-3 w-3" /> {emailBusy ? 'Gönderiliyor…' : 'E-postayı Gönder'}
          </Btn>
          {emailResult ? (
            <p className={`text-[10px] ${emailResult.startsWith('E-posta') ? 'text-emerald-800' : 'text-amber-800'}`}>
              {emailResult}
            </p>
          ) : null}
        </div>
      </Card>

      <Card title="Hatırlatma" icon={Bell}>
        <Field label="Hatırlatma Tarihi" icon={CalendarDays}>
          <Input value="21.07.2026" />
        </Field>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Btn tone="secondary">
            <Bell className="h-3 w-3" /> Tekrar Hatırlat
          </Btn>
          <Btn tone="secondary">Onay Gecikme Uyarısı</Btn>
          <Btn
            tone="secondary"
            disabled={emailBusy}
            onClick={() => void sendApprovalMail()}
          >
            <RefreshCcw className="h-3 w-3" /> Yeniden Gönder
          </Btn>
          <Btn tone="secondary">Revizyon Talebi Geldi</Btn>
        </div>
      </Card>
    </div>
  );
}

/* ─── Dosya Onaylandı — rapor onayının yansıması ─── */
export function StepApproved() {
  const { claim, onGoToReports } = usePlanner();
  const approved = claim.stepStatuses.approved === 'done';
  return (
    <div className="mt-3 space-y-3">
      <Card title="Dosya Onayı" icon={CheckCircle2}>
        <p className="text-xs text-slate-600">
          Onay ve red, Raporlar’daki rapor onayında işlenir. Bu ekrandan kişi seçilmez; yanlış taraf yazılamaz.
        </p>
        <div className="mt-2 space-y-1 text-xs text-slate-700">
          <p>
            Durum:{' '}
            <StatusPill
              label={approved ? 'Dosya onaylandı' : repairReportStatusLabel(claim.report.status)}
              tone={approved ? 'green' : 'orange'}
            />
          </p>
          <p>Rapor: {claim.report.number}</p>
          <p>Revizyon: {claim.report.revision}</p>
          <p>Kayıtlı taraf: {claim.report.owner || '—'}</p>
          <p>Tutar: {claim.report.total}</p>
        </div>
        {onGoToReports ? (
          <div className="mt-2">
            <Btn tone="primary" onClick={onGoToReports}>
              Raporlar’da Onayı Aç
            </Btn>
          </div>
        ) : null}
      </Card>
      <HasarSalesInvoiceRequestCard />
    </div>
  );
}

function StepRepairWhatsApp() {
  const { claim } = usePlanner();
  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-600">
        Onarım planı: tarih, iş ve kim gidecek. Bir alıcıya gönderilince aynı alıcı yeniden seçilmez.
        Tedarikçi sözleşmesi burada görülür. Düzeltme yöneticidedir.
      </p>
      <PlannerVendorContractGuide />
      <StepWhatsApp lockSentRecipients={claim.contactWa.repairTypes} purpose="repair" />
    </div>
  );
}

function StepRepairComplete() {
  const { claim, assignedSupplierIds } = usePlanner();
  const ids = assignedSupplierIds.length ? assignedSupplierIds : claim.preAssignedSupplierIds;
  const suppliers = claim.suppliers.filter((s) => ids.includes(s.id));
  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-600">
        Onarım bitiş resimleri bu dosyada toplanır. Anket burada alınır. Kaydet: yönetici ve finansa mail.
      </p>
      {claim.claimId
        ? suppliers.map((s) => (
            <VendorRepairPhotosPanel key={s.id} claimId={claim.claimId!} vendorId={s.id} vendorName={s.name} />
          ))
        : null}
      {suppliers.length === 0 ? <p className="text-xs text-slate-500">Önce tedarikçi atayın.</p> : null}
      {!claim.flowFlags.muvafakatApproved && !isHasarDigitalApprovalRelaxed(claim.insuredName) ? (
        <p className="text-xs text-amber-800">Dijital onay yok — onarım bitişi kaydedilmez.</p>
      ) : null}
      <Card title="Kapanış Anketi" icon={MessageCircle}>
        <p className="mb-2 text-xs text-slate-600">Anket onarım bitişinde alınır.</p>
        <StepClosureSurvey />
      </Card>
    </div>
  );
}

function StepClosureSurvey() {
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">Sigortalıya anket WhatsApp’ı Kaydet ile kayda alınır.</p>
      <StepWhatsApp />
    </div>
  );
}

function StepDocsUpload() {
  const { claim, refreshClaim } = usePlanner();
  if (!claim.claimId) {
    return <p className="mt-3 text-xs text-slate-500">Dosya bağlı değil.</p>;
  }
  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs text-slate-600">
        Manuel evrak buradan yüklenir. Yüklenen evrak ve resimler Evraklar → Tespit Ve Onarım’da birikir. Evraklar özetindeki yükleme de durur.
      </p>
      <ClaimManualDocumentsPanel
        claimId={claim.claimId}
        onUploaded={() => {
          void refreshClaim();
        }}
      />
    </div>
  );
}

function StepFileClose() {
  const { claim, cancelOpenFile, saving, canEdit, saveKapanisButce } = usePlanner();
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const dropped = claim.kapanisButce.remainingRepairDropped;
  // Hasar Tespit onarım yapmaz: kapanış bütçesi yolu yok; hizmet bedeli Finans → Gelir’den.
  const inspection = isInspectionServiceKind(claim.serviceKind);
  const billable = claim.kapanisButce.hasBillable;
  const financeGider = claim.claimId
    ? `/panel/hasar-dosyalari/${claim.claimId}?grup=finans&alt=gider-butce`
    : '#';
  const financeGelir = claim.claimId
    ? `/panel/hasar-dosyalari/${claim.claimId}?grup=finans&alt=gelir-tahsilat`
    : '#';

  if (claim.fileCancelled) {
    return (
      <div className="mt-3 space-y-3">
        <p
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-800"
          data-testid="hasar-dosya-iptal-kaydi"
        >
          <span className="font-semibold">Dosya iptal edildi.</span>
          {claim.cancelRecord ? (
            <>
              {' '}
              {claim.cancelRecord.by} · {claim.cancelRecord.at}
              {claim.cancelRecord.reason ? `. ${claim.cancelRecord.reason}` : ''}
            </>
          ) : null}
        </p>
      </div>
    );
  }

  if (claim.fileClosed) {
    return (
      <div className="mt-3 space-y-3">
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800">
          Dosya kapatıldı. Sigorta, eksper ve broker kapanış maili alır.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
        <span>Dosya Kapanışı</span>
        <FieldHelpTip text="Hakediş ve Meridyen gideri bu adımda yazılır. Kapatma en sonda. Finans aynı kaydı görür; sayfa değişmez." />
      </p>
      <OpsFirstRunNotice
        noticeId={OPS_NOTICE.hasarOfisDosyaKapat.id}
        title={OPS_NOTICE.hasarOfisDosyaKapat.title}
        body={OPS_NOTICE.hasarOfisDosyaKapat.body}
        testId="hasar-ofis-dosya-kapat-seridi"
      />
      {dropped ? (
        <OpsFirstRunNotice
          noticeId={OPS_NOTICE.hasarKapanisButce.id}
          title={OPS_NOTICE.hasarKapanisButce.title}
          body={OPS_NOTICE.hasarKapanisButce.body}
          testId="hasar-kapanis-butce-seridi"
        />
      ) : null}
      {claim.claimId ? (
        <>
          <Card
            title="Tedarikçi Hakedişi"
            icon={WalletCards}
            help="Bu dosyada seçilen ve yerine getirilen iş tedarikçiye yazılır. Finans aynı kaydı görür."
          >
            <PlannerFileCostEntry
              claimId={claim.claimId}
              fileLabel={claim.fileNo}
              reportId={claim.report.id}
              supplierCostHint={claim.report.supplierCostAmount || null}
              canEdit={canEdit}
              section="hakedis"
            />
          </Card>
          <Card
            title="Meridyen Operasyon Gideri"
            icon={Building2}
            help="Hasar tespit, enkaz kaldırma, refakat bu dosyaya yazılır. Araç kirası ve maaş yazılmaz."
          >
            <PlannerFileCostEntry
              claimId={claim.claimId}
              fileLabel={claim.fileNo}
              reportId={claim.report.id}
              supplierCostHint={claim.report.supplierCostAmount || null}
              canEdit={canEdit}
              section="gider"
            />
          </Card>
        </>
      ) : null}
      <Card title="Kapanış Kararı" icon={CheckCircle2}>
        {dropped ? (
          <p className="text-xs leading-relaxed text-amber-900">
            Kalan onarım yok. Onarım bitişi aranmaz. Hakediş ve Meridyen gideri bu adımda yazılır. Altta Dosyayı Kapat en sonda durur.
          </p>
        ) : claim.closeMissing.length ? (
          <p className="text-xs leading-relaxed text-amber-800">
            Süreçler bitmeden kapatılamaz: {claim.closeMissing.join(', ')}. Altta Dosyayı Kapat durur.
          </p>
        ) : (
          <p className="text-xs leading-relaxed text-slate-600">
            Tüm işlemler bitti. Altta Dosyayı Kapat deyince kapanış maili gider.
          </p>
        )}
        {inspection ? (
          <p className="mt-2 text-xs leading-relaxed text-slate-600" data-testid="hasar-tespit-kapanis-bedel">
            Hasar Tespit Hizmet Bedeli Finans → Gelir’den girilir. Rapor müşteriye gidince satış fatura talebi kendiliğinden açılır.
          </p>
        ) : null}
        {!dropped && canEdit && !inspection ? (
          <button
            type="button"
            data-testid="hasar-kalan-onarim-yok"
            disabled={saving}
            onClick={() => {
              void saveKapanisButce({ remainingRepairDropped: true }).then((r) => setNotice(r.message));
            }}
            className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            Kalan onarım yok — kapanış bütçesi
          </button>
        ) : null}
        {dropped && canEdit ? (
          <button
            type="button"
            data-testid="hasar-onarima-don"
            disabled={saving}
            onClick={() => {
              void saveKapanisButce({ remainingRepairDropped: false }).then((r) => setNotice(r.message));
            }}
            className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Onarıma dön
          </button>
        ) : null}
      </Card>
      {dropped ? (
        <Card title="Fatura Edilecek İş" help={CLOSE_BILLABLE_QUESTION}>
          <p className="mb-2 text-xs text-slate-700">{CLOSE_BILLABLE_QUESTION}</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="hasar-kapanis-fatura-evet"
              disabled={saving || !canEdit}
              onClick={() => {
                void saveKapanisButce({ hasBillable: true }).then((r) => setNotice(r.message));
              }}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                billable === true
                  ? 'border-brand-600 bg-brand-50 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              Evet
            </button>
            <button
              type="button"
              data-testid="hasar-kapanis-fatura-hayir"
              disabled={saving || !canEdit}
              onClick={() => {
                void saveKapanisButce({
                  hasBillable: false,
                  customerAgreed: false,
                  infoWhatsappAt: null,
                  closeBudgetStartedAt: null,
                }).then((r) => setNotice(r.message));
              }}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                billable === false
                  ? 'border-brand-600 bg-brand-50 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              Hayır
            </button>
          </div>
          {billable === false ? (
            <p className="mt-2 text-xs text-slate-600">Fatura edilecek iş yok. Altta Dosyayı Kapat.</p>
          ) : null}
          {billable === true ? (
            <div className="mt-3 space-y-2">
              <p className="text-xs font-semibold text-slate-800">Kapanış Bütçesi</p>
              <p className="text-xs leading-relaxed text-slate-600">
                Hakediş ve Meridyen gideri bu adımda yazılır. Finans’te aynı kayıt durur; sayfa değişmez.
              </p>
              <a
                href={financeGider}
                className="block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Gider & Bütçe
              </a>
              <a
                href={financeGelir}
                className="block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Gelir & Tahsilat
              </a>
              <button
                type="button"
                data-testid="hasar-kapanis-butce-baslat"
                disabled={saving || !canEdit}
                onClick={() => {
                  void saveKapanisButce({
                    closeBudgetStartedAt: claim.kapanisButce.closeBudgetStartedAt ?? new Date().toISOString(),
                  }).then((r) => setNotice(r.message));
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {claim.kapanisButce.closeBudgetStartedAt ? 'Bütçeyi aç' : 'Kapanış bütçesini başlat'}
              </button>
              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  data-testid="hasar-kapanis-mutabik"
                  checked={claim.kapanisButce.customerAgreed}
                  disabled={!canEdit}
                  onChange={(e) => {
                    void saveKapanisButce({ customerAgreed: e.target.checked });
                  }}
                  className="mt-0.5"
                />
                Müşteri tutarda mutabıktır
              </label>
              <button
                type="button"
                data-testid="hasar-kapanis-tahsilat-whatsapp"
                disabled={saving || !canEdit}
                onClick={() => {
                  const body = buildKapanisTahsilatWhatsAppMessage({
                    insuredName: claim.insuredName,
                    fileNo: claim.fileNo,
                  });
                  openWhatsAppChat(claim.insuredPhone, body);
                  void saveKapanisButce({ infoWhatsappAt: new Date().toISOString() }).then((r) => setNotice(r.message));
                }}
                className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Tahsilat bilgi yazısı
              </button>
              {claim.kapanisButce.infoWhatsappAt ? (
                <p className="text-[11px] text-emerald-800">Bilgi yazısı açıldı. Onay istenmez.</p>
              ) : null}
              <HasarSalesInvoiceRequestCard closeBillable />
              {claim.closeMissing.length ? (
                <p className="text-xs text-amber-800">Kapatmadan önce: {claim.closeMissing.join(', ')}.</p>
              ) : (
                <p className="text-xs text-slate-600">Sıra bitti. Altta Dosyayı Kapat.</p>
              )}
            </div>
          ) : null}
        </Card>
      ) : null}
      <Card title="Hizmet İptali" icon={FileText}>
        <p className="mb-2 text-xs leading-relaxed text-slate-600">
          Hizmet iptal edildiyse dosyayı iptal edin. Açıklama zorunlu. İptal eden ve zamanı dosyada durur.
        </p>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={(e) => {
            const v = toTitleCaseTR(e.target.value.trim());
            if (v) setReason(v);
          }}
          rows={3}
          required
          className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-800"
          placeholder="İptal nedeni (zorunlu)"
          data-testid="hasar-dosya-iptal-aciklama"
        />
        <button
          type="button"
          disabled={saving || !canEdit || !hasarCancelReasonOk(reason)}
          onClick={async () => {
            const result = await cancelOpenFile(reason);
            setNotice(result.message);
          }}
          className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          data-testid="hasar-ofis-dosya-iptal"
        >
          Dosyayı İptal Et
        </button>
        {notice ? <p className="mt-2 text-[11px] text-slate-600">{notice}</p> : null}
      </Card>
    </div>
  );
}

export function renderStepContent(step: StepId) {
  switch (step) {
    case 'insured_appointment':
      return <StepInsuredAppointment />;
    case 'inspector':
      return <StepInspector />;
    case 'supplier':
      return <StepSupplier />;
    case 'whatsapp':
      return <StepWhatsApp />;
    case 'digital_approval':
      return <StepDigitalApproval />;
    case 'report_writing':
      return <StepReportWriting />;
    case 'sent_for_approval':
      return <StepSentForApproval />;
    case 'approved':
      return <StepApproved />;
    case 'repair_whatsapp':
      return <StepRepairWhatsApp />;
    case 'muvafakat':
      return <StepDigitalApproval />;
    case 'repair_complete':
      return <StepRepairComplete />;
    case 'closure_survey':
      return <StepClosureSurvey />;
    case 'docs_upload':
      return <StepDocsUpload />;
    case 'file_close':
      return <StepFileClose />;
    default:
      return null;
  }
}
