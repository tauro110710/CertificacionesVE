import {
  Certification,
  CertificationTemplate,
  Client,
  ConversionRule,
  ExchangeRate,
  FirmSettings,
  IncomeLineItem,
  CERTIFICATION_TYPE_LABELS,
} from '../types';
import {
  formatDateSpanish,
  formatRate,
  formatUSD,
  formatVES,
  montoEnLetrasUSD,
  montoEnLetrasVES,
} from './numberToWords';

export function findRateForDate(rates: ExchangeRate[], targetDate: string): ExchangeRate {
  const sorted = [...rates].sort((a, b) => b.date.localeCompare(a.date));
  const exact = sorted.find((r) => r.date === targetDate);
  if (exact) return exact;

  // Buscar tasa más cercana anterior o igual
  const prior = sorted.find((r) => r.date <= targetDate);
  if (prior) return prior;

  // Fallback a la tasa más antigua disponible
  if (sorted.length > 0) return sorted[sorted.length - 1];

  // Sin tasas registradas no se inventa un valor de cambio: la aplicación debe
  // mostrar 0 y pedir al contador que sincronice o registre la tasa BCV.
  return {
    id: 'sin-tasa',
    date: targetDate,
    usdToVes: 0,
    source: 'Manual',
    notes: 'Sin tasa registrada',
  };
}

export function computeMonthsCount(start: string, end: string): number {
  if (!start || !end) return 1;
  const [sy, sm] = start.split('-').map(Number);
  const [ey, em] = end.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return 1;
  const diff = (ey - sy) * 12 + (em - sm) + 1;
  return Math.max(1, diff);
}

