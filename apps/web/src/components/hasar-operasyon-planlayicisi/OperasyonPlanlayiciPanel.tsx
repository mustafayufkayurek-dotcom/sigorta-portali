'use client';

/**
 * Hasar Operasyon Planlayıcısı — production mount (hasar dosyası Operasyon sekmesi)
 * /dev önizleme ayrı kalır. Rapor yazım sayfasına dokunulmaz.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Check, CheckCircle2, Circle, Clock3, X } from 'lucide-react';
import { API, authHeader } from '@/utils/api';
import { PLANNER_GROUPS, PLANNER_STEPS, type StepId, type StepStatus } from './types';
import { renderStepContent } from './steps';
import { PlannerProvider, usePlanner } from './planner-context';
import { OpsFirstRunNotice } from '@/components/operasyon/OpsFirstRunNotice';
import { OPS_NOTICE } from '@/utils/ops-first-run-notice';
import { getInvoiceRequestsByClaimFile } from '@/utils/invoiceRequestApi';
import { RightPanelDockTab, rightPanelDockClass, useRightPanelDock } from '@/components/ui/right-panel-dock';
import { useRightPanelUnsavedGuard } from '@/components/ui/right-panel-unsaved';
import {
  mapLiveSnapshot,
  type PlannerClaimSnapshot,
  type PlannerInspector,
  type PlannerSupplier,
} from './claim-snapshot';
import { resolvePlannerEntry } from './planner-live-rules';
import {
  isHasarTespitClaim,
  plannerStepHiddenForServiceKind,
} from '@sigorta/shared';

/** FINAL referans — sol kenar akış renkleri */
const C = {
  active: '#F59E0B',
  activeSoft: '#FFFBEB',
  activeRing: '#FDBA74',
  done: '#16A34A',
  doneSoft: '#ECFDF5',
  pending: '#CBD5E1',
  text: '#0F172A',
  muted: '#64748B',
  border: '#E5E7EB',
  pageBg: '#FFFFFF',
} as const;

function StatusIcon({ status }: { status: StepStatus }) {
  if (status === 'done') return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />;
  if (status === 'waiting') return <Clock3 className="h-3.5 w-3.5 text-amber-600" />;
  return <Circle className="h-3.5 w-3.5 text-slate-300" />;
}

function statusTone(status: StepStatus, active: boolean) {
  if (active) return 'ring-2 ring-orange-400 border-orange-300 bg-orange-50';
  if (status === 'done') return 'border-emerald-100 bg-emerald-50/30 opacity-60';
  return 'border-2 border-orange-400 bg-orange-50 shadow-sm';
}

function stepStatusLabel(status: StepStatus, active: boolean) {
  if (status === 'done') return 'Tamamlandı';
  if (active || status === 'waiting') return 'İşlem Bekliyor';
  return 'Bekliyor';
}

function FlowStepDot({
  status,
  active,
  n,
}: {
  status: StepStatus;
  active: boolean;
  n: number;
}) {
  if (status === 'done' && !active) {
    return (
      <span
        className="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
        style={{ backgroundColor: C.done }}
      >
        {n}
      </span>
    );
  }
  if (active || status === 'waiting') {
    return (
      <span
        className="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white ring-2 ring-orange-200"
        style={{ backgroundColor: C.active }}
      >
        {n}
      </span>
    );
  }
  return (
    <span
      className="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
      style={{ backgroundColor: '#94A3B8' }}
    >
      {n}
    </span>
  );
}

type Props = {
  claimId: string;
  claimFile: any;
  canEdit: boolean;
  onGoToReports: () => void;
  onClaimUpdated?: (patch: Record<string, unknown>) => void;
};

