import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  Certification,
  Client,
  FirmSettings,
  CERTIFICATION_TYPE_LABELS,
  CONVERSION_RULE_LABELS,
} from '../types';
import { formatDateSpanish, formatRate, formatUSD, formatVES } from './numberToWords';
import { renderStampToPngDataUrl } from './stampSvg';
import { renderFccpvWatermarkPng } from './fccpvEmblem';
import { CERTIFICATION_CATALOG_BY_CODE } from '../data/certificationCatalog';

function drawTricolorStripe(doc: jsPDF, pageWidth: number) {
  const thirdW = pageWidth / 3;
  doc.setFillColor(255, 204, 0);
  doc.rect(0, 0, thirdW, 2, 'F');
  doc.setFillColor(0, 36, 125);
  doc.rect(thirdW, 0, thirdW, 2, 'F');
  doc.setFillColor(207, 20, 43);
  doc.rect(thirdW * 2, 0, thirdW, 2, 'F');
}

function drawMosaicWatermarkOnPage(
  doc: jsPDF,
  watermarkPng: string,
  pageWidth: number,
  pageHeight: number
) {
  const tileW = 28;
  const tileH = 32;
  const stepX = 48;
  const stepY = 52;
  let row = 0;
  for (let y = 14; y < pageHeight - 10; y += stepY) {
    const offsetX = row % 2 === 0 ? 12 : 34;
    for (let x = offsetX; x < pageWidth - 12; x += stepX) {
      doc.addImage(watermarkPng, 'PNG', x, y, tileW, tileH);
    }
    row += 1;
  }
}

function drawStatusWatermark(
  doc: jsPDF,
  cert: Certification,
  pageWidth: number,
  pageHeight: number
) {
  if (cert.status === 'emitida') return;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(34);
  doc.setTextColor(232, 237, 244);
  doc.text(
    cert.status === 'anulada' ? 'DOCUMENTO ANULADO' : 'BORRADOR NO OFICIAL',
    pageWidth / 2,
    pageHeight / 2,
    { align: 'center', angle: 35 }
  );
}

