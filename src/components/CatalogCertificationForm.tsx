import React from 'react';
import { CatalogEntry, CatalogField, calculateCatalogSummary } from '../data/certificationCatalog';
import { parseMoneyInput, formatMoneyInput } from '../utils/calculations';
import MoneyInput from './MoneyInput';

type Props = {
  entry: CatalogEntry;
  data: Record<string, unknown>;
  disabled: boolean;
  onChange: (data: Record<string, unknown>) => void;
  onPrepare: () => void;
};

const money = (n: number) => formatMoneyInput(n);

function FieldControl({
  field, value, disabled, onChange,
}: {
  field: CatalogField;
  value: unknown;
  disabled: boolean;
  onChange: (v: unknown) => void;
}) {
  const cls = 'ui-input w-full px-3 py-2 text-xs disabled:opacity-60';
  if (field.kind === 'table') {
    const rows = Array.isArray(value) ? value as Record<string, unknown>[] : [];
    const cols = field.columns || [];
    return (
      <div className="space-y-2">
        <div className="overflow-x-auto border border-[var(--border-hairline)] rounded-md">
          <table className="w-full text-xs">
            <thead><tr>{cols.map(col => <th key={col.key} className="p-2 text-left bg-[var(--surface-subtle)]">{col.label}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="border-t border-[var(--border-hairline)]">
                  {cols.map(col => (
                    <td key={col.key} className="p-1.5 min-w-[110px]">
                      {col.kind === 'select' ? (
                        <select
                          disabled={disabled}
                          value={String(row[col.key] ?? '')}
                          className={cls}
                          onChange={e => onChange(rows.map((item, j) => j === i ? { ...item, [col.key]: e.target.value } : item))}
                        >
                          <option value="">Seleccione…</option>
                          {(col.options || []).map(option => <option key={option} value={option}>{option}</option>)}
                        </select>
                      ) : (
                        col.kind === 'currency' ? (
                          <MoneyInput disabled={disabled} value={String(row[col.key] ?? '')} onChange={amount => onChange(rows.map((item, j) => j === i ? { ...item, [col.key]: amount } : item))} className={cls} />
                        ) : (
                          <input disabled={disabled} type={col.kind === 'date' ? 'date' : 'text'} inputMode={col.kind === 'number' ? 'decimal' : undefined} value={String(row[col.key] ?? '')} className={cls} onChange={e => onChange(rows.map((item, j) => j === i ? { ...item, [col.key]: e.target.value } : item))} />
                        )
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!disabled && <button type="button" className="ui-btn-secondary px-3 py-1.5 text-xs" onClick={() => onChange([...rows, Object.fromEntries(cols.map(col => [col.key, '']))])}>+ Agregar fila</button>}
      </div>
    );
  }
  if (field.kind === 'select') {
    return <select disabled={disabled} className={cls} value={String(value ?? '')} onChange={e => onChange(e.target.value)}><option value="">Seleccione…</option>{(field.options || []).map(option => <option key={option}>{option}</option>)}</select>;
  }
  if (field.kind === 'textarea') return <textarea disabled={disabled} className={cls} rows={3} value={String(value ?? '')} onChange={e => onChange(e.target.value)} />;
  if (field.kind === 'boolean') return <input disabled={disabled} type="checkbox" checked={Boolean(value)} onChange={e => onChange(e.target.checked)} />;
  if (field.kind === 'currency') return <MoneyInput disabled={disabled} className={cls} value={String(value ?? '')} onChange={amount => onChange(amount)} />;
  if (field.kind === 'number') return <input disabled={disabled} className={cls} type="text" inputMode="decimal" value={String(value ?? '')} onChange={e => onChange(e.target.value)} />;
  return <input disabled={disabled} className={cls} type={field.kind === 'date' ? 'date' : 'text'} value={String(value ?? '')} onChange={e => onChange(e.target.value)} />;
}

export function CatalogCertificationForm({ entry, data, disabled, onChange, onPrepare }: Props) {
  const set = (key: string, value: unknown) => onChange({ ...data, [key]: value });
  const summary = calculateCatalogSummary(entry, data);
  const currency = String(data.currencyCode || 'USD');
  const rate = parseMoneyInput(data.exchangeRate, 4);
  const rateDate = String(data.exchangeRateDate || '');
  const fxValid = rate > 0 && Boolean(rateDate);

  return (
    <section className="mt-5 rounded-lg border border-[var(--border-hairline)] p-4 space-y-4">
      <header>
        <h3 className="text-sm font-semibold">{entry.code} · {entry.name}</h3>
        <p className="text-xs text-[var(--text-muted)] mt-1">{entry.purpose}</p>
        <p className="text-[11px] mt-1">Norma de referencia: {entry.norm}. Confirme aplicabilidad y versión vigente antes de emitir.</p>
      </header>

      <div className="rounded-md border border-[var(--border-hairline)] p-3 space-y-3">
        <h4 className="text-xs font-semibold">Moneda y conversión de referencia</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="text-xs">Moneda de captura
            <select disabled={disabled} className="ui-input w-full px-3 py-2 mt-1 text-xs" value={currency} onChange={e => set('currencyCode', e.target.value)}>
              <option value="USD">USD</option><option value="VES">Bs. / VES</option>
            </select>
          </label>
          <label className="text-xs">Tasa Bs. por USD
            <MoneyInput disabled={disabled} className="ui-input w-full px-3 py-2 mt-1 text-xs" value={String(data.exchangeRate ?? '')} decimals={4} onChange={amount => set('exchangeRate', amount)} />
          </label>
          <label className="text-xs">Fecha de tasa
            <input disabled={disabled} className="ui-input w-full px-3 py-2 mt-1 text-xs" type="date" value={rateDate} onChange={e => set('exchangeRateDate', e.target.value)} />
          </label>
        </div>
        <label className="block text-xs">Fuente / criterio de tasa
          <input disabled={disabled} className="ui-input w-full px-3 py-2 mt-1 text-xs" value={String(data.exchangeRateSource || 'Referencial')} onChange={e => set('exchangeRateSource', e.target.value)} />
        </label>
        <p className="text-[11px] text-[var(--text-muted)]">Conversión de apoyo, no tasa oficial automática. Registre fuente y fecha; el programa no descarga ni inventa tasas.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {entry.fields.map(field => (
          <div key={field.key} className={field.kind === 'table' || field.kind === 'textarea' ? 'md:col-span-2' : ''}>
            <label className="block text-xs font-medium mb-1">{field.label}{field.required ? ' *' : ''}</label>
            <FieldControl field={field} value={data[field.key]} disabled={disabled} onChange={value => set(field.key, value)} />
          </div>
        ))}
      </div>

      {summary.length > 0 && (
        <div className="rounded-md bg-[var(--surface-subtle)] p-3 text-xs">
          <strong>Resultados de apoyo calculados</strong>
          {summary.map(item => (
            <p key={item.label}>{item.label}: <strong>{money(item.value)}</strong> {item.unit}
              {item.unit !== 'unidades' && fxValid && <> · {currency === 'USD' ? 'Bs. ' + money(item.value * rate) : 'USD ' + money(item.value / rate)} (tasa {formatMoneyInput(rate, 4)} al {rateDate})</>}
            </p>
          ))}
          <p className="text-[var(--text-muted)] mt-1">Verifique moneda, soportes, alcance y criterio antes de transcribir resultados al documento.</p>
        </div>
      )}

      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">
        <strong>Alcance y cautela profesional:</strong> {entry.scopeWarning}
        <p className="mt-1">Soportes recomendados: {entry.evidence.join(' · ')}</p>
      </div>
      {!disabled && <button type="button" onClick={onPrepare} className="ui-btn-primary px-4 py-2 text-xs">Preparar borrador de redacción con estos datos</button>}
    </section>
  );
}
