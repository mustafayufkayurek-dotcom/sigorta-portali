'use client';

import { openWhatsAppChat, toWhatsAppLink } from '@/utils/date-helpers';
import { formatPhoneGrouped } from '@/utils/validators';

export type PhoneContactActionsVariant = 'inline' | 'panel';

type PhoneContactActionsProps = {
  phone: string | null | undefined;
  variant?: PhoneContactActionsVariant;
  className?: string;
  /** panel varyantında vurgu rengi */
  accent?: 'blue' | 'indigo' | 'emerald' | 'brand' | 'teal' | 'purple';
  /** inline varyantında metin boyutu */
  size?: 'xs' | 'sm';
  /** WhatsApp mesaj gövdesi */
  whatsappMessage?: string | null;
};

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
      />
    </svg>
  );
}

export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

function WhatsAppLinkButton({
  href,
  size,
  onOpen,
}: {
  href: string;
  size: 'sm' | 'md';
  onOpen: () => void;
}) {
  if (size === 'md') {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title="WhatsApp"
        aria-label="WhatsApp ile mesaj gönder"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onOpen();
        }}
        className="w-7 h-7 bg-green-50 hover:bg-green-100 rounded-lg flex items-center justify-center transition-colors flex-shrink-0"
      >
        <WhatsAppIcon className="w-3.5 h-3.5 text-green-600" />
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title="WhatsApp"
      aria-label="WhatsApp ile mesaj gönder"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
      className="text-green-500 hover:text-green-600 transition-colors flex-shrink-0"
    >
      <WhatsAppIcon className="w-3.5 h-3.5" />
    </a>
  );
}

/** Telefon arama (tel:) + WhatsApp — liste, panel ve kartlarda ortak kullanım */
export function PhoneContactActions({
  phone,
  variant = 'inline',
  className = '',
  accent = 'blue',
  size = 'xs',
  whatsappMessage,
}: PhoneContactActionsProps) {
  const trimmed = phone?.trim();
  if (!trimmed) return null;

  const waLink = toWhatsAppLink(trimmed, whatsappMessage);
  const openWa = () => {
    openWhatsAppChat(trimmed, whatsappMessage);
  };
  const displayPhone = formatPhoneGrouped(trimmed);

  if (variant === 'panel') {
    const resolved =
      accent === 'emerald' || accent === 'teal'
        ? 'emerald'
        : accent === 'indigo' || accent === 'brand' || accent === 'purple'
          ? 'brand'
          : 'blue';
    const iconBg =
      resolved === 'brand'
        ? 'bg-brand-50 group-hover:bg-brand-100'
        : resolved === 'emerald'
          ? 'bg-emerald-50 group-hover:bg-emerald-100'
          : 'bg-blue-50 group-hover:bg-blue-100';
    const linkCls =
      resolved === 'brand'
        ? 'text-brand-600 hover:text-brand-700'
        : resolved === 'emerald'
          ? 'text-emerald-600 hover:text-emerald-700'
          : 'text-brand-600 hover:text-blue-700';

    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <a
          href={`tel:${trimmed}`}
          className={`flex items-center gap-2.5 text-sm ${linkCls} transition-colors group flex-1 min-w-0`}
        >
          <span className={`w-7 h-7 ${iconBg} rounded-lg flex items-center justify-center transition-colors flex-shrink-0`}>
            <PhoneIcon className="w-3.5 h-3.5" />
          </span>
          <span className="truncate tabular-nums">{displayPhone}</span>
        </a>
        {waLink && <WhatsAppLinkButton href={waLink} size="md" onOpen={openWa} />}
      </div>
    );
  }

  const textSize = size === 'sm' ? 'text-sm' : 'text-xs';

  return (
    <div className={`flex items-center gap-1.5 min-w-0 ${className}`}>
      <a
        href={`tel:${trimmed}`}
        className={`${textSize} text-brand-600 hover:underline cursor-pointer flex items-center gap-1 transition-colors min-w-0`}
      >
        <PhoneIcon className="w-3 h-3 flex-shrink-0" />
        <span className="truncate tabular-nums">{displayPhone}</span>
      </a>
      {waLink && <WhatsAppLinkButton href={waLink} size="sm" onOpen={openWa} />}
    </div>
  );
}
