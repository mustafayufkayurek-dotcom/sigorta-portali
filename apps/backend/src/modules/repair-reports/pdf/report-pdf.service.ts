import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveAppUrl } from '@/common/utils/app-url';
import * as fs from 'fs';
import * as path from 'path';
import * as puppeteer from 'puppeteer';
import encodeQR from '@/common/utils/vendor/paulmillr-qr/encode';
import { reportImageToPdfDataUrl, type PdfImageFit } from '../report-image-paths';
import {
  mapRepairReportPdfIdentity,
  PDF_FINDINGS_LEAD,
  PDF_FINDINGS_SECTION_TITLE,
  PDF_GRAND_TOTAL_LABEL,
  allocateExternalColWidths,
  chunkPhotoRows,
  partitionItemsByDamageCategory,
  pdfCategoryTotalLabel,
  showPdfSplitCategoryTotals,
} from './report-pdf-fields';
import {
  EXTRA_REPAIR_COST_HEADING,
  EXTRA_REPAIR_COST_TOTAL_LABEL,
  groupRepairPdfItems,
  isRepairReportPdfDraft,
  itemMatchesRepairDamageType,
  partitionExtraRepairCostItems,
  pdfGroupTotalLabel,
  repairItemSalesTotal,
  repairItemResolvedSupplierTotal,
  repairPdfItemGroupKind,
  hasarReportDocumentTitle,
} from '@sigorta/shared';
import { toTitleCaseTR } from '@/common/utils/text-helpers';

interface ReportItem {
  workGroup?: { name: string; id?: string } | null;
  damageTypeId?: string | null;
  damageType?: { id?: string; damageTypeName: string } | null;
  location?: string | null;
  metrajData?: { detectionScope?: string | null } | Record<string, unknown> | null;
  jobDescription: string;
  description?: string | null;
  quantity: number;
  unit: string;
  supplierUnitPrice: number;
  salesUnitPrice: number;
  supplierTotal: number;
  salesTotal: number;
  marginPct: number;
  pricingType?: string | null;
  lumpSumPrice?: number | null;
  materialIncluded?: boolean | null;
  laborIncluded?: boolean | null;
  damageCategory?: string | null;
  extraRepairCost?: boolean | null;
}

interface ExpertOfficeInfo {
  companyName?: string | null;
  fullName?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logoUrl?: string | null;
}

interface ReportImage {
  storageKey: string;
  fileName?: string | null;
  caption?: string | null;
  category?: string | null;
  mimeType?: string | null;
  dataUrl?: string | null;
}

interface ApprovalHistoryEntry {
  id?: string;
  action: string;
  reason?: string | null;
  createdAt: Date | string;
  user?: { firstName?: string | null; lastName?: string | null } | null;
}

interface ReportData {
  reportNo: string;
  reportType: string;
  reportDate: Date;
  createdAt?: Date | null;
  status?: string | null;
  versionNo?: number | null;
  revisedAt?: Date | null;
  originalReport?: { reportNo: string; versionNo: number; createdAt?: Date | null } | null;
  inspectorName?: string | null;
  reporterName?: string | null;
  findingsText?: string | null;
  legalNotes?: string | null;
  buildingDamageTotal: number;
  goodsDamageTotal: number;
  totalSupplierCost: number;
  totalSalesAmount: number;
  showPrices?: boolean;
  grossProfit: number;
  grossMarginPct: number;
  expertOfficeId?: string | null;
  expertOffice?: ExpertOfficeInfo | null;
  claimFile?: {
    fileNo: string;
    claimNo: string;
    lossType: string;
    insuredName?: string | null;
    insuredPhone?: string | null;
    commercialTitle?: string | null;
    insuranceCompany?: { name: string } | null;
    customer?: {
      fullName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      companyName?: string | null;
      entityType?: string | null;
      type?: string | null;
      subType?: string | null;
    } | null;
    propertyAddress?: { city: string; district?: string | null; neighborhood?: string | null; addressLine: string } | null;
    claimSubject?: { name?: string | null } | null;
    departmentFileSubject?: { name?: string | null } | null;
    assignedInspectorVendor?: { name?: string | null } | null;
    serviceKind?: string | null;
    consultancyServiceType?: { code?: string | null; name?: string | null } | null;
    assignedOfficeUser?: { firstName?: string | null; lastName?: string | null } | null;
    assignedAdjuster?: {
      firstName?: string | null;
      lastName?: string | null;
      adjuster?: { name?: string | null; company?: string | null } | null;
    } | null;
  } | null;
  items?: ReportItem[];
  originalCostItems?: ReportItem[];
  extraReportAlone?: boolean | null;
  damageTypes?: Array<{ id: string; damageTypeName: string }>;
  quickDamageTypes?: string[];
  quickDamageSize?: string | null;
  images?: ReportImage[];
  approvalHistory?: ApprovalHistoryEntry[];
}

function itemSalesTotal(item: ReportItem): number {
  return repairItemSalesTotal(item);
}

function itemSupplierTotal(item: ReportItem): number {
  return repairItemResolvedSupplierTotal(item);
}