export function recalculateIncomeItems(
  items: IncomeLineItem[],
  rule: ConversionRule,
  rates: ExchangeRate[],
  periodEnd: string,
  issuanceDate: string
): {
  items: IncomeLineItem[];
  totalGrossUsd: number;
  totalGrossVes: number;
  totalDeductionsUsd: number;
  totalDeductionsVes: number;
  totalNetUsd: number;
  totalNetVes: number;
  appliedSummaryRate: number;
} {
  // Calcular tasa promedio del período si la regla es weighted_average
  // Se ordena explícitamente: la media ponderada tomaba "las 6 primeras" del
  // arreglo recibido, que no está garantizado que venga de más reciente a más
  // antigua.
  const periodRates = [...rates]
    .filter((r) => r.date <= periodEnd)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);
  const avgTableRate =
    periodRates.length > 0
      ? periodRates.reduce((acc, r) => acc + r.usdToVes, 0) / periodRates.length
      : findRateForDate(rates, issuanceDate).usdToVes;

  const updated = items.map((item) => {
    let rateToUse = item.appliedRate;
    let rateDateUsed = item.rateDate || item.date;

    if (rule === 'transaction_date') {
      const found = findRateForDate(rates, item.date);
      rateToUse = found.usdToVes;
      rateDateUsed = found.date;
    } else if (rule === 'period_end') {
      const found = findRateForDate(rates, periodEnd);
      rateToUse = found.usdToVes;
      rateDateUsed = found.date;
    } else if (rule === 'issuance_date') {
      const found = findRateForDate(rates, issuanceDate);
      rateToUse = found.usdToVes;
      rateDateUsed = found.date;
    } else if (rule === 'weighted_average') {
      rateToUse = Number(avgTableRate.toFixed(4));
      rateDateUsed = periodEnd;
    } else {
      rateToUse = item.appliedRate > 0 ? item.appliedRate : findRateForDate(rates, item.date).usdToVes;
    }

    const safeRate = Number.isFinite(rateToUse) && rateToUse > 0 ? rateToUse : 0;
    const orig = Number(item.originalAmount) || 0;
    const ded = Number(item.deductionAmount) || 0;

    let usdEq = 0;
    let vesEq = 0;
    let dedUsd = 0;
    let dedVes = 0;

    if (item.originalCurrency === 'USD') {
      usdEq = round2(orig);
      vesEq = round2(orig * safeRate);
      dedUsd = round2(ded);
      dedVes = round2(ded * safeRate);
    } else {
      vesEq = round2(orig);
      usdEq = safeRate > 0 ? round2(orig / safeRate) : 0;
      dedVes = round2(ded);
      dedUsd = safeRate > 0 ? round2(ded / safeRate) : 0;
    }

    return {
      ...item,
      appliedRate: Number(safeRate.toFixed(4)),
      rateDate: rateDateUsed,
      usdEquivalent: usdEq,
      vesEquivalent: vesEq,
      deductionUsd: dedUsd,
      deductionVes: dedVes,
    };
  });

  const totalGrossUsd = round2(updated.reduce((sum, i) => sum + i.usdEquivalent, 0));
  const totalGrossVes = round2(updated.reduce((sum, i) => sum + i.vesEquivalent, 0));
  const totalDeductionsUsd = round2(updated.reduce((sum, i) => sum + i.deductionUsd, 0));
  const totalDeductionsVes = round2(updated.reduce((sum, i) => sum + i.deductionVes, 0));
  const totalNetUsd = round2(Math.max(0, totalGrossUsd - totalDeductionsUsd));
  const totalNetVes = round2(Math.max(0, totalGrossVes - totalDeductionsVes));

  const appliedSummaryRate =
    totalGrossUsd > 0
      ? Number((totalGrossVes / totalGrossUsd).toFixed(4))
      : findRateForDate(rates, issuanceDate).usdToVes;

  return {
    items: updated,
    totalGrossUsd,
    totalGrossVes,
    totalDeductionsUsd,
    totalDeductionsVes,
    totalNetUsd,
    totalNetVes,
    appliedSummaryRate,
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function compileTemplateText(
  template: CertificationTemplate,
  cert: Certification,
  client: Client,
  settings: FirmSettings
): string {
  const docsResumen =
    cert.supportingDocuments.length > 0
      ? cert.supportingDocuments
          .map(
            (d) =>
              `${d.docType} N° ${d.referenceNumber || 'S/N'} de fecha ${formatDateSpanish(d.issueDate)} (${d.issuer})`
          )
          .join('; ')
      : 'documentación financiera y comprobantes suministrados por el solicitante';

  const repTexto =
    client.personType === 'juridica' && client.legalRepresentative
      ? `, representada legalmente por ${client.legalRepresentative} (${client.legalRepId || 'C.I. en expediente'})`
      : '';

  const vars: Record<string, string> = {
    '{{CONTADOR_NOMBRE}}': settings.accountantName,
    '{{CPC_NUMERO}}': settings.cpcNumber,
    '{{INPRE_NUMERO}}': settings.inpreNumber,
    '{{FIRMA_NOMBRE}}': settings.firmName,
    '{{CLIENTE_NOMBRE}}': client.name,
    '{{CLIENTE_IDENTIFICACION}}': client.taxId,
    '{{CLIENTE_REPRESENTANTE}}': repTexto,
    '{{CLIENTE_ACTIVIDAD}}': client.activity,
    '{{CLIENTE_DIRECCION}}': client.address,
    '{{TIPO_CERTIFICACION}}': CERTIFICATION_TYPE_LABELS[cert.type],
    '{{DESTINATARIO}}': cert.recipient || 'A quien pueda interesar',
    '{{PERIODO_DESDE}}': formatDateSpanish(cert.periodStart),
    '{{PERIODO_HASTA}}': formatDateSpanish(cert.periodEnd),
    '{{MESES_CANTIDAD}}': String(cert.monthsCount),
    '{{MONTO_BRUTO_USD}}': `USD ${formatUSD(cert.totalGrossUsd)}`,
    '{{MONTO_BRUTO_VES}}': `Bs. ${formatVES(cert.totalGrossVes)}`,
    '{{MONTO_NETO_USD}}': `USD ${formatUSD(cert.totalNetUsd)}`,
    '{{MONTO_NETO_VES}}': `Bs. ${formatVES(cert.totalNetVes)}`,
    '{{MONTO_LETRAS_USD}}': montoEnLetrasUSD(cert.totalNetUsd),
    '{{MONTO_LETRAS_VES}}': montoEnLetrasVES(cert.totalNetVes),
    '{{PROMEDIO_MENSUAL_USD}}': `USD ${formatUSD(cert.monthlyAverageUsd)}`,
    '{{PROMEDIO_MENSUAL_VES}}': `Bs. ${formatVES(cert.monthlyAverageVes)}`,
    '{{TASA_BCV}}': `Bs. ${formatRate(cert.appliedSummaryRate)} / USD`,
    '{{FECHA_EMISION}}': formatDateSpanish(cert.issuanceDate),
    '{{CIUDAD}}': cert.city || settings.city,
    '{{DOCUMENTOS_LISTA}}': docsResumen,
    '{{NORMATIVA}}': template.normativeRef,
  };

  let output = template.bodyTemplate;
  for (const [key, val] of Object.entries(vars)) {
    output = output.split(key).join(val);
  }
  return output;
}
