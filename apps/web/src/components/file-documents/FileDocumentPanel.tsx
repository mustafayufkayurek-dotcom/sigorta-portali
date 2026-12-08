'use client';

import { useState, useEffect, useRef } from 'react';
import { WhatsAppIcon } from '@/components/ui/PhoneContactActions';
import { openWhatsAppChat } from '@/utils/date-helpers';
import {
  FileDocument,
  FileDocumentKind,
  createFileDocument,
  getFileDocuments,
  sendWhatsapp,
  uploadPhysicalDocument,
} from '@/utils/fileDocumentApi';
import {
  ACIL_ADRES_HIZMET_TALEP_OLUSTUR,
  ACIL_ADRES_HIZMET_TALEP_TITLE,
  digitalApprovalWhatsAppPrefillPhone,
} from '@sigorta/shared';

function CheckIcon({ className = '' }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  );
}

function statusBadge(status: string) {
  const map: Record<string, { label: string; color: string }> = {
    draft: { label: 'Taslak', color: 'bg-gray-100 text-gray-600' },
    sent: { label: 'Gönderildi', color: 'bg-blue-100 text-blue-700' },
    viewed: { label: 'Görüntülendi', color: 'bg-yellow-100 text-yellow-700' },
    digitally_approved: { label: 'Tamamlandı', color: 'bg-emerald-100 text-emerald-700' },
    physically_uploaded: { label: 'Tamamlandı', color: 'bg-emerald-100 text-emerald-700' },
  };
  const s = map[status] ?? { label: status, color: 'bg-gray-100 text-gray-600' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${s.color}`}>
      {s.label}
    </span>
  );
}

interface Props {
  entityType: 'claim_file' | 'emergency_case';
  entityId: string;
  documentKind: FileDocumentKind;
  /** Sigortalı / müşteri telefonu — kutu boş gelmez */
  defaultPhone?: string | null;
  onConditionsMet?: () => void;
  readonly?: boolean;
  /**
   * digital: WhatsApp link (varsayılan).
   * physical: fiziki / manuel evrak yükle; WhatsApp gönderilmez.
   */
  deliveryMode?: 'digital' | 'physical';
}

function insuredPhoneOf(doc: FileDocument, fallback?: string | null) {
  // Canlı sigortalı önce; eski gönderim (whatsappPhone) güncellemeyi ezmez.
  return digitalApprovalWhatsAppPrefillPhone({
    liveInsuredPhone: fallback,
    suggestedPhone: doc.suggestedPhone,
    lastWhatsappPhone: doc.whatsappPhone,
  });
}

function WhatsAppModal({
  doc,
  defaultPhone,
  onClose,
  onSent,
}: {
  doc: FileDocument;
  defaultPhone?: string | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const [phone, setPhone] = useState(() => insuredPhoneOf(doc, defaultPhone));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  const handleSend = async () => {
    if (!phone.trim()) {
      setError('Sigortalı telefonu eksik/geçersiz');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await sendWhatsapp(doc.id, phone.trim());
      const msg = res.message ?? '';
      const dial = res.phone || phone.trim();
      const opened = openWhatsAppChat(dial, msg);
      if (!opened) {
        setError('Sigortalı telefonu eksik/geçersiz');
        return;
      }
      setSentMessage(msg);
      onSent();
    } catch (e: any) {
      setError(e.message ?? 'WhatsApp gönderimi başarısız');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <h3 className="font-semibold text-gray-900 mb-1">WhatsApp İle Gönder</h3>
        <p className="text-sm text-gray-500 mb-4">Onay linkini aşağıdaki numaraya gönderin.</p>
        <label className="block text-sm font-medium text-gray-700 mb-1">Telefon No</label>
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Sigortalı telefonu"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-2"
          autoFocus
        />
        {error && <p className="text-status-danger text-xs mb-2">{error}</p>}
        {sentMessage ? (
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-4">
            <p className="text-green-700 text-sm font-medium mb-2">WhatsApp açıldı. Mesaj gitmediyse tekrar basın.</p>
            <button
              type="button"
              onClick={() => openWhatsAppChat(phone.trim(), sentMessage)}
              className="inline-flex items-center gap-2 bg-green-500 hover:bg-green-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              WhatsApp&apos;ta Aç
            </button>
          </div>
        ) : null}
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 border border-gray-300 text-gray-700 text-sm font-medium py-2 rounded-lg hover:bg-gray-50"
          >
            Kapat
          </button>
          {!sentMessage && (
            <button
              onClick={handleSend}
              disabled={!phone.trim() || loading}
              className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-medium py-2 rounded-lg transition-colors"
            >
              {loading ? 'Gönderiliyor…' : "WhatsApp'ta Gönder"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function FileDocumentPanel({
  entityType,
  entityId,
  documentKind,
  defaultPhone,
  onConditionsMet,
  readonly = false,
  deliveryMode = 'digital',
}: Props) {
  const [docs, setDocs] = useState<FileDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [uploadingPhysical, setUploadingPhysical] = useState(false);
  const [error, setError] = useState('');
  const [waModal, setWaModal] = useState<FileDocument | null>(null);
  const physicalInputRef = useRef<HTMLInputElement | null>(null);
  const seenApprovalStampRef = useRef<string | null | undefined>(undefined);

  const activeDoc = docs.find((d) => d.documentKind === documentKind) ?? null;
  const physicalDone = Boolean(activeDoc?.physicalUploadKey);
  const digitalDone = Boolean(activeDoc?.digitallyApprovedAt);
  const approvalDone = digitalDone || physicalDone;

  const load = async () => {
    try {
      const data = await getFileDocuments(entityType, entityId);
      setDocs(data.filter((d) => d.documentKind === documentKind));
    } catch (e: any) {
      setError(e.message ?? 'Yükleme hatası');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [entityType, entityId, documentKind]);

  useEffect(() => {
    if (loading) return;
    const stamp = activeDoc?.digitallyApprovedAt
      ?? activeDoc?.physicalUploadKey
      ?? null;
    if (seenApprovalStampRef.current === undefined) {
      seenApprovalStampRef.current = stamp;
      return;
    }
    const prev = seenApprovalStampRef.current;
    seenApprovalStampRef.current = stamp;
    if (stamp && stamp !== prev) onConditionsMet?.();
  }, [loading, activeDoc?.digitallyApprovedAt, activeDoc?.physicalUploadKey, onConditionsMet]);

  const handlePhysicalUpload = async (file: File | null) => {
    if (!file || !activeDoc) return;
    setUploadingPhysical(true);
    setError('');
    try {
      const updated = await uploadPhysicalDocument(activeDoc.id, file);
      setDocs((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
    } catch (e: any) {
      setError(e.message ?? 'Fiziki evrak yüklenemedi');
    } finally {
      setUploadingPhysical(false);
      if (physicalInputRef.current) physicalInputRef.current.value = '';
    }
  };

  const handleCreate = async () => {
    setCreating(true);
    setError('');
    try {
      const doc = await createFileDocument({ entityType, entityId, documentKind });
      setDocs([doc, ...docs]);
    } catch (e: any) {
      setError(e.message ?? 'Oluşturma hatası');
    } finally {
      setCreating(false);
    }
  };

  const kindLabel =
    documentKind === 'muvafakatname'
      ? 'Mutabakat / Muvafakat Formu'
      : documentKind === 'muvafakatname_on_is'
        ? 'Ön İş Dijital Onayı'
      : documentKind === 'adres_hizmet_talep'
        ? ACIL_ADRES_HIZMET_TALEP_TITLE
        : entityType === 'emergency_case'
          ? 'Servis Onay Formu'
          : 'Matbu Evrak';
  const createLabel =
    documentKind === 'adres_hizmet_talep' ? ACIL_ADRES_HIZMET_TALEP_OLUSTUR : `${kindLabel} Oluştur`;
  const emptyLabel =
    documentKind === 'adres_hizmet_talep'
      ? 'Henüz Adres Ve Hizmet Talep Onayı Oluşturulmamış.'
      : documentKind === 'matbu_evrak' && entityType === 'emergency_case'
        ? 'Henüz Servis Onay Formu Oluşturulmamış.'
        : `Henüz ${kindLabel.toLowerCase()} oluşturulmamış.`;
  const previewToken = activeDoc?.publicToken;

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500 py-4">
        <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
        Yükleniyor…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {!activeDoc && !readonly && (
        <div className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center">
          <p className="text-sm text-gray-500 mb-3">{emptyLabel}</p>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            {creating ? 'Oluşturuluyor…' : createLabel}
          </button>
        </div>
      )}

      {activeDoc && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span className="text-sm font-medium text-gray-700">{kindLabel}</span>
            </div>
            {statusBadge(activeDoc.status)}
          </div>

          <div className="px-4 py-3 space-y-2">
            {deliveryMode === 'physical' || physicalDone ? (
              <TimelineRow
                done={physicalDone}
                label="Fiziki / Manuel Evrak"
                detail={physicalDone
                  ? `Yüklendi${activeDoc.physicalUploadedAt ? ` · ${new Date(activeDoc.physicalUploadedAt).toLocaleString('tr-TR')}` : ''}`
                  : 'İmzalı fiziki evrağı yükleyin. WhatsApp gönderilmez.'}
              />
            ) : null}
            {deliveryMode === 'digital' || digitalDone ? (
              <TimelineRow
                done={digitalDone}
                label="Dijital Onay"
                detail={activeDoc.digitallyApprovedAt
                  ? `${activeDoc.approvedFullName ?? ''} · ${new Date(activeDoc.digitallyApprovedAt).toLocaleString('tr-TR')}`
                  : 'Sigortalı linkten onay verince tamamlanır'}
              />
            ) : null}
          </div>

          {!readonly && (
            <div className="flex flex-wrap gap-2 px-4 py-3 border-t border-gray-100 bg-gray-50/50">
              {deliveryMode === 'digital' && !approvalDone ? (
                <button
                  onClick={() => setWaModal(activeDoc)}
                  className="inline-flex items-center gap-1.5 bg-green-500 hover:bg-green-600 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
                  data-testid="dijital-onay-whatsapp"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5" />
                  WhatsApp
                </button>
              ) : null}

              {deliveryMode === 'physical' && !physicalDone ? (
                <>
                  <input
                    ref={physicalInputRef}
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    data-testid="dijital-onay-fiziki-input"
                    onChange={(e) => {
                      void handlePhysicalUpload(e.target.files?.[0] ?? null);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhysical}
                    onClick={() => physicalInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
                    data-testid="dijital-onay-fiziki-yukle"
                  >
                    {uploadingPhysical ? 'Yükleniyor…' : 'Fiziki Evrak Yükle'}
                  </button>
                </>
              ) : null}

              {deliveryMode === 'digital' && previewToken ? (
                <>
                  <a
                    href={`/evrak/${previewToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-white border border-gray-300 text-gray-700 text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Müşteri Nasıl Görür
                  </a>
                  <a
                    href={`/evrak/${previewToken}?print=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-white border border-gray-300 text-gray-700 text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Çıktı Al
                  </a>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}

      {waModal && (
        <WhatsAppModal
          doc={waModal}
          defaultPhone={defaultPhone}
          onClose={() => setWaModal(null)}
          onSent={() => { load(); }}
        />
      )}
    </div>
  );
}

function TimelineRow({
  done,
  label,
  detail,
}: {
  done: boolean;
  label: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div
        className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 ${
          done ? 'bg-green-500' : 'bg-gray-200'
        }`}
      >
        {done ? (
          <CheckIcon className="w-2.5 h-2.5 text-white" />
        ) : (
          <div className="w-1.5 h-1.5 rounded-full bg-gray-400" />
        )}
      </div>
      <div>
        <p className={`text-sm font-medium ${done ? 'text-gray-900' : 'text-gray-500'}`}>
          {label}
        </p>
        <p className="text-xs text-gray-400">{detail}</p>
      </div>
    </div>
  );
}
