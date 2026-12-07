'use client';

import { API, authHeader } from '@/utils/api';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import axios from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import {
  repairReportStatusBadge,
  repairReportStatusLabel,
} from '@/utils/repair-report-status';
import { FinansRaporOzeti } from './_components/FinansRaporOzeti';
import { FinansTab } from './_components/tabs/FinansTab';
import { OnarimRaporuTab } from './_components/tabs/OnarimRaporuTab';
import { RaporlarTespitBlok } from './_components/tabs/RaporlarTespitBlok';
import { EvraklarTab } from './_components/tabs/EvraklarTab';
import { IletisimGunluguPanel } from './_components/tabs/IletisimGunluguPanel';
import { TakipTab } from './_components/tabs/TakipTab';
import { OperasyonPlanlayiciPanel } from '@/components/hasar-operasyon-planlayicisi/OperasyonPlanlayiciPanel';
import { ClaimFileHeaderActionsMenu } from '@/components/operasyon/ClaimFileHeaderActionsMenu';
import { DosyaBilgileriDetay, resolveIhbarTarihi } from './_components/DosyaBilgileriDetay';
import { FinansOzetErisimPanel } from './_components/FinansOzetErisimPanel';
import {
  collectOfficeAssignees,
  FinVisConfig,
  resolveFinVisConfig,
} from './_components/financial-visibility-config';
import { toTitleCaseTR, resolveClaimIhbarKonusu } from '@/utils/text-helpers';
import { claimListFileNo } from '@/utils/claim-list-column-fields';
import { ClaimSurveyUnsentBanner } from '@/components/survey/ClaimSurveyUnsentBanner';
import { DelegationBanner } from '@/components/delegation/DelegationBanner';
import { PhoneContactActions } from '@/components/ui/PhoneContactActions';
import { buildClaimAssignmentWhatsAppMessage } from '@/utils/claim-whatsapp-message';
import { ClaimFileHeaderStatusCluster } from '@/components/damage-reports/ClaimFileHeaderStatusCluster';
import { PanelPillTabs } from '@/components/panel/PanelPillTabs';
import {
  FIELD_STAFF_ASSIGNMENTS_HREF,
  FIELD_STAFF_COMPLETED_INSPECTIONS_HREF,
  FIELD_STAFF_COMPLETED_INSPECTIONS_LABEL,
  FIELD_STAFF_END_INSPECTION_CONFIRM,
  FIELD_STAFF_END_INSPECTION_DONE,
  FIELD_STAFF_END_INSPECTION_LABEL,
  FIELD_STAFF_END_INSPECTION_TOAST,
  FIELD_STAFF_HIDDEN_CLAIM_TABS,
  fieldStaffAddress,
  fieldStaffPlaceConflict,
  fieldStaffPlaceLine,
  fieldStaffDirectionsUrl,
  fieldStaffInspectionBadgeClass,
  fieldStaffInspectionStatus,
  fieldStaffInsuredName,
  fieldStaffPhone,
  notifyFieldStaffClaimsChanged,
} from '@/utils/field-staff-claim-view';
import { FieldInsuredContactActions } from '@/components/field-survey/FieldInsuredContactActions';
import { FieldContactHistory } from '@/components/field-survey/FieldContactHistory';
import { FieldInspectionPhotosPanel } from '@/components/field-survey/FieldInspectionPhotosPanel';
import { reportCaughtError } from '@/utils/report-caught-error';
import {
  ClipboardList,
  FileText,
  FolderOpen,
  ImagePlus,
  MapPin,
  Settings2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { INSPECTOR_CANNOT_BE_SUPPLIER_MESSAGE, SUPPLIER_ALREADY_ASSIGNED_MESSAGE, SUPPLIER_CANNOT_BE_INSPECTOR_MESSAGE, hasarCancelActorName, isExpertFirmCustomer, isInsuredCollectionParty, pickHasarCancelHistory, staffVisibleClaimStatusName } from '@sigorta/shared';
import { useToast } from '@/contexts/ToastContext';
import { usePanelConfirm } from '@/components/ui/use-panel-confirm';
import { getApiErrorMessage } from '@/utils/api-error';
import { isUiActionTimeout, UI_ACTION_TIMEOUT_MESSAGE, UI_ACTION_TIMEOUT_MS } from '@/utils/ui-action-timeout';
import { fmtDateTime } from '@/utils/date-helpers';
import { OpsFirstRunNotice } from '@/components/operasyon/OpsFirstRunNotice';
import { OPS_NOTICE } from '@/utils/ops-first-run-notice';
import { HasarDosyaKabukSkeleton } from '@/components/ui/skeletons/HasarDosyaKabukSkeleton';
import { HasarEkOnarimPanel } from './_components/HasarEkOnarimPanel';
import { Approval72hReminderDialog } from '@/components/hasar/Approval72hReminderDialog';

function normalizeRoleCode(roleCode?: string | null): string | null {
  if (!roleCode) return null;
  return String(roleCode).trim().toLowerCase().replace(/\s+/g, '_');
}

function getCurrentUserRole(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    for (const key of ['user', 'currentUser']) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const u = JSON.parse(raw);
      const roleCode = normalizeRoleCode(u?.role?.code ?? u?.roleCode);
      if (roleCode) return roleCode;
    }
    return null;
  } catch { return null; }
}

function getCurrentUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    for (const key of ['user', 'currentUser']) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const u = JSON.parse(raw);
      const id = String(u?.id ?? u?.userId ?? '').trim();
      if (id) return id;
    }
    return null;
  } catch {
    return null;
  }
}

function buildHasarHeaderBandParts(input: {
  customer?: {
    companyName?: string | null;
    fullName?: string | null;
    type?: string | null;
    entityType?: string | null;
    subType?: string | null;
  } | null;
  insuranceCompany?: { name?: string | null } | null;
  fileNo: string;
  konu?: string | null;
}): string[] {
  const parts: string[] = [];
  const customerName = (input.customer?.companyName ?? input.customer?.fullName ?? '').trim();
  const insuranceName = input.insuranceCompany?.name?.trim() ?? '';
  const sameName = (a: string, b: string) =>
    a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');

  if (customerName && isExpertFirmCustomer(input.customer)) parts.push(customerName);
  if (insuranceName && !parts.some((part) => sameName(part, insuranceName))) {
    parts.push(insuranceName);
  } else if (
    customerName
    && !isExpertFirmCustomer(input.customer)
    && !parts.some((part) => sameName(part, customerName))
  ) {
    parts.push(customerName);
  }
  if (input.fileNo.trim()) parts.push(input.fileNo.trim());
  if (input.konu?.trim() && input.konu !== '—') parts.push(input.konu.trim());
  return parts;
}

function userHasPermission(code: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem('user') ?? localStorage.getItem('currentUser');
    if (!raw) return false;
    const u = JSON.parse(raw);
    return Array.isArray(u?.permissions) && u.permissions.includes(code);
  } catch {
    return false;
  }
}

function canUserAssignClaim(userRoleCode: string | null, isFieldStaff: boolean): boolean {
  if (isFieldStaff) return false;
  if (userHasPermission('claim_file.assign')) return true;
  const role = normalizeRoleCode(userRoleCode);
  return role === 'admin' || role === 'office_staff' || role === 'manager' || role === 'ops_manager';
}

function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('tr-TR');
}

// ─── Gruplandırılmış Tab Yapısı ───────────────────────────────────────────────
type GroupTab = 'genel-bilgiler' | 'raporlar' | 'evraklar' | 'finans' | 'operasyon';

const GROUP_TABS: { id: GroupTab; label: string; Icon: LucideIcon }[] = [
  { id: 'genel-bilgiler', label: 'Genel Bilgiler', Icon: ClipboardList },
  { id: 'raporlar',       label: 'Raporlar',       Icon: FileText },
  { id: 'evraklar',       label: 'Evraklar',        Icon: FolderOpen },
  { id: 'finans',         label: 'Finans',           Icon: Wallet },
  { id: 'operasyon',      label: 'Operasyon',        Icon: Settings2 },
];


function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
      <h4 className="text-sm font-semibold text-slate-700 mb-4 border-b border-slate-100 pb-2">{title}</h4>
      {children}
    </div>
  );
}

function CollapsibleSectionCard({
  title,
  children,
  defaultOpen = false,
  subtitle,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  subtitle?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/80 transition-colors"
      >
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-700">{title}</h4>
          {subtitle && !open && <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>}
        </div>
        <span className="text-xs font-medium text-brand-600 shrink-0">{open ? 'Gizle' : 'Detayları Göster'}</span>
      </button>
      {open && <div className="px-4 pb-4 pt-0 border-t border-slate-100">{children}</div>}
    </div>
  );
}

const PRIORITY_LABELS: Record<string, string> = {
  low: 'Düşük',
  normal: 'Normal',
  high: 'Yüksek',
  critical: 'Kritik',
};

function formatPriorityChip(priority: string | null | undefined): string | null {
  if (!priority) return null;
  const key = String(priority).trim().toLowerCase();
  return PRIORITY_LABELS[key] ?? toTitleCaseTR(priority);
}

