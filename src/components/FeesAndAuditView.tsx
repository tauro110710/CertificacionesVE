import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Search,
  ShieldCheck,
  XCircle,
  DollarSign,
} from 'lucide-react';
import {
  AuditEntry,
  Certification,
  Client,
  ExchangeRate,
  FeePayment,
  FirmSettings,
  PaymentMethod,
  CERTIFICATION_TYPE_LABELS,
} from '../types';
import { findRateForDate, round2, parseMoneyInput, formatMoneyInput } from '../utils/calculations';
import { formatDateSpanish, formatUSD, formatVES } from '../utils/numberToWords';
import { generateCertificationPdf } from '../utils/pdfGenerator';
import { CertStatusText, FeeStatusText } from './StatusIndicator';

interface FeesViewProps {
  certifications: Certification[];
  clients: Client[];
  rates: ExchangeRate[];
  onAddPayment: (
    certId: string,
    payment: Partial<FeePayment> & { markExempt?: boolean }
  ) => Promise<Certification>;
  onOpenCertification: (cert: Certification) => void;
}

export const FeesView: React.FC<FeesViewProps> = ({
  certifications,
  clients,
  rates,
  onAddPayment,
  onOpenCertification,
}) => {
  const [filter, setFilter] = useState<'all' | 'pendiente' | 'parcial' | 'pagado'>('all');
  const [payingCert, setPayingCert] = useState<Certification | null>(null);
  const [amountUsd, setAmountUsd] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Transferencia Bancaria');
  const [reference, setReference] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [exemptingId, setExemptingId] = useState<string | null>(null);

  // El estado "exonerado" existía en la API y en los tipos, pero no había
  // botón para aplicarlo: quedaba inalcanzable desde la interfaz.
  const handleExempt = async (cert: Certification) => {
    const label = cert.certificateNumber || cert.draftCode;
    const confirmado = window.confirm(
      `¿Exonerar los honorarios de ${label}? La exoneración quedará registrada en la bitácora.`
    );
    if (!confirmado) return;
    setExemptingId(cert.id);
    setPayError(null);
    try {
      await onAddPayment(cert.id, { markExempt: true });
    } catch (err: unknown) {
      setPayError(
        err instanceof Error ? err.message : 'No se pudo exonerar el honorario.'
      );
    } finally {
      setExemptingId(null);
    }
  };

  const summary = useMemo(() => {
    let agreed = 0;
    let collected = 0;
    for (const c of certifications) {
      if (c.status === 'anulada' || c.fee.paymentStatus === 'exonerado') continue;
      agreed += c.fee.agreedAmountUsd;
      collected += c.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
    }
    return {
      agreed: round2(agreed),
      collected: round2(collected),
      pending: round2(Math.max(0, agreed - collected)),
    };
  }, [certifications]);

  const rows = useMemo(() => {
    return certifications.filter((c) => {
      if (filter === 'all') return true;
      return c.fee.paymentStatus === filter;
    });
  }, [certifications, filter]);

  const handleOpenPay = (cert: Certification) => {
    const paid = cert.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
    const rem = Math.max(0, round2(cert.fee.agreedAmountUsd - paid));
    setPayingCert(cert);
    setAmountUsd(formatMoneyInput(rem));
    setReference('');
  };

  const handleSubmitPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCert) return;
    const today = new Date().toISOString().slice(0, 10);
    const rate = findRateForDate(rates, today).usdToVes;
    const amt = parseMoneyInput(amountUsd);
    if (!amt || amt <= 0) {
      setPayError('El monto del abono debe ser mayor a cero.');
      return;
    }
    setPayError(null);
    try {
      await onAddPayment(payingCert.id, {
        date: today,
        amountUsd: amt,
        amountVes: round2(amt * rate),
        rateUsed: rate,
        method,
        reference: reference || 'S/N',
      });
      setPayingCert(null);
    } catch (err: unknown) {
      setPayError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-main)]">
          Control de Honorarios por Certificación
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          Seguimiento de honorarios pactados, abonos recibidos y cuentas por cobrar del despacho.
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="ui-card p-5">
          <p className="text-xs text-[var(--text-muted)]">Total Facturado / Pactado</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--text-main)] mt-1">
            USD {formatUSD(summary.agreed)}
          </p>
        </div>
        <div className="ui-card p-5">
          <p className="text-xs text-[var(--text-muted)]">Honorarios Cobrados</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--status-ok)] mt-1">
            USD {formatUSD(summary.collected)}
          </p>
        </div>
        <div className="ui-card p-5">
          <p className="text-xs text-[var(--text-muted)]">Saldo por Cobrar</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--status-warn)] mt-1">
            USD {formatUSD(summary.pending)}
          </p>
        </div>
      </div>

      {payError && !payingCert && (
        <p className="text-xs text-[var(--status-err)] border-l-2 border-[var(--status-err)] pl-2">
          {payError}
        </p>
      )}

      {payingCert && (
        <form onSubmit={handleSubmitPay} className="ui-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Registrar Pago · {payingCert.certificateNumber || payingCert.draftCode}
            </h3>
            <button
              type="button"
              onClick={() => setPayingCert(null)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              Cancelar
            </button>
          </div>
          {payError && (
            <p className="text-xs text-[var(--status-err)] border-l-2 border-[var(--status-err)] pl-2">
              {payError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Monto USD</label>
              <input
                required
                type="text"
                inputMode="decimal"
                value={amountUsd}
                onChange={(e) => setAmountUsd(e.target.value)}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Método</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="ui-input w-full px-3 py-2 text-xs"
              >
                <option value="Transferencia Bancaria">Transferencia Bancaria</option>
                <option value="Pago Móvil">Pago Móvil</option>
                <option value="Zelle">Zelle</option>
                <option value="Efectivo USD">Efectivo USD</option>
                <option value="Efectivo VES">Efectivo VES</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Referencia</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="N° de comprobante"
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <button
              type="submit"
              className="ui-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Confirmar Cobro</span>
            </button>
          </div>
        </form>
      )}

      {/* Filtros */}
      <div className="flex items-center gap-1 p-1 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg w-fit">
        {(
          [
            ['all', 'Todos'],
            ['pendiente', 'Pendientes'],
            ['parcial', 'Abono Parcial'],
            ['pagado', 'Pagados'],
          ] as ['all' | 'pendiente' | 'parcial' | 'pagado', string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              filter === k
                ? 'bg-[var(--surface-card)] text-[var(--text-main)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tabla */}
      <div className="ui-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="py-2.5 px-4 font-medium">Folio</th>
                <th className="py-2.5 px-4 font-medium">Cliente</th>
                <th className="py-2.5 px-4 font-medium text-right">Pactado USD</th>
                <th className="py-2.5 px-4 font-medium text-right">Abonado USD</th>
                <th className="py-2.5 px-4 font-medium text-right">Saldo</th>
                <th className="py-2.5 px-4 font-medium">Estado</th>
                <th className="py-2.5 px-4 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {rows.map((cert) => {
                const client = clients.find((c) => c.id === cert.clientId);
                const paid = cert.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
                const rem = Math.max(0, round2(cert.fee.agreedAmountUsd - paid));
                return (
                  <tr key={cert.id} className="hover:bg-[var(--surface-subtle)]">
                    <td className="py-2.5 px-4 font-mono-num font-medium text-[var(--accent-link)]">
                      <button
                        type="button"
                        onClick={() => onOpenCertification(cert)}
                        className="hover:underline cursor-pointer"
                      >
                        {cert.certificateNumber || cert.draftCode}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-[var(--text-main)]">{client?.name || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--text-main)]">
                      USD {formatUSD(cert.fee.agreedAmountUsd)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--status-ok)]">
                      USD {formatUSD(paid)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-medium text-[var(--text-main)]">
                      USD {formatUSD(rem)}
                    </td>
                    <td className="py-2.5 px-4">
                      <FeeStatusText status={cert.fee.paymentStatus} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-3">
                      {cert.status !== 'anulada' &&
                        cert.fee.paymentStatus !== 'pagado' &&
                        cert.fee.paymentStatus !== 'exonerado' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenPay(cert)}
                              className="text-xs font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                            >
                              Registrar Cobro
                            </button>
                            <button
                              type="button"
                              disabled={exemptingId === cert.id}
                              onClick={() => void handleExempt(cert)}
                              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer disabled:opacity-40"
                            >
                              Exonerar
                            </button>
                          </>
                        )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface VerifyViewProps {
  certifications?: Certification[];
  clients?: Client[];
  settings?: FirmSettings;
  initialQuery?: string;
  onLogReprint?: (certId: string) => Promise<void>;
  onOpenCertification?: (cert: Certification) => void;
}

export const VerifyView: React.FC<VerifyViewProps> = ({
  certifications = [],
  clients = [],
  settings,
  initialQuery = '',
  onLogReprint,
  onOpenCertification,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<{
    searched: boolean;
    valid: boolean;
    certification?: Certification;
    client?: Client;
    firmInfo?: { firmName: string; accountantName: string; cpcNumber: string };
    error?: string;
  }>({ searched: false, valid: false });

  const runVerify = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    try {
      const resp = await fetch(`/api/verify/${encodeURIComponent(q)}`);
      const data = await resp.json();
      if (!resp.ok) {
        setResult({ searched: true, valid: false, error: data.error });
        return;
      }
      setResult({
        searched: true,
        valid: data.valid,
        certification: data.certification,
        client: data.client,
        firmInfo: data.settings,
      });
    } catch {
      setResult({
        searched: true,
        valid: false,
        error: 'No se pudo consultar el registro de verificación.',
      });
    }
  };

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await runVerify(query);
  };

  // Los códigos QR de los PDF apuntan a /?verificar=CODIGO: la consulta debe
  // ejecutarse al abrir la pantalla, no solo al pulsar "Verificar".
  useEffect(() => {
    const incoming = initialQuery.trim();
    if (!incoming) return;
    setQuery(incoming);
    void runVerify(incoming);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const verifiedRecord = useMemo(
    () =>
      result.certification
        ? certifications.find((c) => c.id === result.certification!.id) || null
        : null,
    [certifications, result.certification]
  );

  const issuedList = useMemo(
    () => certifications.filter((c) => c.status === 'emitida' || c.status === 'anulada'),
    [certifications]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-main)]">
          Verificación y Reimpresión de Certificaciones
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          Valide la autenticidad de cualquier folio emitido mediante número consecutivo o código QR de seguridad.
        </p>
      </div>

      <form onSubmit={handleVerify} className="ui-card p-6 max-w-2xl space-y-4">
        <label className="block text-xs font-medium text-[var(--text-muted)]">
          Número de Certificación o Código de Verificación
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej. CERT-2026-0001 o AT-2026-8F4A-91C2"
              className="ui-input w-full pl-9 pr-3 py-2.5 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            className="ui-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Verificar</span>
          </button>
        </div>

        {result.searched && (
          <div className="mt-4 border border-[var(--border-hairline)] bg-[var(--surface-subtle)] rounded-md p-4">
            {result.certification && result.client ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {result.valid ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--status-ok)]" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[var(--status-err)]" />
                    )}
                    <span className="text-xs font-semibold text-[var(--text-main)]">
                      {result.valid
                        ? 'Documento Auténtico y Vigente'
                        : `Documento en Estado: ${result.certification.status.toUpperCase()}`}
                    </span>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[var(--accent-link)]">
                    {result.certification.certificateNumber || result.certification.draftCode}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-[var(--border-hairline)]">
                  <div>
                    <span className="text-[var(--text-muted)]">Titular: </span>
                    <strong className="text-[var(--text-main)]">
                      {result.client.name} ({result.client.taxId})
                    </strong>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Fecha de Emisión: </span>
                    <strong className="text-[var(--text-main)]">
                      {formatDateSpanish(result.certification.issuanceDate)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Monto Neto Certificado: </span>
                    <strong className="font-mono-num text-[var(--text-main)]">
                      USD {formatUSD(result.certification.totalNetUsd)} · Bs.{' '}
                      {formatVES(result.certification.totalNetVes)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Reimpresiones registradas: </span>
                    <strong className="font-mono-num text-[var(--text-main)]">
                      {result.certification.reprintCount}
                    </strong>
                  </div>
                </div>

                {result.firmInfo && (
                  <div className="text-xs pt-2 border-t border-[var(--border-hairline)]">
                    <span className="text-[var(--text-muted)]">Firma y Contador Emisor: </span>
                    <strong className="text-[var(--text-main)]">
                      {result.firmInfo.firmName} · {result.firmInfo.accountantName} ({result.firmInfo.cpcNumber})
                    </strong>
                  </div>
                )}

                {settings && onOpenCertification && verifiedRecord && (
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    {result.valid && onLogReprint && (
                      <button
                        type="button"
                        onClick={async () => {
                          await generateCertificationPdf(verifiedRecord, result.client!, settings);
                          await onLogReprint(verifiedRecord.id);
                        }}
                        className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Reimprimir PDF</span>
                      </button>
                    )}
                    {!result.valid && (
                      <span className="text-xs font-semibold text-[var(--status-err)]">
                        Folio no vigente: no procede reimpresión oficial.
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenCertification(verifiedRecord)}
                      className="text-xs font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                    >
                      Ver Expediente Completo
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--status-err)]">{result.error}</p>
            )}
          </div>
        )}
      </form>

      {/* Archivo rápido de folios emitidos */}
      {settings && issuedList.length > 0 && (
      <div className="ui-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)]">
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Archivo de Folios Emitidos Disponibles para Reimpresión
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="py-2.5 px-4 font-medium">Folio</th>
                <th className="py-2.5 px-4 font-medium">Código Verificación</th>
                <th className="py-2.5 px-4 font-medium">Cliente</th>
                <th className="py-2.5 px-4 font-medium">Tipo</th>
                <th className="py-2.5 px-4 font-medium text-right">Reimpresiones</th>
                <th className="py-2.5 px-4 font-medium">Estado</th>
                <th className="py-2.5 px-4 text-right font-medium">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {issuedList.map((cert) => {
                const client = clients.find((c) => c.id === cert.clientId);
                return (
                  <tr key={cert.id} className="hover:bg-[var(--surface-subtle)]">
                    <td className="py-2.5 px-4 font-mono-num font-semibold text-[var(--accent-link)]">
                      {cert.certificateNumber}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[var(--text-muted)]">
                      <button
                        type="button"
                        onClick={() => setQuery(cert.verificationCode)}
                        className="hover:underline cursor-pointer"
                      >
                        {cert.verificationCode}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-[var(--text-main)]">{client?.name || '—'}</td>
                    <td className="py-2.5 px-4 text-[var(--text-muted)]">
                      {CERTIFICATION_TYPE_LABELS[cert.type]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--text-main)]">
                      {cert.reprintCount}
                    </td>
                    <td className="py-2.5 px-4">
                      <CertStatusText status={cert.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {client && (
                        <button
                          type="button"
                          onClick={async () => {
                            await generateCertificationPdf(cert, client, settings);
                            if (onLogReprint) {
                              await onLogReprint(cert.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Reimprimir</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
};

export const AuditLogView: React.FC<{ logs: AuditEntry[] }> = ({ logs }) => {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.entityLabel.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
    );
  }, [logs, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-main)]">
            Bitácora de Auditoría e Historial
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Registro cronológico inmutable de emisiones, reimpresiones, modificaciones, anulaciones y cobros.
          </p>
        </div>
        <div className="relative w-72">
          <Search className="w-3.5 h-3.5 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar eventos de auditoría..."
            className="ui-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="ui-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="py-2.5 px-4 font-medium">Fecha y Hora</th>
                <th className="py-2.5 px-4 font-medium">Evento</th>
                <th className="py-2.5 px-4 font-medium">Referencia</th>
                <th className="py-2.5 px-4 font-medium">Responsable</th>
                <th className="py-2.5 px-4 font-medium">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-[var(--surface-subtle)]">
                  <td className="py-2.5 px-4 font-mono-num text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                    {entry.timestamp.replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-[var(--text-main)] whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="py-2.5 px-4 font-mono-num text-[var(--accent-link)] whitespace-nowrap">
                    {entry.entityLabel}
                  </td>
                  <td className="py-2.5 px-4 text-[var(--text-main)] whitespace-nowrap">{entry.actor}</td>
                  <td className="py-2.5 px-4 text-[var(--text-muted)]">{entry.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