function PlanlayiciInner({
  drawerOpen,
  setDrawerOpen,
  activeStep,
  setActiveStep,
}: {
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
  activeStep: StepId;
  setActiveStep: (v: StepId) => void;
}) {
  const { claim, saveStep, saving, canEdit, convertInspectionToRepair, saveKapanisButce } = usePlanner();
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const { docked, dock, expand } = useRightPanelDock(drawerOpen, { title: 'Operasyon' });
  const onSave = async () => {
    const result = await saveStep(activeStep);
    setSaveNotice(result.message);
  };
  const { requestClose } = useRightPanelUnsavedGuard({
    open: drawerOpen,
    expand,
    close: () => setDrawerOpen(false),
    onSave,
    panelRef,
  });

  const steps = useMemo(
    () =>
      PLANNER_STEPS.map((s) => ({
        ...s,
        status: claim.stepStatuses[s.id] ?? s.status,
        hidden: s.hidden || plannerStepHiddenForServiceKind(s.id, claim.serviceKind),
      })),
    [claim.stepStatuses, claim.serviceKind],
  );

  useEffect(() => {
    const current = steps.find((s) => s.id === activeStep);
    if (current && !current.hidden) return;
    const first = steps.find((s) => !s.hidden);
    if (first) setActiveStep(first.id);
  }, [steps, activeStep, setActiveStep]);

  const activeMeta = steps.find((s) => s.id === activeStep) ?? steps[0];

  return (
    <div className="relative">
      <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Operasyon Planlama Özeti
            <span className="ml-2 text-xs font-normal text-slate-500">
              {claim.completedCount}/{claim.totalCount} tamam
            </span>
          </h2>
          {isHasarTespitClaim({
            serviceKind: claim.serviceKind,
            consultancyServiceType: claim.consultancyServiceType,
          }) && canEdit ? (
            <button
              type="button"
              data-testid="onarima-cevir"
              onClick={() => {
                void convertInspectionToRepair().then((r) => setSaveNotice(r.message));
              }}
              className="rounded-lg border border-brand-300 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-800"
            >
              Onarıma Çevir
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              if (claim.fileClosed) setActiveStep('file_close');
              setDrawerOpen(true);
            }}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            Operasyon Planlayıcısı
          </button>
        </div>
        {claim.kapanisButce.remainingRepairDropped && !claim.fileClosed && !claim.fileCancelled ? (
          <p
            className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            data-testid="hasar-kapanis-butce-ozet"
          >
            <span className="font-semibold">Kalan onarım yok — kapanış bütçesi. </span>
            Onarım adımları beklenmez. Bütçe ve fatura talebi Finans’tedir. Dosyayı Kapat en sonda.
            {canEdit ? (
              <button
                type="button"
                data-testid="hasar-onarima-don-ozet"
                className="ml-2 font-semibold underline"
                onClick={() => {
                  void saveKapanisButce({ remainingRepairDropped: false }).then((r) => setSaveNotice(r.message));
                }}
              >
                Onarıma dön
              </button>
            ) : null}
          </p>
        ) : null}

        <div className="space-y-2" data-testid="hasar-planner-groups">
          {PLANNER_GROUPS.map((g) => {
            const gSteps = steps.filter((s) => s.group === g.id && !s.hidden);
            if (gSteps.length === 0) return null;
            return (
              <div key={g.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                <p className="w-[9.5rem] shrink-0 text-[10px] font-semibold text-slate-500">
                  {g.label}
                </p>
                <div className="flex min-w-0 flex-wrap gap-1">
                  {gSteps.map((s) => {
                    const active = activeStep === s.id && drawerOpen;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setActiveStep(s.id);
                          setDrawerOpen(true);
                        }}
                        className={`inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-left transition ${statusTone(s.status, active)}`}
                      >
                        <StatusIcon status={s.status} />
                        <span className="whitespace-nowrap text-[11px] font-semibold text-slate-800">
                          {s.n}. {s.label}
                        </span>
                        <span className="hidden whitespace-nowrap text-[10px] text-slate-500 sm:inline">
                          {stepStatusLabel(s.status, active)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {claim.people.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
            <span className="text-[10px] font-semibold text-slate-500">Dosyada</span>
            {claim.people.map((p) => (
              <span
                key={`${p.role}-${p.name}`}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[9px] font-bold text-slate-600">
                  {p.initials}
                </span>
                {p.name}
                <span className="text-slate-400">· {p.role}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {drawerOpen ? (
        <>
          <button
            type="button"
            aria-label="Kapat"
            className={`fixed inset-0 z-40 bg-slate-900/30 ${docked ? 'pointer-events-none opacity-0' : ''}`}
            onClick={dock}
          />
          {/*
            FINAL referans: sol kenar dikey akış (turuncu aktif / yeşil tamam / gri bekleyen).
            Üstte yatay adım sekmesi YOK. Panel ~ max-w-xl (lokal ölçü).
          */}
          <aside
            ref={panelRef}
            className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 ease-in-out sm:max-w-2xl ${rightPanelDockClass(drawerOpen, docked)}`}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-base font-bold text-slate-950">Operasyon Planlayıcısı</h2>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  Adım Adım İlerleyerek Operasyona Yön Verin.
                </p>
              </div>
              <button
                type="button"
                onClick={requestClose}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Kapat"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {!docked ? (
              <div className="px-4 pt-3">
                <OpsFirstRunNotice
                  noticeId={OPS_NOTICE.sagPanelKaydir.id}
                  title={OPS_NOTICE.sagPanelKaydir.title}
                  body={OPS_NOTICE.sagPanelKaydir.body}
                  testId="sag-panel-kaydir-seridi"
                />
              </div>
            ) : null}

            <div className="flex min-h-0 flex-1">
              {/* Sol kenar akış — FINAL referans */}
              <nav
                className="flex w-[200px] shrink-0 flex-col border-r border-slate-200 bg-white py-3 pl-2 pr-1.5"
                aria-label="Operasyon Akışı"
              >
                {PLANNER_GROUPS.map((g) => {
                  const gSteps = steps.filter((s) => s.group === g.id && !s.hidden);
                  if (gSteps.length === 0) return null;
                  return (
                    <div key={g.id} className="mb-2">
                      <p className="px-1.5 pb-1 text-[9px] font-semibold text-slate-400">
                        {g.label}
                      </p>
                      <ol className="relative flex flex-col gap-2">
                        {gSteps.map((s, idx) => {
                    const active = activeStep === s.id;
                    const done = s.status === 'done';
                    const waiting = active || s.status === 'waiting';
                    const lineDone = done && !active;
                    return (
                      <li key={s.id} className="relative z-[1]">
                        {idx < gSteps.length - 1 ? (
                          <span
                            className="pointer-events-none absolute left-[19px] top-[2.35rem] bottom-[-0.5rem] z-0 w-0.5"
                            style={{
                              backgroundColor: lineDone ? C.done : C.pending,
                            }}
                            aria-hidden
                          />
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setActiveStep(s.id)}
                          className={`relative z-[2] flex w-full items-start gap-2 rounded-lg px-1.5 py-2 text-left transition ${
                            active
                              ? 'bg-orange-50 ring-2 ring-orange-400'
                              : done
                                ? 'opacity-60 hover:bg-slate-50'
                                : s.status === 'waiting'
                                  ? 'bg-orange-50/50 hover:bg-orange-50'
                                  : 'hover:bg-slate-50'
                          }`}
                        >
                          <FlowStepDot status={s.status} active={active} n={s.n} />
                          <span className="min-w-0 flex-1 pt-0.5">
                            <span
                              className={`flex items-start gap-1 text-[11px] font-semibold leading-snug ${
                                done && !active
                                  ? 'text-emerald-700'
                                  : waiting
                                    ? 'text-orange-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              <span className="min-w-0 flex-1">{s.label}</span>
                              {done && !active ? (
                                <Check
                                  className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600"
                                  strokeWidth={3}
                                />
                              ) : null}
                            </span>
                            <span
                              className={`mt-0.5 block text-[10px] font-medium ${
                                done && !active
                                  ? 'text-emerald-600'
                                  : waiting
                                    ? 'text-orange-600'
                                    : 'text-slate-400'
                              }`}
                            >
                              {stepStatusLabel(s.status, active)}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                        })}
                      </ol>
                    </div>
                  );
                })}
              </nav>

              {/* Sağ içerik */}
              <div className="flex min-w-0 flex-1 flex-col bg-white">
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                  <OpsFirstRunNotice
                    noticeId={OPS_NOTICE.hasarTespitciOpsiyonel.id}
                    title={OPS_NOTICE.hasarTespitciOpsiyonel.title}
                    body={OPS_NOTICE.hasarTespitciOpsiyonel.body}
                    testId="hasar-tespitci-opsiyonel-seridi"
                  />
                  <p className="text-[10px] font-semibold text-slate-400">
                    {activeMeta.n}. Adım
                  </p>
                  <h3 className="text-sm font-bold text-slate-950">{activeMeta.label}</h3>
                  <div className="mt-3">{renderStepContent(activeStep)}</div>
                </div>

                <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 safe-area-pb">
                  {saveNotice ? (
                    <p
                      className={`mb-2 rounded-lg px-3 py-2 text-xs ${
                        saveNotice.includes('eksik') ||
                        saveNotice.includes('değil') ||
                        saveNotice.includes('başarısız') ||
                        saveNotice.includes('yetkiniz') ||
                        saveNotice.includes('engellendi') ||
                        saveNotice.includes('iptal')
                          ? 'border border-amber-200 bg-amber-50 text-amber-900'
                          : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {saveNotice}
                    </p>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      onClick={requestClose}
                    >
                      İptal
                    </button>
                    <button
                      type="button"
                      disabled={
                        saving
                        || !canEdit
                        || (activeStep === 'file_close'
                          && (claim.fileClosed || claim.fileCancelled || claim.closeMissing.length > 0))
                      }
                      className="flex-1 rounded-lg bg-brand-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                      onClick={onSave}
                      data-testid={activeStep === 'file_close' ? 'hasar-ofis-dosya-kapat' : undefined}
                    >
                      {saving
                        ? (activeStep === 'file_close' ? 'Kapatılıyor...' : 'Kaydediliyor...')
                        : activeStep === 'file_close'
                          ? (claim.fileCancelled ? 'Dosya İptal' : claim.fileClosed ? 'Dosya Kapalı' : 'Dosyayı Kapat')
                          : 'Kaydet'}
                    </button>
                  </div>
                  {!canEdit ? (
                    <p className="mt-2 text-[11px] text-slate-500">
                      Bu Dosyada Düzenleme Yetkiniz Yok.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </aside>
          {docked ? <RightPanelDockTab label="Operasyon" onClick={expand} /> : null}
        </>
      ) : null}
    </div>
  );
}

export function OperasyonPlanlayiciPanel({
  claimId,
  claimFile,
  canEdit,
  onGoToReports,
  onClaimUpdated,
}: Props) {
  const [snapshot, setSnapshot] = useState<PlannerClaimSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeStep, setActiveStep] = useState<StepId>('insured_appointment');
  const entryAppliedRef = useRef(false);

  /** Parent claim / callback her render’da değişir — load bağımlılığına alma (flicker döngüsü). */
  const claimFileRef = useRef(claimFile);
  claimFileRef.current = claimFile;
  const onClaimUpdatedRef = useRef(onClaimUpdated);
  onClaimUpdatedRef.current = onClaimUpdated;

  const load = useCallback(
    async (opts?: { soft?: boolean; notifyParent?: boolean }): Promise<PlannerClaimSnapshot | void> => {
      setError(null);
      if (!opts?.soft) setLoading(true);
      try {
        const addr = claimFile?.propertyAddress;
        const city = addr?.city ?? '';
        const district = addr?.district ?? '';
        const [opRes, inspRes, vendorRes, fieldStaffRes, claimRes, invoiceReqs] = await Promise.all([
          axios.get(`${API}/claim-operation-center/${claimId}`, { headers: authHeader() }),
          axios
            .get(`${API}/claim-files/${claimId}/vendors/nearby?purpose=inspector`, {
              headers: authHeader(),
            })
            .catch(() => ({ data: null })),
          axios
            .get(`${API}/claim-files/${claimId}/vendors/nearby?purpose=supplier`, {
              headers: authHeader(),
            })
            .catch(() => ({ data: null })),
          axios
            .get(`${API}/claim-files/assignable-staff`, {
              headers: authHeader(),
              params: { role: 'field_staff', city, district },
            })
            .catch(() => ({ data: null })),
          axios.get(`${API}/claim-files/${claimId}`, { headers: authHeader() }).catch(() => ({ data: null })),
          getInvoiceRequestsByClaimFile(claimId).catch(() => []),
        ]);

        const op = opRes.data?.data ?? opRes.data;
        const inspRaw = inspRes.data?.data ?? inspRes.data;
        const vendorRaw = vendorRes.data?.data ?? vendorRes.data;
        const fieldStaffRaw = fieldStaffRes.data?.data ?? fieldStaffRes.data;

        const staffList: PlannerInspector[] = Array.isArray(fieldStaffRaw)
          ? fieldStaffRaw.map((u: any) => {
              const areas = Array.isArray(u.serviceAreas) ? u.serviceAreas : [];
              const region =
                areas.length === 0
                  ? 'Tüm Türkiye'
                  : areas
                      .map((a: { districtName?: string; provinceName?: string }) =>
                        [a.districtName, a.provinceName].filter(Boolean).join(' / '),
                      )
                      .find(Boolean) || '—';
              return {
                id: u.id,
                name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email || 'Saha Personeli',
                region,
                available: true,
                score: 0,
                lastWork: '—',
                completedJobs: 0,
                phone: u.phone ?? '',
                source: 'meridyen' as const,
              };
            })
          : [];

        const vendorInspectors: PlannerInspector[] = Array.isArray(inspRaw)
          ? inspRaw.slice(0, 20).map((v: any) => ({
              id: v.id,
              name: v.name ?? v.companyName ?? 'Tespitçi',
              region: [v.district, v.city].filter(Boolean).join(' / ') || '—',
              available: true,
              score: Number(v.rating ?? 0),
              lastWork: '—',
              completedJobs: Number(v.jobCount ?? 0),
              phone: v.phone ?? v.authorizedPhone ?? '',
              source: 'vendor' as const,
            }))
          : [];

        // Kural: önce Meridyen saha; Meridyen gidemezse tespitçi tedarikçi
        const inspList: PlannerInspector[] = [
          ...staffList,
          ...vendorInspectors.filter((v) => !staffList.some((s) => s.id === v.id)),
        ];
        const vendorRows = Array.isArray(vendorRaw) ? [...vendorRaw] : [];
        vendorRows.sort((a: { createdAt?: string; name?: string }, b: { createdAt?: string; name?: string }) => {
          const aTime = Date.parse(a.createdAt ?? '') || 0;
          const bTime = Date.parse(b.createdAt ?? '') || 0;
          if (aTime !== bTime) return bTime - aTime;
          return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'tr');
        });
        const vendorList: PlannerSupplier[] = vendorRows.map((v: any) => ({
          id: v.id,
          name: v.name ?? v.companyName ?? 'Tedarikçi',
          serviceGroup:
            (v.workGroups ?? [])
              .map((w: { name?: string }) => w.name)
              .filter(Boolean)
              .join(', ') || 'Hizmet',
          place: [v.district, v.city].filter(Boolean).join(' / ') || '—',
          rating: v.rating != null ? String(v.rating) : '—',
          avail: 'Müsait' as const,
          phone: v.phone ?? undefined,
        }));

        const liveFile = claimRes.data?.data ?? claimRes.data ?? claimFileRef.current;
        const next = mapLiveSnapshot(
          op,
          liveFile
            ? { ...liveFile, invoiceRequests: invoiceReqs }
            : liveFile,
          inspList,
          vendorList,
        );
        setSnapshot(next);
        if (opts?.notifyParent) {
          const live = claimRes.data?.data ?? claimRes.data;
          onClaimUpdatedRef.current?.(
            live
              ? { currentStatus: live.currentStatus, closedAt: live.closedAt }
              : {},
          );
        }
        return next;
      } catch (e: any) {
        const msg =
          e?.response?.data?.message ??
          (e?.response?.status === 404
            ? 'Operasyon merkezi verisi bulunamadı. Migration uygulanmış mı?'
            : 'Operasyon verisi yüklenemedi.');
        setError(typeof msg === 'string' ? msg : 'Operasyon verisi yüklenemedi.');
        if (!opts?.soft) setSnapshot(null);
      } finally {
        setLoading(false);
      }
    },
    [claimId],
  );

  const softRefresh = useCallback(
    () => load({ soft: true, notifyParent: true }),
    [load],
  );

  useEffect(() => {
    entryAppliedRef.current = false;
  }, [claimId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!snapshot || entryAppliedRef.current) return;
    entryAppliedRef.current = true;
    const entry = resolvePlannerEntry(snapshot.stepStatuses, snapshot.fileClosed);
    setActiveStep(entry.step);
    setDrawerOpen(entry.openDrawer);
  }, [snapshot]);

  if (loading && !snapshot) {
    return <p className="py-10 text-center text-sm text-slate-400">Operasyon planlayıcısı yükleniyor...</p>;
  }

  if ((error || !snapshot) && !loading) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">
        <p>{error ?? 'Veri yok.'}</p>
        <button
          type="button"
          className="mt-3 text-sm font-medium text-blue-700 hover:underline"
          onClick={() => {
            void load();
          }}
        >
          Yeniden Dene
        </button>
      </div>
    );
  }

  if (!snapshot) {
    return <p className="py-10 text-center text-sm text-slate-400">Operasyon planlayıcısı yükleniyor...</p>;
  }

  return (
    <PlannerProvider
      mode="live"
      canEdit={canEdit}
      claimId={claimId}
      initialClaim={snapshot}
      onRefresh={softRefresh}
      onGoToReports={onGoToReports}
    >
      <PlanlayiciInner
        drawerOpen={drawerOpen}
        setDrawerOpen={setDrawerOpen}
        activeStep={activeStep}
        setActiveStep={setActiveStep}
      />
    </PlannerProvider>
  );
}
