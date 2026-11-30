/**
 * Sigortalı / personel WhatsApp linki — tek format: https://wa.me/90…
 * Geçersiz veya boş numarada link üretilmez (pencere açılmaz).
 */

export function normalizeWhatsAppPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  while (digits.startsWith('9090') && digits.length >= 14) {
    digits = digits.slice(2);
  }

  while (digits.startsWith('90') && digits.length >= 13 && digits[2] === '0') {
    digits = `90${digits.slice(3)}`;
  }

  if (/^5\d{10}$/.test(digits)) {
    digits = digits.slice(0, 10);
  }

  if (digits.startsWith('0')) {
    digits = `90${digits.slice(1)}`;
  } else if (!digits.startsWith('90') && digits.length === 10) {
    digits = `90${digits}`;
  }

  if (digits.startsWith('90') && digits.length > 12 && digits[2] === '5') {
    digits = digits.slice(0, 12);
  }

  if (digits.length < 11) return null;

  if (digits.startsWith('905') && !/^905\d{9}$/.test(digits)) {
    return null;
  }

  return digits;
}

/** Geçerli cep yoksa null — yalnız metinle WhatsApp açılmaz. */
export function buildWhatsAppMeUrl(
  phone: string | null | undefined,
  message?: string | null,
): string | null {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return null;
  const text = message?.trim();
  if (!text) return `https://wa.me/${normalized}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export const INSURED_PHONE_MISSING_MESSAGE = 'Sigortalı telefonu eksik/geçersiz';
