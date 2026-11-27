'use client';

/**
 * Tedarikçi hizmet türleri — Operasyon ve Yönetim Giderleri aynı sayfada iki sekme.
 * Formdaki Yeni Tür aynı API’lere yazar.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import axios from 'axios';
import { SETTINGS_API as API, formatSettingsApiError, settingsAuthHeader as authHeader } from '@/utils/settings-api';
import { TANIMLAR_BACK_HREF, TANIMLAR_BACK_TEXT } from '@/utils/settings-definition-nav';
import { SettingsPageLayout } from '@/components/settings/SettingsPageLayout';
import {
  DeleteButton,
  SettingsTable,
  SettingsTableHead,
  SettingsTableTh,
  SettingsTableBody,
  SettingsTableRow,
  SettingsTableTd,
  SettingsTableActions,
  SettingsRowIndexTh,
  SettingsRowIndexTd,
  inputCls,
  labelCls,
} from '@/components/settings/SettingsUI';
import { SettingsModal, DeleteConfirmDialog } from '@/components/settings/SettingsModal';
import { resolveOfisVendorTypeList, resolveVendorTypeList } from '@/utils/vendor-type-list';
import { vendorScopeUiLabel } from '@/utils/vendor-form-helpers';
import { toTitleCaseTR } from '@/utils/text-helpers';
import { useToast } from '@/contexts/ToastContext';

type ScopeTab = 'operasyon' | 'yonetim';

function parseTab(raw: string | null): ScopeTab {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'yonetim' || v === 'ofis' || v === 'yonetim-giderleri') return 'yonetim';
  return 'operasyon';
}

function isDigerType(name: string) {
  const n = name.toLocaleLowerCase('tr');
  return n === 'diğer' || n === 'diger';
}

export default function TedarikciHizmetTurleriPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = useMemo(() => parseTab(searchParams.get('sekme')), [searchParams]);

  const [rows, setRows] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [modalError, setModalError] = useState('');
  const [deleteIdx, setDeleteIdx] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isYonetim = activeTab === 'yonetim';
  const apiPath = isYonetim
    ? `${API}/system-settings/office-vendor-types`
    : `${API}/system-settings/vendor-types`;
  const resolveList = isYonetim ? resolveOfisVendorTypeList : resolveVendorTypeList;
  const tabLabel = isYonetim ? vendorScopeUiLabel('ofis') : vendorScopeUiLabel('operasyon');
  const examplePlaceholder = isYonetim ? 'Örn. doğalgaz' : 'Örn. taşeron';

  const setTab = (tab: ScopeTab) => {
    router.replace(`/panel/ayarlar/tedarikci-hizmet-turleri?sekme=${tab}`, { scroll: false });
  };

  const persist = useCallback(async (next: string[]) => {
    const cleaned = resolveList(next);
    await axios.put(apiPath, { types: cleaned }, { headers: authHeader() });
    setRows(cleaned);
  }, [apiPath, resolveList]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(apiPath, { headers: authHeader() });
      setRows(resolveList(res.data?.data));
    } catch (e: unknown) {
      setError(formatSettingsApiError(e));
      setRows(resolveList([]));
    } finally {
      setLoading(false);
    }
  }, [apiPath, resolveList]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async () => {
    const name = toTitleCaseTR(newName.trim());
    if (!name) {
      setModalError('Tür adı zorunludur');
      return;
    }
    if (rows.some((r) => r.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) {
      setModalError('Bu tür zaten listede');
      return;
    }
    setSaving(true);
    setModalError('');
    try {
      const withoutOther = rows.filter((r) => !isDigerType(r));
      await persist([...withoutOther, name, 'Diğer']);
      setShowModal(false);
      setNewName('');
      showToast('success', `"${name}" eklendi`);
    } catch (e: unknown) {
      setModalError(formatSettingsApiError(e, 'Kayıt yapılamadı'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (deleteIdx === null) return;
    const target = rows[deleteIdx];
    if (!target || isDigerType(target)) {
      setDeleteIdx(null);
      return;
    }
    setDeleting(true);
    try {
      await persist(rows.filter((_, i) => i !== deleteIdx));
      setDeleteIdx(null);
      showToast('success', `"${target}" kaldırıldı`);
    } catch (e: unknown) {
      showToast('error', formatSettingsApiError(e, 'Silinemedi'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SettingsPageLayout
      title="Tedarikçi Hizmet Türleri"
      description="Operasyon ve Yönetim Giderleri tedarikçi kartlarında Hizmet Türü listesi. Formdan Yeni Tür ile de eklenir."
      backHref={TANIMLAR_BACK_HREF}
      backText={TANIMLAR_BACK_TEXT}
      addButtonText="Yeni Tür"
      onAdd={() => {
        setNewName('');
        setModalError('');
        setShowModal(true);
      }}
    >
      <div
        className="mb-4 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
        role="tablist"
        aria-label="Tedarikçi üst tür"
        data-testid="tedarikci-hizmet-turleri-sekmeler"
      >
        {(
          [
            { id: 'operasyon' as const, label: vendorScopeUiLabel('operasyon') },
            { id: 'yonetim' as const, label: vendorScopeUiLabel('ofis') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            data-testid={`tedarikci-hizmet-turleri-sekme-${tab.id}`}
            onClick={() => setTab(tab.id)}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-white text-brand-800 shadow-sm'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      <SettingsTable loading={loading} empty={!loading && rows.length === 0} emptyText="Henüz tür yok.">
        <SettingsTableHead>
          <SettingsRowIndexTh />
          <SettingsTableTh>Tür Adı</SettingsTableTh>
          <SettingsTableTh />
        </SettingsTableHead>
        <SettingsTableBody>
          {rows.map((name, idx) => (
            <SettingsTableRow key={`${activeTab}-${name}-${idx}`}>
              <SettingsRowIndexTd index={idx} />
              <SettingsTableTd>{name}</SettingsTableTd>
              {!isDigerType(name) ? (
                <SettingsTableActions>
                  <DeleteButton onClick={() => setDeleteIdx(idx)} />
                </SettingsTableActions>
              ) : (
                <SettingsTableTd />
              )}
            </SettingsTableRow>
          ))}
        </SettingsTableBody>
      </SettingsTable>

      <SettingsModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={`Yeni ${tabLabel} Hizmet Türü`}
        onSave={() => { void handleAdd(); }}
        saving={saving}
        error={modalError || undefined}
      >
        <div>
          <label className={labelCls}>Tür Adı *</label>
          <input
            className={inputCls}
            value={newName}
            placeholder={examplePlaceholder}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAdd();
              }
            }}
          />
        </div>
      </SettingsModal>

      <DeleteConfirmDialog
        isOpen={deleteIdx !== null}
        onClose={() => setDeleteIdx(null)}
        onConfirm={() => { void handleDelete(); }}
        deleting={deleting}
        itemName={deleteIdx !== null ? rows[deleteIdx] : undefined}
        title="Türü Kaldır"
      />
    </SettingsPageLayout>
  );
}
