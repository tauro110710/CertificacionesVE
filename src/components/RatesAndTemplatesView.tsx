import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  CertificationTemplate,
  CertificationType,
  ExchangeRate,
  CERTIFICATION_TYPE_LABELS,
} from '../types';
import { findRateForDate } from '../utils/calculations';
import { formatRate, formatUSD, formatVES } from '../utils/numberToWords';

interface RatesViewProps {
  rates: ExchangeRate[];
  onSaveRate: (rate: Partial<ExchangeRate>) => Promise<void>;
  onDeleteRate: (id: string) => Promise<void>;
  onSyncBcv: () => Promise<void>;
  bcvSyncing: boolean;
  bcvNotice: string | null;
}

export const RatesView: React.FC<RatesViewProps> = ({
  rates,
  onSaveRate,
  onDeleteRate,
  onSyncBcv,
  bcvSyncing,
  bcvNotice,
}) => {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [usdToVes, setUsdToVes] = useState('');
  const [source, setSource] = useState<'BCV Oficial' | 'Referencial' | 'Manual'>('BCV Oficial');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [calcAmount, setCalcAmount] = useState('1000');
  const [calcCurrency, setCalcCurrency] = useState<'USD' | 'VES'>('USD');
  const [calcDate, setCalcDate] = useState(rates[0]?.date || new Date().toISOString().slice(0, 10));

  const matchedRate = useMemo(() => findRateForDate(rates, calcDate), [rates, calcDate]);
  const calcNum = Number(calcAmount) || 0;
  const convertedVal =
    calcCurrency === 'USD'
      ? calcNum * matchedRate.usdToVes
      : matchedRate.usdToVes > 0
      ? calcNum / matchedRate.usdToVes
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usdToVes || Number(usdToVes) <= 0) {
      setError('Indique una tasa mayor a cero.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSaveRate({ date, usdToVes: Number(usdToVes), source, notes });
      setUsdToVes('');
      setNotes('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la tasa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await onDeleteRate(id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la tasa.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="ui-eyebrow">Tasas oficiales</p>
          <h2 className="ui-title mt-1 text-lg font-semibold">Tasas de Cambio BCV y Reglas de Conversión</h2>
          <p className="text-xs text-[var(--text-muted)] max-w-2xl">
            La tasa oficial se actualiza sola desde la API pública del BCV al iniciar sesión y
            cada 30 minutos. También puede editarla o registrarla manualmente para fechas
            anteriores.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onSyncBcv()}
          disabled={bcvSyncing}
          className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${bcvSyncing ? 'animate-spin' : ''}`} />
          <span>{bcvSyncing ? 'Consultando BCV…' : 'Actualizar desde BCV'}</span>
        </button>
      </div>

      {bcvNotice && (
        <p className="text-[11px] text-[var(--brand-gold-ink)] border-l-2 border-[var(--brand-gold)] pl-2">
          {bcvNotice}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Calculadora rápida */}
        <div className="lg:col-span-5 ui-card p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] pb-3">
            <ArrowRightLeft className="w-4 h-4 text-[var(--accent-link)]" />
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Simulador de Conversión por Fecha
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Monto Origen
              </label>
              <input
                type="number"
                step="0.01"
                value={calcAmount}
                onChange={(e) => setCalcAmount(e.target.value)}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Moneda</label>
              <select
                value={calcCurrency}
                onChange={(e) => setCalcCurrency(e.target.value as 'USD' | 'VES')}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              >
                <option value="USD">USD → Bolívares</option>
                <option value="VES">Bolívares → USD</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
              Fecha Aplicable
            </label>
            <input
              type="date"
              value={calcDate}
              onChange={(e) => setCalcDate(e.target.value)}
              className="ui-input w-full px-3 py-2 text-xs font-mono-num"
            />
          </div>

          <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Tasa BCV aplicada ({matchedRate.date}):</span>
              <span className="font-mono-num font-semibold text-[var(--text-main)]">
                Bs. {formatRate(matchedRate.usdToVes)} / USD
              </span>
            </div>
            <div className="pt-2 border-t border-[var(--border-hairline)] flex items-baseline justify-between">
              <span className="text-xs text-[var(--text-muted)]">Equivalente calculado:</span>
              <span className="font-mono-num text-base font-bold text-[var(--accent-link)]">
                {calcCurrency === 'USD'
                  ? `Bs. ${formatVES(convertedVal)}`
                  : `USD ${formatUSD(convertedVal)}`}
              </span>
            </div>
          </div>
        </div>

        {/* Registrar nueva tasa */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 ui-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--text-main)] border-b border-[var(--border-hairline)] pb-3">
            Registrar o Actualizar Tasa Diaria / Cierre
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Fecha *</label>
              <input
                required
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Tasa (Bs. por 1 USD) *
              </label>
              <input
                required
                type="number"
                step="0.0001"
                value={usdToVes}
                onChange={(e) => setUsdToVes(e.target.value)}
                placeholder="Ej. 56.8420"
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Fuente</label>
              <select
                value={source}
                onChange={(e) =>
                  setSource(e.target.value as 'BCV Oficial' | 'Referencial' | 'Manual')
                }
                className="ui-input w-full px-3 py-2 text-xs"
              >
                <option value="BCV Oficial">BCV Oficial</option>
                <option value="Referencial">Referencial</option>
                <option value="Manual">Manual</option>
              </select>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[var(--status-err)] border-l-2 border-[var(--status-err)] pl-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Observación
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Tipo de cambio publicado para cierre de mes"
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Guardar Tasa</span>
            </button>
          </div>
        </form>
      </div>

      {/* Tabla de histórico */}
      <div className="ui-card overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
              <th className="py-2.5 px-4 font-medium">Fecha</th>
              <th className="py-2.5 px-4 font-medium">Fuente</th>
              <th className="py-2.5 px-4 font-medium text-right">Tasa Bs. / USD</th>
              <th className="py-2.5 px-4 font-medium">Notas</th>
              <th className="py-2.5 px-4 text-right font-medium">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {rates.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 px-4 text-center text-[var(--text-muted)]">
                  Aún no hay tasas registradas. Pulse «Actualizar desde BCV» o registre una tasa
                  manualmente.
                </td>
              </tr>
            )}
            {rates.map((r) => (
              <tr key={r.id} className="hover:bg-[var(--surface-subtle)]">
                <td className="py-2.5 px-4 font-mono-num font-medium text-[var(--text-main)]">
                  {r.date}
                </td>
                <td className="py-2.5 px-4 text-[var(--text-main)]">{r.source}</td>
                <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--accent-link)]">
                  Bs. {formatRate(r.usdToVes)}
                </td>
                <td className="py-2.5 px-4 text-[var(--text-muted)]">{r.notes || '—'}</td>
                <td className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => void handleDelete(r.id)}
                    className="text-[var(--text-subtle)] hover:text-red-500 p-1 cursor-pointer"
                    title="Eliminar tasa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface TemplatesViewProps {
  templates: CertificationTemplate[];
  onSaveTemplate: (tpl: CertificationTemplate) => Promise<void>;
  onCreateTemplate: (tpl: Partial<CertificationTemplate>) => Promise<void>;
}

const PLACEHOLDERS = [
  '{{CONTADOR_NOMBRE}}',
  '{{CPC_NUMERO}}',
  '{{CLIENTE_NOMBRE}}',
  '{{CLIENTE_IDENTIFICACION}}',
  '{{CLIENTE_ACTIVIDAD}}',
  '{{PERIODO_DESDE}}',
  '{{PERIODO_HASTA}}',
  '{{MONTO_LETRAS_USD}}',
  '{{MONTO_LETRAS_VES}}',
  '{{PROMEDIO_MENSUAL_USD}}',
  '{{TASA_BCV}}',
  '{{DOCUMENTOS_LISTA}}',
  '{{DESTINATARIO}}',
  '{{FECHA_EMISION}}',
];

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  onSaveTemplate,
  onCreateTemplate,
}) => {
  const [selectedId, setSelectedId] = useState(templates[0]?.id || '');
  const active = templates.find((t) => t.id === selectedId) || templates[0];
  const [draft, setDraft] = useState<CertificationTemplate>(active);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = (tpl: CertificationTemplate) => {
    setSelectedId(tpl.id);
    setDraft(tpl);
    setMsg(null);
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveTemplate(draft);
      setMsg('Plantilla actualizada correctamente.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la plantilla.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCopy = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await onCreateTemplate({
        ...draft,
        name: `${draft.name} (Copia)`,
        isDefault: false,
      });
      setMsg('Nueva plantilla creada.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la plantilla.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-main)]">
            Plantillas Profesionales Configurables
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Personalice los textos normativos (NIEA 4410 / NIER) y variables dinámicas por tipo de certificación.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateCopy}
          className="ui-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Duplicar Plantilla</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 ui-card divide-y divide-[var(--border-hairline)] self-start overflow-hidden">
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelect(t)}
              className={`w-full text-left p-4 transition-colors cursor-pointer ${
                draft?.id === t.id ? 'bg-[var(--surface-subtle)]' : 'hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <p className="text-xs font-semibold text-[var(--text-main)]">{t.name}</p>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                {CERTIFICATION_TYPE_LABELS[t.type]} · {t.normativeRef}
              </p>
            </button>
          ))}
        </div>

        {draft && (
          <div className="lg:col-span-8 ui-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--text-main)]">Editor de Plantilla</h3>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
              </button>
            </div>

            {msg && (
              <p className="text-xs bg-[var(--accent-soft-bg)] text-[var(--status-ok)] border border-[var(--border-hairline)] rounded px-3 py-2">
                {msg}
              </p>
            )}

            {error && (
              <p className="text-xs text-[var(--status-err)] border border-[var(--border-hairline)] rounded px-3 py-2">
                {error}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Nombre de la Plantilla
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="ui-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Categoría
                </label>
                <select
                  value={draft.type}
                  onChange={(e) =>
                    setDraft({ ...draft, type: e.target.value as CertificationType })
                  }
                  className="ui-input w-full px-3 py-2 text-xs"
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
                  Encabezado del Documento
                </label>
                <input
                  type="text"
                  value={draft.headerTitle}
                  onChange={(e) => setDraft({ ...draft, headerTitle: e.target.value })}
                  className="ui-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Referencia Normativa
                </label>
                <input
                  type="text"
                  value={draft.normativeRef}
                  onChange={(e) => setDraft({ ...draft, normativeRef: e.target.value })}
                  className="ui-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Cuerpo de la Plantilla
              </label>
              <textarea
                rows={9}
                value={draft.bodyTemplate}
                onChange={(e) => setDraft({ ...draft, bodyTemplate: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Cláusula de Cierre
              </label>
              <textarea
                rows={3}
                value={draft.closingClause}
                onChange={(e) => setDraft({ ...draft, closingClause: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num leading-relaxed"
              />
            </div>

            <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md p-3">
              <p className="text-[11px] font-medium text-[var(--text-main)] mb-1.5">
                Variables automáticas disponibles:
              </p>
              <p className="text-[11px] font-mono-num text-[var(--text-muted)] leading-relaxed">
                {PLACEHOLDERS.join(' · ')}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
