import { buildWhatsAppMeUrl as buildWaMe } from '@sigorta/shared';
/**
 * Ortak tarih yardımcı fonksiyonları
 * Müşteriler ve Tedarikçiler sayfalarında kullanılır.
 */

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const dt = new Date(value);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function fmtDate(d: string | null | undefined): string {
  const dt = parseDate(d);
  return dt ? dt.toLocaleDateString('tr-TR') : '—';
}

export function fmtDateTime(
  d: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  },
): string {
  const dt = parseDate(d);
  return dt ? dt.toLocaleString('tr-TR', options) : '—';
}

/** Rapor oluşturma / onaya sunum süresi — alt bant analizi */
export function formatReportDuration(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 60_000) return '<1 dk';
  const totalMin = Math.floor(safe / 60_000);
  if (totalMin < 60) return `${totalMin} dk`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours} sa ${mins} dk` : `${hours} sa`;
}

export function relativeTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return mins <= 1 ? 'Az önce' : `${mins} dakika önce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} gün önce`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} hafta önce`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ay önce`;
  const years = Math.floor(days / 365);
  return `${years} yıl önce`;
}

export function activityColor(dateStr: string | null | undefined): string {
  if (!dateStr) return 'text-gray-400';
  const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
  if (days > 90) return 'text-status-danger';
  if (days > 30) return 'text-orange-500';
  return 'text-gray-600';
}

export {
  buildWhatsAppMeUrl as toWhatsAppLink,
  normalizeWhatsAppPhone,
  INSURED_PHONE_MISSING_MESSAGE,
} from '@sigorta/shared';
/**
 * WhatsApp sohbetini açar — yalnız geçerli cep ile https://wa.me/90…
 * Numara yok/geçersizse pencere açılmaz (false).
 */
export function openWhatsAppChat(
  phone: string | null | undefined,
  message?: string | null,
): boolean {
  if (typeof window === 'undefined') return false;
  const url = buildWaMe(phone, message);
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}
