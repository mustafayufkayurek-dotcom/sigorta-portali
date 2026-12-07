/** Dosya Bilgilerini Düzenle → Eksper Ofisi başlangıç değeri. */

export type ClaimEditExpertCustomer = {
  id: string;
  fullName?: string | null;
  companyName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  entityType?: string | null;
  subType?: string | null;
  status?: string | null;
};

const EXPERT_SUB_TYPES = new Set(['eksper_firmasi', 'eksper']);

function isExpertOfficeCustomer(customer: ClaimEditExpertCustomer | null | undefined): boolean {
  if (!customer?.id) return false;
  if (customer.status && customer.status !== 'active') return false;
  if (customer.entityType && customer.entityType !== 'corporate') return false;
  const sub = String(customer.subType ?? '').trim().toLowerCase();
  return EXPERT_SUB_TYPES.has(sub);
}

/**
 * Önce kanal kaydı. Yoksa yalnız müşteri gerçek eksper firmasıysa (Onarım).
 * Özel / sigorta / broker müşteri eksper sayılmaz (Tespit Doğanlar yolu).
 */
export function initialChannelExpertCustomer(claim: {
  channelExpertCustomer?: ClaimEditExpertCustomer | null;
  customer?: ClaimEditExpertCustomer | null;
} | null | undefined): ClaimEditExpertCustomer | null {
  if (claim?.channelExpertCustomer?.id) return claim.channelExpertCustomer;
  const customer = claim?.customer;
  if (isExpertOfficeCustomer(customer)) return customer ?? null;
  return null;
}
