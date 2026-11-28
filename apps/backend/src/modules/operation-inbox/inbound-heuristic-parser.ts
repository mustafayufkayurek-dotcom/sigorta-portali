import { InboundMessage } from '@prisma/client';
import {
  mapInboundCategoryToMeridyen,
  mapInboundLossTypeToMeridyen,
  parseRemedSubjectLine,
  sanitizeInboundPhone,
  findInsuredMobilePhoneInText,
  collectInboundPlainText,
  extractInboundFormFields,
  getInboundFormFieldValue,
  INBOUND_ADDRESS_FIELD_LABELS,
  INBOUND_INSURED_NAME_FIELD_LABELS,
  resolveInboundFileNo,
} from '@sigorta/shared';
import { extractSubjectHints } from './inbound-subject-parser';

export interface HeuristicExtractedFields {
  customerName?: string | null;
  phone?: string | null;
  policyNo?: string | null;
  fileNo?: string | null;
  fileNoWarning?: string | null;
  claimNo?: string | null;
  address?: string | null;
  lossType?: string | null;
  fileSubject?: string | null;
  insurer?: string | null;
  /** Formdaki İl / İlçe — adres satırında ilçe yokken yedek */
  cityHint?: string | null;
  districtHint?: string | null;
}

/** AI çıktısı yokken konu/gövdeden müşteri ve dosya ipuçları çıkarır. */
export function extractHeuristicFields(
  message: Pick<InboundMessage, 'subject' | 'bodyText' | 'bodyPreview' | 'bodyHtml'>,
): HeuristicExtractedFields {
  const textForFields = collectInboundPlainText({
    bodyText: message.bodyText,
    bodyHtml: message.bodyHtml,
    bodyPreview: message.bodyPreview,
  });
  const textForPhone = textForFields || (message.subject ? String(message.subject) : '');
  const fields = extractInboundFormFields(textForFields);
  const subjectHints = extractSubjectHints(message.subject);
  const remed = parseRemedSubjectLine(message.subject);

  const bodyLossType = getInboundFormFieldValue(fields, 'Hasar Şekli', 'Hasar Türü', 'Branş', 'Dosya Konusu');
  const subjectCategory = remed?.rawCategory;
  const fileSubject =
    mapInboundCategoryToMeridyen(subjectCategory)
    ?? mapInboundCategoryToMeridyen(bodyLossType);
  const lossType =
    mapInboundLossTypeToMeridyen(bodyLossType)
    ?? (fileSubject && subjectCategory ? mapInboundLossTypeToMeridyen(subjectCategory) : undefined);

  const phoneFromFields = sanitizeInboundPhone(
    getInboundFormFieldValue(
      fields,
      'İletişim No',
      'Telefon',
      'Cep Telefonu',
      'GSM',
      'Sigortalı Telefonu',
    ),
  );

  const policyNo = getInboundFormFieldValue(fields, 'Poliçe No') ?? subjectHints.policyNo ?? remed?.policyNo;
  const insurer = getInboundFormFieldValue(fields, 'Sigorta Şirketi');
  const rawFileNo = getInboundFormFieldValue(fields, 'Dosya No') ?? remed?.remedFileNo;
  const resolvedFileNo = resolveInboundFileNo({
    bodyFileNo: rawFileNo,
    insurer,
    subject: message.subject,
    policyNo,
    extraText: textForFields,
  });

  return {
    customerName:
      getInboundFormFieldValue(fields, ...INBOUND_INSURED_NAME_FIELD_LABELS)
      ?? remed?.customerName
      ?? undefined,
    phone: phoneFromFields ?? findInsuredMobilePhoneInText(textForPhone) ?? undefined,
    policyNo,
    fileNo: resolvedFileNo.fileNo ?? undefined,
    fileNoWarning: resolvedFileNo.warning ?? undefined,
    claimNo: getInboundFormFieldValue(fields, 'Referans No') ?? remed?.policyNo,
    address: getInboundFormFieldValue(fields, ...INBOUND_ADDRESS_FIELD_LABELS),
    lossType: lossType ?? undefined,
    fileSubject: fileSubject ?? undefined,
    insurer: insurer ?? undefined,
    cityHint: getInboundFormFieldValue(fields, 'İl', 'Şehir', 'Dosya İl', 'İl Adı') ?? undefined,
    districtHint:
      getInboundFormFieldValue(fields, 'İlçe', 'Dosya İlçe', 'İlçe Adı', 'İl / İlçe')
      ?? undefined,
  };
}