function fmtDateTime(d: Date | string): string {
  return new Date(d).toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Mahal/Bölge kolonunu eksiksiz göster (location + varsa tespit alanı) */
function formatMahalBolge(item: ReportItem): string {
  const location = (item.location ?? '').trim();
  const scopeRaw = item.metrajData && typeof item.metrajData === 'object'
    ? (item.metrajData as { detectionScope?: unknown }).detectionScope
    : null;
  const scope = typeof scopeRaw === 'string' ? scopeRaw.trim() : '';
  if (location && scope && !location.toLocaleLowerCase('tr-TR').includes(scope.toLocaleLowerCase('tr-TR'))) {
    return `${location} · ${scope}`;
  }
  return location || scope || '—';
}

interface MetrajEntryPdf {
  room: string;
  formula: string;
  compact: string;
  area: number;
  calcType: string;
}

function readMetrajEntriesPdf(metrajData: ReportItem['metrajData']): MetrajEntryPdf[] {
  if (!metrajData || typeof metrajData !== 'object') return [];
  const raw = (metrajData as Record<string, unknown>).entries;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
    .map((e) => ({
      room: String(e.room ?? ''),
      formula: String(e.formula ?? ''),
      compact: String(e.compact ?? ''),
      area: typeof e.area === 'number' ? e.area : parseFloat(String(e.area ?? 0)) || 0,
      calcType: String(e.calcType ?? ''),
    }))
    .filter((e) => e.area > 0);
}

function formatJobDescriptionCell(item: ReportItem, opts?: { includeDescription?: boolean }): string {
  const includeDescription = opts?.includeDescription !== false;
  const desc = includeDescription ? (item.description ?? '').trim() : '';
  let html = `<strong>${escHtml(item.jobDescription)}</strong>`;
  if (desc) {
    html += `<br><span class="item-desc">${escHtml(desc)}</span>`;
  }
  return html;
}

/** PDF karekod — inline GIF (harici QR servisi Chromium’da yüklenmez). */
function renderReportQrMarkup(verifyUrl: string): string {
  const url = (verifyUrl || '').trim();
  if (!url) return '';
  try {
    const gif = encodeQR(url, 'gif', { scale: 4, ecc: 'medium' }) as Uint8Array;
    const b64 = Buffer.from(gif).toString('base64');
    return `<img class="qr-img" src="data:image/gif;base64,${b64}" width="64" height="64" alt="" />`;
  } catch {
    try {
      const svg = encodeQR(url, 'svg', { scale: 3, ecc: 'medium' }) as string;
      return svg.replace(
        /<svg\b([^>]*)>/i,
        '<svg$1 width="64" height="64" style="display:block">',
      );
    } catch {
      return '';
    }
  }
}

function qrBlockHtml(qrMarkup: string): string {
  if (!qrMarkup) return '';
  return `<div class="qr-area">
    <div class="qr-code">${qrMarkup}</div>
    <div class="qr-label">Rapor Doğrula</div>
  </div>`;
}

function formatTlAmount(n: number): string {
  return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '\u00a0TL';
}

function fmtDate(d: Date): string {
  return new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function escHtml(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPersonName(first?: string | null, last?: string | null): string {
  return [first, last].filter(Boolean).join(' ').trim();
}

function namesLooselyMatch(a?: string | null, b?: string | null): boolean {
  const x = String(a ?? '').trim().toLocaleLowerCase('tr-TR');
  const y = String(b ?? '').trim().toLocaleLowerCase('tr-TR');
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

const QUICK_DAMAGE_TYPE_LABELS: Record<string, string> = {
  FIRE_HOME: 'Konut-Yangın',
  FIRE_INDUSTRIAL: 'Endüstriyel-Yangın',
  WATER_INTERNAL: 'Su Hasarı',
  NATURAL_DISASTER: 'Doğal Afet',
  EARTHQUAKE: 'Deprem',
  VEHICLE_IMPACT: 'Taşıt Çarpması',
};

const QUICK_DAMAGE_SIZE_LABELS: Record<string, string> = {
  SMALL: 'Küçük',
  MEDIUM: 'Orta',
  LARGE: 'Büyük',
};

function formatQuickRepairSummary(report: ReportData): string | null {
  const types = report.quickDamageTypes ?? [];
  if (!types.length) return null;
  const labels = types.map((t) => QUICK_DAMAGE_TYPE_LABELS[t] ?? t.replace(/_/g, ' '));
  const size = report.quickDamageSize
    ? QUICK_DAMAGE_SIZE_LABELS[report.quickDamageSize] ?? report.quickDamageSize
    : null;
  return size ? `${labels.join(' + ')} (${size})` : labels.join(' + ');
}

const LEGAL_NOTES_DEFAULT = [
  'Bu rapor, tarafsız ve bağımsız eksper incelemesi sonucunda hazırlanmış olup tüm tespitler yerinde yapılan muayeneye dayanmaktadır.',
  'Belirtilen birim fiyatlar bölgesel piyasa koşullarına ve inceleme tarihindeki rayiç fiyatlara göre belirlenmiştir.',
  'Restorasyon çalışmaları kapsamında belirtilen tüm imalatlar aynı kalite ve standartta yenileme esasına göre hesaplanmıştır.',
  'Su, elektrik ve benzeri altyapı giderleri hesaplara dahil edilmemiş olup ayrıca değerlendirilecektir.',
  'Raporlanan tüm bedeller KDV hariç olup, Yürürlükteki vergi mevzuatına göre KDV ayrıca hesaplanacaktır.',
  'Bu rapor düzenlenme tarihinden itibaren 15 (on beş) gün geçerlidir.',
];

@Injectable()
export class ReportPdfService {
  private readonly logger = new Logger(ReportPdfService.name);
  private logoDataUrlCache: string | null | undefined;
  private showPrices = true;

  private money(n: number): string {
    if (!this.showPrices) return '';
    return formatTlAmount(n);
  }

  constructor(private readonly config: ConfigService) {}

  async generate(
    report: ReportData,
    viewType: 'internal' | 'external',
    imageFit?: PdfImageFit,
  ): Promise<Buffer> {
    try {
      const MAX_PDF_IMAGES = 40;
      const sourceImages = (report.images ?? []).slice(0, MAX_PDF_IMAGES);
      const images: Array<(typeof sourceImages)[number] & { dataUrl?: string | null }> = [];
      for (const img of sourceImages) {
        try {
          images.push({
            ...img,
            dataUrl: img.dataUrl || (await reportImageToPdfDataUrl(img.storageKey, img.mimeType, imageFit)),
          });
        } catch {
          images.push({ ...img, dataUrl: null });
        }
      }
      const isDraft = isRepairReportPdfDraft(report.status, report.approvalHistory);
      const usageMark = isDraft
        ? 'Taslak'
        : viewType === 'internal'
          ? 'İç Kullanım'
          : 'Dış Kullanım';
      const html = this.buildHtml({ ...report, images }, viewType);
      return await this.htmlToPdf(html, usageMark);
    } catch (error) {
      this.logger.error(
        `PDF motor hatası: ${(error as Error)?.message ?? error}`,
        (error as Error)?.stack,
      );
      throw new InternalServerErrorException(
        'PDF oluşturulamadı. Sunucu PDF motorunu kontrol edin veya daha sonra tekrar deneyin.',
      );
    }
  }

  /** Resmi marka PNG — Puppeteer için base64 data URI (ağ yok). Şeffaf zemin tercih edilir. */
  private resolveLogoDataUrl(): string | null {
    if (this.logoDataUrlCache !== undefined) return this.logoDataUrlCache;

    const fileNames = ['meridyen-logo-report.png', 'meridyen-logo-original.png'];
    const dirs = [
      path.join(process.cwd(), 'assets'),
      path.join(process.cwd(), 'apps', 'backend', 'assets'),
      path.join(__dirname, '..', '..', '..', '..', 'assets'),
    ];
    const candidates = dirs.flatMap((dir) => fileNames.map((name) => path.join(dir, name)));

    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          const buf = fs.readFileSync(candidate);
          this.logoDataUrlCache = `data:image/png;base64,${buf.toString('base64')}`;
          return this.logoDataUrlCache;
        }
      } catch {
        /* sonraki aday */
      }
    }

    this.logger.warn('Meridyen logo dosyası bulunamadı; PDF başlığında metin kullanılacak');
    this.logoDataUrlCache = null;
    return null;
  }

  /** Yerel: puppeteer cache silinmiş olabilir — sistem Chrome / env fallback */
  private resolveChromeExecutable(): string | undefined {
    const fromEnv = process.env.PUPPETEER_EXECUTABLE_PATH?.trim();
    if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

    try {
      const bundled = puppeteer.executablePath();
      if (bundled && fs.existsSync(bundled)) return bundled;
    } catch {
      /* paket chrome yok */
    }

    const macChrome =
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    if (fs.existsSync(macChrome)) return macChrome;

    const linuxChrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    for (const p of linuxChrome) {
      if (fs.existsSync(p)) return p;
    }
    return undefined;
  }

  private async htmlToPdf(html: string, usageMark: string): Promise<Buffer> {
    const executablePath = this.resolveChromeExecutable();
    if (!executablePath) {
      throw new Error(
        'Chrome/Chromium bulunamadı (PUPPETEER_EXECUTABLE_PATH veya sistem Chrome gerekli)',
      );
    }
    const browser = await puppeteer.launch({
      headless: true,
      executablePath,
      protocolTimeout: 120_000,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '12mm', bottom: '14mm', left: '10mm', right: '10mm' },
        displayHeaderFooter: true,
        headerTemplate: '<div></div>',
        footerTemplate: `
          <div style="width:100%;font-size:8px;color:#64748b;padding:0 12mm;display:flex;justify-content:space-between;align-items:center;font-family:Arial,sans-serif;">
            <span>${escHtml(usageMark)}</span>
            <span>Sayfa <span class="pageNumber"></span> / <span class="totalPages"></span></span>
          </div>`,
      });
      return Buffer.from(pdf);
    } finally {
      await browser.close();
    }
  }

  private buildHtml(report: ReportData, viewType: 'internal' | 'external'): string {
    this.showPrices = report.showPrices !== false;
    // Dynamic base URL — falls back to APP_BASE_URL then APP_URL
    const appUrl = resolveAppUrl(this.config);

    const isDraft = isRepairReportPdfDraft(report.status, report.approvalHistory);
    const identity = mapRepairReportPdfIdentity(report);
    const dash = (v: string) => (v ? escHtml(v) : '—');
    const pdfTitle = hasarReportDocumentTitle(
      report.claimFile?.serviceKind,
      report.claimFile?.consultancyServiceType,
    ) === 'Hasar Tespit Raporu'
      ? 'Hasar Tespit Raporu'
      : 'Hasar Tespit Ve Onarım Raporu';

    // ── FEATURE 6: Revizyon bilgisi ──
    const isRevision = (report.versionNo ?? 0) > 0;
    let revisionInfoHtml = '';
    if (isRevision) {
      const originalCreatedAt = report.originalReport?.createdAt
        ? fmtDate(report.originalReport.createdAt as Date)
        : (report.createdAt ? fmtDate(report.createdAt as Date) : '—');
      const revisedDate = report.revisedAt ? fmtDate(report.revisedAt as Date) : fmtDate(report.reportDate);
      revisionInfoHtml = `
        <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:4px;padding:6px 14px;margin-top:6px;font-size:8pt;color:#92400e;display:flex;gap:16px;align-items:center;">
          <span style="font-weight:700;">REVİZYON: ${report.versionNo}</span>
          <span>İlk Rapor: ${originalCreatedAt}</span>
          <span>Revizyon Tarihi: ${revisedDate}</span>
        </div>`;
    }

    const subtotalColSpan = viewType === 'internal' ? 9 : 8;
    const extraCostSplit = partitionExtraRepairCostItems({
      currentItems: report.items ?? [],
      originalItems: report.originalCostItems ?? [],
      extraReportAlone: Boolean(report.extraReportAlone),
    });
    const originalCostItems = extraCostSplit.originalItems;
    const extraCostItems = extraCostSplit.extraItems;
    const allItems = [...originalCostItems, ...extraCostItems];
    const computedSalesAmount = allItems.reduce((s, i) => s + itemSalesTotal(i), 0);
    const computedSupplierCost = allItems.reduce((s, i) => s + itemSupplierTotal(i), 0);
    const computedGrossProfit = computedSalesAmount - computedSupplierCost;
    const computedGrossMarginPct = computedSalesAmount > 0 ? (computedGrossProfit / computedSalesAmount) * 100 : 0;
    const categoryPartitions = partitionItemsByDamageCategory(allItems);
    const binaItems = categoryPartitions.find((p) => p.code === 'bina')?.items ?? [];
    const esyaItems = categoryPartitions.find((p) => p.code === 'esya')?.items ?? [];
    const demirbasItems = categoryPartitions.find((p) => p.code === 'demirbas')?.items ?? [];
    const binaTotal = binaItems.reduce((s, i) => s + itemSalesTotal(i), 0);
    const esyaTotal = esyaItems.reduce((s, i) => s + itemSalesTotal(i), 0);
    const demirbasTotal = demirbasItems.reduce((s, i) => s + itemSalesTotal(i), 0);

    let rowIndex = 0;
    const pdfGroupKind = repairPdfItemGroupKind(report.reportType, report.damageTypes?.length ?? 0);
    const appendGroupedRows = (items: ReportItem[]): string => {
      const grouped = groupRepairPdfItems(items, report.reportType, report.damageTypes ?? []);

      let html = '';
      for (const group of grouped) {
        const groupItems = group.items;
        const groupSalesTotal = groupItems.reduce((s, i) => s + itemSalesTotal(i), 0);
        // Ara başlık satırı yok — yalnız kalemler + hasar nedeni / iş grubu toplamı

        for (const item of groupItems) {
          const zebra = rowIndex % 2 === 0 ? 'row-even' : 'row-odd';
          rowIndex++;
          const isLumpsum = item.pricingType === 'lumpsum';
          const salesTotal = itemSalesTotal(item);
          const unitPrice = isLumpsum ? (item.lumpSumPrice ?? 0) : item.salesUnitPrice;
          const qty = isLumpsum ? '—' : String(item.quantity);
          const unitRaw = isLumpsum ? 'Maktuen' : String(item.unit ?? '').trim() || '—';
          const unit = escHtml(unitRaw);
          const unitPriceStr = isLumpsum ? '—' : this.money(unitPrice);
          const catCode = (item.damageCategory ?? 'bina').toLowerCase();
          const catDotClass = catCode === 'esya'
            ? 'cat-dot-esya'
            : catCode === 'mm'
              ? 'cat-dot-mm'
              : 'cat-dot-bina';
          const catDot = `<span class="cat-dot ${catDotClass}">&#9679;</span>`;
          const mahalBolge = formatMahalBolge(item);
          const wgCell = (item.workGroup?.name ?? group.label).trim() || 'Diğer';
          const causeCell = (item.damageType?.damageTypeName ?? '').trim() || '—';

          if (viewType === 'internal') {
            const supplierTotal = itemSupplierTotal(item);
            const marginPct = salesTotal > 0 ? ((salesTotal - supplierTotal) / salesTotal) * 100 : 0;
            const marginCls = marginPct < 10 ? 'margin-low' : marginPct < 20 ? 'margin-mid' : 'margin-ok';
            html += `
            <tr class="${zebra}">
              <td>${catDot} ${escHtml(wgCell)}</td>
              <td class="cause-cell">${escHtml(causeCell)}</td>
              <td class="mahal-cell">${escHtml(mahalBolge)}</td>
              <td class="job-desc-cell">${formatJobDescriptionCell(item)}</td>
              <td class="text-center">${qty}</td>
              <td class="text-center unit-cell">${unit}</td>
              <td class="text-right">${this.money(supplierTotal)}</td>
              <td class="text-right">${this.money(salesTotal)}</td>
              <td class="text-right"><span class="${marginCls}">%${marginPct.toFixed(1)}</span></td>
              <td class="text-right amount-cell">${this.money(salesTotal)}</td>
            </tr>`;
          } else {
            const descNote = (item.description ?? '').trim();
            html += `
            <tr class="${zebra}">
              <td>${catDot} ${escHtml(wgCell)}</td>
              <td class="cause-cell">${escHtml(causeCell)}</td>
              <td class="mahal-cell">${escHtml(mahalBolge)}</td>
              <td class="job-desc-cell">${formatJobDescriptionCell(item, { includeDescription: false })}</td>
              <td class="desc-cell">${descNote ? escHtml(descNote) : '—'}</td>
              <td class="text-center">${qty}</td>
              <td class="text-center unit-cell">${unit}</td>
              <td class="text-right">${unitPriceStr}</td>
              <td class="text-right amount-cell">${this.money(salesTotal)}</td>
            </tr>`;
          }
        }

        html += `
        <tr class="group-total-row">
          <td colspan="${subtotalColSpan}" class="text-right subtotal-label">${escHtml(pdfGroupTotalLabel(group.label, pdfGroupKind))}</td>
          <td class="text-right subtotal-amount">${this.money(groupSalesTotal)}</td>
        </tr>`;
      }
      return html;
    };

    /**
     * Üst kategori başlığı yok (hasar nedeni/iş grubu gibi yalnız toplam satırı).
     * Bina / Eşya (Emtia) ayrımı varken her kovadan sonra kategori toplamı basılır.
     */
    const appendCategorySection = (
      part: { code: string; items: ReportItem[] },
      withCategoryTotal: boolean,
    ): string => {
      if (part.items.length === 0) return '';
      let html = appendGroupedRows(part.items);
      if (withCategoryTotal) {
        const catTotal = part.items.reduce((s, i) => s + itemSalesTotal(i), 0);
        html += `
        <tr class="group-total-row category-total-row">
          <td colspan="${subtotalColSpan}" class="text-right subtotal-label">${escHtml(pdfCategoryTotalLabel(part.code))}</td>
          <td class="text-right subtotal-amount">${this.money(catTotal)}</td>
        </tr>`;
      }
      return html;
    };

    const extraColSpan = viewType === 'internal' ? 10 : 9;
    const extraHeadingRow = extraCostItems.length
      ? `<tr class="extra-cost-heading-row"><td colspan="${extraColSpan}">${EXTRA_REPAIR_COST_HEADING}</td></tr>`
      : '';
    const originalParts = partitionItemsByDamageCategory(originalCostItems);
    const extraParts = partitionItemsByDamageCategory(extraCostItems);
    const splitCategoriesInTable =
      originalParts.length + extraParts.length >= 2
      || originalParts.length >= 2
      || extraParts.length >= 2;
    const originalItemsHtml = originalParts
      .map((part) => appendCategorySection(part, splitCategoriesInTable))
      .join('');
    const extraItemsHtml = extraParts
      .map((part) => appendCategorySection(part, splitCategoriesInTable))
      .join('');
    const itemsHtml =
      originalItemsHtml || extraItemsHtml
        ? `${originalItemsHtml}${extraHeadingRow}${extraItemsHtml}`
        : '';

    const logoDataUrl = this.resolveLogoDataUrl();
    const generatedAt = new Date();
    const headerBrandHtml = logoDataUrl
      ? `<img class="header-logo" src="${logoDataUrl}" alt="Meridyen Assistance" />`
      : `<div class="header-brand">Meridyen Assistance</div>`;

    const approvalHistory = report.approvalHistory ?? [];
    const isHasarTespitPdf = pdfTitle === 'Hasar Tespit Raporu';
    const fileDistrict = toTitleCaseTR(report.claimFile?.propertyAddress?.district ?? '')?.trim() || '';
    /** Hasar Tespit: sabit tespitçi. Onarım: ilçe Network. */
    const inspectorWho = isHasarTespitPdf
      ? 'Mustafa Yufkayürek'
      : (fileDistrict ? `${fileDistrict} Network` : '');
    const fileOwnerWho = formatPersonName(
      report.claimFile?.assignedOfficeUser?.firstName,
      report.claimFile?.assignedOfficeUser?.lastName,
    );
    const fileOwnerTrail = approvalHistory.filter((entry) => {
      const who = formatPersonName(entry.user?.firstName, entry.user?.lastName);
      if (namesLooselyMatch(who, fileOwnerWho)) return true;
      return entry.action === 'pending_approval';
    });
    const approverTrail = approvalHistory.filter(
      (entry) => entry.action === 'approved' || entry.action === 'externally_approved',
    );
    const approverFromHistory = formatPersonName(
      approverTrail[approverTrail.length - 1]?.user?.firstName,
      approverTrail[approverTrail.length - 1]?.user?.lastName,
    );
    /** Hasar Tespit: Raporu Onaylayan yalnız onay geçmişinden dolar (eksper ofisi yedeği yok). */
    const expertOfficeWho = [
      report.expertOffice?.fullName,
      report.expertOffice?.companyName,
    ].map((v) => String(v ?? '').trim()).find(Boolean) || '';
    const approverWho = isHasarTespitPdf
      ? (approverFromHistory || '')
      : (approverFromHistory || expertOfficeWho);
    const signatureBoxHtml = (label: string, who: string, fallbackWhen: Date | string, trail: ApprovalHistoryEntry[]) => {
      const when = trail[trail.length - 1]?.createdAt ?? fallbackWhen;
      return `
  <div class="signature-box">
    <div class="signature-label">${escHtml(label)}</div>
    <div class="signature-name">${who ? escHtml(who) : '&nbsp;'}</div>
    <div class="signature-stamp-inline">Dijital imza izi · ${escHtml(fmtDateTime(when))}</div>
    <div class="signature-line"></div>
  </div>`;
    };
    const signatureSectionHtml = `
<div class="signature-section${isHasarTespitPdf ? ' signature-section-tespit' : ''}">
  ${signatureBoxHtml('Tespiti Yapan', inspectorWho, report.reportDate, [])}
  ${signatureBoxHtml('Dosya Sorumlusu', fileOwnerWho, report.createdAt ?? report.reportDate, fileOwnerTrail)}
  ${isHasarTespitPdf
    ? signatureBoxHtml(
        'Raporu Onaylayan',
        approverWho,
        report.createdAt ?? report.reportDate,
        approverTrail,
      )
    : ''}
</div>`;

    const showEsyaTotal = esyaItems.length > 0 || (report.goodsDamageTotal ?? 0) > 0;
    const showDemirbasTotal = demirbasItems.length > 0;
    const showBinaTotal = binaItems.length > 0 || (report.buildingDamageTotal ?? 0) > 0;
    const extraCategoryParts = categoryPartitions.filter(
      (p) => p.code !== 'bina' && p.code !== 'esya' && p.code !== 'demirbas',
    );
    const showSplitCategoryTotals = showPdfSplitCategoryTotals({
      binaCount: showBinaTotal ? 1 : 0,
      esyaCount: showEsyaTotal ? 1 : 0,
      demirbasCount: showDemirbasTotal ? 1 : 0,
      extraCount: extraCategoryParts.length,
    });
    const extraCostTotal = extraCostItems.reduce((s, i) => s + itemSalesTotal(i), 0);
    const extraCostBand = extraCostItems.length ? `
  <div class="repair-total-band">
    <div class="repair-total-label">${EXTRA_REPAIR_COST_TOTAL_LABEL}</div>
    <div class="repair-total-value">${this.money(extraCostTotal)}</div>
  </div>` : '';
    const extraCategoryBands = extraCategoryParts.map((part) => {
      const total = part.items.reduce((s, i) => s + itemSalesTotal(i), 0);
      return `
  <div class="repair-total-band">
    <div class="repair-total-label">${pdfCategoryTotalLabel(part.code)}</div>
    <div class="repair-total-value">${this.money(total)}</div>
  </div>`;
    }).join('');
    const categoryTotalBands = showSplitCategoryTotals ? `
  ${showBinaTotal ? `
  <div class="repair-total-band">
    <div class="repair-total-label">${pdfCategoryTotalLabel('bina')}</div>
    <div class="repair-total-value">${this.money(binaTotal || report.buildingDamageTotal)}</div>
  </div>` : ''}
  ${showEsyaTotal ? `
  <div class="repair-total-band">
    <div class="repair-total-label">${pdfCategoryTotalLabel('esya')}</div>
    <div class="repair-total-value">${this.money(esyaTotal || report.goodsDamageTotal)}</div>
  </div>` : ''}
  ${showDemirbasTotal ? `
  <div class="repair-total-band">
    <div class="repair-total-label">${pdfCategoryTotalLabel('demirbas')}</div>
    <div class="repair-total-value">${this.money(demirbasTotal)}</div>
  </div>` : ''}
  ${extraCategoryBands}` : '';
    const externalTotalsHtml = `
<div class="repair-totals-stack">
  ${categoryTotalBands}
  ${extraCostBand}
  <div class="repair-total-band repair-total-band-grand">
    <div class="repair-total-label">${PDF_GRAND_TOTAL_LABEL}</div>
    <div class="repair-total-value">${this.money(computedSalesAmount)}</div>
  </div>
</div>`;

    // Legal notes
    const legalLines: string[] = report.legalNotes
      ? report.legalNotes.split('\n').filter((l) => l.trim())
      : LEGAL_NOTES_DEFAULT;

    const legalHtml = legalLines
      .map((line, i) => `<li><span class="legal-num">${i + 1}.</span> ${escHtml(line)}</li>`)
      .join('');

    const damageCauseSummaryHtml = report.reportType === 'multi' && (report.damageTypes?.length ?? 0) > 0 ? `
<div class="section-header" style="margin-top:14px;">Hasar Nedeni Bazlı Özet</div>
<table class="damage-summary-table">
  <thead>
    <tr>
      <th>Hasar Nedeni</th>
      ${viewType === 'internal' ? '<th class="text-right">Maliyet</th>' : ''}
      <th class="text-right">Tutar</th>
      ${viewType === 'internal' ? '<th class="text-right">Kâr</th><th class="text-right">Marj%</th>' : ''}
    </tr>
  </thead>
  <tbody>
    ${(report.damageTypes ?? []).map((dt) => {
      const dtItems = (report.items ?? []).filter((i) => itemMatchesRepairDamageType(i, dt));
      const dtSales = dtItems.reduce((s, i) => s + itemSalesTotal(i), 0);
      const dtSupplier = dtItems.reduce((s, i) => s + itemSupplierTotal(i), 0);
      const dtMargin = dtSales > 0 ? ((dtSales - dtSupplier) / dtSales) * 100 : 0;
      const mCls = dtMargin >= 20 ? 'margin-ok' : dtMargin >= 10 ? 'margin-mid' : 'margin-low';
      return `<tr>
        <td>${escHtml(dt.damageTypeName)}</td>
        ${viewType === 'internal' ? `<td class="text-right">${this.money(dtSupplier)}</td>` : ''}
        <td class="text-right" style="font-weight:600;">${this.money(dtSales)}</td>
        ${viewType === 'internal' ? `<td class="text-right">${this.money(dtSales - dtSupplier)}</td><td class="text-right"><span class="${mCls}">%${dtMargin.toFixed(1)}</span></td>` : ''}
      </tr>`;
    }).join('')}
  </tbody>
</table>
` : '';

    // QR Code URL (doğrulama) — inline görüntü; harici qrserver kullanılmaz
    const verifyUrl = `${appUrl}/onay/${report.reportNo}`;
    const qrMarkup = renderReportQrMarkup(verifyUrl);
    if (!qrMarkup) {
      this.logger.warn(`Rapor karekodu üretilemedi: ${verifyUrl}`);
    }

    const extCols = allocateExternalColWidths(allItems);
    const tableHeaderInternal = `
      <tr>
        <th style="width:10%">İş Grubu</th>
        <th style="width:10%">Hasar Nedeni</th>
        <th style="width:10%">Mahal/Bölge</th>
        <th style="width:26%">İşin Tanımı</th>
        <th style="width:5%" class="th-num">Miktar</th>
        <th style="width:7%" class="th-num">Birim</th>
        <th style="width:8%" class="th-num">Tlr. Fiyat</th>
        <th style="width:9%" class="th-num">Satış Fiyatı</th>
        <th style="width:5%" class="th-num">Marj</th>
        <th style="width:10%" class="th-num">Bedel</th>
      </tr>`;

    const tableHeaderExternal = `
      <tr>
        <th style="width:${extCols.group}%">İş Grubu</th>
        <th style="width:${extCols.cause}%">Hasar Nedeni</th>
        <th style="width:${extCols.mahal}%">Mahal/Bölge</th>
        <th style="width:${extCols.job}%">İşin Tanımı</th>
        <th style="width:${extCols.desc}%">Açıklama</th>
        <th style="width:${extCols.qty}%" class="th-num">Miktar</th>
        <th style="width:${extCols.unit}%" class="th-num">Birim</th>
        <th style="width:${extCols.price}%" class="th-num">Birim Fiyat</th>
        <th style="width:${extCols.amount}%" class="th-num">Bedel</th>
      </tr>`;

    // Tespit resimleri — rapor eki: tüm kayıtlar, satırda 3; data URI (HTTP kaybı yok)
    const attachmentImages = report.images ?? [];
    let photoGalleryHtml = '';
    if (attachmentImages.length > 0) {
      const photoRows = chunkPhotoRows(attachmentImages, 3);
      const rowsHtml = photoRows.map((row) => {
        const cells = [0, 1, 2].map((idx) => {
          const img = row[idx];
          if (!img) return '<td class="photo-cell photo-cell-empty"></td>';
          const caption = (img.caption ?? '').trim();
          const alt = caption || 'Tespit';
          const src = img.dataUrl?.trim() || '';
          // PDF okuyucuda tıklanınca tam boy açılır (data URL bağlantısı).
          const imgTag = src
            ? `<div class="photo-frame"><a class="photo-zoom-link" href="${src}" title="Büyütmek için tıklayın"><img src="${src}" class="photo-img" alt="${escHtml(alt)}"/></a></div>`
            : `<div class="photo-error">Fotoğraf yüklenemedi</div>`;
          const captionHtml = caption
            ? `<div class="photo-caption">${escHtml(caption)}</div>`
            : '';
          return `<td class="photo-cell">${imgTag}${captionHtml}</td>`;
        }).join('');
        return `<tr>${cells}</tr>`;
      }).join('');

      photoGalleryHtml = `
        <div class="appendix-block photo-appendix">
        <div class="section-header">Tespit Resimleri (Rapor Eki)</div>
        <p class="photo-zoom-hint">Detaylı inceleme için ilgili resme tıklayınız.</p>
        <table class="photo-gallery">
          ${rowsHtml}
        </table>
        </div>`;
    }

    // Metraj özeti eki — formül detayları ana tabloyu şişirmesin
    const metrajAppendixRows = allItems.flatMap((item) =>
      readMetrajEntriesPdf(item.metrajData).map((entry) => ({
        jobDescription: item.jobDescription,
        location: formatMahalBolge(item),
        entry,
      })),
    );
    let metrajAppendixHtml = '';
    if (metrajAppendixRows.length > 0) {
      const rowsHtml = metrajAppendixRows.map((row) => `
        <tr>
          <td>${escHtml(row.jobDescription)}</td>
          <td>${escHtml(row.location)}</td>
          <td>${escHtml(row.entry.room || '—')}</td>
          <td class="metraj-formula">${escHtml(row.entry.formula || row.entry.compact)}</td>
          <td class="text-right">${row.entry.area.toFixed(2)} m²</td>
        </tr>`).join('');
      metrajAppendixHtml = `
        <div class="appendix-block">
        <div class="section-header">Metraj Özeti (Rapor Eki)</div>
        <table class="metraj-appendix-table">
          <thead>
            <tr>
              <th style="width:22%">İş Tanımı</th>
              <th style="width:18%">Mahal/Bölge</th>
              <th style="width:12%">Oda</th>
              <th style="width:36%">Hesap</th>
              <th style="width:12%" class="text-right">Alan</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        </div>`;
    }

    return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }

  @page { size: A4; margin: 0; }

  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9.5pt;
    color: #1a202c;
    background: white;
    line-height: 1.4;
  }

  /* Kullanım işareti gövdede (fotoğraf üstünde) yok; başlık + sayfa altı. */

  /* ── Header ── */
  .report-header {
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    padding: 12px 22px;
    border-radius: 4px 4px 0 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .header-logo {
    height: 72px;
    width: auto;
    max-width: 260px;
    object-fit: contain;
    display: block;
    flex-shrink: 0;
    background: transparent;
  }

  .mahal-cell,
  .cause-cell {
    white-space: normal;
    word-break: normal;
    overflow-wrap: anywhere;
    line-height: 1.25;
  }

  .job-desc-cell,
  .desc-cell {
    white-space: normal;
    word-break: normal;
    overflow-wrap: anywhere;
    line-height: 1.3;
    vertical-align: top;
  }

  .header-brand {
    font-size: 9pt;
    font-weight: 600;
    color: #64748b;
    letter-spacing: 0.5px;
  }

  .header-title-block {
    flex: 1;
    text-align: right;
    min-width: 0;
  }

  .header-title {
    font-size: 13pt;
    font-weight: 800;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #1e293b;
    line-height: 1.25;
  }

  .header-usage-badge {
    display: inline-block;
    margin-top: 4px;
    border-radius: 3px;
    padding: 1px 10px;
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 0.6px;
  }
  .header-usage-draft {
    background: #fef3c7;
    color: #b45309;
  }
  .header-usage-internal {
    background: #eef2ff;
    color: #4338ca;
  }
  .header-usage-external {
    background: #ecfdf5;
    color: #047857;
  }

  .header-date {
    margin-top: 8px;
    font-size: 9pt;
    font-weight: 600;
    color: #1e293b;
    white-space: nowrap;
  }

  .header-date-label {
    font-size: 7.5pt;
    color: #64748b;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    margin-right: 8px;
  }

  .category-header-row td,
  .category-header {
    background: #e2e8f0;
    color: #0f172a;
    font-size: 9pt;
    font-weight: 800;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    padding: 7px 10px;
  }

  .category-total-row td {
    background: #f1f5f9;
    border-top: 2px solid #94a3b8;
    border-bottom: 2px solid #94a3b8;
    padding: 6px 10px;
  }

  .category-total-label {
    font-size: 8.5pt;
    font-weight: 700;
    color: #334155;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }

  .category-total-amount {
    font-size: 10pt;
    font-weight: 800;
    color: #0f172a;
    white-space: nowrap;
  }

  /* ── Info Block ── */
  .info-block {
    border: 1px solid #e2e8f0;
    border-top: none;
    padding: 8px 22px;
    background: #f8fafc;
  }

  .info-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0;
  }

  /* Kimlik: 2 kolon × 4 satır; adres telefonun altında, 2 satır yer kaplar — kolonlar kaymaz */
  .info-id-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 18px;
    align-items: start;
  }

  .info-field {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr);
    align-items: start;
    gap: 2px 8px;
    padding: 4px 0;
    border-bottom: 1px solid #e9edf2;
    min-width: 0;
  }

  .info-field-address {
    grid-row: span 2;
    align-self: stretch;
  }

  .info-row {
    display: grid;
    grid-template-columns: 130px 1fr;
    align-items: start;
    padding: 3px 12px 3px 0;
    border-bottom: 1px solid #e9edf2;
  }

  .info-row:last-child {
    border-bottom: none;
  }

  .info-row-full {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: 130px 1fr;
    align-items: start;
    padding: 3px 0;
    border-bottom: 1px solid #e9edf2;
  }

  .info-row-full:last-child {
    border-bottom: none;
  }

  .info-label {
    font-size: 7.5pt;
    color: #64748b;
    font-weight: 600;
    letter-spacing: 0.2px;
    line-height: 1.3;
  }

  .info-value {
    font-size: 9pt;
    font-weight: 600;
    color: #1e293b;
    word-break: break-word;
    overflow-wrap: break-word;
    line-height: 1.35;
    min-width: 0;
  }

  .info-field-address .info-value {
    line-height: 1.4;
  }

  /* ── Section Headers ── */
  .section-header {
    background: #f8fafc;
    color: #374151;
    padding: 5px 14px;
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    margin-top: 14px;
    border-top: 2px solid #cbd5e1;
    border-bottom: 1px solid #e2e8f0;
    break-after: avoid;
    page-break-after: avoid;
  }

  .extra-cost-heading-row td {
    background: #f8fafc;
    color: #334155;
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 0.2px;
    padding: 8px 10px;
    border-top: 2px solid #cbd5e1;
    border-bottom: 1px solid #e2e8f0;
  }

  /* ── Findings ── */
  .findings-box {
    border: 1px solid #e2e8f0;
    border-top: none;
    padding: 12px 14px;
    background: #fffbf5;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .findings-lead {
    font-size: 10pt;
    font-weight: 700;
    font-style: italic;
    color: #1e293b;
    margin-bottom: 6px;
  }

  .findings-text {
    font-size: 10pt;
    font-weight: 500;
    font-style: normal;
    color: #374151;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: break-word;
    word-break: normal;
  }

  /* ── Items Table ── */
  .items-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 0;
    font-size: 8.5pt;
    border: 1px solid #e2e8f0;
    border-top: none;
    table-layout: fixed;
    word-break: normal;
  }

  .items-table thead tr {
    background: #f1f5f9;
    color: #374151;
  }

  .items-table thead th {
    padding: 6px 4px;
    font-weight: 700;
    font-size: 7.5pt;
    text-align: center;
    vertical-align: middle;
    letter-spacing: 0;
    white-space: normal;
    line-height: 1.15;
    word-break: keep-all;
    border-right: 1px solid #cbd5e1;
    border-bottom: 2px solid #cbd5e1;
  }

  .items-table thead th.th-num {
    white-space: nowrap;
  }

  .items-table thead th:last-child { border-right: none; }

  /* Zebra striping */
  .row-even td { background: #ffffff; }
  .row-odd td { background: #f8fafc; }

  .items-table td {
    padding: 4px 5px;
    border-right: 1px solid #e8ecf0;
    border-bottom: 1px solid #f0f4f8;
    vertical-align: middle;
    overflow-wrap: break-word;
    word-break: normal;
  }

  .items-table td.text-center,
  .items-table td.text-right {
    white-space: nowrap;
    overflow-wrap: normal;
    word-break: keep-all;
  }

  /* Birim (Maktuen vb.) komşu hücreye taşmasın */
  .items-table td.unit-cell {
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: break-word;
    max-width: 3.2rem;
    font-size: 7.5pt;
    line-height: 1.25;
    padding-left: 3px;
    padding-right: 3px;
  }

  .items-table td:last-child { border-right: none; }

  .item-desc {
    font-size: 7.5pt;
    color: #64748b;
    font-style: italic;
  }

  .item-metraj {
    font-size: 7pt;
    color: #475569;
    font-weight: 500;
    font-style: normal;
  }

  /* ── Feature 7: Kategori renk noktalari ── */
  .cat-dot {
    font-size: 7pt;
    margin-right: 3px;
  }
  .cat-dot-bina { color: #3b82f6; }
  .cat-dot-esya { color: #22c55e; }
  .cat-dot-mm { color: #d97706; }

  /* Group header row */
  .group-header-row td.group-header {
    background: #f8fafc;
    color: #374151;
    font-weight: 700;
    font-size: 8.5pt;
    padding: 5px 12px;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1px solid #e2e8f0;
    letter-spacing: 0.4px;
    text-transform: uppercase;
  }

  /* Group total row */
  .group-total-row td {
    background: #f1f5f9 !important;
    border-top: 1.5px solid #cbd5e1;
    border-bottom: 2px solid #cbd5e1;
    font-weight: 600;
    font-size: 9pt;
    color: #374151;
  }
  .group-total-row {
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .category-total-row td {
    background: #e8eef5 !important;
  }

  .subtotal-label { color: #475569; font-style: italic; }
  .subtotal-amount { color: #374151; font-weight: 700; font-style: italic; }

  .amount-cell { font-weight: 600; color: #374151; white-space: nowrap; word-break: keep-all; overflow: visible; }

  .margin-ok { color: #16a34a; font-weight: 600; }
  .margin-mid { color: #d97706; font-weight: 600; }
  .margin-low { color: #dc2626; font-weight: 600; }

  .text-center { text-align: center; white-space: nowrap; word-break: keep-all; }
  .text-right { text-align: right; white-space: nowrap; word-break: keep-all; }

  /* ── Totals ── */
  .totals-section {
    border: 1px solid #e2e8f0;
    border-top: 2px solid #cbd5e1;
    padding: 14px 20px;
    margin-top: 14px;
    background: #f8fafc;
  }

  .totals-grid {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 6px 24px;
    max-width: 420px;
    margin-left: auto;
  }

  .total-row {
    display: contents;
  }

  .total-label {
    font-size: 9.5pt;
    color: #374151;
    font-weight: 500;
    text-align: right;
    padding: 4px 0;
    border-top: 1px solid #e2e8f0;
  }

  .total-amount {
    font-size: 10pt;
    font-weight: 700;
    color: #374151;
    text-align: right;
    padding: 4px 0;
    border-top: 1px solid #e2e8f0;
    white-space: nowrap;
  }

  .grand-total-label {
    font-size: 11pt;
    font-weight: 800;
    color: #1e293b;
    text-align: right;
    padding: 8px 0 4px;
    border-top: 2px solid #94a3b8;
    margin-top: 4px;
  }

  .grand-total-amount {
    font-size: 12pt;
    font-weight: 800;
    color: #1e293b;
    text-align: right;
    padding: 8px 0 4px;
    border-top: 2px solid #94a3b8;
    margin-top: 4px;
    white-space: nowrap;
  }

  /* ── Onarım / bina toplam bantları ── */
  .repair-totals-stack {
    margin-top: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .repair-total-band {
    border: 1px solid #e2e8f0;
    border-top: 2px solid #cbd5e1;
    padding: 12px 20px;
    background: #f8fafc;
    text-align: center;
  }

  .repair-total-band-grand {
    background: #eef2ff;
    border-top-color: #64748b;
  }

  .repair-total-label {
    font-size: 9pt;
    font-weight: 600;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }

  .repair-total-value {
    font-size: 13pt;
    font-weight: 800;
    color: #1e293b;
    letter-spacing: 0.5px;
  }

  .approval-trail-section {
    margin-top: 14px;
    padding: 12px 16px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 3px solid #64748b;
  }

  .approval-trail-title {
    font-size: 8.5pt;
    font-weight: 700;
    color: #374151;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 8px;
  }

  .approval-trail-list {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .approval-trail-list li {
    font-size: 8pt;
    color: #334155;
    line-height: 1.45;
    padding: 5px 0;
    border-bottom: 1px dashed #e5e7eb;
  }

  .approval-trail-list li:last-child { border-bottom: none; }

  .approval-trail-step {
    font-weight: 700;
    color: #475569;
    margin-right: 4px;
  }

  .approval-trail-meta {
    color: #64748b;
    margin-right: 8px;
  }

  .approval-trail-who {
    font-weight: 600;
    color: #1e293b;
    margin-right: 8px;
  }

  .approval-trail-action {
    display: inline-block;
    background: #e2e8f0;
    color: #334155;
    border-radius: 999px;
    padding: 1px 8px;
    font-size: 7.5pt;
    font-weight: 700;
  }

  .approval-trail-reason {
    margin-top: 2px;
    margin-left: 16px;
    color: #b91c1c;
    font-style: italic;
  }

  /* ── Legal Notes ── */
  .legal-section {
    margin-top: 14px;
    padding: 12px 16px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 3px solid #cbd5e1;
    page-break-before: auto;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .legal-title {
    font-size: 8.5pt;
    font-weight: 700;
    color: #374151;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 8px;
  }

  .legal-list {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .legal-list li {
    font-size: 8pt;
    color: #4b5563;
    line-height: 1.5;
    padding: 2.5px 0;
    border-bottom: 1px dashed #e5e7eb;
    word-break: break-word;
  }

  .legal-list li:last-child { border-bottom: none; }

  .legal-num {
    font-weight: 700;
    color: #475569;
    margin-right: 3px;
  }

  /* ── Signatures ── */
  .signature-section {
    display: flex;
    justify-content: space-around;
    gap: 24px;
    margin-top: 16px;
    padding-top: 12px;
    border-top: 2px solid #e2e8f0;
    page-break-inside: avoid;
  }

  .signature-section-tespit {
    gap: 16px;
  }

  .signature-section-tespit .signature-box {
    max-width: 220px;
  }

  .signature-box {
    flex: 1;
    text-align: center;
    max-width: 280px;
  }

  .signature-label {
    font-size: 8.5pt;
    font-weight: 700;
    color: #374151;
    margin-bottom: 10px;
  }

  .signature-name {
    font-size: 9pt;
    font-weight: 600;
    color: #1e293b;
    min-height: 14px;
    margin-bottom: 6px;
  }

  .signature-stamp-inline {
    font-size: 7.5pt;
    color: #64748b;
    white-space: nowrap;
    margin: 0 auto 8px;
  }

  .signature-line {
    border-top: 1.5px solid #374151;
    width: 80%;
    margin: 0 auto 6px;
  }

  /* ── Footer ── */
  .report-footer {
    margin-top: 14px;
    padding: 12px 16px;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    border-radius: 0 0 4px 4px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: end;
    column-gap: 12px;
    page-break-inside: avoid;
    break-inside: avoid;
  }

  .footer-generated {
    flex: 1;
    font-size: 7.5pt;
    color: #64748b;
    text-align: left;
    line-height: 1.35;
  }

  .footer-affiliation {
    flex: 1;
    font-size: 7.5pt;
    color: #475569;
    text-align: right;
    font-weight: 600;
    line-height: 1.35;
  }

  .qr-area {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .qr-code {
    padding: 3px;
    border: 1px solid #e2e8f0;
    border-radius: 4px;
    background: white;
  }

  .qr-code svg,
  .qr-code .qr-img {
    width: 64px;
    height: 64px;
    display: block;
  }

  .qr-label {
    font-size: 7pt;
    color: #64748b;
    text-align: center;
  }

  /* ── Damage type summary ── */
  .damage-summary-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 0;
    font-size: 9pt;
    border: 1px solid #e2e8f0;
    border-top: none;
  }

  .damage-summary-table thead tr { background: #f1f5f9; color: #374151; }
  .damage-summary-table thead th { padding: 6px 10px; font-weight: 600; text-align: left; }
  .damage-summary-table thead th.text-right { text-align: right; }
  .damage-summary-table tbody td { padding: 5px 10px; border-bottom: 1px solid #f0f4f8; }
  .damage-summary-table tbody tr:nth-child(even) td { background: #f8fafc; }

  /* ── Metraj özeti eki ── */
  .metraj-appendix-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 8px;
    font-size: 8.5pt;
    border: 1px solid #e2e8f0;
  }
  .metraj-appendix-table thead tr { background: #f1f5f9; color: #374151; }
  .metraj-appendix-table thead th {
    padding: 6px 8px;
    font-weight: 600;
    text-align: left;
    border-bottom: 1px solid #e2e8f0;
  }
  .metraj-appendix-table thead th.text-right { text-align: right; }
  .metraj-appendix-table tbody td {
    padding: 5px 8px;
    border-bottom: 1px solid #f0f4f8;
    vertical-align: top;
  }
  .metraj-appendix-table tbody tr:nth-child(even) td { background: #f8fafc; }
  .metraj-appendix-table .metraj-formula {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 7.5pt;
    color: #475569;
  }

  /* ── Tespit resimleri eki: 3 sütun; başlık yalnız kalmaz; satır bölünmez ── */
  .appendix-block {
    break-before: auto;
    page-break-before: auto;
    margin-top: 12px;
  }

  .photo-appendix {
    break-before: page;
    page-break-before: always;
    margin-top: 0;
  }

  .photo-appendix .section-header {
    break-after: avoid;
    page-break-after: avoid;
  }

  .photo-zoom-hint {
    margin: 0;
    padding: 8px 10px 6px;
    border: 1px solid #e2e8f0;
    border-top: none;
    border-bottom: none;
    background: #f8fafc;
    color: #334155;
    font-size: 9pt;
    font-weight: 600;
    line-height: 1.45;
    text-align: center;
    break-after: avoid;
    page-break-after: avoid;
  }

  .photo-gallery {
    width: 100%;
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 8px;
    padding: 4px 6px 8px;
    border: 1px solid #e2e8f0;
    border-top: none;
    background: #fafafa;
    break-inside: auto;
    page-break-inside: auto;
  }

  .photo-gallery tr {
    break-inside: avoid;
    page-break-inside: avoid;
    break-before: auto;
  }

  .photo-cell {
    width: 33.33%;
    vertical-align: top;
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 4px;
    overflow: hidden;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .photo-cell-empty {
    background: transparent;
    border: none;
  }

  .photo-zoom-link {
    display: block;
    text-decoration: none;
    cursor: zoom-in;
  }
  .photo-frame {
    width: 100%;
    aspect-ratio: 4 / 3;
    background: #f8fafc;
    overflow: hidden;
  }

  .photo-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center;
    display: block;
  }

  .photo-error {
    width: 100%;
    aspect-ratio: 4 / 3;
    background: #f1f5f9;
    color: #94a3b8;
    font-size: 8pt;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .photo-caption {
    font-size: 7.5pt;
    color: #475569;
    text-align: center;
    padding: 4px 8px;
    width: 100%;
    border-top: 1px solid #e2e8f0;
    background: #f8fafc;
    word-break: break-word;
  }

  /* ── Page break: zorunlu boş sayfa yok; ekler akışla yerleşir ── */
  .page-break { page-break-before: auto; }

  /* Print overrides */
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>

<!-- HEADER: logo + başlık + karekod (ilk sayfada görünür) -->
<div class="report-header">
  ${headerBrandHtml}
  <div class="header-title-block">
    <div class="header-title">${escHtml(pdfTitle)}</div>
    ${isDraft
      ? '<div class="header-usage-badge header-usage-draft">Taslak</div>'
      : viewType === 'internal'
        ? '<div class="header-usage-badge header-usage-internal">İç Kullanım</div>'
        : '<div class="header-usage-badge header-usage-external">Dış Kullanım</div>'}
    <div class="header-date"><span class="header-date-label">Tarih</span>${fmtDate(report.reportDate)}</div>
  </div>
  ${qrBlockHtml(qrMarkup)}
</div>

<!-- DOSYA BİLGİLERİ -->
<div class="info-block">
  <div class="info-id-grid">
    <div class="info-field">
      <span class="info-label">Eksper Ofisi</span>
      <span class="info-value">${dash(identity.expertCompany)}</span>
    </div>
    <div class="info-field">
      <span class="info-label">Sigortalı Ad Soyad</span>
      <span class="info-value">${dash(identity.insuredName)}</span>
    </div>
    <div class="info-field">
      <span class="info-label">Sigorta Şirketi</span>
      <span class="info-value">${dash(identity.insuranceCompany)}</span>
    </div>
    <div class="info-field">
      <span class="info-label">Sigortalı Telefon</span>
      <span class="info-value">${dash(identity.insuredPhone)}</span>
    </div>
    <div class="info-field">
      <span class="info-label">Dosya Numarası</span>
      <span class="info-value">${dash(identity.fileNo)}</span>
    </div>
    <div class="info-field info-field-address">
      <span class="info-label">Sigortalı Adres</span>
      <span class="info-value">${dash(identity.insuredAddress)}</span>
    </div>
    <div class="info-field">
      <span class="info-label">Dosya Konusu</span>
      <span class="info-value">${dash(identity.claimType)}</span>
    </div>
  </div>
  ${formatQuickRepairSummary(report) ? `
  <div class="info-row-full">
    <span class="info-label">Hızlı Onarım Türü</span>
    <span class="info-value">${escHtml(formatQuickRepairSummary(report))}</span>
  </div>` : ''}
</div>

<!-- FEATURE 6: REVİZYON BİLGİSİ -->
${revisionInfoHtml}

<!-- TESPİT BULGULARI — ekran ile birebir; adresten bağımsız çerçeve -->
<div class="section-header">${PDF_FINDINGS_SECTION_TITLE}</div>
<div class="findings-box">
  <div class="findings-lead">${PDF_FINDINGS_LEAD}</div>
  <div class="findings-text">${identity.findingsText ? escHtml(identity.findingsText) : '—'}</div>
</div>

<!-- ONARIM KALEMLERİ -->
<table class="items-table" style="margin-top:14px;border-top:2px solid #cbd5e1;">
  <thead>
    ${viewType === 'internal' ? tableHeaderInternal : tableHeaderExternal}
  </thead>
  <tbody>
    ${itemsHtml || `<tr><td colspan="${viewType === 'internal' ? 10 : 9}" style="text-align:center;padding:20px;color:#9ca3af;">Kalem Bulunmamaktadır</td></tr>`}
  </tbody>
</table>

${damageCauseSummaryHtml}

<!-- TOPLAMLAR -->
${viewType === 'external' ? externalTotalsHtml : `
<div class="totals-section">
  <div class="totals-grid">
    ${showSplitCategoryTotals && showBinaTotal ? `
    <div class="total-label">${pdfCategoryTotalLabel('bina')}</div>
    <div class="total-amount">${this.money(binaTotal || report.buildingDamageTotal)}</div>` : ''}
    ${showSplitCategoryTotals && showEsyaTotal ? `
    <div class="total-label">${pdfCategoryTotalLabel('esya')}</div>
    <div class="total-amount">${this.money(esyaTotal || report.goodsDamageTotal)}</div>` : ''}
    ${showSplitCategoryTotals && showDemirbasTotal ? `
    <div class="total-label">${pdfCategoryTotalLabel('demirbas')}</div>
    <div class="total-amount">${this.money(demirbasTotal)}</div>` : ''}
    ${showSplitCategoryTotals ? extraCategoryParts.map((part) => `
    <div class="total-label">${pdfCategoryTotalLabel(part.code)}</div>
    <div class="total-amount">${this.money(part.items.reduce((s, i) => s + itemSalesTotal(i), 0))}</div>`).join('') : ''}
    ${extraCostItems.length ? `
    <div class="total-label">${EXTRA_REPAIR_COST_TOTAL_LABEL}</div>
    <div class="total-amount">${this.money(extraCostTotal)}</div>` : ''}
    <div class="grand-total-label">${PDF_GRAND_TOTAL_LABEL}</div>
    <div class="grand-total-amount">${this.money(computedSalesAmount)}</div>
    <div class="total-label" style="margin-top:8px;color:#64748b;">Toplam Maliyet</div>
    <div class="total-amount" style="margin-top:8px;color:#64748b;">${this.money(computedSupplierCost)}</div>
    <div class="total-label" style="color:#64748b;">Brüt Kâr</div>
    <div class="total-amount" style="color:${computedGrossProfit >= 0 ? '#16a34a' : '#dc2626'};">${this.money(computedGrossProfit)}</div>
    <div class="total-label" style="color:#64748b;">Marj</div>
    <div class="total-amount" style="color:${computedGrossMarginPct >= 20 ? '#16a34a' : computedGrossMarginPct >= 10 ? '#d97706' : '#dc2626'};">%${computedGrossMarginPct.toFixed(1)}</div>
  </div>
</div>`}

<!-- İMZA ALANLARI -->
${signatureSectionHtml}

<!-- METRAJ ÖZETİ (RAPOR EKİ) -->
${metrajAppendixHtml}

<!-- TESPİT RESİMLERİ (RAPOR EKİ) -->
${photoGalleryHtml}

<!-- YASAL NOTLAR -->
<div class="legal-section">
  <div class="legal-title">Yasal Uyarılar Ve Açıklamalar</div>
  <ul class="legal-list">
    ${legalHtml}
  </ul>
</div>

<!-- FOOTER -->
<div class="report-footer">
  <div class="footer-generated">Pdf Oluşturma: ${escHtml(fmtDateTime(generatedAt))}<br/>${escHtml(isDraft ? 'Taslak' : viewType === 'internal' ? 'İç Kullanım' : 'Dış Kullanım')}</div>
  ${qrBlockHtml(qrMarkup)}
  <div class="footer-affiliation">Meridyen Assistance Safran Birleşik Hizmetler Yan Kuruluşudur</div>
</div>

</body>
</html>`;
  }
}
