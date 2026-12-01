import type { ExchangeRate } from '../src/types';
import type { SqliteStore } from './database';

/**
 * Actualización automática de la tasa oficial del BCV mediante una API pública
 * (dolarapi.com). La consulta es de solo lectura y no depende de credenciales;
 * si no hay internet o la API falla, la aplicación conserva las tasas locales y
 * sigue operando con normalidad.
 */
export const BCV_API_URL =
  (process.env.BCV_API_URL || '').trim() || 'https://ve.dolarapi.com/v1/dolares/oficial';
export const BCV_SYNC_INTERVAL_MS = 30 * 60 * 1000;
const BCV_TIMEOUT_MS = 7000;
const BCV_SYNC_META_KEY = 'bcv_last_sync';

export interface BcvQuote {
  date: string;
  usdToVes: number;
}

export interface BcvSyncResult {
  ok: boolean;
  updated: boolean;
  skipped?: boolean;
  rate?: ExchangeRate;
  error?: string;
}

function isoDateToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function pickNumber(...values: unknown[]): number {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

/** Consulta la tasa oficial y la normaliza a fecha (AAAA-MM-DD) y Bs./USD. */
export async function fetchBcvQuote(fetchImpl: typeof fetch = fetch): Promise<BcvQuote> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BCV_TIMEOUT_MS);
  try {
    const response = await fetchImpl(BCV_API_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`La API de tasas respondió con estado ${response.status}.`);
    }
    const data = (await response.json()) as Record<string, unknown> & {
      monitors?: Record<string, { price?: number }>;
    };
    const usdToVes = pickNumber(
      data.promedio,
      data.venta,
      data.price,
      data.monitors?.usd?.price
    );
    if (usdToVes <= 0) {
      throw new Error('La API de tasas no devolvió un valor válido para el dólar oficial.');
    }
    const rawDate = [data.fechaActualizacion, data.last_update, data.date, data.updated_at].find(
      (value): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
    );
    return {
      date: rawDate ? rawDate.slice(0, 10) : isoDateToday(),
      usdToVes,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sincroniza la tasa BCV si la última consulta tiene más de `maxAgeMs`.
 * `force` ignora esa ventana (botón "Actualizar desde BCV").
 */
export async function syncBcvRate(
  store: SqliteStore,
  options: { force?: boolean; fetchImpl?: typeof fetch; maxAgeMs?: number } = {}
): Promise<BcvSyncResult> {
  if (process.env.BCV_SYNC_DISABLED === 'true') {
    return { ok: true, updated: false, skipped: true };
  }
  const maxAgeMs = options.maxAgeMs ?? BCV_SYNC_INTERVAL_MS;
  const lastSync = Number(store.getMeta(BCV_SYNC_META_KEY) || 0);
  if (!options.force && Number.isFinite(lastSync) && Date.now() - lastSync < maxAgeMs) {
    return { ok: true, updated: false, skipped: true };
  }

  try {
    const quote = await fetchBcvQuote(options.fetchImpl);
    const previous = store.listRates().find((rate) => rate.date === quote.date);
    const rate = store.upsertRate({
      id: `r-${quote.date}`,
      date: quote.date,
      usdToVes: Number(quote.usdToVes.toFixed(4)),
      source: 'BCV Oficial',
      notes: 'Actualización automática desde la API pública del BCV',
    });
    store.setMeta(BCV_SYNC_META_KEY, String(Date.now()));
    return {
      ok: true,
      updated: !previous || Number(previous.usdToVes) !== Number(rate.usdToVes),
      rate,
    };
  } catch (err: unknown) {
    const error =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'La consulta de la tasa BCV excedió el tiempo de espera.'
          : err.message
        : 'Error desconocido al consultar la tasa BCV.';
    return { ok: false, updated: false, error };
  }
}
