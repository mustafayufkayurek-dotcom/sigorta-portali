import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { InboundMailbox } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import type { M365GraphConfig } from '../../system-settings/system-settings.service';
import { M365_GRAPH_CONFIG_KEY, SHARED_MAILBOXES } from '../operation-inbox.constants';
import { filterSoftwareMailboxRecipients } from '@sigorta/shared';
import { GraphAuthService } from './graph-auth.service';
import { GraphMailSyncService } from './graph-mail-sync.service';

@Injectable()
export class GraphMailSendService {
  private readonly logger = new Logger(GraphMailSendService.name);
  private readonly graphBase = 'https://graph.microsoft.com/v1.0';

  constructor(
    private readonly http: HttpService,
    private readonly graphAuth: GraphAuthService,
    private readonly graphMailSync: GraphMailSyncService,
    private readonly prisma: PrismaService,
  ) {}

  private async loadGraphConfig(): Promise<M365GraphConfig> {
    const row = await this.prisma.systemSetting.findUnique({ where: { key: M365_GRAPH_CONFIG_KEY } });
    const defaults: M365GraphConfig = {
      tenantId: '',
      clientId: '',
      clientSecret: '',
      ihbarMailbox: SHARED_MAILBOXES.IHBAR,
      hasarMailbox: SHARED_MAILBOXES.HASAR,
      active: false,
    };
    return { ...defaults, ...((row?.value as Partial<M365GraphConfig> | null) ?? {}) };
  }

