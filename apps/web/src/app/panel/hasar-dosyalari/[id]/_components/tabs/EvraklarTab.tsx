'use client';

import { useState } from 'react';
import FileDocumentPanel from '@/components/file-documents/FileDocumentPanel';
import { SectionCard } from '../claim-detail-ui';
import { SubTabNav } from './sub-tab-nav';
import { EvrakOzetPanel, type EvrakSubTab } from './EvrakOzetPanel';
import { OperasyonEvrakToplamaPanel } from '@/components/hasar-operasyon-planlayicisi/OperasyonEvrakToplamaPanel';
import { SozlesmelerSection } from './SozlesmelerSection';
import { resolveDigitalApprovalInsuredPhone } from '@sigorta/shared';

function claimInsuredPhone(claim: any): string {
  return resolveDigitalApprovalInsuredPhone({
    insuredPhone: claim?.insuredPhone,
    customerPhone: claim?.customer?.phone,
    customer: claim?.customer,
  });
}

const EVRAK_SUB_TABS: { id: EvrakSubTab; label: string }[] = [
  { id: 'ozet', label: 'Özet' },
  { id: 'toplanan', label: 'Tespit Ve Onarım' },
  { id: 'sozlesmeler', label: 'Sözleşmeler & Onaylar' },
];

function YakindaPlaceholder({ title }: { title: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
      <p className="text-sm font-medium text-slate-600">{title}</p>
      <p className="text-xs text-slate-400 mt-1">Yakında</p>
    </div>
  );
}

function SozlesmelerOnaylarPanel({
  claimId,
  claim,
}: {
  claimId: string;
  claim: any;
}) {
  const isTahsilatli = claim?.requiresOnlineCardCollection === true;

  return (
    <div className="space-y-6">
      <SectionCard title="Mutabakat / Muvafakat Formu">
        <FileDocumentPanel
          entityType="claim_file"
          entityId={claimId}
          documentKind="muvafakatname"
          defaultPhone={claimInsuredPhone(claim)}
        />
      </SectionCard>

      <SectionCard title="Tedarikçi Sözleşmeleri">
        <SozlesmelerSection claimId={claimId} hideHeader />
      </SectionCard>

      {isTahsilatli && (
        <>
          <SectionCard title="Sigortalı Sözleşmesi">
            <YakindaPlaceholder title="Sigortalı Sözleşmesi" />
          </SectionCard>
          <SectionCard title="Onarım Kabul">
            <YakindaPlaceholder title="Onarım Kabul Formu" />
          </SectionCard>
        </>
      )}
    </div>
  );
}

export function EvraklarTab({
  claimId,
  claim,
}: {
  claimId: string;
  claim: any;
}) {
  const [subTab, setSubTab] = useState<EvrakSubTab>('ozet');

  return (
    <div className="space-y-4">
      <SubTabNav tabs={EVRAK_SUB_TABS} active={subTab} onChange={setSubTab} />

      {subTab === 'ozet' && (
        <EvrakOzetPanel claimId={claimId} onNavigate={setSubTab} />
      )}

      {subTab === 'toplanan' && (
        <OperasyonEvrakToplamaPanel
          claimId={claimId}
          insuredPhone={claimInsuredPhone(claim)}
          suppliers={(claim?.supplierAssignments ?? [])
            .map((a: { vendorId?: string; vendor?: { id?: string; name?: string; companyName?: string } }) => ({
              id: a.vendorId || a.vendor?.id || '',
              name: a.vendor?.name ?? a.vendor?.companyName,
              companyName: a.vendor?.companyName,
            }))
            .filter((s: { id: string }) => s.id)}
        />
      )}

      {subTab === 'sozlesmeler' && (
        <SozlesmelerOnaylarPanel claimId={claimId} claim={claim} />
      )}
    </div>
  );
}
