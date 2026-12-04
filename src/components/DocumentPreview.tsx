import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Certification,
  Client,
  FirmSettings,
  CERTIFICATION_TYPE_LABELS,
  CONVERSION_RULE_LABELS,
} from '../types';
import { CERTIFICATION_CATALOG_BY_CODE } from '../data/certificationCatalog';
import { formatDateSpanish, formatRate, formatUSD, formatVES } from '../utils/numberToWords';
import { buildStampSvgString } from '../utils/stampSvg';
import { buildFccpvEmblemSvg } from '../utils/fccpvEmblem';

interface DocumentPreviewProps {
  certification: Certification;
  client: Client;
  settings: FirmSettings;
}

export const DocumentPreview: React.FC<DocumentPreviewProps> = ({
  certification,
  client,
  settings,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const docNumber = certification.certificateNumber || certification.draftCode;

  useEffect(() => {
    // El QR es autónomo: no apunta a un sitio web ni a localhost.
    // La verificación se realiza dentro de Certificaciones VE, totalmente offline.
    const verifyPayload = certification.verificationCode;
    QRCode.toDataURL(verifyPayload, {
      width: 140,
      margin: 1,
      color: { dark: '#6b1028', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [certification.verificationCode]);

  const stampSvg = buildStampSvgString(
    settings.stampConfig,
    settings.accountantName,
    settings.cpcNumber
  );

  const emblemSvg = useMemo(() => buildFccpvEmblemSvg(), []);
  const mosaicDataUri = useMemo(() => {
    const tileSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="150" viewBox="0 0 140 150"><g transform="translate(26, 22) rotate(-18 44 50) scale(0.34)" opacity="0.085">${emblemSvg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g></svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(tileSvg)}")`;
  }, [emblemSvg]);

  const paragraphs = certification.draftBodyText
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="print-only-sheet bg-white border border-slate-200 rounded-md shadow-sm max-w-[820px] mx-auto text-slate-900 relative overflow-hidden">
      {/* Franja superior Tricolor Venezuela */}
      <div className="h-1.5 w-full grid grid-cols-3 relative z-20" aria-hidden="true">
        <div className="bg-[#FFCC00]" />
        <div className="bg-[#00247D]" />
        <div className="bg-[#CF142B]" />
      </div>

      {/* Fondo de agua en mosaico con logo oficial FCCPV */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0"
        style={{
          backgroundImage: mosaicDataUri,
          backgroundRepeat: 'repeat',
          backgroundSize: '140px 150px',
        }}
      />

      {certification.status !== 'emitida' && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 z-10 flex items-center justify-center opacity-[0.07] rotate-[-28deg]"
        >
          <span className="text-5xl md:text-6xl font-bold tracking-widest text-slate-900">
            {certification.status === 'anulada' ? 'ANULADO' : 'BORRADOR'}
          </span>
        </div>
      )}

      <div className="relative z-10 p-8 md:p-10">
        {/* Membrete */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-12 h-14 shrink-0 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: emblemSvg }}
            />
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-[#6b1028] uppercase leading-snug">
                {settings.firmName}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {settings.accountantName} · {settings.cpcNumber} · RIF {settings.firmRif}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {settings.address} · {settings.phone}
              </p>
            </div>
          </div>

          <div className="border border-slate-200 bg-slate-50/90 px-3.5 py-2 rounded text-right shrink-0">
            <p className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              N° de Control
            </p>
            <p className="font-mono-num text-sm font-semibold text-[#6b1028] mt-0.5">
              {docNumber}
            </p>
          </div>
        </div>

        {/* Título */}
        <div className="text-center my-6">
          <h2 className="text-base font-bold tracking-wide text-slate-900 uppercase">
            {certification.title}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {certification.catalogCode ? CERTIFICATION_CATALOG_BY_CODE[certification.catalogCode]?.name || 'Certificación especializada' : CERTIFICATION_TYPE_LABELS[certification.type]} · Normativa: {certification.normativeRef}
          </p>
        </div>

        {/* Destinatario */}
        <div className="mb-5 text-xs font-semibold text-slate-800">
          Señores:{' '}
          <span className="font-normal">
            {certification.recipient || 'A quien pueda interesar'}
          </span>
        </div>

        {/* Cuerpo legal */}
        <div className="font-serif-doc text-[13.5px] leading-[1.7] text-slate-800 space-y-3.5 text-justify">
          {paragraphs.length > 0 ? (
            paragraphs.map((p, idx) => <p key={idx}>{p}</p>)
          ) : (
            <p className="italic text-slate-400">
              Redacte el cuerpo de la certificación o compile desde una plantilla normativa en la pestaña Redacción.
            </p>
          )}
        </div>

        {/* Cuadro de ingresos solo aplica al flujo clásico; fichas especializadas muestran sus cálculos en el cuerpo. */}
        {!certification.catalogCode && (
        <div className="my-6 border border-slate-200 bg-slate-50/85 rounded p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-200 text-[11px] text-slate-600">
            <span>
              Período:{' '}
              <strong className="text-slate-900">
                {formatDateSpanish(certification.periodStart)}
              </strong>{' '}
              al{' '}
              <strong className="text-slate-900">
                {formatDateSpanish(certification.periodEnd)}
              </strong>{' '}
              ({certification.monthsCount} meses)
            </span>
            <span>Regla: {CONVERSION_RULE_LABELS[certification.conversionRule]}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-[11px] text-slate-500">Ingreso Neto Total (USD)</p>
              <p className="font-mono-num text-base font-semibold text-[#6b1028] mt-0.5">
                USD {formatUSD(certification.totalNetUsd)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Equivalente en Bolívares</p>
              <p className="font-mono-num text-base font-semibold text-[#6b1028] mt-0.5">
                Bs. {formatVES(certification.totalNetVes)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Promedio Mensual Neto</p>
              <p className="font-mono-num text-base font-semibold text-[#6b1028] mt-0.5">
                USD {formatUSD(certification.monthlyAverageUsd)}
              </p>
            </div>
          </div>
        </div>
        )}

        {/* Anexo I: Tabla de períodos */}
        {!certification.catalogCode && certification.incomeItems.length > 0 && (
          <div className="mb-6">
            <h3 className="text-[11px] font-bold tracking-wider text-[#6b1028] uppercase mb-2">
              Anexo I · Relación Detallada de Ingresos por Período
            </h3>
            <div className="border border-slate-200 rounded overflow-hidden bg-white/90">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#6b1028] text-white text-[10px] uppercase tracking-wider">
                    <th className="py-2 px-2.5 font-medium">Período</th>
                    <th className="py-2 px-2.5 font-medium">Concepto</th>
                    <th className="py-2 px-2.5 font-medium text-right">Tasa BCV</th>
                    <th className="py-2 px-2.5 font-medium text-right">Neto USD</th>
                    <th className="py-2 px-2.5 font-medium text-right">Neto Bs.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {certification.incomeItems.map((item) => (
                    <tr key={item.id} className="even:bg-slate-50/70">
                      <td className="py-1.5 px-2.5 text-slate-700 whitespace-nowrap">
                        {item.periodLabel}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-700">{item.concept}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        {formatRate(item.appliedRate)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-900 whitespace-nowrap">
                        {formatUSD(item.usdEquivalent - item.deductionUsd)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-900 whitespace-nowrap">
                        {formatVES(item.vesEquivalent - item.deductionVes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/90 font-semibold text-slate-900 border-t border-slate-300">
                    <td colSpan={3} className="py-2 px-2.5 text-right text-[11px] uppercase">
                      Total Neto Certificado
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono-num whitespace-nowrap">
                      USD {formatUSD(certification.totalNetUsd)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono-num whitespace-nowrap">
                      Bs. {formatVES(certification.totalNetVes)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Anexo II: Documentos probatorios */}
        {certification.supportingDocuments.length > 0 && (
          <div className="mb-6">
            <h3 className="text-[11px] font-bold tracking-wider text-[#6b1028] uppercase mb-1.5">
              Anexo II · Documentos Probatorios Verificados
            </h3>
            <ul className="text-[11.5px] text-slate-600 space-y-1">
              {certification.supportingDocuments.map((d) => (
                <li key={d.id} className="flex items-baseline gap-2">
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span>
                    <strong className="font-medium text-slate-800">{d.docType}</strong> (Ref.{' '}
                    <span className="font-mono-num">{d.referenceNumber || 'S/N'}</span> ·{' '}
                    {d.issueDate} · {d.issuer} · {d.currency} {formatUSD(d.amount)})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Cláusula de cierre */}
        {certification.closingClause && (
          <p className="font-serif-doc italic text-xs text-slate-600 leading-relaxed mb-8">
            {certification.closingClause}
          </p>
        )}

        {/* Firma, Sello y QR */}
        <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
          <div className="flex items-end gap-5">
            <div>
              <div className="h-16 flex items-end pb-1">
                {certification.includeSignature && settings.signatureDataUrl ? (
                  <img
                    src={settings.signatureDataUrl}
                    alt="Firma del Contador Público"
                    className="max-h-14 object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-[11px] italic text-slate-400">
                    {certification.includeSignature
                      ? 'Sin firma digital cargada'
                      : 'Firma omitida'}
                  </span>
                )}
              </div>
              <div className="border-t border-slate-400 pt-1.5 w-60">
                <p className="text-xs font-semibold text-slate-900">{settings.accountantName}</p>
                <p className="text-[11px] text-slate-600">
                  {settings.specialty} · {settings.cpcNumber}
                </p>
                <p className="text-[10.5px] text-slate-500 mt-0.5">
                  Titular: {client.name} ({client.taxId})
                </p>
              </div>
            </div>

            {certification.includeStamp && (
              <div className="shrink-0 flex items-center justify-center">
                {settings.stampConfig.customStampDataUrl ? (
                  <img
                    src={settings.stampConfig.customStampDataUrl}
                    alt="Sello del Contador"
                    className="max-h-24 max-w-28 object-contain opacity-90"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className="w-24 h-24 flex items-center justify-center opacity-90"
                    dangerouslySetInnerHTML={{ __html: stampSvg }}
                  />
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col items-center shrink-0">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="Código QR de Verificación"
                className="w-20 h-20 border border-slate-200 rounded p-0.5 bg-white"
                referrerPolicy="no-referrer"
              />
            )}
            <span className="font-mono-num text-[10px] font-semibold text-[#6b1028] mt-1">
              {certification.verificationCode}
            </span>
            <span className="text-[9.5px] text-slate-500">Verificación digital</span>
          </div>
        </div>

        {/* Pie de documento */}
        <div className="mt-6 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
          <span>
            Emitido el {formatDateSpanish(certification.issuanceDate)} en {certification.city}
          </span>
          <span className="font-mono-num">
            Folio {docNumber} · {certification.verificationCode}
          </span>
        </div>
      </div>
    </div>
  );
};
