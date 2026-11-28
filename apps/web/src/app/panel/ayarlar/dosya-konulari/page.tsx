'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import axios from 'axios';
import { SETTINGS_API as API, settingsAuthHeader as authHeader } from '@/utils/settings-api';
import { applyNameWithAutoCode, blurNameWithAutoCode, suggestAutoCode } from '@/utils/auto-code';
import { TANIMLAR_BACK_HREF, TANIMLAR_BACK_TEXT } from '@/utils/settings-definition-nav';
import { SettingsPageLayout } from '@/components/settings/SettingsPageLayout';
import { type DepartmentTab } from '@/components/settings/DepartmentTabSelector';
import {
  EditButton,
  DeleteButton,
  StatusBadge,
  SettingsFieldLabel,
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
import { persistAlphabeticSortOrders, sortByNameTR } from '@/utils/definition-sort-order';
import { normalizeFormFreeText } from '@/utils/text-helpers';
import { matchDepartmentForFileSubjects } from '@sigorta/shared';
import { useToast } from '@/contexts/ToastContext';
import { getApiErrorMessage } from '@/utils/api-error';

type Department = DepartmentTab & { code: string; reportFormat: string; isSystem: boolean };
type FileSubject = { id: string; code: string; name: string; sortOrder: number; isSystem: boolean; status: string };

/**
 * Sol menü Operasyon kırılımı ile aynı — yalnız pop-upta seçim için:
 * Asistans Hizmetleri → Acil Yardım, Hasar Onarım
 * Ek Hizmetler → Danışmanlık, Hasar Tespit
 * Diğer Hatlar → menü dışı eski hatlar (Özel Müşteri, Sovtaj)
 */
const KONU_TAB_GROUPS = [
  {
    label: 'Asistans Hizmetleri',
    tabs: [
      { id: 'acil-yardim', name: 'Acil Yardım', color: '#EF4444', departmentCode: 'acil-yardim' },
      { id: 'hasar-onarim', name: 'Hasar Onarım', color: '#3B82F6', departmentCode: 'hasar-onarim' },
    ],
  },
  {
    label: 'Ek Hizmetler',
    tabs: [
      { id: 'danismanlik', name: 'Danışmanlık', color: '#8B5CF6', departmentCode: 'danismanlik' },
      { id: 'hasar-tespit', name: 'Hasar Tespit', color: '#0EA5E9', departmentCode: 'hasar-tespit' },
    ],
  },
  {
    label: 'Diğer Hatlar',
    tabs: [
      { id: 'ozel-musteri', name: 'Özel Müşteri', color: '#10B981', departmentCode: 'ozel-musteri' },
      { id: 'sovtaj', name: 'Sovtaj', color: '#10B981', departmentCode: 'sovtaj' },
    ],
  },
] as const;

const KONU_TABS = [
  ...KONU_TAB_GROUPS[0].tabs,
  ...KONU_TAB_GROUPS[1].tabs,
  ...KONU_TAB_GROUPS[2].tabs,
] as const;
type KonuTabId = (typeof KONU_TABS)[number]['id'];
type KonuTab = (typeof KONU_TABS)[number];

type AggregatedSubject = {
  name: string;
  code: string;
  isSystem: boolean;
  status: string;
  primary: FileSubject;
  services: Array<{ tab: KonuTab; subject: FileSubject; dept: Department }>;
};

const emptyForm = {
  code: '',
  name: '',
  status: 'active',
  lineIds: [] as KonuTabId[],
};

function sameSubjectName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr');
}

function resolveDepartment(depts: Department[], tab: KonuTab): Department | null {
  return matchDepartmentForFileSubjects(depts, tab.departmentCode) ?? null;
}

