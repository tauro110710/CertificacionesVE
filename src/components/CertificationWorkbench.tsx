<MoneyInput disabled={isLocked || cert.conversionRule !== 'manual'} value={item.appliedRate} onChange={(value) => handleUpdateIncomeRow(item.id, { appliedRate: value })} className="ui-input w-24 px-2 py-1 text-xs font-mono-num text-right disabled:opacity-60" />import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  XCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  Certification,
  CertificationStatus,
  CertificationTemplate,
  CertificationType,
  Client,
  ConversionRule,
  CurrencyCode,
  DocumentVerificationStatus,
  ExchangeRate,
  FeePayment,
  FirmSettings,
  IncomeLineItem,
  PaymentMethod,
  SupportingDocType,
  SupportingDocument,
  CERTIFICATION_TYPE_LABELS,
  CONVERSION_RULE_LABELS,
  SUPPORTING_DOC_TYPES,
} from '../types';
import {
  compileTemplateText,
  computeMonthsCount,
  findRateForDate,
  recalculateIncomeItems,
  round2,
  parseMoneyInput,
  formatMoneyInput,
} from '../utils/calculations';
import {
  formatRate,
  formatUSD,
  formatVES,
  montoEnLetrasUSD,
  montoEnLetrasVES,
} from '../utils/numberToWords';
import { generateCertificationPdf } from '../utils/pdfGenerator';
import { generateCertificationDocx } from '../utils/docxGenerator';
import { DocumentPreview } from './DocumentPreview';
import { CertStatusText, FeeStatusText } from './StatusIndicator';
import { CERTIFICATION_CATALOG, validateCatalogData, calculateCatalogSummary } from '../data/certificationCatalog';
import { CatalogCertificationForm } from './CatalogCertificationForm';

interface WorkbenchProps {
  initialCertification: Certification;
  isNew: boolean;
  clients: Client[];
  rates: ExchangeRate[];
  templates: CertificationTemplate[];
  settings: FirmSettings;
  onSave: (cert: Certification, isNew: boolean) => Promise<Certification>;
  onIssue: (cert: Certification, isNew: boolean) => Promise<Certification>;
  onAnnul: (certId: string, reason: string) => Promise<Certification>;
  onDiscard: (certId: string) => Promise<void>;
  onLogReprint: (certId: string) => Promise<void>;
  onAddPayment: (
    certId: string,
    payment: Partial<FeePayment> & { markExempt?: boolean }
  ) => Promise<Certification>;
  onClose: () => void;
}