function DosyaOzetiChipleri({ claim }: { claim: any }) {
  const ihbarTarihi = resolveIhbarTarihi(claim);
  const ihbarDisplay = ihbarTarihi !== '—' ? ihbarTarihi : null;

  const chips = [
    { label: 'İhbar', value: ihbarDisplay },
    { label: 'Öncelik', value: formatPriorityChip(claim.priority) },
    { label: 'SLA', value: fmtDate(claim.slaDueAt) },
  ].filter((c) => c.value && c.value !== '—');

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.label}
          className="inline-flex items-center gap-1 rounded-md bg-slate-100/80 px-2 py-0.5 text-[11px]"
        >
          <span className="text-slate-400">{chip.label}</span>
          <span className="font-medium text-slate-700">{chip.value}</span>
        </span>
      ))}
    </div>
  );
}


function FieldStaffVisitCard({
  claim,
  onBack,
}: {
  claim: any;
  onBack: () => void;
}) {
  const [contactRefreshKey, setContactRefreshKey] = useState(0);
  const insuredLine = fieldStaffInsuredName(claim);
  const insuredPhone = fieldStaffPhone(claim);
  const addressLine = fieldStaffAddress(claim);
  const placeLine = fieldStaffPlaceLine(claim);
  const placeConflict = fieldStaffPlaceConflict(claim);
  const directionsUrl = placeConflict ? null : fieldStaffDirectionsUrl(addressLine);
  const inspection = fieldStaffInspectionStatus(claim);

  return (
    <>
    <div
      className="mb-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm ring-1 ring-slate-900/[0.03]"
      data-testid="saha-ziyaret-karti"
    >
      <div className="border-b border-slate-100 bg-gradient-to-r from-brand-50/80 via-white to-white px-4 py-3.5 sm:px-5">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-white hover:text-slate-800"
          >
            ← Geri
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-wide text-brand-700">Saha Tespit</p>
            <h2 className="mt-0.5 break-all font-mono text-lg font-bold leading-snug text-slate-950">
              {claimListFileNo(claim)}
            </h2>
          </div>
          <span
            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${fieldStaffInspectionBadgeClass(inspection.done)}`}
            data-testid="saha-tespit-rozet"
          >
            {inspection.label}
          </span>
        </div>
      </div>

      <div className="space-y-4 px-4 py-4 sm:px-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Sigortalı Ad Soyad</p>
            <p className="mt-1 text-base font-semibold text-slate-950">{insuredLine}</p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/50 px-3.5 py-3">
            <p className="text-[11px] font-medium text-slate-500">Tespit Tarih Saati</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-slate-950">
              {inspection.doneAtLabel}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-100 px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Hasar Adresi</p>
          <p className="mt-1 flex gap-2 text-sm font-medium leading-relaxed text-slate-800">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" strokeWidth={1.75} aria-hidden />
            <span>{addressLine}</span>
          </p>
          <p className="mt-3 text-[11px] font-medium text-slate-500">Dosya İl İlçe</p>
          <p className="mt-1 text-sm font-semibold text-slate-950" data-testid="saha-dosya-il-ilce">{placeLine}</p>
          {placeConflict ? (
            <p className="mt-2 text-sm font-medium text-red-700" data-testid="saha-konum-uyarisi">{placeConflict}</p>
          ) : null}
          {directionsUrl ? (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Yol Tarifi
            </a>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-100 px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">İrtibat</p>
          <p className="mt-1 text-base font-semibold text-slate-950">
            {claim.siteContactName?.trim() || '—'}
          </p>
          {claim.siteContactPhone ? (
            <p className="mt-0.5 text-sm tabular-nums text-slate-700">{claim.siteContactPhone}</p>
          ) : null}
          {claim.siteContactEmail ? (
            <p className="mt-0.5 text-sm text-slate-700">{claim.siteContactEmail}</p>
          ) : null}
        </div>

        <div className="rounded-xl border border-brand-100 bg-brand-50/30 px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">İletişim</p>
          <div className="mt-2">
            <FieldInsuredContactActions
              claim={{
                id: claim.id,
                fileNo: claim.fileNo,
                insuredName: claim.insuredName ?? insuredLine,
                propertyAddress: claim.propertyAddress,
              }}
              phone={insuredPhone}
              onLogged={() => setContactRefreshKey((k) => k + 1)}
            />
          </div>
          <div className="mt-3 border-t border-brand-100/80 pt-3">
            <FieldContactHistory claimId={claim.id} refreshKey={contactRefreshKey} />
          </div>
        </div>

      </div>
    </div>
    </>
  );
}

function FieldStaffEndInspection({
  claim,
  photoCount,
  noteCount,
  onClaimUpdated,
}: {
  claim: any;
  photoCount: number;
  noteCount: number;
  onClaimUpdated?: (patch: Partial<any>) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { confirm, dialog } = usePanelConfirm();
  const queryClient = useQueryClient();
  const [marking, setMarking] = useState(false);
  const inspection = fieldStaffInspectionStatus(claim);
  const ready = photoCount > 0 && noteCount > 0;

  const markInspectionDone = async () => {
    if (inspection.done || marking || !ready) return;
    const ok = await confirm({
      title: 'Tespiti Sonlandır',
      message: FIELD_STAFF_END_INSPECTION_CONFIRM,
      confirmLabel: 'Tespiti Sonlandır',
      danger: false,
    });
    if (!ok) return;
    setMarking(true);
    try {
      await axios.post(
        `${API}/claim-files/${claim.id}/inspection`,
        { note: 'Saha tespiti tamamlandı.' },
        { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
      );
      const nowIso = new Date().toISOString();
      onClaimUpdated?.({
        inspectionDone: true,
        inspectionDoneAt: nowIso,
        currentStatus: {
          ...(claim.currentStatus ?? {}),
          code: 'INSPECTION_DONE',
          name: 'Tespit Yapıldı',
          isClosedState: false,
        },
        closedAt: null,
        statusChangedAt: nowIso,
      });
      showToast('success', FIELD_STAFF_END_INSPECTION_TOAST);
      notifyFieldStaffClaimsChanged();
      void queryClient.invalidateQueries({ queryKey: ['claim-files'] });
      void queryClient.invalidateQueries({ queryKey: ['field-operations-home-claims'] });
      void queryClient.invalidateQueries({ queryKey: ['field-completed-inspections'] });
      void queryClient.invalidateQueries({ queryKey: ['office-inspection-reminder'] });
      router.push(FIELD_STAFF_ASSIGNMENTS_HREF);
    } catch (err) {
      reportCaughtError(err, getApiErrorMessage(err, 'Tespit işaretlenemedi.'));
    } finally {
      setMarking(false);
    }
  };

  return (
    <div className="mt-4" data-testid="saha-tespit-sonlandir-alt">
      <OpsFirstRunNotice
        noticeId={OPS_NOTICE.sahaTespitSonlandir.id}
        title={OPS_NOTICE.sahaTespitSonlandir.title}
        body={OPS_NOTICE.sahaTespitSonlandir.body}
        testId="saha-tespit-sonlandir-seridi"
      />
      {!inspection.done ? (
        <div className="space-y-2">
          {!ready ? (
            <p className="text-center text-xs font-medium text-slate-600" data-testid="saha-tespit-zorunlu">
              Tespit fotoğrafı ve tespit notu zorunludur.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void markInspectionDone()}
            disabled={marking || !ready}
            className="inline-flex w-full items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            data-testid="saha-tespit-isaretle"
          >
            {marking ? 'İşaretleniyor…' : FIELD_STAFF_END_INSPECTION_LABEL}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="rounded-xl border border-status-success/30 bg-status-success/10 px-3.5 py-2.5 text-center text-sm font-semibold text-status-success">
            {FIELD_STAFF_END_INSPECTION_DONE}
          </p>
          <Link
            href={FIELD_STAFF_COMPLETED_INSPECTIONS_HREF}
            className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            {FIELD_STAFF_COMPLETED_INSPECTIONS_LABEL}
          </Link>
          {claim?.currentStatus?.isClosedState || claim?.closedAt ? (
            <p className="text-center text-xs font-medium text-slate-500">Dosya Kapalı</p>
          ) : null}
        </div>
      )}
      {dialog}
    </div>
  );
}

function DosyaSayfaUstu({
  claim,
  onBack,
  reportEditHref,
  onClaimUpdated,
  openEdit = false,
  isFieldStaff = false,
}: {
  claim: any;
  onBack: () => void;
  reportEditHref?: string | null;
  onClaimUpdated?: (patch: Partial<any>) => void;
  focusSigortali?: boolean;
  openEdit?: boolean;
  isFieldStaff?: boolean;
}) {
  const latestReport = claim.latestRepairReport;

  if (isFieldStaff) {
    return (
      <FieldStaffVisitCard
        claim={claim}
        onBack={onBack}
      />
    );
  }

  const headerBand = buildHasarHeaderBandParts({
    customer: claim.customer,
    insuranceCompany: claim.insuranceCompany,
    fileNo: claimListFileNo(claim),
    konu: resolveClaimIhbarKonusu(claim),
  }).join(' - ');
  return (
    <div className="mb-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center px-4 pt-2.5">
        <button type="button" onClick={onBack} className="shrink-0 text-sm text-slate-400 hover:text-slate-700">
          ← Geri
        </button>
      </div>

      <div className="mx-4 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-blue-100/80 bg-blue-50/60 px-3 py-2">
        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-blue-900">
          {headerBand}
        </p>
        {isInsuredCollectionParty(claim.collectionParty) ? (
          <span
            data-testid="hasar-sigortali-odemeli-rozet"
            className="inline-flex shrink-0 items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800"
          >
            Sigortalı ödemeli
          </span>
        ) : null}
        <div className="w-full min-w-0 sm:w-auto sm:max-w-[min(100%,16rem)] sm:ml-auto">
          <ClaimFileHeaderStatusCluster
            showTitle={false}
            statusBadge={
              latestReport ? (
                <span className={`inline-flex shrink-0 items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${repairReportStatusBadge(latestReport.status)}`}>
                  {repairReportStatusLabel(latestReport.status)}
                </span>
              ) : null
            }
            actionsMenu={
              <ClaimFileHeaderActionsMenu
                fileNo={claim.fileNo}
                reportEditHref={reportEditHref}
                reportId={latestReport?.id ?? null}
              />
            }
            stageSource={{
              reportStatus: latestReport?.status ?? null,
              claimStatusCode: claim.currentStatus?.code ?? null,
              claimFile: claim,
              extraRepairOpen: Boolean(claim.extraRepairOpen),
            }}
          />
        </div>
      </div>

      {(() => {
        const row = pickHasarCancelHistory(claim.statusHistory ?? []);
        if (String(claim.currentStatus?.code ?? '').toLowerCase() !== 'cancelled' || !row) return null;
        const when = fmtDateTime(row.changedAt ? String(row.changedAt) : null);
        const who = hasarCancelActorName(row.changedByUser);
        return (
          <p
            className="mx-4 mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
            data-testid="hasar-dosya-iptal-kaydi"
          >
            <span className="font-semibold">Dosya iptal edildi.</span>{' '}
            {who} · {when}
            {row.note ? `. ${row.note}` : ''}
          </p>
        );
      })()}

      <DosyaBilgileriDetay
        claim={claim}
        onClaimUpdated={onClaimUpdated}
        initialOpen={openEdit}
        initialEditOpen={openEdit}
        repairReportId={claim.latestRepairReport?.id}
      />
    </div>
  );
}

// ─── Senaryo B: Bu Dosyada Kimler Var? (Komuta Merkezi) ─────────────────────

function AssignPopover({
  title,
  accent,
  children,
  wide = false,
  align = 'left',
}: {
  title: string;
  accent: 'blue' | 'emerald' | 'brand';
  children: React.ReactNode;
  wide?: boolean;
  align?: 'left' | 'right';
}) {
  const frame = {
    blue: 'border-blue-200 bg-white shadow-lg ring-1 ring-blue-100',
    emerald: 'border-emerald-200 bg-white shadow-lg ring-1 ring-emerald-100',
    brand: 'border-brand-200 bg-white shadow-lg ring-1 ring-brand-100',
  }[accent];

  return (
    <div
      className={`absolute top-full z-50 mt-2 rounded-xl border p-3 ${frame} ${wide ? 'w-[min(100%,24rem)] max-h-[min(70vh,28rem)]' : 'w-[min(100%,20rem)] max-h-[min(70vh,22rem)]'} overflow-y-auto ${align === 'right' ? 'right-0' : 'left-0'}`}
      role="dialog"
      onClick={(e) => e.stopPropagation()}
    >
      <p className="mb-2 text-sm font-semibold text-slate-800">{title}</p>
      {children}
    </div>
  );
}

function DosyadaKimlerVarCard({
  claim,
  userRoleCode,
  isFieldStaff,
  onClaimUpdated,
  embedded = false,
}: {
  claim: any;
  userRoleCode: string | null;
  isFieldStaff: boolean;
  onClaimUpdated?: (patch: Partial<any>) => void;
  embedded?: boolean;
}) {
  const canAssign = canUserAssignClaim(userRoleCode, isFieldStaff);
  const { confirm, dialog } = usePanelConfirm();

  const [officeSuggestions, setOfficeSuggestions] = useState<any[]>([]);
  const [fieldSuggestions, setFieldSuggestions] = useState<any[]>([]);
  const [officeSuggLoading, setOfficeSuggLoading] = useState(false);
  const [fieldSuggLoading, setFieldSuggLoading] = useState(false);
  const [assigningOffice, setAssigningOffice] = useState<string | null>(null);
  const [assigningField, setAssigningField] = useState<string | null>(null);
  const [currentOfficeUser, setCurrentOfficeUser] = useState(claim.assignedOfficeUser);
  const [currentFieldUser, setCurrentFieldUser] = useState(claim.assignedFieldUser);
  const [currentInspectorVendor, setCurrentInspectorVendor] = useState(claim.assignedInspectorVendor);
  const [currentSuppliers, setCurrentSuppliers] = useState<any[]>(() => {
    if (Array.isArray(claim.assignedSuppliers) && claim.assignedSuppliers.length > 0) {
      return claim.assignedSuppliers;
    }
    return claim.assignedSupplier ? [claim.assignedSupplier] : [];
  });

  const [vendors, setVendors] = useState<any[]>([]);
  const [vendorSuggestions, setVendorSuggestions] = useState<any[]>([]);
  const [vendorSuggLoading, setVendorSuggLoading] = useState(false);
  const [inspectorVendors, setInspectorVendors] = useState<any[]>([]);
  const [vendorsLoading, setVendorsLoading] = useState(false);
  const [inspectorVendorsLoading, setInspectorVendorsLoading] = useState(false);
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [vendorQuery, setVendorQuery] = useState('');
  const [vendorSearchHits, setVendorSearchHits] = useState<any[]>([]);
  const [selectedInspectorVendorId, setSelectedInspectorVendorId] = useState(claim.assignedInspectorVendorId ?? '');
  const [assigningSupplier, setAssigningSupplier] = useState(false);
  const [removingSupplierId, setRemovingSupplierId] = useState<string | null>(null);
  const [assigningInspectorVendor, setAssigningInspectorVendor] = useState(false);
  const [assignNote, setAssignNote] = useState('');
  const [assignError, setAssignError] = useState('');
  const [assignSuccess, setAssignSuccess] = useState('');
  const [staffPool, setStaffPool] = useState<{ office: any[]; field: any[] }>({ office: [], field: [] });
  const [manualOfficeId, setManualOfficeId] = useState('');
  const [manualFieldId, setManualFieldId] = useState('');
  const [activePanel, setActivePanel] = useState<'office' | 'field' | 'supplier' | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activePanel) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setActivePanel(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [activePanel]);

  useEffect(() => {
    setCurrentOfficeUser(claim.assignedOfficeUser);
    setCurrentFieldUser(claim.assignedFieldUser);
    setCurrentInspectorVendor(claim.assignedInspectorVendor);
    const nextSuppliers = Array.isArray(claim.assignedSuppliers) && claim.assignedSuppliers.length > 0
      ? claim.assignedSuppliers
      : (claim.assignedSupplier ? [claim.assignedSupplier] : []);
    setCurrentSuppliers(nextSuppliers);
    setSelectedInspectorVendorId(claim.assignedInspectorVendorId ?? '');
  }, [
    claim.id,
    claim.assignedOfficeUser,
    claim.assignedFieldUser,
    claim.assignedInspectorVendor,
    claim.assignedInspectorVendorId,
    claim.assignedSupplier,
    claim.assignedSupplierId,
    claim.assignedSuppliers,
  ]);

  const assignedSupplierIdSet = new Set(currentSuppliers.map((s) => s.id));
  const inspectorVendorId = currentInspectorVendor?.id ?? claim.assignedInspectorVendorId ?? null;

  const resolvedCity = claim?.propertyAddress?.city?.trim()
    && !['belirtilmemiş', 'belirtilmemis', 'belirtilmedi'].includes(
      claim.propertyAddress.city.trim().toLocaleLowerCase('tr-TR'),
    )
    ? claim.propertyAddress.city.trim()
    : null;
  const resolvedDistrict = claim?.propertyAddress?.district?.trim()
    && !['belirtilmemiş', 'belirtilmemis', 'belirtilmedi'].includes(
      claim.propertyAddress.district.trim().toLocaleLowerCase('tr-TR'),
    )
    ? claim.propertyAddress.district.trim()
    : null;
  const regionLabel = resolvedCity
    ? `${resolvedCity}${resolvedDistrict ? ` / ${resolvedDistrict}` : ''}`
    : null;

  const whatsappTespitçi = buildClaimAssignmentWhatsAppMessage(claim, 'Tespitçi');
  const whatsappTedarikçi = buildClaimAssignmentWhatsAppMessage(claim, 'Tedarikçi');

  const vendorPhone = (v: { phone?: string | null; authorizedPhone?: string | null } | null | undefined) =>
    v?.authorizedPhone?.trim() || v?.phone?.trim() || null;

  useEffect(() => {
    if (!claim?.id) return;
    setOfficeSuggLoading(true);
    axios.get(`${API}/claim-files/${claim.id}/suggest-responsible`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
      .then((r) => setOfficeSuggestions(r.data.data || []))
      .catch(() => setOfficeSuggestions([]))
      .finally(() => setOfficeSuggLoading(false));
  }, [claim?.id]);

  useEffect(() => {
    if (!claim?.id) return;
    setFieldSuggLoading(true);
    axios.get(`${API}/claim-files/${claim.id}/suggest-responsible?role=field_staff`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
      .then((r) => setFieldSuggestions(r.data.data || []))
      .catch(() => setFieldSuggestions([]))
      .finally(() => setFieldSuggLoading(false));
  }, [claim?.id]);

  useEffect(() => {
    if (!canAssign || !activePanel || activePanel === 'supplier') return;
    const role = activePanel === 'field' ? 'field_staff' : 'office_staff';
    axios
      .get(`${API}/claim-files/assignable-staff`, {
        headers: authHeader(),
        timeout: UI_ACTION_TIMEOUT_MS,
        params: {
          role,
          ...(role === 'field_staff'
            ? {
                city: claim?.propertyAddress?.city ?? '',
                district: claim?.propertyAddress?.district ?? '',
              }
            : {}),
        },
      })
      .then((r) => {
        const list = r.data?.data ?? [];
        const users = Array.isArray(list) ? list : [];
        setStaffPool((prev) => ({
          office: role === 'office_staff' ? users : prev.office,
          field: role === 'field_staff' ? users : prev.field,
        }));
      })
      .catch(() => {
        setStaffPool((prev) => ({
          office: role === 'office_staff' ? [] : prev.office,
          field: role === 'field_staff' ? [] : prev.field,
        }));
      });
  }, [canAssign, activePanel, claim?.id, claim?.propertyAddress?.city, claim?.propertyAddress?.district]);

  useEffect(() => {
    if (!canAssign || activePanel !== 'supplier' || !claim?.id) return;
    setVendorsLoading(true);
    setVendorSuggLoading(true);
    const loadAllActive = () =>
      axios.get(`${API}/vendors?status=active&limit=100`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
        .then((r2) => {
          const list = r2.data.data?.vendors ?? r2.data.data ?? [];
          setVendors(Array.isArray(list) ? list : []);
          setVendorSuggestions(Array.isArray(list) ? list : []);
        })
        .catch(() => {
          setVendors([]);
          setVendorSuggestions([]);
        });

    Promise.all([
      axios.get(`${API}/claim-files/${claim.id}/vendors/nearby?purpose=supplier`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS }),
      axios.get(`${API}/claim-files/${claim.id}/vendors/recommended?limit=3`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS }),
    ])
      .then(async ([nearbyRes, recommendRes]) => {
        const nearby = nearbyRes.data.data ?? [];
        const recommended = recommendRes.data.data ?? [];
        if (nearby.length > 0) {
          setVendors(nearby);
          setVendorSuggestions(recommended);
          return;
        }
        if (recommended.length > 0) {
          setVendors(recommended);
          setVendorSuggestions(recommended);
          return;
        }
        // Bölge yok / eşleşme yok: operasyon atayabilsin diye tüm aktifler
        await loadAllActive();
      })
      .catch(() => loadAllActive())
      .finally(() => {
        setVendorsLoading(false);
        setVendorSuggLoading(false);
      });
  }, [canAssign, activePanel, claim?.id, resolvedCity]);

  useEffect(() => {
    if (!canAssign || activePanel !== 'supplier') return;
    const q = vendorQuery.trim();
    if (q.length < 2) {
      setVendorSearchHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      axios
        .get(`${API}/vendors`, {
          headers: authHeader(),
          timeout: UI_ACTION_TIMEOUT_MS,
          params: { status: 'active', search: q, limit: 50 },
        })
        .then((r) => {
          const list = r.data?.data?.vendors ?? r.data?.data ?? [];
          setVendorSearchHits(Array.isArray(list) ? list : []);
        })
        .catch(() => setVendorSearchHits([]));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [canAssign, activePanel, vendorQuery]);

  useEffect(() => {
    if (!canAssign || activePanel !== 'field' || !claim?.id) return;
    setInspectorVendorsLoading(true);
    axios.get(`${API}/claim-files/${claim.id}/vendors/nearby?purpose=inspector`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
      .then((r) => setInspectorVendors(r.data.data ?? []))
      .catch(() => setInspectorVendors([]))
      .finally(() => setInspectorVendorsLoading(false));
  }, [canAssign, activePanel, claim?.id]);

  const formatUserName = (user: any) =>
    user ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || '—' : 'Atanmamış';

  const userInitial = (user: any, fallback = '?') => {
    const name = user?.firstName ?? user?.name ?? '';
    return (name.charAt(0) || fallback).toUpperCase();
  };

  const togglePanel = (panel: 'office' | 'field' | 'supplier') => {
    setActivePanel((prev) => (prev === panel ? null : panel));
    setAssignError('');
    setAssignSuccess('');
  };

  const handleAssignOffice = async (userId: string) => {
    setAssigningOffice(userId);
    setAssignError('');
    setAssignSuccess('');
    try {
      const r = await axios.post(`${API}/claim-files/${claim.id}/assign`, { assignedOfficeUserId: userId }, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS });
      const updated = r.data?.data ?? r.data;
      const assigned = updated?.assignedOfficeUser
        ?? officeSuggestions.find((s) => s.user.id === userId)?.user
        ?? staffPool.office.find((u) => u.id === userId);
      setCurrentOfficeUser(assigned ?? null);
      onClaimUpdated?.({ assignedOfficeUser: assigned, assignedOfficeUserId: userId });
      setActivePanel(null);
      setAssignSuccess('Dosya sorumlusu güncellendi.');
    } catch (e: any) {
      setAssignError(getApiErrorMessage(e, 'Atama başarısız.'));
    } finally {
      setAssigningOffice(null);
    }
  };

  const handleAssignField = async (userId: string) => {
    setAssigningField(userId);
    setAssignError('');
    setAssignSuccess('');
    try {
      const r = await axios.post(`${API}/claim-files/${claim.id}/assign`, { assignedFieldUserId: userId }, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS });
      const updated = r.data?.data ?? r.data;
      const assigned = updated?.assignedFieldUser
        ?? fieldSuggestions.find((s) => s.user.id === userId)?.user
        ?? staffPool.field.find((u) => u.id === userId);
      setCurrentFieldUser(assigned ?? null);
      onClaimUpdated?.({ assignedFieldUser: assigned, assignedFieldUserId: userId });
      setActivePanel(null);
      setAssignSuccess('Saha tespitçisi güncellendi.');
    } catch (e: any) {
      setAssignError(getApiErrorMessage(e, 'Atama başarısız.'));
    } finally {
      setAssigningField(null);
    }
  };

  const handleAssignInspectorVendor = async () => {
    if (!selectedInspectorVendorId) { setAssignError('Tespitçi tedarikçi seçiniz.'); return; }
    if (assignedSupplierIdSet.has(selectedInspectorVendorId)) {
      setAssignError(SUPPLIER_CANNOT_BE_INSPECTOR_MESSAGE);
      return;
    }
    setAssigningInspectorVendor(true);
    setAssignError('');
    setAssignSuccess('');
    try {
      const r = await axios.post(
        `${API}/claim-files/${claim.id}/assign-inspector-vendor`,
        { vendorId: selectedInspectorVendorId, note: assignNote },
        { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
      );
      const updated = r.data?.data ?? r.data;
      const vendor = updated?.assignedInspectorVendor ?? inspectorVendors.find((v) => v.id === selectedInspectorVendorId);
      if (vendor) {
        setCurrentInspectorVendor(vendor);
        setCurrentFieldUser(null);
        onClaimUpdated?.({
          assignedInspectorVendor: vendor,
          assignedInspectorVendorId: updated?.assignedInspectorVendorId ?? selectedInspectorVendorId,
          inspectorAssignedAt: updated?.inspectorAssignedAt,
          assignedFieldUser: null,
          assignedFieldUserId: null,
        });
      }
      setActivePanel(null);
      setAssignSuccess('Tespitçi (tedarikçi) güncellendi.');
    } catch (e: any) {
      setAssignError(getApiErrorMessage(e, 'Tespitçi atanamadı.'));
    } finally {
      setAssigningInspectorVendor(false);
    }
  };

  const handleAssignSupplier = async () => {
    const toAssign = selectedVendorIds.filter((id) => !assignedSupplierIdSet.has(id));
    if (toAssign.some((id) => id === inspectorVendorId)) {
      setAssignError(INSPECTOR_CANNOT_BE_SUPPLIER_MESSAGE);
      return;
    }
    if (toAssign.length === 0) {
      setAssignError(selectedVendorIds.length > 0
        ? SUPPLIER_ALREADY_ASSIGNED_MESSAGE
        : 'En az bir tedarikçi seçiniz.');
      return;
    }
    setAssigningSupplier(true);
    setAssignError('');
    setAssignSuccess('');
    try {
      const r = await axios.post(
        `${API}/claim-files/${claim.id}/assign-supplier`,
        { supplierIds: toAssign, note: assignNote },
        { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
      );
      const updated = r.data?.data ?? r.data;
      const suppliers: any[] = Array.isArray(updated?.assignedSuppliers) && updated.assignedSuppliers.length > 0
        ? updated.assignedSuppliers
        : (updated?.assignedSupplier ? [updated.assignedSupplier] : currentSuppliers);
      setCurrentSuppliers(suppliers);
      setSelectedVendorIds([]);
      onClaimUpdated?.({
        assignedSupplier: suppliers[0] ?? null,
        assignedSupplierId: updated?.assignedSupplierId ?? suppliers[0]?.id ?? null,
        assignedSuppliers: suppliers,
        supplierAssignments: updated?.supplierAssignments,
        supplierAssignedAt: updated?.supplierAssignedAt,
      });
      const waList = Array.isArray(updated?.assignmentWhatsApps) ? updated.assignmentWhatsApps : [];
      const wa = updated?.assignmentWhatsApp ?? waList[0];
      if (wa?.url) {
        window.open(wa.url, '_blank', 'noopener,noreferrer');
      }
      // Ek WhatsApp'ları kısa aralıkla aç (tarayıcı engeli riski — ilk yeterli)
      for (const extra of waList.slice(1, 3)) {
        if (extra?.url) window.open(extra.url, '_blank', 'noopener,noreferrer');
      }
      setAssignSuccess(
        toAssign.length === 1
          ? (wa?.url ? 'Tedarikçi atandı — WhatsApp şablonu açıldı.' : 'Tedarikçi atandı.')
          : `${toAssign.length} tedarikçi atandı.`,
      );
    } catch (e: any) {
      setAssignError(getApiErrorMessage(e, 'Tedarikçi atanamadı.'));
    } finally {
      setAssigningSupplier(false);
    }
  };

  const handleRemoveSupplier = async (vendorId: string, vendorName?: string) => {
    if (!(await confirm({
      title: 'Tedarikçiyi Kaldır',
      message: `${vendorName ? `"${vendorName}" tedarikçisini` : 'Bu tedarikçiyi'} dosyadan kaldırmak istediğinize emin misiniz?`,
      confirmLabel: 'Kaldır',
    }))) return;
    setRemovingSupplierId(vendorId);
    setAssignError('');
    setAssignSuccess('');
    try {
      const r = await axios.delete(
        `${API}/claim-files/${claim.id}/suppliers/${vendorId}`,
        { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS },
      );
      const updated = r.data?.data ?? r.data;
      const suppliers: any[] = Array.isArray(updated?.assignedSuppliers)
        ? updated.assignedSuppliers
        : (updated?.assignedSupplier ? [updated.assignedSupplier] : []);
      setCurrentSuppliers(suppliers);
      onClaimUpdated?.({
        assignedSupplier: suppliers[0] ?? null,
        assignedSupplierId: updated?.assignedSupplierId ?? suppliers[0]?.id ?? null,
        assignedSuppliers: suppliers,
        supplierAssignments: updated?.supplierAssignments,
        supplierAssignedAt: updated?.supplierAssignedAt ?? null,
      });
      setAssignSuccess('Tedarikçi kaldırıldı.');
    } catch (e: any) {
      setAssignError(getApiErrorMessage(e, 'Tedarikçi kaldırılamadı.'));
    } finally {
      setRemovingSupplierId(null);
    }
  };

  const toggleVendorSelect = (vendorId: string) => {
    if (assignedSupplierIdSet.has(vendorId)) return;
    if (inspectorVendorId && vendorId === inspectorVendorId) {
      setAssignError(INSPECTOR_CANNOT_BE_SUPPLIER_MESSAGE);
      return;
    }
    setAssignError('');
    setSelectedVendorIds((prev) =>
      prev.includes(vendorId) ? prev.filter((id) => id !== vendorId) : [...prev, vendorId],
    );
  };

  const renderStaffAssignBlock = (
    suggestions: any[],
    loading: boolean,
    currentUserId: string | undefined,
    assigningId: string | null,
    onAssign: (userId: string) => void,
    manualPool: any[],
    manualSelectedId: string,
    onManualSelectId: (id: string) => void,
    accentClass: string,
  ) => {
    if (!canAssign) return null;
    if (loading) return <p className="text-xs text-slate-400 mt-2">Öneriler yükleniyor...</p>;

    const hasRegional = suggestions.some((s) => s.province?.name);
    const suggestionLabel = hasRegional ? 'Bölgeye Göre Öneriler' : 'Önerilen Personel';

    return (
      <div className="mt-1 pt-1 flex flex-col gap-3">
        {suggestions.length > 0 ? (
          <>
            <p className="text-[11px] font-medium text-slate-500">{suggestionLabel}</p>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {suggestions.map((s) => {
                const isCurrent = currentUserId === s.user.id;
                const isAssigning = assigningId === s.user.id;
                return (
                  <button
                    key={s.user.id}
                    type="button"
                    onClick={() => onAssign(s.user.id)}
                    disabled={isAssigning || isCurrent}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs disabled:opacity-50 ${isCurrent ? 'border-slate-200 bg-slate-100 text-slate-500' : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'}`}
                    title={s.province?.name ? `${s.province.name}${s.district ? ` / ${s.district.name}` : ''} · ${s.activeFileCount} aktif dosya` : `${s.activeFileCount} aktif dosya`}
                  >
                    <span className="font-medium text-slate-800">{s.user.firstName} {s.user.lastName}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] text-white ${accentClass}`}>
                      {isAssigning ? '...' : isCurrent ? 'Atandı' : 'Ata'}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
        {manualPool.length > 0 ? (
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <select
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-400"
              value={manualSelectedId}
              onChange={(e) => onManualSelectId(e.target.value)}
            >
              <option value="">Listeden personel seç...</option>
              {manualPool.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.firstName} {u.lastName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => manualSelectedId && onAssign(manualSelectedId)}
              disabled={!manualSelectedId || assigningId === manualSelectedId || currentUserId === manualSelectedId}
              className={`px-4 py-2 text-sm text-white rounded-lg disabled:opacity-50 shrink-0 ${accentClass}`}
            >
              {assigningId === manualSelectedId ? 'Atanıyor...' : 'Ata'}
            </button>
          </div>
        ) : suggestions.length === 0 ? (
          <p className="text-sm text-slate-500">Atanabilir personel bulunamadı.</p>
        ) : null}
      </div>
    );
  };

  const assignmentCards = (
    <>
      {(assignError || assignSuccess) && (
        <div className="mb-3 space-y-2">
          {assignError && <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{assignError}</div>}
          {assignSuccess && <div className="px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-xs text-green-700">{assignSuccess}</div>}
        </div>
      )}

      <div ref={panelRef} className="relative grid grid-cols-1 gap-3 overflow-visible md:grid-cols-2 lg:grid-cols-3">
        {/* Dosya Sorumlusu */}
        <div className={`relative overflow-visible rounded-xl border p-3 flex flex-col min-h-[88px] ${activePanel === 'office' ? 'border-blue-400 ring-2 ring-blue-200 bg-blue-50/70' : 'border-slate-200 bg-slate-50/70'}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-500">Dosya Sorumlusu</p>
            {canAssign && (
              <button
                type="button"
                onClick={() => togglePanel('office')}
                className="text-[11px] font-medium text-brand-600 hover:text-blue-800 shrink-0"
              >
                {activePanel === 'office' ? 'Kapat' : 'Değiştir'}
              </button>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-brand-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
              {currentOfficeUser ? userInitial(currentOfficeUser) : '—'}
            </div>
            <p className={`text-base font-semibold truncate ${currentOfficeUser ? 'text-slate-900' : 'text-slate-400 italic'}`}>
              {formatUserName(currentOfficeUser)}
            </p>
          </div>
          {claim.activeDelegation && (
            <div className="mt-2.5">
              <DelegationBanner delegation={claim.activeDelegation} />
            </div>
          )}
          {canAssign && activePanel === 'office' && (
            <AssignPopover title="Dosya Sorumlusu Seç" accent="blue">
              {renderStaffAssignBlock(
                officeSuggestions,
                officeSuggLoading,
                currentOfficeUser?.id,
                assigningOffice,
                handleAssignOffice,
                staffPool.office,
                manualOfficeId,
                setManualOfficeId,
                'bg-brand-600',
              )}
            </AssignPopover>
          )}
        </div>

        {/* Saha Tespitçisi */}
        <div className={`relative overflow-visible rounded-xl border p-3 flex flex-col min-h-[88px] ${activePanel === 'field' ? 'border-emerald-400 ring-2 ring-emerald-200 bg-emerald-50/70' : 'border-emerald-200 bg-emerald-50/50'}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-500">Saha Tespitçisi</p>
            {canAssign && (
              <button
                type="button"
                onClick={() => togglePanel('field')}
                className="text-[11px] font-medium text-emerald-600 hover:text-emerald-800 shrink-0"
              >
                {activePanel === 'field' ? 'Kapat' : 'Değiştir'}
              </button>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 min-w-0">
            {currentInspectorVendor ? (
              <>
                <div className="w-9 h-9 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                  {currentInspectorVendor.name?.charAt(0) ?? 'T'}
                </div>
                <div className="min-w-0">
                  <p className="text-base font-semibold text-slate-900 truncate">{currentInspectorVendor.name}</p>
                  <p className="text-[10px] text-emerald-700">Tespitçi Tedarikçi</p>
                </div>
              </>
            ) : (
              <>
                <div className="w-9 h-9 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                  {currentFieldUser ? userInitial(currentFieldUser) : '—'}
                </div>
                <p className={`text-base font-semibold truncate ${currentFieldUser ? 'text-slate-900' : 'text-slate-400 italic'}`}>
                  {formatUserName(currentFieldUser)}
                </p>
              </>
            )}
          </div>
          {(currentFieldUser?.phone || vendorPhone(currentInspectorVendor)) && (
            <div className="mt-2">
              <PhoneContactActions
                phone={currentFieldUser?.phone ?? vendorPhone(currentInspectorVendor)}
                whatsappMessage={whatsappTespitçi}
                accent="emerald"
                size="sm"
              />
            </div>
          )}
          {canAssign && activePanel === 'field' && (
            <AssignPopover title="Saha Personeli Seç" accent="emerald" wide>
              {regionLabel ? (
                <p className="mb-2 text-[11px] text-slate-500">Bölge: {regionLabel}</p>
              ) : (
                <p className="mb-2 text-[11px] text-amber-700">
                  Bölge Belirtilmemiş — Bölge Filtresi Uygulanmıyor
                </p>
              )}
              {renderStaffAssignBlock(
                fieldSuggestions,
                fieldSuggLoading,
                currentFieldUser?.id,
                assigningField,
                handleAssignField,
                staffPool.field,
                manualFieldId,
                setManualFieldId,
                'bg-emerald-600',
              )}
              <div className="mt-3 border-t border-emerald-100 pt-3">
                <p className="mb-1 text-sm font-semibold text-slate-800">Tespitçi Tedarikçi Seç</p>
                <p className="mb-2 text-[11px] text-slate-500">
                  Tedarikçi kaydında &quot;Tespitçi Olarak Görevlendir&quot; işaretli firmalar listelenir.
                </p>
                {inspectorVendorsLoading ? (
                  <p className="text-xs text-slate-400">Tespitçi tedarikçiler yükleniyor...</p>
                ) : inspectorVendors.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {regionLabel
                      ? `${regionLabel} bölgesinde tespitçi tedarikçi bulunamadı.`
                      : 'Uygun Tespitçi Tedarikçi Bulunamadı.'}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                    <select
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      value={selectedInspectorVendorId}
                      onChange={(e) => setSelectedInspectorVendorId(e.target.value)}
                    >
                      <option value="">Tespitçi tedarikçi seç...</option>
                      {inspectorVendors.map((v) => (
                        <option key={v.id} value={v.id} disabled={assignedSupplierIdSet.has(v.id)}>
                          {v.name}{v.city ? ` · ${v.city}` : ''}{v.district ? ` / ${v.district}` : ''}{assignedSupplierIdSet.has(v.id) ? ' · Tedarikçi olarak atanmış' : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAssignInspectorVendor}
                      disabled={assigningInspectorVendor || !selectedInspectorVendorId}
                      className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 shrink-0"
                    >
                      {assigningInspectorVendor ? 'Atanıyor...' : 'Ata'}
                    </button>
                  </div>
                )}
              </div>
            </AssignPopover>
          )}
        </div>

        {/* Tedarikçi (çoklu — teklif toplama) */}
        <div className={`relative overflow-visible rounded-xl border p-3 flex flex-col min-h-[88px] md:col-span-2 lg:col-span-1 ${activePanel === 'supplier' ? 'border-brand-400 ring-2 ring-brand-200 bg-brand-50/70' : 'border-brand-200 bg-brand-50/50'}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-500">
              Tedarikçi{currentSuppliers.length > 1 ? `ler (${currentSuppliers.length})` : ''}
            </p>
            {canAssign && (
              <button
                type="button"
                onClick={() => togglePanel('supplier')}
                className="text-[11px] font-medium text-brand-600 hover:text-brand-800 shrink-0"
              >
                {activePanel === 'supplier' ? 'Kapat' : 'Değiştir'}
              </button>
            )}
          </div>
          <div className="mt-1.5 min-w-0 space-y-2">
            {currentSuppliers.length > 0 ? (
              currentSuppliers.map((s) => (
                <div key={s.id} className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-brand-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                    {s.name?.charAt(0) ?? '?'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-brand-900 truncate">{s.name}</p>
                    {vendorPhone(s) && (
                      <div className="mt-1">
                        <PhoneContactActions
                          phone={vendorPhone(s)}
                          whatsappMessage={whatsappTedarikçi}
                          accent="brand"
                          size="sm"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-400 text-sm font-bold flex items-center justify-center shrink-0">—</div>
                <p className="text-base font-semibold text-slate-400 italic">Atanmamış</p>
              </div>
            )}
          </div>
          {canAssign && activePanel === 'supplier' && (
            <AssignPopover title="Tedarikçi Seç" accent="brand" align="right">
              {regionLabel ? (
                <p className="mb-2 text-[11px] text-slate-500">Bölge: {regionLabel}</p>
              ) : (
                <p className="mb-2 text-[11px] text-amber-700">
                  Bölge Belirtilmemiş — Tüm Aktif Tedarikçiler Listeleniyor
                </p>
              )}
              {currentSuppliers.length > 0 && (
                <div className="mb-3 rounded-lg border border-brand-100 bg-brand-50/80 p-2">
                  <p className="mb-1.5 text-[11px] font-medium text-slate-600">Atanmış Tedarikçiler</p>
                  <ul className="space-y-1 max-h-28 overflow-y-auto">
                    {currentSuppliers.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-brand-900 truncate">{s.name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSupplier(s.id, s.name)}
                          disabled={removingSupplierId === s.id}
                          className="shrink-0 text-[11px] font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                        >
                          {removingSupplierId === s.id ? 'Kaldırılıyor...' : 'Kaldır'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {vendorsLoading || vendorSuggLoading ? (
                <p className="text-xs text-slate-400">Tedarikçiler yükleniyor...</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {vendorSuggestions.length > 0 && (
                    <div>
                      <p className="text-[11px] font-medium text-slate-500 mb-1.5">Önerilen İlk 3 Tedarikçi</p>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {vendorSuggestions.slice(0, 3).map((v) => {
                          const already = assignedSupplierIdSet.has(v.id);
                          const isInspector = Boolean(inspectorVendorId && v.id === inspectorVendorId);
                          const blocked = already || isInspector;
                          const selected = selectedVendorIds.includes(v.id);
                          return (
                            <button
                              key={v.id}
                              type="button"
                              disabled={blocked}
                              onClick={() => toggleVendorSelect(v.id)}
                              className={`w-full text-left rounded-lg border px-2.5 py-2 text-xs disabled:opacity-60 ${
                                blocked
                                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                                  : selected
                                    ? 'border-brand-400 bg-brand-100 text-brand-900'
                                    : 'border-slate-200 bg-white hover:border-brand-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold truncate">{v.name}</span>
                                {v.rank != null && (
                                  <span className="text-[10px] text-slate-400 shrink-0">#{v.rank}</span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                                {isInspector
                                  ? 'Tespitçi olan tedarikçi olamaz'
                                  : already
                                    ? 'Bu dosyaya zaten atanmış'
                                    : ([
                                  v.avgServiceScore != null ? `Kalite ${v.avgServiceScore}` : null,
                                  v.avgCost != null ? `Ort. ${Number(v.avgCost).toLocaleString('tr-TR')} ₺` : null,
                                  v.avgResponseTime != null ? `Müdahale ${v.avgResponseTime} sa` : null,
                                  v.completedFileCount != null ? `${v.completedFileCount} dosya` : null,
                                ].filter(Boolean).join(' · ') || 'Operasyon verisi birikiyor')}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 mb-1.5">Listeden Seç (Çoklu)</p>
                    <input
                      type="search"
                      value={vendorQuery}
                      onChange={(e) => setVendorQuery(e.target.value)}
                      placeholder="Örn. tedarikçi adı"
                      aria-label="Tedarikçi Ara"
                      data-testid="hasar-dosya-tedarikci-ara"
                      className="mb-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 placeholder:text-slate-400"
                    />
                    {vendorQuery.trim().length >= 2 && vendorSearchHits.length === 0 ? (
                      <p className="mb-2 text-[11px] text-slate-500">Bu isimde tedarikçi yok.</p>
                    ) : null}
                    {vendors.length === 0 && vendorQuery.trim().length < 2 ? (
                      <p className="mb-2 text-xs text-slate-500">
                        {regionLabel
                          ? `${regionLabel} bölgesinde uygun tedarikçi yok. Ad yazınca tüm kayıtlar aranır.`
                          : 'Uygun tedarikçi bulunamadı. Ad yazınca tüm kayıtlar aranır.'}
                      </p>
                    ) : null}
                    <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 bg-white">
                      {(vendorQuery.trim().length >= 2 ? vendorSearchHits : vendors).map((v) => {
                        const already = assignedSupplierIdSet.has(v.id);
                        const isInspector = Boolean(inspectorVendorId && v.id === inspectorVendorId);
                        const blocked = already || isInspector;
                        const selected = selectedVendorIds.includes(v.id);
                        return (
                          <label
                            key={v.id}
                            className={`flex items-start gap-2.5 px-3 py-2 text-sm ${
                              blocked ? 'bg-amber-50/60 cursor-default' : 'cursor-pointer hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-400"
                              checked={already || selected}
                              disabled={blocked}
                              onChange={() => toggleVendorSelect(v.id)}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium text-slate-800 truncate">{v.name}</span>
                              <span className="block text-[11px] text-slate-400 truncate">
                                {[v.city, v.district].filter(Boolean).join(' / ') || '—'}
                                {isInspector ? ' · Tespitçi olan tedarikçi olamaz' : already ? ' · Atandı' : ''}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAssignSupplier}
                    disabled={assigningSupplier || selectedVendorIds.filter((id) => !assignedSupplierIdSet.has(id)).length === 0}
                    className="w-full px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-60"
                  >
                    {assigningSupplier
                      ? 'Atanıyor...'
                      : selectedVendorIds.filter((id) => !assignedSupplierIdSet.has(id)).length > 1
                        ? `Seçilenleri Ata (${selectedVendorIds.filter((id) => !assignedSupplierIdSet.has(id)).length})`
                        : 'Seçileni Ata'}
                  </button>
                  <p className="text-[10px] text-slate-400">
                    {(vendorQuery.trim().length >= 2 ? vendorSearchHits : vendors).length} tedarikçi listeleniyor. Dosyaya birden fazla tedarikçi atanabilir (mobilyacı, boyacı, sıvacı…).
                  </p>
                  <input
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                    value={assignNote}
                    onChange={(e) => setAssignNote(e.target.value)}
                    placeholder="Not (Opsiyonel)..."
                  />
                </div>
              )}
            </AssignPopover>
          )}
        </div>
      </div>
    </>
  );

  if (embedded) {
    return (
      <>
        {assignmentCards}
        {dialog}
      </>
    );
  }

  return (
    <SectionCard title="Bu Dosyada Kimler Var?">
      {assignmentCards}
      {dialog}
    </SectionCard>
  );
}

function DosyaKomutaPaneli({
  claim,
  userRoleCode,
  isFieldStaff,
  onClaimUpdated,
  finansErisimSlot,
}: {
  claim: any;
  userRoleCode: string | null;
  isFieldStaff: boolean;
  onClaimUpdated?: (patch: Partial<any>) => void;
  finansErisimSlot?: ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="px-4 py-3 border-b border-slate-100">
        <h4 className="text-sm font-semibold text-slate-800">Bu Dosyada Kimler Var?</h4>
        <div className="mt-2">
          <DosyaOzetiChipleri claim={claim} />
        </div>
      </div>
      <div className="overflow-visible p-4">
        <DosyadaKimlerVarCard
          claim={claim}
          userRoleCode={userRoleCode}
          isFieldStaff={isFieldStaff}
          onClaimUpdated={onClaimUpdated}
          embedded
        />
      </div>
      {finansErisimSlot && (
        <div className="px-4 pb-4 pt-0 border-t border-slate-100">
          {finansErisimSlot}
        </div>
      )}
    </div>
  );
}

// ─── Tab: Genel ────────────────────────────────────────────────────────────────
function GenelTab({
  claim,
  isFieldStaff,
  userRoleCode,
  onClaimUpdated,
}: {
  claim: any;
  isFieldStaff: boolean;
  userRoleCode: string | null;
  onClaimUpdated?: (patch: Partial<any>) => void;
}) {
  const { showToast } = useToast();
  const [finVisConfig, setFinVisConfig] = useState<FinVisConfig>(() => resolveFinVisConfig(claim));
  const [savingFinVis, setSavingFinVis] = useState(false);
  const canViewFinancials = claim.canViewFinancials !== false;
  const canManageFinVisibility = claim.canManageFinancialVisibility === true
    || userRoleCode === 'admin'
    || userRoleCode === 'manager'
    || userRoleCode === 'ops_manager';
  const officeAssignees = collectOfficeAssignees(claim);

  useEffect(() => {
    setFinVisConfig(resolveFinVisConfig(claim));
  }, [claim.id, claim.financialVisibilityConfig, claim.hideFinancialFromAssignees]);

  const saveFinVisConfig = async (next: FinVisConfig) => {
    setSavingFinVis(true);
    setFinVisConfig(next);
    try {
      const payload = {
        financialVisibilityConfig: {
          roles: next.roles,
          roleModes: next.roleModes,
          userOverrides: Object.fromEntries(
            Object.entries(next.userOverrides).filter(([, v]) => v === 'allow' || v === 'deny'),
          ),
        },
      };
      await axios.patch(`${API}/claim-files/${claim.id}`, payload, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS });
      onClaimUpdated?.({
        financialVisibilityConfig: payload.financialVisibilityConfig,
        hideFinancialFromAssignees: false,
      });
    } catch (e: unknown) {
      setFinVisConfig(resolveFinVisConfig(claim));
      showToast('error', getApiErrorMessage(e, 'Ayar kaydedilemedi'));
    } finally {
      setSavingFinVis(false);
    }
  };

  if (isFieldStaff) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-sm text-slate-600">
          Saha ekranında yalnızca sigortalı, iletişim ve adres bilgileri gösterilir.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!canViewFinancials && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm text-slate-500">
            Finans rapor özeti, erişim kısıtı nedeniyle görüntülenemiyor.
          </p>
        </div>
      )}

      <DosyaKomutaPaneli
        claim={claim}
        userRoleCode={userRoleCode}
        isFieldStaff={isFieldStaff}
        onClaimUpdated={onClaimUpdated}
        finansErisimSlot={
          canManageFinVisibility ? (
            <FinansOzetErisimPanel
              config={finVisConfig}
              saving={savingFinVis}
              officeAssignees={officeAssignees}
              onChange={(next) => void saveFinVisConfig(next)}
            />
          ) : undefined
        }
      />

      {claim.statusHistory?.length > 0 && (
        <CollapsibleSectionCard
          title="Durum Geçmişi"
          subtitle={`${claim.statusHistory.length} kayıt`}
          defaultOpen={false}
        >
          <div className="space-y-3 pt-3">
            {claim.statusHistory.map((h: any) => (
              <div key={h.id} className="flex items-start gap-3 text-sm">
                <div className="mt-1 w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />
                <div>
                  <span className="text-slate-500">{new Date(h.changedAt).toLocaleString('tr-TR')}</span>
                  {' · '}
                  <span className="font-medium">{staffVisibleClaimStatusName(h.fromStatus?.code, h.fromStatus?.name)} → {staffVisibleClaimStatusName(h.toStatus?.code, h.toStatus?.name)}</span>
                  {' · '}
                  <span className="text-slate-500">{h.changedByUser?.firstName} {h.changedByUser?.lastName}</span>
                  {h.note && <p className="text-slate-400 text-xs mt-0.5">{h.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </CollapsibleSectionCard>
      )}
    </div>
  );
}


// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function ClaimFileDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusSigortali = searchParams.get('sigortali') === '1';
  const openEdit = searchParams.get('edit') === '1';
  const aksiyonParam = searchParams.get('aksiyon');
  const grupParam = searchParams.get('grup');
  const altParam = searchParams.get('alt');
  const modeParam = searchParams.get('mode');
  /** Operasyon → Onay Talep Et (72s): doğrudan raporlar grubuna */
  const initialGroup: GroupTab =
    aksiyonParam === 'onay-talep' || modeParam === 'edit'
      ? 'raporlar'
      : openEdit || focusSigortali
        ? 'genel-bilgiler'
        : grupParam === 'operasyon' ||
            grupParam === 'raporlar' ||
            grupParam === 'evraklar' ||
            grupParam === 'finans' ||
            grupParam === 'genel-bilgiler'
          ? (grupParam as GroupTab)
          : 'operasyon';
  const initialOpsSub =
    altParam === 'gecmis' || altParam === 'iletisim' || altParam === 'gorevler' || altParam === 'randevular'
      ? altParam
      : undefined;
  const gorunumParam = searchParams.get('gorunum');
  const sahaSection = searchParams.get('saha');
  const [opsView, setOpsView] = useState<'planlayici' | 'eski'>(
    gorunumParam === 'eski' || Boolean(initialOpsSub) ? 'eski' : 'planlayici',
  );
  const [claim, setClaim] = useState<any>(null);
  const [sahaPhotoCount, setSahaPhotoCount] = useState(0);
  const [sahaNoteCount, setSahaNoteCount] = useState(0);
  const onSahaPhotoCount = useCallback((count: number) => setSahaPhotoCount(count), []);
  const onSahaNoteCount = useCallback((count: number) => setSahaNoteCount(count), []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<GroupTab>(initialGroup);
  const [userRoleCode, setUserRoleCode] = useState<string | null>(null);
  const [approval72hPromptOpen, setApproval72hPromptOpen] = useState(false);

  useEffect(() => {
    setUserRoleCode(getCurrentUserRole());
  }, []);

  const isFieldStaff = userRoleCode === 'field_staff';
  const canViewFinancials = claim?.canViewFinancials !== false;
  const reportEditHref = claim?.latestRepairReport?.id
    ? `/panel/hasar-dosyalari/${id}/onarim-raporu/${claim.latestRepairReport.id}`
    : null;

  useEffect(() => {
    if (!isFieldStaff) return;
    if ((FIELD_STAFF_HIDDEN_CLAIM_TABS as readonly string[]).includes(activeGroup)) {
      setActiveGroup('genel-bilgiler');
    }
  }, [isFieldStaff, activeGroup]);

  useEffect(() => {
    if (loading || !claim) return;
    if (sahaSection !== 'foto' && sahaSection !== 'not') return;
    const targetId = sahaSection === 'not' ? 'saha-not' : 'saha-foto';
    const t = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(t);
  }, [loading, claim, sahaSection]);

  useEffect(() => {
    if (!id) return;
    setLoadError(null);
    axios.get(`${API}/claim-files/${id}`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
      .then((r) => setClaim(r.data.data))
      .catch((err) => {
        if (isUiActionTimeout(err)) {
          setLoadError(UI_ACTION_TIMEOUT_MESSAGE);
          setClaim(null);
          return;
        }
        const status = err?.response?.status;
        const msg = err?.response?.data?.message;
        setLoadError(status === 403
          ? 'Bu dosyaya erişim izniniz yok.'
          : status === 404
            ? 'Dosya bulunamadı.'
            : Array.isArray(msg) ? msg.join(', ') : (msg ?? 'Dosya yüklenirken hata oluştu.'));
        setClaim(null);
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (loading || !claim || !id || isFieldStaff) return;

    const userId = getCurrentUserId();
    const role = userRoleCode ?? '';
    const isOwner =
      Boolean(userId)
      && (
        userId === claim.assignedOfficeUserId
        || userId === claim.assignedOfficeUser?.id
        || userId === claim.currentResponsibleUserId
        || userId === claim.currentResponsibleUser?.id
      );
    const isAdmin = role === 'admin' || role === 'manager' || role === 'ops_manager';
    const canAct = isOwner || isAdmin;

    const forced = aksiyonParam === 'onay-hatirlat';
    const exceeded = Boolean(claim.approval72hExceeded);
    if (!forced && !exceeded) return;
    if (!canAct) {
      if (forced) router.replace(`/panel/hasar-dosyalari/${id}`, { scroll: false });
      return;
    }

    const storageKey = `approval-72h-prompt:${id}`;
    if (!forced) {
      try {
        const last = Number(sessionStorage.getItem(storageKey) || '0');
        if (Number.isFinite(last) && Date.now() - last < 72 * 60 * 60 * 1000) return;
      } catch {
        /* ignore */
      }
    }

    setApproval72hPromptOpen(true);
    try {
      sessionStorage.setItem(storageKey, String(Date.now()));
    } catch {
      /* ignore */
    }
    if (forced) router.replace(`/panel/hasar-dosyalari/${id}`, { scroll: false });
  }, [loading, claim, id, isFieldStaff, userRoleCode, aksiyonParam, router]);

  if (loading) {
    return <HasarDosyaKabukSkeleton />;
  }
  if (!claim) {
    const isNotFoundOrForbidden = loadError === 'Bu dosyaya erişim izniniz yok.' || loadError === 'Dosya bulunamadı.';
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-slate-500">
          {isNotFoundOrForbidden
            ? (loadError ?? 'Dosya Bulunamadı.')
            : (loadError === UI_ACTION_TIMEOUT_MESSAGE
              ? loadError
              : 'Bağlantı hatası oluştu, lütfen tekrar deneyin')}
        </p>
        {isNotFoundOrForbidden ? (
          <button type="button" onClick={() => router.push('/panel/operasyon')} className="text-sm text-brand-600 hover:underline">
            Operasyon sayfasına dön
          </button>
        ) : (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Tekrar Dene
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <Approval72hReminderDialog
        claimId={String(id)}
        fileNo={claim.fileNo}
        insuredName={claim.insuredName}
        open={approval72hPromptOpen}
        onClose={() => setApproval72hPromptOpen(false)}
      />
      <DosyaSayfaUstu
        claim={claim}
        onBack={() => {
          if (isFieldStaff) {
            router.push(FIELD_STAFF_ASSIGNMENTS_HREF);
            return;
          }
          if (typeof window !== 'undefined' && window.history.length > 1) {
            router.back();
          } else {
            router.push('/panel/hasar-dosyalari');
          }
        }}
        reportEditHref={reportEditHref}
        onClaimUpdated={(patch) => setClaim((c: any) => ({ ...c, ...patch }))}
        focusSigortali={focusSigortali}
        openEdit={openEdit}
        isFieldStaff={isFieldStaff}
      />

      {!isFieldStaff && (
        <HasarEkOnarimPanel
          claim={claim}
          onUpdated={() => {
            axios.get(`${API}/claim-files/${id}`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
              .then((r) => setClaim(r.data.data))
              .catch(() => undefined);
          }}
          onWriteReport={() => setActiveGroup('raporlar')}
        />
      )}

      {!isFieldStaff && (
        <div className="mb-4">
          <OpsFirstRunNotice
            noticeId={OPS_NOTICE.hasarDosyaSonDegisiklik.id}
            title={OPS_NOTICE.hasarDosyaSonDegisiklik.title}
            body={OPS_NOTICE.hasarDosyaSonDegisiklik.body}
            testId="hasar-dosya-ilk-kullanim-seridi"
          />
        </div>
      )}

      {!isFieldStaff && (
        <ClaimSurveyUnsentBanner
          claimFileId={claim.id}
          assignedOfficeUserId={claim.assignedOfficeUserId ?? claim.assignedOfficeUser?.id}
          fileClosed={Boolean(claim.currentStatus?.code === 'closed')}
        />
      )}

      {/* Saha: ziyaret + foto + not — ofis evrak yaşam döngüsü yok */}
      {isFieldStaff && (
        <>
        <div className="grid gap-4 lg:grid-cols-2">
          <section
            id="saha-foto"
            className="scroll-mt-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm ring-1 ring-slate-900/[0.03] sm:p-5"
          >
            <div className="mb-3 flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-950">Tespit Fotoğrafları</h3>
                <p className="mt-0.5 text-xs text-slate-500">Zorunlu. Ofis ile ortak; dosya sorumlusu da görür</p>
              </div>
            </div>
            <FieldInspectionPhotosPanel claimId={id!} onCountChange={onSahaPhotoCount} />
          </section>
          <section
            id="saha-not"
            className="scroll-mt-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm ring-1 ring-slate-900/[0.03] sm:p-5"
          >
            <div className="mb-3 flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <ClipboardList className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-950">Tespit Notları</h3>
                <p className="mt-0.5 text-xs text-slate-500">Zorunlu. Saha ve ofis ortak not alanı</p>
              </div>
            </div>
            <IletisimGunluguPanel claimId={id!} variant="field" onFieldNoteCount={onSahaNoteCount} />
          </section>
        </div>
        <FieldStaffEndInspection
          claim={claim}
          photoCount={sahaPhotoCount}
          noteCount={sahaNoteCount}
          onClaimUpdated={(patch) => setClaim((c: any) => ({ ...c, ...patch }))}
        />
        </>
      )}

      {!isFieldStaff && (
        <>
          {(() => {
            const inspection = fieldStaffInspectionStatus(claim);
            return (
              <section
                className="mb-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm ring-1 ring-slate-900/[0.03] sm:px-5"
                data-testid="ofis-saha-tespit"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-950">Saha Tespit</h3>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${fieldStaffInspectionBadgeClass(inspection.done)}`}
                    >
                      {inspection.label}
                    </span>
                    {inspection.done ? (
                      <p className="text-[11px] text-slate-500">Tespit: {inspection.doneAtLabel}</p>
                    ) : (
                      <p className="text-[11px] text-slate-500">Saha tespiti bekleniyor</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveGroup('raporlar')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Raporlar’da tespit resmi ve not
                  </button>
                </div>
              </section>
            );
          })()}

          {canViewFinancials && (
            <div className="mb-4">
              <FinansRaporOzeti
                claim={claim}
                compact
                onOpenFinansTab={activeGroup === 'finans' ? undefined : () => setActiveGroup('finans')}
                reportEditHref={reportEditHref}
              />
            </div>
          )}

          <div className="sticky top-0 z-20 -mx-1 mb-4 bg-[#f8fafc]/95 px-1 backdrop-blur-sm">
            <PanelPillTabs
              tabs={GROUP_TABS.filter((tab) => {
                if (tab.id === 'finans' && !canViewFinancials) return false;
                return true;
              }).map((tab) => ({ id: tab.id, label: tab.label, icon: tab.Icon }))}
              activeId={activeGroup}
              onSelect={(tabId) => setActiveGroup(tabId as typeof activeGroup)}
              testId="hasar-grup-sekmeler"
              tabTestId={(tabId) => `hasar-grup-${tabId}`}
            />
          </div>

          {activeGroup === 'genel-bilgiler' && (
            <GenelTab
              claim={claim}
              isFieldStaff={false}
              userRoleCode={userRoleCode}
              onClaimUpdated={(patch) => setClaim((c: any) => ({ ...c, ...patch }))}
            />
          )}
          {activeGroup === 'raporlar' && (
            <div className="space-y-3">
              <RaporlarTespitBlok
                claimId={id!}
                serviceKind={claim.serviceKind}
                consultancyServiceType={claim.consultancyServiceType}
              />
              <OnarimRaporuTab
                claimId={id!}
                extraRepairOpen={Boolean(claim.extraRepairOpen)}
                serviceKind={claim.serviceKind}
                consultancyServiceType={claim.consultancyServiceType}
              />
            </div>
          )}
          {activeGroup === 'evraklar' && <EvraklarTab claimId={id!} claim={claim} />}
          {activeGroup === 'finans' && canViewFinancials && (
            <FinansTab
              claim={claim}
              claimId={id!}
              onClaimUpdated={(patch) => setClaim((c: any) => ({ ...c, ...patch }))}
            />
          )}
          {activeGroup === 'operasyon' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
                <p className="text-xs text-slate-500">
                  Operasyon görünümü · Eski ekran geri dönüş için korunur
                </p>
                <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOpsView('planlayici');
                      router.replace(`/panel/hasar-dosyalari/${id}?grup=operasyon&gorunum=planlayici`, {
                        scroll: false,
                      });
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                      opsView === 'planlayici' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    Operasyon Planlayıcısı
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpsView('eski');
                      router.replace(`/panel/hasar-dosyalari/${id}?grup=operasyon&gorunum=eski`, {
                        scroll: false,
                      });
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                      opsView === 'eski' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    Eski Operasyon Görünümü
                  </button>
                </div>
              </div>
              {opsView === 'planlayici' ? (
                  <OperasyonPlanlayiciPanel
                    claimId={id!}
                    claimFile={claim}
                    canEdit={canUserAssignClaim(userRoleCode, isFieldStaff) || userHasPermission('claim_file.update')}
                    onGoToReports={() => {
                      setActiveGroup('raporlar');
                      router.replace(`/panel/hasar-dosyalari/${id}?grup=raporlar`, { scroll: false });
                    }}
                    onClaimUpdated={() => {
                      axios
                        .get(`${API}/claim-files/${id}`, { headers: authHeader(), timeout: UI_ACTION_TIMEOUT_MS })
                        .then((r) => setClaim(r.data.data))
                        .catch(() => undefined);
                    }}
                  />
              ) : (
                <TakipTab claimId={id!} claim={claim} initialSubTab={initialOpsSub} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