  /** Gelen yazının Kime ve Cc listesi. Eski kayıtta Cc yoksa yanıt kutusu buradan dolar. */
  async readMessageRecipients(
    mailbox: InboundMailbox,
    graphMessageId: string,
  ): Promise<{ toAddresses: string[]; ccAddresses: string[] } | null> {
    const id = graphMessageId.trim();
    if (!id) return null;
    try {
      const config = await this.loadGraphConfig();
      if (!config.active || !config.tenantId?.trim() || !config.clientId?.trim() || !config.clientSecret?.trim()) {
        return null;
      }
      const token = await this.graphAuth.getAccessToken({
        tenantId: config.tenantId.trim(),
        clientId: config.clientId.trim(),
        clientSecret: config.clientSecret.trim(),
      });
      const mailboxAddress = this.graphMailSync.resolveMailboxAddress(mailbox, config);
      const url =
        `${this.graphBase}/users/${encodeURIComponent(mailboxAddress)}/messages/${encodeURIComponent(id)}` +
        '?$select=toRecipients,ccRecipients';
      const res = await firstValueFrom(
        this.http.get<{
          toRecipients?: Array<{ emailAddress?: { address?: string } }>;
          ccRecipients?: Array<{ emailAddress?: { address?: string } }>;
        }>(url, {
          headers: { Authorization: `Bearer ${token}` },
          validateStatus: () => true,
        }),
      );
      if (res.status >= 400) return null;
      const pick = (rows?: Array<{ emailAddress?: { address?: string } }>) =>
        (rows ?? [])
          .map((row) => row.emailAddress?.address?.trim() || '')
          .filter((addr) => addr.includes('@'));
      return {
        toAddresses: pick(res.data?.toRecipients),
        ccAddresses: pick(res.data?.ccRecipients),
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Alıcı listesi okunamadı (${id}): ${msg}`);
      return null;
    }
  }

  async sendReply(
    mailbox: InboundMailbox,
    graphMessageId: string,
    body: string,
    replyAll = false,
    cc?: Array<{ email: string; name?: string }>,
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>,
    extraTo?: string[],
    originTo?: string[],
  ): Promise<void> {
    const config = await this.loadGraphConfig();
    if (!config.active) {
      throw new BadRequestException(
        'Microsoft 365 entegrasyonu etkin değil. Ayarlar → Entegrasyonlar’dan etkinleştirin.',
      );
    }
    if (!config.tenantId?.trim() || !config.clientId?.trim() || !config.clientSecret?.trim()) {
      throw new BadRequestException(
        'Microsoft 365 kimlik bilgileri eksik. Kiracı kimliği, uygulama kimliği ve gizli anahtar gerekli.',
      );
    }

    const token = await this.graphAuth.getAccessToken({
      tenantId: config.tenantId.trim(),
      clientId: config.clientId.trim(),
      clientSecret: config.clientSecret.trim(),
    });

    const mailboxAddress = this.graphMailSync.resolveMailboxAddress(mailbox, config);
    const encodedUser = encodeURIComponent(mailboxAddress);
    const action = replyAll ? 'replyAll' : 'reply';
    const url = `${this.graphBase}/users/${encodedUser}/messages/${graphMessageId}/${action}`;

    const trimmed = body.trim();
    const contentType = this.isHtml(trimmed) ? 'HTML' : 'Text';
    const graphAttachments = this.toGraphFileAttachments(
      attachments,
      'Ek çok büyük. Fotoğraf veya belgeyi küçültüp tekrar deneyin.',
    );
    const extra = (extraTo ?? []).map((e) => e.trim()).filter(Boolean);
    const origin = (originTo ?? []).map((e) => e.trim()).filter(Boolean);
    const toList: string[] = [];
    const seenTo = new Set<string>();
    for (const address of [...origin, ...extra]) {
      const key = address.toLowerCase();
      if (!address.includes('@') || seenTo.has(key)) continue;
      seenTo.add(key);
      toList.push(address);
    }
    const outboundTo = filterSoftwareMailboxRecipients(toList, mailboxAddress);
    const outboundCc = filterSoftwareMailboxRecipients(
      (cc ?? []).map((item) => item.email),
      mailboxAddress,
    );
    const ccByEmail = new Map((cc ?? []).map((item) => [item.email.trim().toLowerCase(), item]));
    // Geçmiş panelde eklenir. Graph comment alanı orijinal logolu HTML'i tekrar yapıştırır; kullanılmaz.
    // Görünür kopya ayrı mail değildir; aynı Graph yanıtının ccRecipients alanıdır. Asıl yazı gitmezse kopya da gitmez.
    const payload = {
      message: {
        body: {
          contentType,
          content: trimmed,
        },
        isReadReceiptRequested: true,
        ...(outboundTo.length
          ? {
              toRecipients: outboundTo.map((address) => ({
                emailAddress: { address },
              })),
            }
          : {}),
        ...(outboundCc.length
          ? {
              ccRecipients: outboundCc.map((address) => {
                const item = ccByEmail.get(address.toLowerCase());
                return {
                  emailAddress: {
                    address,
                    ...(item?.name?.trim() ? { name: item.name.trim() } : {}),
                  },
                };
              }),
            }
          : {}),
        ...(graphAttachments?.length ? { attachments: graphAttachments } : {}),
      },
    };

    const res = await this.postWithTransientRetry(url, payload, token, action, mailboxAddress);

    if (res.status >= 400) {
      const err = this.buildSendError(res.status, res.data);
      this.logger.warn(
        `Graph ${action} failed (${mailboxAddress}, ${graphMessageId}): ${err.message}`,
      );
      throw err;
    }

    this.logger.log(`Graph ${action} sent from ${mailboxAddress} for message ${graphMessageId}`);
  }

  /** Graph JSON gövdesi ~4 MB; taban64 ile ham ek tavanı. Taslak yok — Mail.Send yeter. */
  static readonly INLINE_ATTACH_MAX_BYTES = 3_000_000;

  async sendMail(
    mailbox: InboundMailbox,
    to: string[],
    subject: string,
    body: string,
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>,
    cc?: Array<{ email: string; name?: string }>,
    readReceiptTo?: string[],
    requestReadReceipt = true,
    bcc?: Array<{ email: string; name?: string }>,
    fromDisplayName?: string | null,
  ): Promise<void> {
    const config = await this.loadGraphConfig();
    if (!config.active) {
      throw new BadRequestException(
        'Microsoft 365 entegrasyonu etkin değil. Ayarlar → Entegrasyonlar’dan etkinleştirin.',
      );
    }
    if (!config.tenantId?.trim() || !config.clientId?.trim() || !config.clientSecret?.trim()) {
      throw new BadRequestException(
        'Microsoft 365 kimlik bilgileri eksik. Kiracı kimliği, uygulama kimliği ve gizli anahtar gerekli.',
      );
    }

    const token = await this.graphAuth.getAccessToken({
      tenantId: config.tenantId.trim(),
      clientId: config.clientId.trim(),
      clientSecret: config.clientSecret.trim(),
    });

    const mailboxAddress = this.graphMailSync.resolveMailboxAddress(mailbox, config);
    if (!mailboxAddress?.trim()) {
      throw new BadRequestException(
        'Microsoft 365 kutu adresi boş. Ayarlar → Entegrasyonlar’da Hasar / İhbar kutusunu yazın.',
      );
    }
    const recipients = filterSoftwareMailboxRecipients(to, mailboxAddress);
    if (!recipients.length) {
      throw new BadRequestException('Ortak kutu alıcı olmaz. Dış taraf adresi gerekir.');
    }
    const outboundCc = filterSoftwareMailboxRecipients(
      (cc ?? []).map((item) => item.email),
      mailboxAddress,
    );
    const ccByEmail = new Map((cc ?? []).map((item) => [item.email.trim().toLowerCase(), item]));
    const outboundBcc = filterSoftwareMailboxRecipients(
      (bcc ?? []).map((item) => item.email),
      mailboxAddress,
    );
    const bccByEmail = new Map((bcc ?? []).map((item) => [item.email.trim().toLowerCase(), item]));

    const encodedUser = encodeURIComponent(mailboxAddress);
    const trimmed = body.trim();
    const contentType = this.isHtml(trimmed) ? 'HTML' : 'Text';
    const graphAttachments = this.toGraphFileAttachments(
      attachments,
      'Rapor eki çok büyük. Dış rapor PDF ile gönderilir; fotoğrafı azaltıp raporu yeniden oluşturun.',
    );

    const displayName = String(fromDisplayName ?? '').trim()
      || (mailbox === 'HASAR' ? 'Meridyen' : '');
    const messagePayload = {
      subject: subject.trim(),
      body: { contentType, content: trimmed },
      ...(displayName
        ? {
            from: {
              emailAddress: {
                address: mailboxAddress,
                name: displayName,
              },
            },
          }
        : {}),
      toRecipients: recipients.map((address) => ({
        emailAddress: { address },
      })),
      ...(outboundCc.length
        ? {
            ccRecipients: outboundCc.map((address) => {
              const item = ccByEmail.get(address.toLowerCase());
              return {
                emailAddress: {
                  address,
                  ...(item?.name?.trim() ? { name: item.name.trim() } : {}),
                },
              };
            }),
          }
        : {}),
      ...(outboundBcc.length
        ? {
            bccRecipients: outboundBcc.map((address) => {
              const item = bccByEmail.get(address.toLowerCase());
              return {
                emailAddress: {
                  address,
                  ...(item?.name?.trim() ? { name: item.name.trim() } : {}),
                },
              };
            }),
          }
        : {}),
      ...(requestReadReceipt ? { isReadReceiptRequested: true } : {}),
      ...(readReceiptTo?.length
        ? {
            internetMessageHeaders: [
              {
                name: 'Disposition-Notification-To',
                value: readReceiptTo.join(', '),
              },
            ],
          }
        : {}),
      ...(graphAttachments?.length ? { attachments: graphAttachments } : {}),
    };

    // Mail.Send yeter. Taslak yok. Kopya aynı sendMail gövdesinin ccRecipients alanıdır; ayrı gönderim yok.
    const sendMailUrl = `${this.graphBase}/users/${encodedUser}/sendMail`;
    const sendMailRes = await this.postWithTransientRetry(
      sendMailUrl,
      { message: messagePayload, saveToSentItems: true },
      token,
      'sendMail',
      mailboxAddress,
    );
    if (sendMailRes.status >= 400) {
      this.logGraphFailure('sendMail', mailboxAddress, sendMailRes.status, sendMailRes.data);
      throw this.buildSendError(sendMailRes.status, sendMailRes.data);
    }
    this.logger.log(`Graph sendMail sent from ${mailboxAddress} to ${recipients.join(', ')}`);
  }

  async isOutboundReady(): Promise<boolean> {
    const config = await this.loadGraphConfig();
    if (!config.active) return false;
    if (!config.tenantId?.trim() || !config.clientId?.trim() || !config.clientSecret?.trim()) return false;
    return Boolean(config.hasarMailbox?.trim() || config.ihbarMailbox?.trim());
  }

  private isHtml(text: string): boolean {
    return /<[a-z][\s\S]*>/i.test(text);
  }

  private toGraphFileAttachments(
    attachments: Array<{ filename: string; content: Buffer; contentType?: string }> | undefined,
    tooLargeMessage: string,
  ): Array<{
    '@odata.type': string;
    name: string;
    contentType: string;
    contentBytes: string;
  }> | undefined {
    const files = attachments ?? [];
    if (!files.length) return undefined;
    const attachBytes = files.reduce((n, a) => n + (a.content?.length ?? 0), 0);
    if (attachBytes > GraphMailSendService.INLINE_ATTACH_MAX_BYTES) {
      throw new BadRequestException(tooLargeMessage);
    }
    return files.map((a) => ({
      '@odata.type': '#microsoft.graph.fileAttachment',
      name: a.filename,
      contentType: a.contentType || 'application/octet-stream',
      contentBytes: a.content.toString('base64'),
    }));
  }

  /** Microsoft geçici hata (429/5xx) verirse kısa aralıkla yeniden dener; adres / izin hatası beklemez. */
  private async postWithTransientRetry(
    url: string,
    payload: unknown,
    token: string,
    op: string,
    mailboxAddress: string,
  ): Promise<{ status: number; data: unknown }> {
    let last: { status: number; data: unknown; headers?: Record<string, unknown> } = { status: 0, data: null };
    const startedAt = Date.now();
    for (let attempt = 1; attempt <= GRAPH_SEND_MAX_ATTEMPTS; attempt += 1) {
      last = await firstValueFrom(
        this.http.post(url, payload, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          validateStatus: () => true,
        }),
      );
      if (!isTransientGraphStatus(last.status) || attempt === GRAPH_SEND_MAX_ATTEMPTS) break;
      const waitMs = graphRetryDelayMs(attempt, last.headers?.['retry-after']);
      // nginx 60 sn keser; ekran hata derken arkadan gönderip çift mail üretmesin.
      if (Date.now() - startedAt + waitMs > GRAPH_SEND_RETRY_BUDGET_MS) break;
      this.logger.warn(
        `Graph ${op} geçici hata (${mailboxAddress}) HTTP ${last.status}; ${attempt + 1}. deneme ${waitMs} ms sonra`,
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    return last;
  }

  private logGraphFailure(op: string, mailboxAddress: string, status: number, data: unknown): void {
    const graphErr = (data as { error?: { message?: string; code?: string } })?.error;
    this.logger.warn(
      `Graph ${op} failed (${mailboxAddress}) HTTP ${status} ${graphErr?.code ?? ''} ${graphErr?.message ?? ''}`.trim(),
    );
  }

  private buildSendError(status: number, data: unknown): BadRequestException {
    const graphErr = (data as { error?: { message?: string; code?: string } })?.error;
    const code = graphErr?.code?.toLowerCase() ?? '';
    const msg = graphErr?.message ?? '';
    const combined = `${code} ${msg}`.toLowerCase();

    if (
      status === 403
      || combined.includes('forbidden')
      || combined.includes('mail.send')
      || combined.includes('accessdenied')
      || combined.includes('insufficient')
    ) {
      return new BadRequestException(
        'Microsoft Hasar kutusundan göndermeyi reddetti. Azure’da Mail.Send onayı duruyor; Exchange’te bu uygulamanın hasar kutusuna gönderim izni kapalı olabilir.',
      );
    }
    if (status === 413 || combined.includes('request entity too large') || combined.includes('payload')) {
      return new BadRequestException(
        'Ek çok büyük. Fotoğraf veya belgeyi küçültüp tekrar deneyin.',
      );
    }
    if (status === 404) {
      return new BadRequestException(
        'Orijinal e-posta Microsoft 365 kutusunda bulunamadı. Kutudan silinmiş olabilir; senkronizasyonu kontrol edin.',
      );
    }
    if (status === 401) {
      return new BadRequestException(
        'Microsoft oturumu geçersiz. Gizli anahtarı Azure’dan yenileyip bağlantı testini tekrarlayın.',
      );
    }

    if (isTransientGraphStatus(status)) {
      return new BadRequestException(
        `${GRAPH_TRANSIENT_SEND_MESSAGE} (HTTP ${status})`,
      );
    }

    return new BadRequestException(msg || `E-posta gönderilemedi (HTTP ${status})`);
  }
}

export const GRAPH_SEND_MAX_ATTEMPTS = 3;
export const GRAPH_SEND_RETRY_BUDGET_MS = 35_000;
export const GRAPH_TRANSIENT_SEND_MESSAGE =
  'Microsoft geçici olarak yanıt vermedi; mail gitmedi. Adres sorunu değil. Birkaç dakika sonra Gönder ile yeniden deneyin';

export function isTransientGraphStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

/** 1. tekrar 2 sn, 2. tekrar 5 sn; Microsoft Retry-After derse en çok 10 sn. */
export function graphRetryDelayMs(attempt: number, retryAfter?: unknown): number {
  const seconds = Number(Array.isArray(retryAfter) ? retryAfter[0] : retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds, 10) * 1000;
  return attempt === 1 ? 2000 : 5000;
}
