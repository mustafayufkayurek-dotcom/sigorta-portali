'use client';

import SettingsLegacyRedirect from '@/components/settings/SettingsLegacyRedirect';

/** Eski Ofis Hizmet Türleri yolu → Tedarikçi Hizmet Türleri (Yönetim Giderleri sekmesi). */
export default function OfisHizmetTurleriRedirectPage() {
  return <SettingsLegacyRedirect target="/panel/ayarlar/tedarikci-hizmet-turleri?sekme=yonetim" />;
}