export async function generateCertificationPdf(
  cert: Certification,
  client: Client,
  settings: FirmSettings
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4 mm
  const marginX = 20;
  const contentWidth = pageWidth - marginX * 2; // 175.9 mm
  const footerReserve = 20; // Bottom safe margin above footer line
  let y = 16;

  const docNumber = cert.certificateNumber || cert.draftCode;
  // El QR debe ser portable y verificable dentro de la instalación local: no incluye URLs.
  const verifyPayload = cert.verificationCode;

  const [qrDataUrl, watermarkTilePng, headerEmblemPng] = await Promise.all([
    QRCode.toDataURL(verifyPayload, {
      width: 180,
      margin: 1,
      color: { dark: '#0f2942', light: '#ffffff' },
    }),
    renderFccpvWatermarkPng(0.06),
    renderFccpvWatermarkPng(0.95),
  ]);

  const decoratePage = () => {
    drawMosaicWatermarkOnPage(doc, watermarkTilePng, pageWidth, pageHeight);
    drawTricolorStripe(doc, pageWidth);
    drawStatusWatermark(doc, cert, pageWidth, pageHeight);
  };

  const addNewPage = () => {
    doc.addPage();
    decoratePage();
    y = 18;
  };

  decoratePage();

  // --- MEMBRETE (sin superposiciones entre logo, firma y caja de folio) ---
  const folioBoxW = 46;
  const folioBoxX = pageWidth - marginX - folioBoxW;
  const folioBoxH = 16;

  // Logo Oficial FCCPV a la izquierda
  const logoW = 13;
  const logoH = 15;
  doc.addImage(headerEmblemPng, 'PNG', marginX, y, logoW, logoH);

  // Caja de Folio / Consecutivo arriba a la derecha
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(folioBoxX, y, folioBoxW, folioBoxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('N° CERTIFICACIÓN', folioBoxX + folioBoxW / 2, y + 5.2, { align: 'center' });
  doc.setFont('courier', 'bold');
  doc.setFontSize(docNumber.length > 14 ? 8 : 9.5);
  doc.setTextColor(15, 41, 66);
  doc.text(docNumber, folioBoxX + folioBoxW / 2, y + 11.5, {
    align: 'center',
    maxWidth: folioBoxW - 4,
  });

  // Datos de la firma contenidos estrictamente entre el logo y la caja de folio
  const textX = marginX + logoW + 3.5; // 36.5 mm
  const headerTextMaxW = folioBoxX - textX - 5; // ~108.4 mm
  let headerTextY = y + 3.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 41, 66);
  const firmNameLines: string[] = doc.splitTextToSize(
    settings.firmName.toUpperCase(),
    headerTextMaxW
  );
  doc.text(firmNameLines, textX, headerTextY);
  headerTextY += firmNameLines.length * 4.3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const accountantLine = `${settings.accountantName} · ${settings.cpcNumber} · RIF ${settings.firmRif}`;
  const accountantLines: string[] = doc.splitTextToSize(accountantLine, headerTextMaxW);
  doc.text(accountantLines, textX, headerTextY);
  headerTextY += accountantLines.length * 3.7;

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const addressLine = `${settings.address} · ${settings.phone}`;
  const addressLines: string[] = doc.splitTextToSize(addressLine, headerTextMaxW);
  doc.text(addressLines, textX, headerTextY);
  headerTextY += addressLines.length * 3.5;

  y = Math.max(headerTextY, y + logoH, y + folioBoxH) + 3.5;
  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  // --- TÍTULO PRINCIPAL ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  const titleLines: string[] = doc.splitTextToSize(cert.title.toUpperCase(), contentWidth);
  doc.text(titleLines, pageWidth / 2, y, { align: 'center' });
  y += titleLines.length * 5.2 + 0.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const subtitleLines: string[] = doc.splitTextToSize(
    `${cert.catalogCode ? CERTIFICATION_CATALOG_BY_CODE[cert.catalogCode]?.name || 'Certificación especializada' : CERTIFICATION_TYPE_LABELS[cert.type]} · Normativa: ${cert.normativeRef}`,
    contentWidth
  );
  doc.text(subtitleLines, pageWidth / 2, y, { align: 'center' });
  y += subtitleLines.length * 4 + 5;

  // --- DESTINATARIO ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  const recipientLines: string[] = doc.splitTextToSize(
    `Señores: ${cert.recipient || 'A quien pueda interesar'}`,
    contentWidth
  );
  doc.text(recipientLines, marginX, y);
  y += recipientLines.length * 4.4 + 3.5;

  // --- CUERPO FORMAL ---
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  const bodyParagraphs = cert.draftBodyText.split(/\n+/).filter((p) => p.trim().length > 0);
  for (const para of bodyParagraphs) {
    const lines: string[] = doc.splitTextToSize(para.trim(), contentWidth);
    for (const line of lines) {
      if (y + 5 > pageHeight - footerReserve) {
        addNewPage();
        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        doc.setTextColor(30, 41, 59);
      }
      doc.text(line, marginX, y);
      y += 4.7;
    }
    y += 3;
  }

  y += 2;

  // Las fichas PN/PJ usan resultados propios en el cuerpo; no mostrar el resumen de ingresos clásico.\n  if (!cert.catalogCode) {
  // Fichas especializadas ya presentan sus cálculos dentro del cuerpo redactado.
  // --- RESUMEN FINANCIERO CERTIFICADO ---
  const metaText = `Período: ${formatDateSpanish(cert.periodStart)} al ${formatDateSpanish(
    cert.periodEnd
  )} (${cert.monthsCount} meses) · Regla: ${CONVERSION_RULE_LABELS[cert.conversionRule]}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const metaLines: string[] = doc.splitTextToSize(metaText, contentWidth - 8);
  const summaryBoxH = 19.5 + metaLines.length * 3.8;

  if (y + summaryBoxH + 4 > pageHeight - footerReserve) {
    addNewPage();
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentWidth, summaryBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('RESUMEN FINANCIERO CERTIFICADO', marginX + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(metaLines, marginX + 4, y + 9.8);

  const metricsY = y + 10.5 + metaLines.length * 3.8;
  const innerW = contentWidth - 8;
  const colW = innerW / 3;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('INGRESO NETO TOTAL (USD)', marginX + 4, metricsY);
  doc.text('EQUIVALENTE EN BOLÍVARES', marginX + 4 + colW, metricsY);
  doc.text('PROMEDIO MENSUAL', marginX + 4 + colW * 2, metricsY);

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 41, 66);
  doc.text(`USD ${formatUSD(cert.totalNetUsd)}`, marginX + 4, metricsY + 4.8, {
    maxWidth: colW - 3,
  });
  doc.text(`Bs. ${formatVES(cert.totalNetVes)}`, marginX + 4 + colW, metricsY + 4.8, {
    maxWidth: colW - 3,
  });
  doc.text(`USD ${formatUSD(cert.monthlyAverageUsd)}/mes`, marginX + 4 + colW * 2, metricsY + 4.8, {
    maxWidth: colW - 3,
  });

  y += summaryBoxH + 7;
  }

  // --- ANEXO I: TABLA DE PERÍODOS ---
  const drawTableHeader = () => {
    doc.setFillColor(15, 41, 66);
    doc.rect(marginX, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text('PERÍODO', marginX + 2, y + 4.3);
    doc.text('CONCEPTO', marginX + 28, y + 4.3);
    doc.text('TASA BCV', marginX + 108, y + 4.3, { align: 'right' });
    doc.text('MONTO USD', marginX + 140, y + 4.3, { align: 'right' });
    doc.text('MONTO BS.', marginX + contentWidth - 2, y + 4.3, { align: 'right' });
    y += 6.5;
  };

  if (!cert.catalogCode && cert.incomeItems.length > 0) {
    if (y + 22 > pageHeight - footerReserve) {
      addNewPage();
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 41, 66);
    doc.text('ANEXO I · RELACIÓN DETALLADA DE INGRESOS POR PERÍODO', marginX, y);
    y += 4;

    drawTableHeader();

    for (let idx = 0; idx < cert.incomeItems.length; idx++) {
      const item = cert.incomeItems[idx];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const periodLines: string[] = doc.splitTextToSize(item.periodLabel, 24);
      const conceptLines: string[] = doc.splitTextToSize(item.concept, 56);
      const rowLines = Math.max(periodLines.length, conceptLines.length);
      const rowH = Math.max(6.2, rowLines * 3.6 + 2.4);

      if (y + rowH > pageHeight - footerReserve) {
        addNewPage();
        drawTableHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, rowH, 'F');
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(periodLines, marginX + 2, y + 4.1);
      doc.text(conceptLines, marginX + 28, y + 4.1);

      doc.setFont('courier', 'normal');
      doc.text(formatRate(item.appliedRate), marginX + 108, y + 4.1, { align: 'right' });
      doc.text(formatUSD(item.usdEquivalent - item.deductionUsd), marginX + 140, y + 4.1, {
        align: 'right',
      });
      doc.text(
        formatVES(item.vesEquivalent - item.deductionVes),
        marginX + contentWidth - 2,
        y + 4.1,
        { align: 'right' }
      );
      y += rowH;
    }

    if (y + 10 > pageHeight - footerReserve) {
      addNewPage();
    }

    doc.setDrawColor(15, 41, 66);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 4.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 41, 66);
    doc.text('TOTAL NETO CERTIFICADO', marginX + 2, y, { maxWidth: 96 });
    doc.setFont('courier', 'bold');
    doc.text(`USD ${formatUSD(cert.totalNetUsd)}`, marginX + 140, y, { align: 'right' });
    doc.text(`Bs. ${formatVES(cert.totalNetVes)}`, marginX + contentWidth - 2, y, {
      align: 'right',
    });
    y += 8;
  }

  // --- ANEXO II: DOCUMENTOS PROBATORIOS ---
  if (cert.supportingDocuments.length > 0) {
    if (y + 18 > pageHeight - footerReserve) {
      addNewPage();
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 41, 66);
    doc.text('ANEXO II · DOCUMENTOS PROBATORIOS VERIFICADOS', marginX, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    for (const d of cert.supportingDocuments) {
      const line = `• ${d.docType} · Ref. ${d.referenceNumber || 'S/N'} · Fecha: ${d.issueDate} · Emisor: ${d.issuer} (${d.currency} ${formatUSD(d.amount)})`;
      const wrapped: string[] = doc.splitTextToSize(line, contentWidth - 4);
      const itemH = wrapped.length * 3.9 + 1;
      if (y + itemH > pageHeight - footerReserve) {
        addNewPage();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(51, 65, 85);
      }
      doc.text(wrapped, marginX + 2, y);
      y += itemH;
    }
    y += 4;
  }

  // --- CLÁUSULA DE CIERRE ---
  if (cert.closingClause) {
    doc.setFont('times', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const closingLines: string[] = doc.splitTextToSize(cert.closingClause, contentWidth);
    const closingH = closingLines.length * 4.5 + 4;
    if (y + closingH > pageHeight - footerReserve) {
      addNewPage();
      doc.setFont('times', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
    }
    doc.text(closingLines, marginX, y);
    y += closingH;
  }

  // --- BLOQUE FINAL DE FIRMA, SELLO Y QR (3 columnas sin solapamientos) ---
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const sigColMaxW = 70; // Columna izquierda: 20..90 mm
  const accountantInfoLines: string[] = doc.splitTextToSize(
    `${settings.specialty} · ${settings.cpcNumber}`,
    sigColMaxW
  );
  const clientInfoLines: string[] = doc.splitTextToSize(
    `Cliente: ${client.name} (${client.taxId})`,
    sigColMaxW
  );
  const leftTextH = 25 + accountantInfoLines.length * 3.8 + clientInfoLines.length * 3.8;
  const sigBlockH = Math.max(38, leftTextH + 2);

  if (y + sigBlockH > pageHeight - footerReserve) {
    addNewPage();
  } else {
    y = Math.max(y + 4, pageHeight - footerReserve - sigBlockH);
  }

  // Columna 1: Firma + Datos del Contador
  if (cert.includeSignature && settings.signatureDataUrl) {
    try {
      doc.addImage(settings.signatureDataUrl, 'PNG', marginX + 2, y, 46, 17);
    } catch {
      // Ignore invalid image data
    }
  }

  doc.setDrawColor(100, 116, 139);
  doc.line(marginX, y + 19, marginX + sigColMaxW, y + 19);

  let sigTextY = y + 23.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  const signerNameLines: string[] = doc.splitTextToSize(settings.accountantName, sigColMaxW);
  doc.text(signerNameLines, marginX, sigTextY);
  sigTextY += signerNameLines.length * 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(accountantInfoLines, marginX, sigTextY);
  sigTextY += accountantInfoLines.length * 3.7;
  doc.text(clientInfoLines, marginX, sigTextY);

  // Columna 2: Sello profesional (separado entre x=96 y x=140 mm)
  if (cert.includeStamp) {
    try {
      const stampPng = await renderStampToPngDataUrl(
        settings.stampConfig,
        settings.accountantName,
        settings.cpcNumber
      );
      if (settings.stampConfig.shape === 'rectangular') {
        doc.addImage(stampPng, 'PNG', marginX + 76, y + 2, 42, 18.5);
      } else {
        doc.addImage(stampPng, 'PNG', marginX + 82, y, 26, 26);
      }
    } catch {
      // Ignore stamp render error
    }
  }

  // Columna 3: QR de verificación (x=171.9..195.9 mm)
  const qrSize = 24;
  const qrX = pageWidth - marginX - qrSize;
  const qrCenterX = qrX + qrSize / 2;
  doc.addImage(qrDataUrl, 'PNG', qrX, y, qrSize, qrSize);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 41, 66);
  doc.text(cert.verificationCode, qrCenterX, y + 27.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Código de verificación', qrCenterX, y + 31, { align: 'center' });

  // --- PIE DE PÁGINA EN TODAS LAS PÁGINAS ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Emitido el ${formatDateSpanish(cert.issuanceDate)} en ${cert.city} · Folio ${docNumber} · Verificación ${cert.verificationCode}`,
      marginX,
      pageHeight - 8.5,
      { maxWidth: contentWidth - 28 }
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  doc.save(`${docNumber}.pdf`);
}