type EditorTab = 'datos' | 'ingresos' | 'documentos' | 'redaccion' | 'honorarios';

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const CertificationWorkbench: React.FC<WorkbenchProps> = ({
  initialCertification,
  isNew: initialIsNew,
  clients,
  rates,
  templates,
  settings,
  onSave,
  onIssue,
  onAnnul,
  onDiscard,
  onLogReprint,
  onAddPayment,
  onClose,
}) => {
  const [cert, setCert] = useState<Certification>(initialCertification);
  const [isNewRecord, setIsNewRecord] = useState(initialIsNew);
  const [activeTab, setActiveTab] = useState<EditorTab>('datos');
  const [showPreview, setShowPreview] = useState(true);
  const [isEditorFullscreen, setIsEditorFullscreen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showAnnulBox, setShowAnnulBox] = useState(false);
  const [annulReason, setAnnulReason] = useState('');

  useEffect(() => {
    if (!isEditorFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditorFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditorFullscreen]);

  const toggleEditorFullscreen = () => {
    setIsEditorFullscreen((prev) => {
      const next = !prev;
      if (next) {
        setActiveTab('redaccion');
      }
      return next;
    });
  };

  const [payAmountUsd, setPayAmountUsd] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Transferencia Bancaria');
  const [payRef, setPayRef] = useState('');

  const isLocked = cert.status === 'emitida' || cert.status === 'anulada';
  const currentClient = useMemo(
    () => clients.find((c) => c.id === cert.clientId) || clients[0],
    [clients, cert.clientId]
  );

  const matchingTemplates = useMemo(
    () => templates.filter((t) => t.type === cert.type),
    [templates, cert.type]
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    matchingTemplates[0]?.id || templates[0]?.id || ''
  );

  const applyRecalc = (
    nextItems: IncomeLineItem[],
    nextRule: ConversionRule,
    nextStart: string,
    nextEnd: string,
    nextIssuance: string
  ): Partial<Certification> => {
    const months = computeMonthsCount(nextStart, nextEnd);
    const calc = recalculateIncomeItems(nextItems, nextRule, rates, nextEnd, nextIssuance);
    return {
      incomeItems: calc.items,
      monthsCount: months,
      totalGrossUsd: calc.totalGrossUsd,
      totalGrossVes: calc.totalGrossVes,
      totalDeductionsUsd: calc.totalDeductionsUsd,
      totalDeductionsVes: calc.totalDeductionsVes,
      totalNetUsd: calc.totalNetUsd,
      totalNetVes: calc.totalNetVes,
      monthlyAverageUsd: round2(calc.totalNetUsd / months),
      monthlyAverageVes: round2(calc.totalNetVes / months),
      appliedSummaryRate: calc.appliedSummaryRate,
    };
  };

  const updateCertWithRecalc = (patch: Partial<Certification>) => {
    setCert((prev) => {
      const merged = { ...prev, ...patch };
      const calcPatch = applyRecalc(
        merged.incomeItems,
        merged.conversionRule,
        merged.periodStart,
        merged.periodEnd,
        merged.issuanceDate
      );
      return { ...merged, ...calcPatch };
    });
  };

  const handleTypeChange = (nextType: CertificationType) => {
    const tpl = templates.find((t) => t.type === nextType) || templates[0];
    if (tpl) setSelectedTemplateId(tpl.id);
    setCert((prev) => ({
      ...prev,
      type: nextType,
      catalogCode: undefined,
      catalogData: undefined,
      title: tpl ? tpl.headerTitle : prev.title,
      normativeRef: tpl ? tpl.normativeRef : prev.normativeRef,
    }));
  };

  const handleGenerateMonthlyRows = () => {
    if (!cert.periodStart || !cert.periodEnd) return;
    const [sy, sm] = cert.periodStart.split('-').map(Number);
    const [ey, em] = cert.periodEnd.split('-').map(Number);
    if (!sy || !sm || !ey || !em) return;

    const generated: IncomeLineItem[] = [];
    let y = sy;
    let m = sm;
    let guard = 0;
    while ((y < ey || (y === ey && m <= em)) && guard < 36) {
      const lastDay = new Date(y, m, 0).getDate();
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      const rateObj = findRateForDate(rates, dateStr);
      generated.push({
        id: `li-${Date.now()}-${guard}`,
        periodLabel: `${MONTH_NAMES_ES[m - 1]} ${y}`,
        date: dateStr,
        concept: `Ingresos por ${CERTIFICATION_TYPE_LABELS[cert.type].toLowerCase()} — ${MONTH_NAMES_ES[m - 1]} ${y}`,
        originalCurrency: 'USD',
        originalAmount: 0,
        appliedRate: rateObj.usdToVes,
        rateDate: rateObj.date,
        usdEquivalent: 0,
        vesEquivalent: 0,
        deductionAmount: 0,
        deductionUsd: 0,
        deductionVes: 0,
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }
    updateCertWithRecalc({ incomeItems: generated });
    setFeedback({
      type: 'ok',
      text: `Se generaron ${generated.length} períodos mensuales con su tasa BCV correspondiente.`,
    });
  };

  const handleAddIncomeRow = () => {
    const rateObj = findRateForDate(rates, cert.periodEnd || cert.issuanceDate);
    const newRow: IncomeLineItem = {
      id: `li-${Date.now()}`,
      periodLabel: 'Nuevo Período',
      date: cert.periodEnd || cert.issuanceDate,
      concept: 'Concepto de ingreso percibido',
      originalCurrency: 'USD',
      originalAmount: 0,
      appliedRate: rateObj.usdToVes,
      rateDate: rateObj.date,
      usdEquivalent: 0,
      vesEquivalent: 0,
      deductionAmount: 0,
      deductionUsd: 0,
      deductionVes: 0,
    };
    updateCertWithRecalc({ incomeItems: [...cert.incomeItems, newRow] });
  };

  const handleUpdateIncomeRow = (id: string, patch: Partial<IncomeLineItem>) => {
    const next = cert.incomeItems.map((item) => (item.id === id ? { ...item, ...patch } : item));
    updateCertWithRecalc({ incomeItems: next });
  };

  const handleRemoveIncomeRow = (id: string) => {
    updateCertWithRecalc({ incomeItems: cert.incomeItems.filter((i) => i.id !== id) });
  };

  const handleAddDocument = () => {
    const newDoc: SupportingDocument = {
      id: `doc-${Date.now()}`,
      docType: 'Estado de Cuenta Bancario',
      referenceNumber: '',
      issueDate: cert.periodEnd || cert.issuanceDate,
      issuer: '',
      currency: 'USD',
      amount: 0,
      status: 'pendiente',
      notes: '',
    };
    setCert((prev) => ({
      ...prev,
      supportingDocuments: [...prev.supportingDocuments, newDoc],
    }));
  };

  const handleUpdateDocument = (id: string, patch: Partial<SupportingDocument>) => {
    setCert((prev) => ({
      ...prev,
      supportingDocuments: prev.supportingDocuments.map((d) =>
        d.id === id ? { ...d, ...patch } : d
      ),
    }));
  };

  const handleRemoveDocument = (id: string) => {
    setCert((prev) => ({
      ...prev,
      supportingDocuments: prev.supportingDocuments.filter((d) => d.id !== id),
    }));
  };

  const handleCompileTemplate = () => {
    const tpl =
      templates.find((t) => t.id === selectedTemplateId) ||
      templates.find((t) => t.type === cert.type) ||
      templates[0];
    if (!tpl || !currentClient) return;
    const compiledBody = compileTemplateText(tpl, cert, currentClient, settings);
    const compiledClosing = compileTemplateText(
      { ...tpl, bodyTemplate: tpl.closingClause },
      cert,
      currentClient,
      settings
    );
    setCert((prev) => ({
      ...prev,
      title: tpl.headerTitle,
      normativeRef: tpl.normativeRef,
      draftBodyText: compiledBody,
      closingClause: compiledClosing,
    }));
    setFeedback({ type: 'ok', text: `Plantilla "${tpl.name}" compilada con los datos actuales.` });
  };


  const handleSave = async (nextStatus?: CertificationStatus) => {
    setSaving(true);
    setFeedback(null);
    try {
      const toSave: Certification = {
        ...cert,
        status: nextStatus ?? cert.status,
      };
      const saved = await onSave(toSave, isNewRecord);
      setCert(saved);
      setIsNewRecord(false);
      setFeedback({
        type: 'ok',
        text:
          nextStatus === 'en_revision'
            ? 'Expediente guardado y enviado a revisión.'
            : 'Borrador guardado correctamente.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al guardar.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleIssue = async () => {
    if (cert.catalogCode) { const entry=CERTIFICATION_CATALOG.find(x=>x.code===cert.catalogCode); const errors=entry?validateCatalogData(entry,cert.catalogData||{}):['No se reconoce el código de ficha.']; if(errors.length){setFeedback({type:'err',text:errors.join(' · ')});setActiveTab('datos');return;} if(!cert.draftBodyText.trim()){setFeedback({type:'err',text:'Prepare la redacción desde la ficha y revísela antes de emitir.'});setActiveTab('datos');return;} }
    // Las fichas especializadas PN/PJ pueden certificar balances, inventarios,
    // procedimientos u otras cifras que no son ingresos personales. El control
    // de monto de ingresos solo aplica al flujo clásico.
    if (!cert.catalogCode && cert.totalNetUsd <= 0 && cert.totalNetVes <= 0) {
      setFeedback({
        type: 'err',
        text: 'Debe registrar al menos un ingreso calculado antes de emitir la certificación oficial.',
      });
      setActiveTab('ingresos');
      return;
    }
    if (!cert.draftBodyText.trim()) {
      setFeedback({
        type: 'err',
        text: 'Debe redactar o compilar el cuerpo del documento antes de emitir.',
      });
      setActiveTab('redaccion');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const issued = await onIssue(cert, isNewRecord);
      setCert(issued);
      setIsNewRecord(false);
      setFeedback({
        type: 'ok',
        text: `Certificación emitida oficialmente con el consecutivo ${issued.certificateNumber}.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al emitir.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAnnulSubmit = async () => {
    if (!annulReason.trim()) return;
    setSaving(true);
    try {
      const updated = await onAnnul(cert.id, annulReason.trim());
      setCert(updated);
      setShowAnnulBox(false);
      setFeedback({ type: 'ok', text: 'Folio anulado y registrado en bitácora.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo anular.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!currentClient) return;
    if (cert.catalogCode && !cert.draftBodyText.trim()) {
      setFeedback({ type: 'err', text: 'Prepare la redacción desde la ficha antes de exportar el documento.' });
      setActiveTab('datos');
      return;
    }
    await generateCertificationPdf(cert, currentClient, settings);
    if (!isNewRecord && cert.status === 'emitida') {
      await onLogReprint(cert.id);
      setCert((prev) => ({ ...prev, reprintCount: (prev.reprintCount || 0) + 1 }));
    }
  };

  const handleDownloadDocx = async () => {
    if (!currentClient) return;
    if (cert.catalogCode && !cert.draftBodyText.trim()) {
      setFeedback({ type: 'err', text: 'Prepare la redacción desde la ficha antes de exportar el documento.' });
      setActiveTab('datos');
      return;
    }
    generateCertificationDocx(cert, currentClient, settings);
    if (!isNewRecord && cert.status === 'emitida') {
      await onLogReprint(cert.id);
      setCert((prev) => ({ ...prev, reprintCount: (prev.reprintCount || 0) + 1 }));
    }
  };

  const handleDiscard = async () => {
    if (isNewRecord) {
      onClose();
      return;
    }
    const confirmed = window.confirm(
      '¿Descartar este borrador? Se eliminará del archivo y el descarte quedará registrado en la bitácora.'
    );
    if (!confirmed) return;
    setSaving(true);
    try {
      await onDiscard(cert.id);
      onClose();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo descartar el borrador.',
      });
      setSaving(false);
    }
  };

  const handleRecordPayment = async () => {
    if (isNewRecord) {
      setFeedback({
        type: 'err',
        text: 'Guarde primero el borrador antes de registrar abonos de honorarios.',
      });
      return;
    }
    const amt = parseMoneyInput(payAmountUsd);
    if (!amt || amt <= 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const rate = findRateForDate(rates, today).usdToVes;
    try {
      const updated = await onAddPayment(cert.id, {
        date: today,
        amountUsd: amt,
        amountVes: round2(amt * rate),
        rateUsed: rate,
        method: payMethod,
        reference: payRef || 'S/N',
        notes: 'Registrado desde expediente de certificación',
      });
      setCert(updated);
      setPayAmountUsd('');
      setPayRef('');
      setFeedback({ type: 'ok', text: `Abono de USD ${formatUSD(amt)} registrado.` });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo registrar el abono.',
      });
    }
  };

  const totalPaidUsd = cert.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
  const pendingFeeUsd = Math.max(0, round2(cert.fee.agreedAmountUsd - totalPaidUsd));

  const draftWordCount = useMemo(() => {
    const trimmed = cert.draftBodyText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [cert.draftBodyText]);

  return (
    <div
      className={
        isEditorFullscreen
          ? 'fixed inset-0 z-50 bg-[var(--surface-card)] flex flex-col h-screen w-screen'
          : 'flex flex-col h-full'
      }
    >
      {/* Barra superior del editor */}
      <div className="no-print bg-[var(--surface-card)] border-b border-[var(--border-hairline)] px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </button>
          <span className="h-4 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono-num text-sm font-semibold text-[var(--accent-link)]">
                {cert.certificateNumber || cert.draftCode}
              </span>
              <span className="text-[var(--border-hairline)]" aria-hidden="true">·</span>
              <CertStatusText status={cert.status} />
              <span className="text-[var(--border-hairline)]" aria-hidden="true">·</span>
              <span className="text-xs text-[var(--text-muted)] truncate max-w-[240px]">
                {currentClient?.name}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={toggleEditorFullscreen}
            title={
              isEditorFullscreen
                ? 'Salir de pantalla completa (Esc)'
                : 'Expandir editor de texto a pantalla completa'
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer rounded-md border transition-colors ${
              isEditorFullscreen
                ? 'bg-[#6b1028] text-white border-[#6b1028] hover:bg-[#851b38]'
                : 'ui-btn-secondary'
            }`}
          >
            {isEditorFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span>{isEditorFullscreen ? 'Contraer Editor' : 'Expandir Editor'}</span>
          </button>

          {!isEditorFullscreen && (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPreview ? 'Ocultar Vista Previa' : 'Ver Vista Previa'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar PDF</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadDocx}
            className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar DOCX</span>
          </button>

          {!isLocked && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('borrador')}
                className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar Borrador</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('en_revision')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--status-warn)] bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <span>A Revisión</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleIssue}
                className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Emitir Oficial</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleDiscard}
                title="Descartar borrador"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--status-err)] border border-[var(--border-hairline)] rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Descartar</span>
              </button>
            </>
          )}

          {cert.status === 'emitida' && (
            <button
              type="button"
              onClick={() => setShowAnnulBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--status-err)] bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Anular Folio</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className="no-print px-6 py-2.5 text-xs font-medium border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-between"
          style={{ color: feedback.type === 'ok' ? 'var(--status-ok)' : 'var(--status-err)' }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline ml-4 cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Confirmación de anulación */}
      {showAnnulBox && (
        <div className="no-print bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] px-6 py-3 flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[var(--status-err)]">
            Motivo de anulación del folio {cert.certificateNumber}:
          </span>
          <input
            type="text"
            value={annulReason}
            onChange={(e) => setAnnulReason(e.target.value)}
            placeholder="Ej. Error en período o solicitud del cliente..."
            className="ui-input flex-1 min-w-[240px] px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={handleAnnulSubmit}
            className="px-3 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer"
          >
            Confirmar Anulación
          </button>
          <button
            type="button"
            onClick={() => setShowAnnulBox(false)}
            className="px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      )}

      {/* Contenido Principal Split */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 min-h-0">
        {/* Panel Izquierdo: Editor */}
        <div
          className={`no-print flex flex-col border-r border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-y-auto ${
            showPreview && !isEditorFullscreen ? 'xl:col-span-6' : 'xl:col-span-12'
          }`}
        >
          {/* Tabs */}
          <div className="flex items-center justify-between gap-2 px-5 pt-3 border-b border-[var(--border-hairline)] overflow-x-auto bg-[var(--surface-subtle)] shrink-0">
            <div className="flex items-center gap-1">
              {(
                [
                  ['datos', '1. Datos y Período'],
                  ['ingresos', '2. Cálculo USD / Bs.'],
                  ['documentos', `3. Probatorios (${cert.supportingDocuments.length})`],
                  ['redaccion', '4. Redacción'],
                  ['honorarios', '5. Honorarios y Firma'],
                ] as [EditorTab, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === key
                      ? 'border-[var(--accent-link)] text-[var(--accent-link)] bg-[var(--surface-card)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {isEditorFullscreen && (
              <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] pb-2 whitespace-nowrap">
                Modo pantalla completa · Presione <kbd className="font-mono-num">Esc</kbd> para salir
              </span>
            )}
          </div>

          <div
            className={`p-6 space-y-6 ${
              isEditorFullscreen ? 'max-w-5xl w-full mx-auto flex-1 flex flex-col' : ''
            }`}
          >
            {isLocked && (
              <div className="p-3 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md text-xs text-[var(--text-muted)]">
                Este expediente se encuentra en estado <strong className="text-[var(--text-main)]">{cert.status.toUpperCase()}</strong>.
                Los datos certificados y montos están bloqueados para preservar la integridad de auditoría. Puede descargar el PDF, reimprimirlo o gestionar sus honorarios en la pestaña 5.
              </div>
            )}

            {/* TAB 1: DATOS */}
            {activeTab === 'datos' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Cliente / Expediente
                    </label>
                    <select
                      disabled={isLocked}
                      value={cert.clientId}
                      onChange={(e) => setCert((prev) => ({ ...prev, clientId: e.target.value }))}
                      className="ui-input w-full px-3 py-2 text-xs disabled:opacity-60"
                    >
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.taxId})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Tipo de Certificación
                    </label>
                    <select
                      disabled={isLocked}
                      value={cert.type}
                      onChange={(e) => handleTypeChange(e.target.value as CertificationType)}
                      className="ui-input w-full px-3 py-2 text-xs disabled:opacity-60"
                    >
                      {Object.entries(CERTIFICATION_TYPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Destinatario / Entidad Receptora
                    </label>
                    <input
                      disabled={isLocked}
                      type="text"
                      value={cert.recipient}
                      onChange={(e) => setCert((prev) => ({ ...prev, recipient: e.target.value }))}
                      placeholder="Ej. Banco Nacional de Crédito / A quien pueda interesar"
                      className="ui-input w-full px-3 py-2 text-xs disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Ciudad de Emisión
                    </label>
                    <input
                      disabled={isLocked}
                      type="text"
                      value={cert.city}
                      onChange={(e) => setCert((prev) => ({ ...prev, city: e.target.value }))}
                      className="ui-input w-full px-3 py-2 text-xs disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Inicio del Período
                    </label>
                    <input
                      disabled={isLocked}
                      type="date"
                      value={cert.periodStart}
                      onChange={(e) => updateCertWithRecalc({ periodStart: e.target.value })}
                      className="ui-input w-full px-3 py-2 text-xs font-mono-num disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Cierre del Período
                    </label>
                    <input
                      disabled={isLocked}
                      type="date"
                      value={cert.periodEnd}
                      onChange={(e) => updateCertWithRecalc({ periodEnd: e.target.value })}
                      className="ui-input w-full px-3 py-2 text-xs font-mono-num disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Fecha de Emisión
                    </label>
                    <input
                      disabled={isLocked}
                      type="date"
                      value={cert.issuanceDate}
                      onChange={(e) => updateCertWithRecalc({ issuanceDate: e.target.value })}
                      className="ui-input w-full px-3 py-2 text-xs font-mono-num disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    Regla de Conversión Monetaria (USD / Bolívares BCV)
                  </label>
                  <select
                    disabled={isLocked}
                    value={cert.conversionRule}
                    onChange={(e) =>
                      updateCertWithRecalc({ conversionRule: e.target.value as ConversionRule })
                    }
                    className="ui-input w-full px-3 py-2 text-xs disabled:opacity-60"
                  >
                    {Object.entries(CONVERSION_RULE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                    Al cambiar la regla, los montos en USD y Bolívares se recalculan automáticamente según la tabla oficial de tasas BCV registradas.
                  </p>
                </div>
              </div>
            )}

                <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
                  <label className="block text-xs font-semibold mb-1">Catálogo ampliado de encargos (PN / PJ)</label>
                  <select disabled={isLocked} className="ui-input w-full px-3 py-2 text-xs" value={cert.catalogCode || ''} onChange={e=>{const entry=CERTIFICATION_CATALOG.find(x=>x.code===e.target.value);setCert(prev=>({...prev,catalogCode:entry?.code||undefined,catalogData:entry?{}:undefined,...(entry?{incomeItems:[],totalGrossUsd:0,totalGrossVes:0,totalDeductionsUsd:0,totalDeductionsVes:0,totalNetUsd:0,totalNetVes:0,monthlyAverageUsd:0,monthlyAverageVes:0,appliedSummaryRate:0}:{}),type:entry?.party==='juridica'?'ingresos_comerciales':'ingresos_personales',title:entry?.name||'CERTIFICACIÓN DE INGRESOS PERSONALES',normativeRef:entry?.norm||'NIEA 4410 / NIER-VEN'}));}}>
                    <option value="">Flujo clásico de certificación de ingresos</option>
                    <optgroup label="Personas Naturales">{CERTIFICATION_CATALOG.filter(x=>x.party==='natural').map(x=><option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}</optgroup>
                    <optgroup label="Personas Jurídicas">{CERTIFICATION_CATALOG.filter(x=>x.party==='juridica').map(x=><option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}</optgroup>
                  </select>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">Elija una ficha especializada para mostrar campos y soportes propios. El expediente, borrador, folio, PDF, historial y honorarios siguen conectados al circuito habitual.</p>
                </div>
                {cert.catalogCode && (()=>{const entry=CERTIFICATION_CATALOG.find(x=>x.code===cert.catalogCode);return entry?<CatalogCertificationForm entry={entry} data={cert.catalogData||{}} disabled={isLocked} onChange={data=>setCert(prev=>({...prev,catalogData:data}))} onPrepare={()=>{const data=cert.catalogData||{};const sections=entry.fields.map(f=>{const v=data[f.key];if(v===undefined||v===''||(Array.isArray(v)&&v.length===0))return '';const value=Array.isArray(v)?v.map(row=>Object.entries(row as Record<string,unknown>).map(([k,x])=>k+': '+String(x)).join(' | ')).join('\n'):String(v);return f.label+': '+value;}).filter(Boolean);const text=[entry.name+' ('+entry.code+')','Cliente: '+(currentClient?.name||''),'Identificación: '+(currentClient?.taxId||''),'Norma de referencia: '+entry.norm,'Finalidad: '+entry.purpose,'Datos y resultados aportados:',...sections,'','Moneda de captura: '+String(data.currencyCode||'USD'),'Tasa referencial: '+String(data.exchangeRate||'no indicada')+' Bs/USD; fecha: '+String(data.exchangeRateDate||'no indicada'),'Fuente de tasa: '+String(data.exchangeRateSource||'Referencial'),'Cálculos auxiliares:',...calculateCatalogSummary(entry,data).map(x=>x.label+': '+x.value+' ('+x.unit+')'+(Number(data.exchangeRate)>0&&data.exchangeRateDate&&x.unit!=='unidades'?' | equivalencia: '+(String(data.currencyCode||'USD')==='USD'?'Bs. '+(x.value*Number(data.exchangeRate)).toFixed(2):'USD '+(x.value/Number(data.exchangeRate)).toFixed(2)):'') ),'','Soportes declarados: '+entry.evidence.join(', '),'Alcance y limitaciones: '+entry.scopeWarning,'','Borrador sujeto a revisión, evidencia suficiente y validación profesional.'].join('\n\n');setCert(prev=>({...prev,title:entry.name,normativeRef:entry.norm,draftBodyText:text,closingClause:'Se emite en '+(cert.city||settings.city)+' a fecha '+cert.issuanceDate+' para '+(cert.recipient||'el destinatario indicado')+'. El profesional debe validar alcance, soporte y normativa antes de emitir.'}));setActiveTab('redaccion');setFeedback({type:'ok',text:'Redacción preliminar preparada desde la ficha. Revise y ajuste antes de emitir.'});}}/>:null})()}

            {/* TAB 2: CÁLCULO DE INGRESOS */}
            {activeTab === 'ingresos' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-main)]">
                      Relación de Ingresos por Período
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Horizonte: {cert.monthsCount} meses · Regla: {CONVERSION_RULE_LABELS[cert.conversionRule]}
                    </p>
                  </div>
                  {!isLocked && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateMonthlyRows}
                        className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Generar Meses ({cert.monthsCount})</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddIncomeRow}
                        className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar Renglón</span>
                      </button>
                    </div>
                  )}
                </div>

                {cert.incomeItems.length === 0 ? (
                  <div className="border border-dashed border-[var(--border-hairline)] rounded-md p-8 text-center">
                    <p className="text-xs text-[var(--text-muted)] mb-3">
                      No hay períodos cargados todavía. Puede generar automáticamente los meses del intervalo o agregar un renglón manual.
                    </p>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={handleGenerateMonthlyRows}
                        className="ui-btn-primary px-4 py-2 text-xs font-medium cursor-pointer"
                      >
                        Generar Meses del Período
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="border border-[var(--border-hairline)] rounded-md overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
                          <th className="py-2 px-2.5 font-medium">Período / Fecha</th>
                          <th className="py-2 px-2.5 font-medium">Concepto</th>
                          <th className="py-2 px-2.5 font-medium">Moneda</th>
                          <th className="py-2 px-2.5 font-medium text-right">Bruto</th>
                          <th className="py-2 px-2.5 font-medium text-right">Deducción</th>
                          <th className="py-2 px-2.5 font-medium text-right">Tasa BCV</th>
                          <th className="py-2 px-2.5 font-medium text-right">Neto USD</th>
                          {!isLocked && <th className="py-2 px-2" />}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {cert.incomeItems.map((item) => (
                          <tr key={item.id} className="hover:bg-[var(--surface-subtle)]">
                            <td className="py-2 px-2 space-y-1 min-w-[130px]">
                              <input
                                disabled={isLocked}
                                type="text"
                                value={item.periodLabel}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, { periodLabel: e.target.value })
                                }
                                className="ui-input w-full px-2 py-1 text-xs"
                              />
                              <input
                                disabled={isLocked}
                                type="date"
                                value={item.date}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, { date: e.target.value })
                                }
                                className="ui-input w-full px-2 py-1 text-[11px] font-mono-num"
                              />
                            </td>
                            <td className="py-2 px-2 min-w-[180px]">
                              <input
                                disabled={isLocked}
                                type="text"
                                value={item.concept}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, { concept: e.target.value })
                                }
                                className="ui-input w-full px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                disabled={isLocked}
                                value={item.originalCurrency}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, {
                                    originalCurrency: e.target.value as CurrencyCode,
                                  })
                                }
                                className="ui-input px-2 py-1 text-xs font-mono-num"
                              >
                                <option value="USD">USD</option>
                                <option value="VES">VES</option>
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                disabled={isLocked}
                                type="text"
                                inputMode="decimal"
                                value={formatMoneyInput(item.originalAmount)}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, {
                                    originalAmount: parseMoneyInput(e.target.value),
                                  })
                                }
                                className="ui-input w-24 px-2 py-1 text-xs font-mono-num text-right"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                disabled={isLocked}
                                type="text"
                                inputMode="decimal"
                                value={formatMoneyInput(item.deductionAmount)}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, {
                                    deductionAmount: parseMoneyInput(e.target.value),
                                  })
                                }
                                className="ui-input w-20 px-2 py-1 text-xs font-mono-num text-right"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                disabled={isLocked || cert.conversionRule !== 'manual'}
                                type="text"
                                inputMode="decimal"
                                value={formatMoneyInput(item.appliedRate)}
                                onChange={(e) =>
                                  handleUpdateIncomeRow(item.id, {
                                    appliedRate: parseMoneyInput(e.target.value),
                                  })
                                }
                                className="ui-input w-24 px-2 py-1 text-xs font-mono-num text-right disabled:opacity-60"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-num font-medium text-[var(--text-main)] whitespace-nowrap">
                              {formatUSD(item.usdEquivalent - item.deductionUsd)}
                            </td>
                            {!isLocked && (
                              <td className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveIncomeRow(item.id)}
                                  className="p-1 text-[var(--text-subtle)] hover:text-red-500 cursor-pointer"
                                  title="Eliminar renglón"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Resumen de cálculo */}
                <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md p-4 space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">Bruto Total USD</p>
                      <p className="font-mono-num text-sm font-semibold text-[var(--text-main)]">
                        USD {formatUSD(cert.totalGrossUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">Deducciones USD</p>
                      <p className="font-mono-num text-sm font-semibold text-[var(--text-muted)]">
                        USD {formatUSD(cert.totalDeductionsUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">Neto Certificado USD</p>
                      <p className="font-mono-num text-sm font-bold text-[var(--accent-link)]">
                        USD {formatUSD(cert.totalNetUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">Promedio Mensual</p>
                      <p className="font-mono-num text-sm font-bold text-[var(--accent-link)]">
                        USD {formatUSD(cert.monthlyAverageUsd)}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] space-y-1">
                    <p>
                      <strong className="text-[var(--text-main)]">En letras (USD):</strong>{' '}
                      {montoEnLetrasUSD(cert.totalNetUsd)}
                    </p>
                    <p>
                      <strong className="text-[var(--text-main)]">En letras (Bs.):</strong>{' '}
                      {montoEnLetrasVES(cert.totalNetVes)} (Tasa promedio aplicada Bs.{' '}
                      {formatRate(cert.appliedSummaryRate)})
                    </p>
                    {rates.length === 0 && (
                      <p className="text-[11px] text-[var(--status-warn)] border-l-2 border-[var(--status-warn)] pl-2">
                        No hay tasas BCV registradas: los montos en bolívares quedan en cero y el
                        folio no podrá emitirse. Actualice la tasa desde «Tasas BCV».
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: DOCUMENTOS PROBATORIOS */}
            {activeTab === 'documentos' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-main)]">
                      Registro de Documentos Probatorios
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Soporte documental que respalda las cifras certificadas según NIEA 4410.
                    </p>
                  </div>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={handleAddDocument}
                      className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Soporte</span>
                    </button>
                  )}
                </div>

                {cert.supportingDocuments.length === 0 ? (
                  <div className="border border-dashed border-[var(--border-hairline)] rounded-md p-8 text-center text-xs text-[var(--text-muted)]">
                    No hay documentos probatorios registrados aún.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {cert.supportingDocuments.map((doc) => (
                      <div key={doc.id} className="ui-card p-4 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Tipo de Documento
                            </label>
                            <select
                              disabled={isLocked}
                              value={doc.docType}
                              onChange={(e) =>
                                handleUpdateDocument(doc.id, {
                                  docType: e.target.value as SupportingDocType,
                                })
                              }
                              className="ui-input w-full px-2.5 py-1.5 text-xs"
                            >
                              {SUPPORTING_DOC_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              N° de Referencia
                            </label>
                            <input
                              disabled={isLocked}
                              type="text"
                              value={doc.referenceNumber}
                              onChange={(e) =>
                                handleUpdateDocument(doc.id, { referenceNumber: e.target.value })
                              }
                              placeholder="Ej. EC-00192 / FAC-412"
                              className="ui-input w-full px-2.5 py-1.5 text-xs font-mono-num"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Fecha de Emisión
                            </label>
                            <input
                              disabled={isLocked}
                              type="date"
                              value={doc.issueDate}
                              onChange={(e) =>
                                handleUpdateDocument(doc.id, { issueDate: e.target.value })
                              }
                              className="ui-input w-full px-2.5 py-1.5 text-xs font-mono-num"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                          <div className="md:col-span-2">
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Banco / Entidad Emisora
                            </label>
                            <input
                              disabled={isLocked}
                              type="text"
                              value={doc.issuer}
                              onChange={(e) =>
                                handleUpdateDocument(doc.id, { issuer: e.target.value })
                              }
                              placeholder="Ej. Banco Mercantil / SENIAT"
                              className="ui-input w-full px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Monto ({doc.currency})
                            </label>
                            <div className="flex gap-1">
                              <select
                                disabled={isLocked}
                                value={doc.currency}
                                onChange={(e) =>
                                  handleUpdateDocument(doc.id, {
                                    currency: e.target.value as CurrencyCode,
                                  })
                                }
                                className="ui-input px-2 py-1.5 text-xs font-mono-num"
                              >
                                <option value="USD">USD</option>
                                <option value="VES">VES</option>
                              </select>
                              <input
                                disabled={isLocked}
                                type="text"
                                inputMode="decimal"
                                value={formatMoneyInput(doc.amount)}
                                onChange={(e) =>
                                  handleUpdateDocument(doc.id, { amount: parseMoneyInput(e.target.value) })
                                }
                                className="ui-input w-full px-2 py-1.5 text-xs font-mono-num text-right"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Revisión
                            </label>
                            <select
                              disabled={isLocked}
                              value={doc.status}
                              onChange={(e) =>
                                handleUpdateDocument(doc.id, {
                                  status: e.target.value as DocumentVerificationStatus,
                                })
                              }
                              className="ui-input w-full px-2.5 py-1.5 text-xs"
                            >
                              <option value="verificado">Verificado</option>
                              <option value="pendiente">Pendiente</option>
                              <option value="observado">Observado</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-1">
                          <input
                            disabled={isLocked}
                            type="text"
                            value={doc.notes}
                            onChange={(e) =>
                              handleUpdateDocument(doc.id, { notes: e.target.value })
                            }
                            placeholder="Notas de auditoría sobre este documento..."
                            className="ui-input flex-1 px-2.5 py-1 text-xs"
                          />
                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(doc.id)}
                              className="text-xs text-[var(--status-err)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Quitar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: REDACCIÓN Y PLANTILLA */}
            {activeTab === 'redaccion' && (
              <div className={`space-y-5 ${isEditorFullscreen ? 'flex-1 flex flex-col' : ''}`}>
                {!isLocked && (
                  <div className="border border-[var(--border-hairline)] rounded-md p-4 bg-[var(--surface-subtle)] space-y-4">
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[220px]">
                        <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                          Plantilla Profesional Configurable
                        </label>
                        <select
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="ui-input w-full px-3 py-2 text-xs"
                        >
                          {templates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleCompileTemplate}
                        className="ui-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Compilar desde Plantilla</span>
                      </button>
                    </div>

                    <div className="pt-3 border-t border-[var(--border-hairline)]">
                      <p className="text-xs text-[var(--text-muted)]">
                        La redacción en nube fue retirada. Compile una plantilla local y edite el documento directamente; los datos de clientes y expedientes no se transmiten a servicios externos.
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    Título del Documento
                  </label>
                  <input
                    disabled={isLocked}
                    type="text"
                    value={cert.title}
                    onChange={(e) => setCert((prev) => ({ ...prev, title: e.target.value }))}
                    className="ui-input w-full px-3 py-2 text-xs font-semibold disabled:opacity-60"
                  />
                </div>

                <div className={isEditorFullscreen ? 'flex-1 flex flex-col' : ''}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-[var(--text-muted)]">
                      Cuerpo Principal de la Certificación
                    </label>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {draftWordCount} palabras · {cert.draftBodyText.length} caracteres
                    </span>
                  </div>
                  <textarea
                    disabled={isLocked}
                    rows={isEditorFullscreen ? 20 : 10}
                    value={cert.draftBodyText}
                    onChange={(e) =>
                      setCert((prev) => ({ ...prev, draftBodyText: e.target.value }))
                    }
                    className={`ui-input w-full px-3.5 py-2.5 leading-relaxed font-serif-doc disabled:opacity-60 ${
                      isEditorFullscreen ? 'flex-1 min-h-[48vh] text-sm' : 'text-xs'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    Cláusula de Cierre y Expedición
                  </label>
                  <textarea
                    disabled={isLocked}
                    rows={3}
                    value={cert.closingClause}
                    onChange={(e) =>
                      setCert((prev) => ({ ...prev, closingClause: e.target.value }))
                    }
                    className="ui-input w-full px-3.5 py-2 text-xs leading-relaxed disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    Notas Internas del Contador (No se imprimen en el PDF)
                  </label>
                  <input
                    disabled={isLocked}
                    type="text"
                    value={cert.observations}
                    onChange={(e) =>
                      setCert((prev) => ({ ...prev, observations: e.target.value }))
                    }
                    className="ui-input w-full px-3 py-2 text-xs disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            {/* TAB 5: HONORARIOS Y FIRMA */}
            {activeTab === 'honorarios' && (
              <div className="space-y-6">
                <div className="ui-card p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-[var(--text-main)]">
                    Firma Digital, Sello y Opciones de Emisión
                  </h3>
                  <div className="flex flex-wrap gap-6">
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--text-main)] cursor-pointer">
                      <input
                        disabled={isLocked}
                        type="checkbox"
                        checked={cert.includeSignature}
                        onChange={(e) =>
                          setCert((prev) => ({ ...prev, includeSignature: e.target.checked }))
                        }
                        className="rounded border-[var(--border-hairline)]"
                      />
                      <span>Incluir firma digital del contador</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--text-main)] cursor-pointer">
                      <input
                        disabled={isLocked}
                        type="checkbox"
                        checked={cert.includeStamp}
                        onChange={(e) =>
                          setCert((prev) => ({ ...prev, includeStamp: e.target.checked }))
                        }
                        className="rounded border-[var(--border-hairline)]"
                      />
                      <span>Estampar sello húmedo digital (CPC)</span>
                    </label>
                  </div>
                </div>

                <div className="ui-card p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--text-main)]">
                      Control de Honorarios de la Certificación
                    </h3>
                    <FeeStatusText status={cert.fee.paymentStatus} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Honorario Pactado (USD)
                      </label>
                      <input
                        disabled={cert.status === 'anulada'}
                        type="text"
                        inputMode="decimal"
                        value={formatMoneyInput(cert.fee.agreedAmountUsd)}
                        onChange={(e) => {
                          const usd = parseMoneyInput(e.target.value);
                          setCert((prev) => ({
                            ...prev,
                            fee: {
                              ...prev.fee,
                              agreedAmountUsd: usd,
                              agreedAmountVes: round2(usd * prev.appliedSummaryRate),
                            },
                          }));
                        }}
                        className="ui-input w-full px-3 py-1.5 text-xs font-mono-num disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)] mb-1">Total Abonado</p>
                      <p className="font-mono-num text-sm font-semibold text-[var(--status-ok)] py-1.5">
                        USD {formatUSD(totalPaidUsd)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)] mb-1">Saldo Pendiente</p>
                      <p className="font-mono-num text-sm font-semibold text-[var(--text-main)] py-1.5">
                        USD {formatUSD(pendingFeeUsd)}
                      </p>
                    </div>
                  </div>

                  {!isNewRecord &&
                    cert.status !== 'anulada' &&
                    cert.fee.paymentStatus !== 'pagado' && (
                    <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                      <p className="text-xs font-medium text-[var(--text-main)]">
                        Registrar Abono / Pago
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={payAmountUsd}
                          onChange={(e) => setPayAmountUsd(e.target.value)}
                          placeholder="Monto USD"
                          className="ui-input px-2.5 py-1.5 text-xs font-mono-num"
                        />
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                          className="ui-input px-2.5 py-1.5 text-xs"
                        >
                          <option value="Transferencia Bancaria">Transferencia</option>
                          <option value="Pago Móvil">Pago Móvil</option>
                          <option value="Zelle">Zelle</option>
                          <option value="Efectivo USD">Efectivo USD</option>
                          <option value="Efectivo VES">Efectivo VES</option>
                        </select>
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder="Referencia"
                          className="ui-input px-2.5 py-1.5 text-xs font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={handleRecordPayment}
                          className="ui-btn-primary px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          Registrar Pago
                        </button>
                      </div>
                    </div>
                  )}

                  {cert.fee.payments.length > 0 && (
                    <div className="pt-2">
                      <p className="text-[11px] font-medium text-[var(--text-muted)] mb-2">
                        Historial de Pagos
                      </p>
                      <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded">
                        {cert.fee.payments.map((p) => (
                          <div
                            key={p.id}
                            className="px-3 py-2 flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-mono-num text-[var(--text-main)]">{p.date}</span>
                              <span className="mx-2 text-[var(--text-subtle)]">·</span>
                              <span className="text-[var(--text-main)]">{p.method}</span>
                              <span className="mx-2 text-[var(--text-subtle)]">·</span>
                              <span className="font-mono-num text-[var(--text-muted)]">
                                Ref. {p.reference}
                              </span>
                            </div>
                            <span className="font-mono-num font-semibold text-[var(--status-ok)]">
                              USD {formatUSD(p.amountUsd)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Panel Derecho: Vista Previa en Vivo (siempre en papel blanco realista) */}
        {currentClient && (showPreview || isEditorFullscreen) && (
          <div
            className={`xl:col-span-6 bg-[var(--surface-stage)] p-4 md:p-6 overflow-y-auto ${
              isEditorFullscreen ? 'hidden print:block' : ''
            }`}
          >
            <DocumentPreview
              certification={cert}
              client={currentClient}
              settings={settings}
            />
          </div>
        )}
      </div>
    </div>
  );
};