export default function DosyaKonulariPage() {
  const { showToast } = useToast();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [subjectsByDept, setSubjectsByDept] = useState<Record<string, FileSubject[]>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<FileSubject | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AggregatedSubject | null>(null);
  const [deleting, setDeleting] = useState(false);

  const syncSubjectSortOrders = useCallback(async (data: FileSubject[]) => {
    await persistAlphabeticSortOrders(data, (id, sortOrder) =>
      axios.put(`${API}/department-file-subjects/${id}`, { sortOrder }, { headers: authHeader() }),
    );
  }, []);

  const fetchSubjectsForDept = useCallback(
    async (deptId: string) => {
      const res = await axios.get(`${API}/departments/${deptId}/file-subjects`, { headers: authHeader() });
      const data: FileSubject[] = res.data.data ?? [];
      await syncSubjectSortOrders(data);
      const res2 = await axios.get(`${API}/departments/${deptId}/file-subjects`, { headers: authHeader() });
      return (res2.data.data ?? data) as FileSubject[];
    },
    [syncSubjectSortOrders],
  );

  const loadDepartmentsAndSubjects = useCallback(async () => {
    setLoading(true);
    try {
      await axios.post(`${API}/departments/ensure-konu-tabs`, {}, { headers: authHeader() }).catch(() => undefined);
      const res = await axios.get(`${API}/departments`, { headers: authHeader() });
      const depts: Department[] = res.data.data ?? [];
      setDepartments(depts);

      const tabDepts = KONU_TABS.map((tab) => resolveDepartment(depts, tab)).filter(Boolean) as Department[];
      const bundles = await Promise.all(
        tabDepts.map(async (dept) => {
          const subjects = await fetchSubjectsForDept(dept.id);
          return [dept.id, subjects] as const;
        }),
      );
      setSubjectsByDept(Object.fromEntries(bundles));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [fetchSubjectsForDept]);

  useEffect(() => {
    void loadDepartmentsAndSubjects();
  }, [loadDepartmentsAndSubjects]);

  const findSiblingsByName = useCallback(
    (name: string): Array<{ tabId: KonuTabId; subject: FileSubject; dept: Department }> => {
      const hits: Array<{ tabId: KonuTabId; subject: FileSubject; dept: Department }> = [];
      for (const tab of KONU_TABS) {
        const dept = resolveDepartment(departments, tab);
        if (!dept) continue;
        const match = (subjectsByDept[dept.id] ?? []).find((s) => sameSubjectName(s.name, name));
        if (match) hits.push({ tabId: tab.id, subject: match, dept });
      }
      return hits;
    },
    [departments, subjectsByDept],
  );

  const aggregatedSubjects = useMemo((): AggregatedSubject[] => {
    const byName = new Map<string, AggregatedSubject>();
    for (const tab of KONU_TABS) {
      const dept = resolveDepartment(departments, tab);
      if (!dept) continue;
      for (const subject of subjectsByDept[dept.id] ?? []) {
        const key = subject.name.trim().toLocaleLowerCase('tr');
        const existing = byName.get(key);
        if (existing) {
          existing.services.push({ tab, subject, dept });
          if (subject.isSystem) existing.isSystem = true;
          if (subject.status === 'active') existing.status = 'active';
        } else {
          byName.set(key, {
            name: subject.name,
            code: subject.code,
            isSystem: subject.isSystem,
            status: subject.status,
            primary: subject,
            services: [{ tab, subject, dept }],
          });
        }
      }
    }
    const rows = Array.from(byName.values()).map((row) => ({
      ...row,
      services: [...row.services].sort(
        (a, b) => KONU_TABS.findIndex((t) => t.id === a.tab.id) - KONU_TABS.findIndex((t) => t.id === b.tab.id),
      ),
    }));
    return sortByNameTR(rows);
  }, [departments, subjectsByDept]);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr');
    if (!q) return aggregatedSubjects;
    return aggregatedSubjects.filter((row) => {
      if (row.name.toLocaleLowerCase('tr').includes(q)) return true;
      if (row.code.toLocaleLowerCase('tr').includes(q)) return true;
      return row.services.some((s) => s.tab.name.toLocaleLowerCase('tr').includes(q));
    });
  }, [aggregatedSubjects, search]);

  const firstDeptCode = useMemo(() => {
    for (const tab of KONU_TABS) {
      const dept = resolveDepartment(departments, tab);
      if (dept?.code) return dept.code;
    }
    return 'KONU';
  }, [departments]);

  const formDeptCode = useMemo(() => {
    const firstLine = form.lineIds[0];
    if (!firstLine) return firstDeptCode;
    const tab = KONU_TABS.find((t) => t.id === firstLine);
    if (!tab) return firstDeptCode;
    return resolveDepartment(departments, tab)?.code ?? firstDeptCode;
  }, [departments, firstDeptCode, form.lineIds]);

  const canAdd = departments.length > 0;

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm });
    setError('');
    setShowModal(true);
  };

  const openEdit = (row: AggregatedSubject) => {
    setEditing(row.primary);
    setForm({
      code: row.code,
      name: row.name,
      status: row.status,
      lineIds: row.services.map((s) => s.tab.id),
    });
    setError('');
    setShowModal(true);
  };

  const toggleLine = (id: KonuTabId) => {
    setForm((p) => ({
      ...p,
      lineIds: p.lineIds.includes(id) ? p.lineIds.filter((x) => x !== id) : [...p.lineIds, id],
    }));
  };

  const handleSave = async () => {
    const name = normalizeFormFreeText(form.name);
    if (!name) {
      setError('Konu adı zorunludur');
      return;
    }
    if (form.lineIds.length === 0) {
      setError('En az bir operasyon hattı seçin');
      return;
    }

    const targetTabs = KONU_TABS.filter((t) => form.lineIds.includes(t.id));
    const targetDepts = targetTabs
      .map((tab) => ({ tab, dept: resolveDepartment(departments, tab) }))
      .filter((row): row is { tab: (typeof KONU_TABS)[number]; dept: Department } => Boolean(row.dept));

    if (targetDepts.length === 0) {
      setError('Seçilen hatlar için departman kaydı bulunamadı');
      return;
    }

    for (const { tab, dept } of targetDepts) {
      const siblings = subjectsByDept[dept.id] ?? [];
      const dup = siblings.find(
        (s) =>
          sameSubjectName(s.name, name)
          && (!editing || !sameSubjectName(editing.name, s.name)),
      );
      if (dup) {
        setError(`${tab.name} hattında aynı isimde bir dosya konusu zaten mevcut`);
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      const previousName = editing?.name ?? '';
      const existing = editing ? findSiblingsByName(previousName) : [];
      const existingByTab = new Map(existing.map((h) => [h.tabId, h]));

      for (const { tab, dept } of targetDepts) {
        const current = existingByTab.get(tab.id);
        if (current) {
          await axios.put(
            `${API}/department-file-subjects/${current.subject.id}`,
            { name, status: form.status },
            { headers: authHeader() },
          );
        } else {
          const code = suggestAutoCode(dept.code ?? 'KONU', name);
          await axios.post(
            `${API}/departments/${dept.id}/file-subjects`,
            { code, name },
            { headers: authHeader() },
          );
        }
      }

      for (const hit of existing) {
        if (form.lineIds.includes(hit.tabId)) continue;
        if (hit.subject.isSystem) continue;
        await axios.delete(`${API}/department-file-subjects/${hit.subject.id}`, {
          headers: authHeader(),
        });
      }

      setShowModal(false);
      await loadDepartmentsAndSubjects();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setError(err.response?.data?.message ?? 'Bir hata oluştu');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (row: AggregatedSubject) => {
    const newStatus = row.status === 'active' ? 'inactive' : 'active';
    try {
      await Promise.all(
        row.services.map((s) =>
          axios.put(
            `${API}/department-file-subjects/${s.subject.id}`,
            { status: newStatus },
            { headers: authHeader() },
          ),
        ),
      );
      await loadDepartmentsAndSubjects();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      showToast('error', getApiErrorMessage(err, 'Durum değiştirilemedi'));
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const removable = deleteTarget.services.filter((s) => !s.subject.isSystem);
      await Promise.all(
        removable.map((s) =>
          axios.delete(`${API}/department-file-subjects/${s.subject.id}`, { headers: authHeader() }),
        ),
      );
      setDeleteTarget(null);
      await loadDepartmentsAndSubjects();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      showToast('error', getApiErrorMessage(err, 'Silinemedi'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SettingsPageLayout
      title="Dosya Konuları"
      description="Tanımlı konular ve göründükleri hizmetler. Yeni konuda pop-uptan hizmet seçilir."
      backHref={TANIMLAR_BACK_HREF}
      backText={TANIMLAR_BACK_TEXT}
      headerExtra={
        canAdd ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-brand-600 text-white hover:bg-brand-700 transition-colors shadow-sm shadow-blue-200"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Konu Ekle
          </button>
        ) : null
      }
    >
      <div className="space-y-4">
        <div className="relative max-w-sm">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Konu veya hizmet ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full border border-slate-200 rounded-xl px-3 py-2 pl-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            data-testid="dosya-konu-arama"
          />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden" data-testid="dosya-konu-liste">
          <SettingsTable
            loading={loading}
            empty={filteredSubjects.length === 0}
            emptyText={
              search.trim()
                ? 'Aramaya uyan konu bulunamadı.'
                : 'Henüz dosya konusu tanımlanmamış.'
            }
          >
            <SettingsTableHead>
              <SettingsRowIndexTh className="w-16" />
              <SettingsTableTh>Konu Adı</SettingsTableTh>
              <SettingsTableTh>Hizmetler</SettingsTableTh>
              <SettingsTableTh className="w-28">Durum</SettingsTableTh>
              <SettingsTableTh />
            </SettingsTableHead>
            <SettingsTableBody>
              {filteredSubjects.map((row, index) => (
                <SettingsTableRow key={row.name}>
                  <SettingsRowIndexTd index={index} />
                  <SettingsTableTd>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">{row.name}</span>
                      {row.isSystem && (
                        <span className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">Sistem</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono">{row.code}</p>
                  </SettingsTableTd>
                  <SettingsTableTd>
                    <div className="flex flex-wrap gap-1.5" data-testid="dosya-konu-hizmet-rozetleri">
                      {row.services.map(({ tab }) => (
                        <span
                          key={tab.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          <span
                            className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                            style={{ background: tab.color }}
                          />
                          {tab.name}
                        </span>
                      ))}
                    </div>
                  </SettingsTableTd>
                  <SettingsTableTd>
                    <button type="button" onClick={() => void handleToggleStatus(row)}>
                      <StatusBadge active={row.status === 'active'} />
                    </button>
                  </SettingsTableTd>
                  <SettingsTableActions>
                    <EditButton onClick={() => openEdit(row)} />
                    {!row.isSystem && <DeleteButton onClick={() => setDeleteTarget(row)} />}
                  </SettingsTableActions>
                </SettingsTableRow>
              ))}
            </SettingsTableBody>
          </SettingsTable>
        </div>
      </div>

      <SettingsModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? 'Dosya Konusu Düzenle' : 'Yeni Dosya Konusu'}
        onSave={() => void handleSave()}
        saving={saving}
        error={error}
        maxWidth="lg"
      >
        <div>
          <SettingsFieldLabel help="Sol menüdeki Asistans / Ek Hizmetler kırılımına göre işaretleyin. En az bir hizmet gerekir.">
            Hizmetler *
          </SettingsFieldLabel>
          <div className="mt-1.5 space-y-2.5" data-testid="dosya-konu-hat-secimi">
            {KONU_TAB_GROUPS.map((group) => (
              <div key={group.label} className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
                  {group.label}
                </div>
                <div className="flex flex-wrap gap-2 bg-white px-3 py-2.5">
                  {group.tabs.map((tab) => {
                    const dept = resolveDepartment(departments, tab);
                    const checked = form.lineIds.includes(tab.id);
                    return (
                      <label
                        key={tab.id}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                          !dept
                            ? 'cursor-not-allowed border-slate-100 text-slate-300'
                            : checked
                              ? 'cursor-pointer border-blue-300 bg-blue-50 text-blue-800'
                              : 'cursor-pointer border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="rounded accent-brand-600"
                          checked={checked}
                          disabled={!dept}
                          onChange={() => toggleLine(tab.id)}
                        />
                        {tab.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <label className={labelCls}>Kod</label>
          <input
            className={`${inputCls} disabled:bg-slate-50`}
            value={editing ? form.code : 'Ad yazınca her hatta otomatik üretilir'}
            disabled
            placeholder="Ad yazınca otomatik üretilir"
          />
        </div>
        <div>
          <label className={labelCls}>Konu Adı *</label>
          <input
            className={inputCls}
            value={form.name}
            onChange={(e) =>
              setForm((p) =>
                applyNameWithAutoCode(
                  p,
                  e.target.value,
                  !!editing,
                  formDeptCode,
                ),
              )
            }
            onBlur={() =>
              setForm((p) => blurNameWithAutoCode(p, !!editing, formDeptCode))
            }
            placeholder="Örn. dahili su, yangın, restorasyon"
            data-testid="dosya-konu-adi"
          />
        </div>
        {editing && (
          <div>
            <label className={labelCls}>Durum</label>
            <select
              className={`${inputCls} bg-white`}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="active">Aktif</option>
              <option value="inactive">Pasif</option>
            </select>
          </div>
        )}
      </SettingsModal>

      <DeleteConfirmDialog
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        deleting={deleting}
        itemName={deleteTarget?.name}
      />
    </SettingsPageLayout>
  );
}
