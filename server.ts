import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import { execFileSync } from 'node:child_process';
import { derivePaymentStatus, getStore } from './server/database';
import {
  AuditEntry,
  AuthUser,
  Certification,
  CertificationTemplate,
  Client,
  ConversionRule,
  ExchangeRate,
  FeePayment,
  PaymentMethod,
  FirmSettings,
  CERTIFICATION_TYPE_LABELS,
  CONVERSION_RULE_LABELS,
} from './src/types';
import { recalculateIncomeItems } from './src/utils/calculations';
import { CERTIFICATION_CATALOG, validateCatalogData } from './src/data/certificationCatalog';
import { trialInstallationHash, verifyLicenseToken } from './server/licensing';

const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const store = getStore();
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || store.getOrCreateSecret('session_secret');

const LICENSE_PRODUCT_CODE = 'CERTIFICACIONESVE_DESKTOP';
const LICENSE_API_BASE = (process.env.CERTIFICACIONESVE_LICENSE_API_URL || 'https://efasfreelancer.vercel.app').replace(/\/+$/, '');

function getInstallationId(): string {
  // Windows MachineGuid mantiene el mismo identificador al reinstalar la app.
  // Solo se transmite su hash SHA-256; el valor original nunca sale del equipo.
  if (process.platform === 'win32') {
    try {
      const output = execFileSync('reg', [
        'query',
        'HKLM\\SOFTWARE\\Microsoft\\Cryptography',
        '/v',
        'MachineGuid',
      ], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
      const match = output.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (match?.[1]?.trim()) {
        return crypto.createHash('sha256')
          .update('CERTIFICACIONESVE_DEVICE_V1:')
          .update(match[1].trim())
          .digest('hex');
      }
    } catch {
      // Sistemas restringidos: se conserva el identificador aleatorio persistido en SQLite.
    }
  }
  return store.getOrCreateSecret('license_installation_id');
}

function getLicenseState() {
  const installationId = getInstallationId();
  const licensePayload = verifyLicenseToken(store.getMeta('license_paid_token'));
  if (
    licensePayload &&
    licensePayload.installationId === installationId &&
    (licensePayload.perpetualOffline === true ||
      (typeof licensePayload.expiresAt === 'string' && Date.parse(licensePayload.expiresAt) > Date.now())) &&
    (!licensePayload.expiresAt || Date.parse(licensePayload.expiresAt) > Date.now())
  ) {
    return {
      allowed: true,
      mode: licensePayload.expiresAt ? 'trial' as const : 'licensed' as const,
      expiresAt: licensePayload.expiresAt || null,
      installationId,
    };
  }

  const trialPayload = verifyLicenseToken(store.getMeta('license_trial_token'));
  const expectedHash = trialInstallationHash(installationId);
  const now = Date.now();
  const lastSeen = Number(store.getMeta('license_last_seen_at') || 0);
  if (trialPayload && lastSeen > 0 && now + 120000 < lastSeen) {
    return { allowed: false, mode: 'expired' as const, expiresAt: trialPayload.expiresAt || null, installationId };
  }
  if (trialPayload && now >= lastSeen) store.setMeta('license_last_seen_at', String(now));
  if (
    trialPayload &&
    trialPayload.type === 'trial' &&
    trialPayload.installationHash === expectedHash &&
    typeof trialPayload.expiresAt === 'string' &&
    Date.parse(trialPayload.expiresAt) > now
  ) {
    return {
      allowed: true,
      mode: 'trial' as const,
      expiresAt: trialPayload.expiresAt,
      installationId,
    };
  }
  const expiredPayload = trialPayload || licensePayload;
  return {
    allowed: false,
    mode: expiredPayload ? 'expired' as const : 'none' as const,
    expiresAt: expiredPayload?.expiresAt || null,
    installationId,
  };
}

function generateVerificationCode(year: string): string {
  const hex1 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const hex2 = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `AT-${year}-${hex1}-${hex2}`;
}

function uniqueVerificationCode(year: string): string {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const code = generateVerificationCode(year);
    if (!store.findCertificationByVerificationCode(code)) return code;
  }
  throw new Error('No se pudo generar un código de verificación único.');
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function timingSafeStringMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

interface SessionPayload {
  jti: string;
  sub: string;
  name: string;
  exp: number;
}

function signSessionToken(user: AuthUser): string {
  const payload: SessionPayload = {
    jti: crypto.randomUUID(),
    sub: user.username,
    name: user.displayName,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringMatch(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload.jti || !payload.sub || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    if (store.isSessionRevoked(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Sesión no iniciada. Inicie sesión para continuar.' });
  }
  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Sesión inválida o expirada. Inicie sesión nuevamente.' });
  }
  next();
}

function isValidIsoDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  );
}

function finiteOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Valida las fechas del expediente antes de persistir cambios. */
function periodDateError(
  payload: Partial<Certification>,
  existing: Certification | null
): string | null {
  const start = payload.periodStart ?? existing?.periodStart;
  const end = payload.periodEnd ?? existing?.periodEnd;
  if (payload.issuanceDate != null && !isValidIsoDate(payload.issuanceDate)) {
    return 'La fecha de emisión no es válida (AAAA-MM-DD).';
  }
  if (start != null && start !== '' && !isValidIsoDate(start)) {
    return 'La fecha de inicio del período no es válida (AAAA-MM-DD).';
  }
  if (end != null && end !== '' && !isValidIsoDate(end)) {
    return 'La fecha de cierre del período no es válida (AAAA-MM-DD).';
  }
  if (start && end && isValidIsoDate(start) && isValidIsoDate(end) && start > end) {
    return 'El inicio del período no puede ser posterior al cierre.';
  }
  return null;
}

// Límite simple de intentos de acceso para frenar la fuerza bruta.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map<
  string,
  { count: number; windowStart: number; blockedUntil: number }
>();

function loginAttemptKey(req: Request, _username: string): string {
  // La limitación es por IP para impedir que el atacante evada el bloqueo
  // alternando nombres de usuario; el usuario sigue siendo relevante en el log.
  return `ip|${req.ip || req.socket.remoteAddress || 'desconocido'}`;
}

function loginBlockRemainingMs(key: string): number {
  const entry = loginFailures.get(key);
  if (!entry) return 0;
  const now = Date.now();
  if (entry.blockedUntil > now) return entry.blockedUntil - now;
  if (now - entry.windowStart > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
  }
  return 0;
}

function registerLoginFailure(key: string): void {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, windowStart: now, blockedUntil: 0 });
  } else {
    entry.count += 1;
    if (entry.count >= LOGIN_MAX_FAILURES) {
      entry.count = 0;
      entry.blockedUntil = now + LOGIN_WINDOW_MS;
      entry.windowStart = now;
    }
  }
  if (loginFailures.size > 500) {
    for (const [storedKey, stored] of loginFailures) {
      if (stored.blockedUntil < now && now - stored.windowStart > LOGIN_WINDOW_MS) {
        loginFailures.delete(storedKey);
      }
    }
  }
}

function normalizeFee(
  incoming: Partial<Certification['fee']> | undefined,
  base: Certification['fee'] | undefined,
  summaryRate: number
): Certification['fee'] {
  // Los abonos solo entran por /api/certifications/:id/payments. Si se
  // aceptaran aquí, un cliente podría inyectar pagos falsos (incluso negativos)
  // sin quedar registrado en la bitácora ni poder auditarse.
  const payments = Array.isArray(base?.payments) ? base!.payments : [];
  const agreedAmountUsd = Math.max(0, finiteOr(incoming?.agreedAmountUsd ?? base?.agreedAmountUsd, 0));
  const rate = summaryRate > 0 ? summaryRate : 0;
  const agreedAmountVes = Math.max(
    0,
    finiteOr(incoming?.agreedAmountVes ?? base?.agreedAmountVes, agreedAmountUsd * rate)
  );
  const billingCurrency: 'USD' | 'VES' =
    incoming?.billingCurrency === 'VES'
      ? 'VES'
      : incoming?.billingCurrency === 'USD'
      ? 'USD'
      : base?.billingCurrency ?? 'USD';
  // El estado "exonerado" es una decisión del contador que se registra en la
  // bitácora vía /payments (markExempt): no se acepta desde el cuerpo, de lo
  // contrario un cliente podría marcar honorarios como exonerados sin rastro.
  const paymentStatus = base?.paymentStatus === 'exonerado' ? 'exonerado' : 'pendiente';
  const fee = {
    agreedAmountUsd,
    agreedAmountVes,
    billingCurrency,
    paymentStatus,
    payments,
  };
  return { ...fee, paymentStatus: derivePaymentStatus(fee) };
}

function normalizeCertification(
  payload: Partial<Certification>,
  existing: Certification | null
): Certification {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const reference = existing ?? ({} as Certification);
  const requested = payload.status;
  const locked = Boolean(
    existing && (existing.status === 'emitida' || existing.status === 'anulada')
  );
  // El flujo borrador -> en revisión -> emisión debe poder persistirse; una
  // certificación emitida o anulada queda inmutable.
  const status: Certification['status'] = locked
    ? existing!.status
    : requested === 'en_revision'
    ? 'en_revision'
    : requested === 'borrador'
    ? 'borrador'
    : existing?.status ?? 'borrador';

  const merged: Certification = {
    ...reference,
    ...payload,
    id: existing ? existing.id : String(payload.id || ''),
    certificateNumber: existing ? existing.certificateNumber : null,
    draftCode: existing ? existing.draftCode : '',
    verificationCode: existing ? existing.verificationCode : '',
    status,
    incomeItems: Array.isArray(payload.incomeItems)
      ? payload.incomeItems
      : existing?.incomeItems ?? [],
    supportingDocuments: Array.isArray(payload.supportingDocuments)
      ? payload.supportingDocuments
      : existing?.supportingDocuments ?? [],
    type:
      payload.type && CERTIFICATION_TYPE_LABELS[payload.type]
        ? payload.type
        : existing?.type ?? 'ingresos_personales',
    conversionRule:
      payload.conversionRule && CONVERSION_RULE_LABELS[payload.conversionRule]
        ? (payload.conversionRule as ConversionRule)
        : existing?.conversionRule ?? 'transaction_date',
    includeSignature: payload.includeSignature ?? existing?.includeSignature ?? true,
    includeStamp: payload.includeStamp ?? existing?.includeStamp ?? true,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  // Saneamiento: nunca persistir tipos inesperados, fechas inválidas ni
  // montos no numéricos que romperían el PDF y los cálculos.
  merged.title =
    typeof merged.title === 'string' && merged.title.trim()
      ? merged.title
      : 'CERTIFICACIÓN DE INGRESOS';
  merged.recipient = typeof merged.recipient === 'string' ? merged.recipient : '';
  merged.city = typeof merged.city === 'string' ? merged.city : '';
  merged.draftBodyText = typeof merged.draftBodyText === 'string' ? merged.draftBodyText : '';
  merged.closingClause = typeof merged.closingClause === 'string' ? merged.closingClause : '';
  merged.observations = typeof merged.observations === 'string' ? merged.observations : '';
  merged.issuanceDate = isValidIsoDate(merged.issuanceDate)
    ? merged.issuanceDate
    : existing?.issuanceDate ?? today;
  merged.periodStart = isValidIsoDate(merged.periodStart) ? merged.periodStart : today;
  merged.periodEnd =
    isValidIsoDate(merged.periodEnd) && merged.periodEnd >= merged.periodStart
      ? merged.periodEnd
      : merged.periodStart;
  merged.monthsCount = Math.max(
    1,
    Math.floor(finiteOr(merged.monthsCount, existing?.monthsCount ?? 1))
  );
  merged.appliedSummaryRate =
    Math.max(0, finiteOr(merged.appliedSummaryRate, existing?.appliedSummaryRate ?? 0));
  merged.totalGrossUsd = Math.max(0, finiteOr(merged.totalGrossUsd, existing?.totalGrossUsd ?? 0));
  merged.totalGrossVes = Math.max(0, finiteOr(merged.totalGrossVes, existing?.totalGrossVes ?? 0));
  merged.totalDeductionsUsd = Math.max(
    0,
    finiteOr(merged.totalDeductionsUsd, existing?.totalDeductionsUsd ?? 0)
  );
  merged.totalDeductionsVes = Math.max(
    0,
    finiteOr(merged.totalDeductionsVes, existing?.totalDeductionsVes ?? 0)
  );
  merged.totalNetUsd = Math.max(0, finiteOr(merged.totalNetUsd, existing?.totalNetUsd ?? 0));
  merged.totalNetVes = Math.max(0, finiteOr(merged.totalNetVes, existing?.totalNetVes ?? 0));
  merged.monthlyAverageUsd = Math.max(
    0,
    finiteOr(merged.monthlyAverageUsd, existing?.monthlyAverageUsd ?? 0)
  );
  merged.monthlyAverageVes = Math.max(
    0,
    finiteOr(merged.monthlyAverageVes, existing?.monthlyAverageVes ?? 0)
  );
  merged.reprintCount = Math.max(
    0,
    Math.floor(finiteOr(merged.reprintCount, existing?.reprintCount ?? 0))
  );
  merged.fee = normalizeFee(payload.fee, existing?.fee, merged.appliedSummaryRate);
  return merged;
}

/** Recomputes derived certification figures server-side using the stored BCV history. */
function recomputeCertificationFinancials(cert: Certification): Certification {
  const computed = recalculateIncomeItems(
    cert.incomeItems.map((item) => ({
      ...item,
      originalAmount: Math.max(0, finiteOr(item.originalAmount, 0)),
      deductionAmount: Math.max(0, finiteOr(item.deductionAmount, 0)),
    })),
    cert.conversionRule,
    store.listRates(),
    cert.periodEnd,
    cert.issuanceDate
  );
  const months = Math.max(1, Math.floor(finiteOr(cert.monthsCount, 1)));
  return {
    ...cert,
    incomeItems: computed.items,
    totalGrossUsd: computed.totalGrossUsd,
    totalGrossVes: computed.totalGrossVes,
    totalDeductionsUsd: computed.totalDeductionsUsd,
    totalDeductionsVes: computed.totalDeductionsVes,
    totalNetUsd: computed.totalNetUsd,
    totalNetVes: computed.totalNetVes,
    appliedSummaryRate: computed.appliedSummaryRate,
    monthlyAverageUsd: Number((computed.totalNetUsd / months).toFixed(2)),
    monthlyAverageVes: Number((computed.totalNetVes / months).toFixed(2)),
    fee: normalizeFee(cert.fee, cert.fee, computed.appliedSummaryRate),
  };
}

/** Datos estrictamente necesarios para validar un folio en la pantalla de consulta. */
function toPublicCertification(cert: Certification) {
  return {
    id: cert.id,
    certificateNumber: cert.certificateNumber,
    status: cert.status,
    issuanceDate: cert.issuanceDate,
    totalNetUsd: cert.totalNetUsd,
    totalNetVes: cert.totalNetVes,
    reprintCount: cert.reprintCount,
  };
}

function maskPublicTaxId(taxId: string): string {
  const digitCount = (taxId.match(/\d/g) || []).length;
  let visibleDigits = 0;
  return taxId.replace(/\d/g, (digit) => {
    visibleDigits += 1;
    return visibleDigits > digitCount - 4 ? digit : '•';
  });
}

function toPublicClient(client: Client | null) {
  if (!client) return null;
  return {
    name: client.name,
    taxId: maskPublicTaxId(client.taxId),
  };
}

function appendAudit(entry: Omit<AuditEntry, 'id' | 'timestamp'>): AuditEntry[] {
  store.appendAudit(entry);
  return store.listAudit();
}


async function startServer() {
  const integrity = store.integrityCheck();
  if (integrity.length !== 1 || integrity[0] !== 'ok') {
    throw new Error(`SQLite local no superó la comprobación de integridad: ${integrity.join('; ')}`);
  }
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  if (process.env.NODE_ENV === 'production') {
    app.use((_req, res, next) => {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      next();
    });
  }


  // --------------------------------------------- licenciamiento y prueba
  app.get('/api/license/status', (_req, res) => {
    const state = getLicenseState();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      allowed: state.allowed,
      mode: state.mode,
      expiresAt: state.expiresAt,
      remainingMs: state.expiresAt ? Math.max(0, Date.parse(state.expiresAt) - Date.now()) : null,
    });
  });

  app.post('/api/license/trial', async (_req, res) => {
    const current = getLicenseState();
    if (current.allowed) return res.json({ ok: true, ...current });
    if (store.getMeta('license_trial_token')) {
      return res.status(409).json({ error: 'La prueba de 48 horas de este equipo ya fue utilizada o venció.' });
    }
    try {
      const response = await fetch(`${LICENSE_API_BASE}/api/product-trials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ productCode: LICENSE_PRODUCT_CODE, installationId: current.installationId }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json() as { token?: string; error?: string };
      if (!response.ok || !data.token) {
        return res.status(response.status || 503).json({ error: data.error || 'No se pudo iniciar la prueba.' });
      }
      const payload = verifyLicenseToken(data.token);
      const expectedHash = crypto.createHash('sha256').update('CERTIFICACIONESVE_TRIAL_V1:').update(current.installationId).digest('hex');
      if (!payload || payload.type !== 'trial' || payload.installationHash !== expectedHash) {
        return res.status(502).json({ error: 'El servidor de licencias devolvió una prueba no válida.' });
      }
      store.setMeta('license_trial_token', data.token);
      return res.status(201).json({ ok: true, ...getLicenseState() });
    } catch {
      return res.status(503).json({ error: 'Se requiere conexión a Internet para iniciar la prueba gratuita.' });
    }
  });

  // Permite recuperar una extensión de prueba emitida desde CRM-SICOVEN.
  // El CRM conserva el registro original por equipo y solo devuelve el token
  // actualizado si el administrador extendió su fecha de expiración.
  app.post('/api/license/trial-refresh', async (_req, res) => {
    const current = getLicenseState();
    if (current.allowed) return res.json({ ok: true, ...current });
    try {
      const response = await fetch(`${LICENSE_API_BASE}/api/product-trials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ productCode: LICENSE_PRODUCT_CODE, installationId: current.installationId, refresh: true }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json() as { token?: string; error?: string };
      if (!response.ok || !data.token) {
        return res.status(response.status || 503).json({ error: data.error || 'No existe una extensión de prueba vigente en CRM-SICOVEN.' });
      }
      const payload = verifyLicenseToken(data.token);
      const expectedHash = trialInstallationHash(current.installationId);
      if (!payload || payload.type !== 'trial' || payload.installationHash !== expectedHash ||
          typeof payload.expiresAt !== 'string' || Date.parse(payload.expiresAt) <= Date.now()) {
        return res.status(502).json({ error: 'La extensión recibida no superó la verificación criptográfica.' });
      }
      store.setMeta('license_trial_token', data.token);
      store.setMeta('license_last_seen_at', String(Date.now()));
      return res.json({ ok: true, ...getLicenseState() });
    } catch {
      return res.status(503).json({ error: 'No se pudo consultar la extensión. Verifica la conexión a Internet.' });
    }
  });

  app.post('/api/license/activate', async (req, res) => {
    const licenseKey = typeof req.body?.licenseKey === 'string' ? req.body.licenseKey.trim() : '';
    if (!licenseKey || licenseKey.length > 120) {
      return res.status(400).json({ error: 'Introduce la clave de licencia recibida después de aprobar el pago.' });
    }
    const state = getLicenseState();
    try {
      const response = await fetch(`${LICENSE_API_BASE}/api/activations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({
          licenseKey,
          productCode: LICENSE_PRODUCT_CODE,
          installationId: state.installationId,
          deviceLabel: 'Equipo Windows',
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json() as { offlineToken?: string; error?: string };
      if (!response.ok || !data.offlineToken) {
        return res.status(response.status || 503).json({ error: data.error || 'No se pudo activar la licencia.' });
      }
      const payload = verifyLicenseToken(data.offlineToken);
      if (
        !payload ||
        payload.installationId !== state.installationId ||
        (payload.perpetualOffline !== true &&
          (typeof payload.expiresAt !== 'string' || Date.parse(payload.expiresAt) <= Date.now()))
      ) {
        return res.status(502).json({ error: 'La licencia recibida no superó la verificación criptográfica.' });
      }
      store.setMeta('license_paid_token', data.offlineToken);
      store.setMeta('license_trial_token', '');
      return res.json({ ok: true, ...getLicenseState() });
    } catch {
      return res.status(503).json({ error: 'No se pudo conectar con el servidor para activar la licencia.' });
    }
  });

  // El servidor local bloquea todas las funciones privadas cuando no hay
  // licencia válida; la consulta pública de folios permanece disponible.
  app.use('/api', (req, res, next) => {
    if (
      req.path.startsWith('/license/') ||
      req.path.startsWith('/verify/')
    ) return next();
    const state = getLicenseState();
    if (!state.allowed) {
      return res.status(423).json({
        error: state.mode === 'expired'
          ? 'La prueba gratuita terminó o se detectó un cambio del reloj. Activa una licencia para continuar.'
          : 'Activa una prueba gratuita o una licencia para utilizar Certificaciones VE.',
        code: 'LICENSE_REQUIRED',
      });
    }
    next();
  });

  // ---------------------------------------------------------------- auth

  app.get('/api/auth/status', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    res.json({
      configured: Boolean(envPasscode || store.getAuthAccount()),
      envManaged: Boolean(envPasscode),
      authenticated: Boolean(session),
      user: session ? { username: session.sub, displayName: session.name } : null,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode || store.getAuthAccount()) {
      return res.status(409).json({
        error: 'El acceso inicial ya fue configurado. Utilice el formulario de inicio de sesión.',
      });
    }
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (username.length < 3 || username.length > 64) {
      return res.status(400).json({ error: 'El usuario debe tener entre 3 y 64 caracteres.' });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }

    const displayName = store.getSettings().accountantName || username;
    const created = store.createAuthAccountIfAbsent({
      username,
      passwordHash: hashPasswordScrypt(password),
      displayName,
      updatedAt: new Date().toISOString(),
    });
    if (!created) {
      return res.status(409).json({
        error: 'El acceso inicial acaba de ser configurado por otra solicitud. Utilice el formulario de inicio de sesión.',
      });
    }
    appendAudit({
      action: 'Acceso Inicial Configurado',
      entityType: 'configuracion',
      entityId: 'auth-account',
      entityLabel: username,
      actor: displayName,
      details: `Credenciales iniciales del sistema CERTIFICACIONES VE registradas para el usuario "${username}".`,
    });

    const user: AuthUser = { username, displayName };
    const token = signSessionToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const envUsername = (process.env.ADMIN_USERNAME || 'contador').trim();
    const settings = store.getSettings();

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password) {
      return res.status(400).json({ error: 'Ingrese su usuario y contraseña.' });
    }

    const attemptKey = loginAttemptKey(req, username);
    const blockedMs = loginBlockRemainingMs(attemptKey);
    if (blockedMs > 0) {
      const minutes = Math.max(1, Math.ceil(blockedMs / 60_000));
      return res.status(429).json({
        error: `Demasiados intentos fallidos. Intente de nuevo en ${minutes} minuto(s).`,
      });
    }

    if (envPasscode) {
      const userOk = timingSafeStringMatch(username.toLowerCase(), envUsername.toLowerCase());
      const passOk = timingSafeStringMatch(password, envPasscode);
      if (!userOk || !passOk) {
        registerLoginFailure(attemptKey);
        return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      }
      loginFailures.delete(attemptKey);
      const user: AuthUser = {
        username: envUsername,
        displayName: settings.accountantName || envUsername,
      };
      return res.json({ token: signSessionToken(user), user });
    }

    const account = store.getAuthAccount();
    if (!account) {
      return res.status(400).json({
        error: 'Aún no se ha configurado el usuario inicial del sistema.',
      });
    }

    const userOk = timingSafeStringMatch(username.toLowerCase(), account.username.toLowerCase());
    const passOk = verifyPasswordScrypt(password, account.passwordHash);
    if (!userOk || !passOk) {
      registerLoginFailure(attemptKey);
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }
    loginFailures.delete(attemptKey);

    const user: AuthUser = {
      username: account.username,
      displayName: settings.accountantName || account.displayName,
    };
    res.json({ token: signSessionToken(user), user });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const session = verifySessionToken(token);
      if (session) store.revokeSession(session.jti, session.exp);
    }
    res.json({ ok: true });
  });

  // ----------------------------------------------------------- bootstrap

  // La carga de datos es exclusivamente local: SQLite es la fuente de verdad.
  app.get('/api/bootstrap', requireAuth, (_req, res) => {
    res.json(store.loadForClient());
  });
  
  // Descarga una copia SQLite consistente en el mismo equipo, sin enviar datos a la nube.
  app.get('/api/database/backup', requireAuth, (_req, res) => {
    const dateTag = new Date().toISOString().slice(0, 10);
    const downloadName = `CertificacionesVE-respaldo-${dateTag}.sqlite3`;
    const tempPath = path.join(os.tmpdir(), `certve-backup-${crypto.randomUUID()}.sqlite3`);
    try {
      store.backupTo(tempPath);
      appendAudit({
        action: 'Respaldo SQLite Generado',
        entityType: 'configuracion',
        entityId: 'sqlite-backup',
        entityLabel: downloadName,
        actor: store.getSettings().accountantName,
        details: 'Se generó un respaldo local consistente de la base SQLite.',
      });
      res.download(tempPath, downloadName, (err) => {
        try { fs.rmSync(tempPath, { force: true }); } catch {}
        if (err && !res.headersSent) {
          res.status(500).json({ error: 'No se pudo entregar el respaldo SQLite.' });
        }
      });
    } catch (err) {
      try { fs.rmSync(tempPath, { force: true }); } catch {}
      console.error('[backup] Error creando respaldo local:', err);
      res.status(500).json({ error: 'No se pudo generar el respaldo de la base de datos.' });
    }
  });

  // Restaura un respaldo SQLite validado; primero guarda una copia automática del estado actual.
  app.post('/api/database/restore', requireAuth, express.raw({ type: 'application/octet-stream', limit: '200mb' }), (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length < 100) return res.status(400).json({ error: 'El archivo está vacío o no se pudo leer.' });
    const backupDir = path.join(path.dirname(store.filePath), 'backups');
    const tag = new Date().toISOString().replace(/[:.]/g, '-');
    const safetyPath = path.join(backupDir, 'CertificacionesVE-automatico-antes-restaurar-' + tag + '.sqlite3');
    const uploadPath = path.join(os.tmpdir(), 'certve-restore-' + crypto.randomUUID() + '.sqlite3');
    try {
      fs.mkdirSync(backupDir, { recursive: true });
      store.backupTo(safetyPath);
      fs.writeFileSync(uploadPath, req.body, { flag: 'wx' });
      store.restoreFromBackup(uploadPath);
      appendAudit({ action: 'Base SQLite Restaurada', entityType: 'configuracion', entityId: 'sqlite-restore', entityLabel: 'Respaldo SQLite', actor: store.getSettings().accountantName || 'Sistema', details: 'Respaldo validado y restaurado. Copia automática previa: ' + path.basename(safetyPath) + '.' });
      res.json({ ok: true, message: 'Respaldo restaurado. La licencia de este equipo se conservó.', safetyBackup: path.basename(safetyPath) });
    } catch (err) {
      console.error('[restore] Error restaurando SQLite:', err);
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo restaurar el respaldo.' });
    } finally { try { fs.rmSync(uploadPath, { force: true }); } catch {} }
  });

  // Reset destructivo con confirmación escrita, confirmación UI y copia automática previa.
  app.post('/api/database/reset', requireAuth, (req, res) => {
    if (req.body?.confirmation !== 'RESTABLECER') return res.status(400).json({ error: 'Confirmación inválida. Escriba RESTABLECER.' });
    const backupDir = path.join(path.dirname(store.filePath), 'backups');
    const tag = new Date().toISOString().replace(/[:.]/g, '-');
    const safetyPath = path.join(backupDir, 'CertificacionesVE-automatico-antes-reset-' + tag + '.sqlite3');
    try {
      fs.mkdirSync(backupDir, { recursive: true });
      store.backupTo(safetyPath);
      store.resetToFactory();
      appendAudit({ action: 'Restablecimiento de Fábrica', entityType: 'configuracion', entityId: 'sqlite-factory-reset', entityLabel: 'SQLite local', actor: 'Sistema', details: 'Base local restablecida. Licencia preservada. Copia previa: ' + path.basename(safetyPath) + '.' });
      res.json({ ok: true, message: 'Base restablecida. La licencia permanece activa; configure nuevamente el acceso.', safetyBackup: path.basename(safetyPath) });
    } catch (err) {
      console.error('[reset] Error en reset de fábrica:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo restablecer la base de datos.' });
    }
  });

  // ------------------------------------------------------------- clients

  app.post('/api/clients', requireAuth, (req, res) => {
    const payload = req.body as Partial<Client>;
    if (!payload.name?.trim() || !payload.taxId?.trim()) {
      return res.status(400).json({ error: 'Nombre/Razón Social y Cédula/RIF son obligatorios.' });
    }
    const now = new Date().toISOString();
    const client: Client = {
      id: `cli-${crypto.randomUUID().slice(0, 8)}`,
      personType: payload.personType === 'juridica' ? 'juridica' : 'natural',
      taxId: payload.taxId.trim().toUpperCase(),
      name: payload.name.trim(),
      tradeName: payload.tradeName?.trim() || '',
      legalRepresentative: payload.legalRepresentative?.trim() || '',
      legalRepId: payload.legalRepId?.trim() || '',
      activity: payload.activity?.trim() || 'Actividad económica independiente',
      address: payload.address?.trim() || '',
      phone: payload.phone?.trim() || '',
      email: payload.email?.trim() || '',
      status: payload.status === 'archivado' ? 'archivado' : 'activo',
      notes: payload.notes?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };
    store.insertClient(client);
    const auditLogs = appendAudit({
      action: 'Cliente Registrado',
      entityType: 'cliente',
      entityId: client.id,
      entityLabel: `${client.name} (${client.taxId})`,
      actor: store.getSettings().accountantName,
      details: `Expediente abierto como Persona ${
        client.personType === 'juridica' ? 'Jurídica' : 'Natural'
      }.`,
    });
    res.status(201).json({ client, auditLogs });
  });

  app.put('/api/clients/:id', requireAuth, (req, res) => {
    const existing = store.getClient(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Cliente no encontrado.' });
    const payload = req.body as Partial<Client>;
    const name = (payload.name ?? existing.name).trim();
    const taxId = (payload.taxId ?? existing.taxId).trim().toUpperCase();
    if (!name || !taxId) {
      return res.status(400).json({ error: 'Nombre/Razón Social y Cédula/RIF son obligatorios.' });
    }
    const updated: Client = {
      ...existing,
      personType:
        payload.personType === 'juridica' || payload.personType === 'natural'
          ? payload.personType
          : existing.personType,
      ...payload,
      id: existing.id,
      name,
      taxId,
      status: payload.status === 'archivado' ? 'archivado' : payload.status === 'activo' ? 'activo' : existing.status,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    store.updateClient(updated);
    const auditLogs = appendAudit({
      action: 'Expediente Actualizado',
      entityType: 'cliente',
      entityId: updated.id,
      entityLabel: `${updated.name} (${updated.taxId})`,
      actor: store.getSettings().accountantName,
      details: `Actualización de datos del expediente (${updated.status}).`,
    });
    res.json({ client: updated, auditLogs });
  });

  // ------------------------------------------------------ certifications

  app.post('/api/certifications', requireAuth, (req, res) => {
    const payload = req.body as Partial<Certification>;
    if (!payload.clientId) {
      return res.status(400).json({ error: 'Debe seleccionar un cliente del expediente.' });
    }
    const client = store.getClient(payload.clientId);
    if (!client) {
      return res.status(400).json({ error: 'El cliente seleccionado no existe en el expediente.' });
    }
    const dateError = periodDateError(payload, null);
    if (dateError) return res.status(400).json({ error: dateError });
    const now = new Date().toISOString();
    const issuanceDate = isValidIsoDate(payload.issuanceDate)
      ? payload.issuanceDate!
      : now.slice(0, 10);
    const year = issuanceDate.slice(0, 4);

    const cert = recomputeCertificationFinancials(normalizeCertification(
      {
        ...payload,
        id: `cert-${crypto.randomUUID().slice(0, 8)}`,
        issuanceDate,
        status: payload.status === 'en_revision' ? 'en_revision' : 'borrador',
      },
      null
    ));
    cert.draftCode = store.nextDraftCode();
    cert.verificationCode = uniqueVerificationCode(year);
    cert.issuedAt = null;
    cert.reprintCount = 0;

    store.insertCertification(cert);
    const auditLogs = appendAudit({
      action: 'Borrador Creado',
      entityType: 'certificacion',
      entityId: cert.id,
      entityLabel: cert.draftCode,
      actor: store.getSettings().accountantName,
      details: `Nuevo expediente de certificación (${cert.catalogCode ? `${cert.catalogCode} · ${cert.title}` : CERTIFICATION_TYPE_LABELS[cert.type]}) para ${client.name}.`,
    });
    res.status(201).json({ certification: cert, auditLogs });
  });

  app.put('/api/certifications/:id', requireAuth, (req, res) => {
    const existing = store.getCertification(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (existing.status === 'emitida' || existing.status === 'anulada') {
      return res.status(409).json({
        error:
          'Una certificación emitida o anulada no puede modificarse directamente. Cree una nueva o anule el folio.',
      });
    }
    const payload = req.body as Partial<Certification>;
    const clientId = payload.clientId ?? existing.clientId;
    if (!store.getClient(clientId)) {
      return res.status(400).json({ error: 'El cliente seleccionado no existe en el expediente.' });
    }
    const dateError = periodDateError(payload, existing);
    if (dateError) return res.status(400).json({ error: dateError });
    const updated = recomputeCertificationFinancials(normalizeCertification(payload, existing));
    updated.clientId = clientId;

    store.updateCertification(updated);
    const auditLogs = appendAudit({
      action: 'Certificación Guardada',
      entityType: 'certificacion',
      entityId: updated.id,
      entityLabel: updated.certificateNumber || updated.draftCode,
      actor: store.getSettings().accountantName,
      details: `Actualización de cálculos, documentos o redacción (${updated.status}).`,
    });
    res.json({ certification: updated, auditLogs });
  });

  app.post('/api/certifications/:id/issue', requireAuth, (req, res) => {
    const existing = store.getCertification(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (existing.status === 'emitida') {
      return res.status(409).json({ error: 'Esta certificación ya fue emitida oficialmente.' });
    }
    if (existing.status === 'anulada') {
      return res.status(409).json({ error: 'No se puede emitir una certificación anulada.' });
    }

    // Validar el contenido antes de consumir un consecutivo: no debe quedar
    // un folio reservado (ni un hueco en la numeración) por una emisión fallida.
    // Emission uses the saved draft as the single source of truth; do not accept
    // client-side edits or financial overrides at the moment a folio is issued.
    const issued = recomputeCertificationFinancials(normalizeCertification({}, existing));
    if (issued.catalogCode) {
      const catalogEntry = CERTIFICATION_CATALOG.find((entry) => entry.code === issued.catalogCode);
      const catalogErrors = catalogEntry
        ? validateCatalogData(catalogEntry, issued.catalogData ?? {})
        : ['No se reconoce el código de ficha del catálogo.'];
      if (catalogErrors.length) {
        return res.status(400).json({ error: catalogErrors.join(' · ') });
      }
    } else {
      if (!(issued.totalNetUsd > 0 || issued.totalNetVes > 0)) {
        return res.status(400).json({
          error:
            'No puede emitirse una certificación sin ingresos calculados: el monto neto debe ser mayor a cero.',
        });
      }
      // El flujo clásico de ingresos necesita tasa BCV para expresar el monto en Bs.
      if (!(issued.totalNetVes > 0) || !(issued.appliedSummaryRate > 0)) {
        return res.status(400).json({
          error:
            'No puede emitirse una certificación sin tasa BCV aplicada. Actualice la tasa desde «Tasas BCV» y vuelva a calcular los montos.',
        });
      }
    }
    if (!issued.draftBodyText.trim()) {
      return res.status(400).json({
        error:
          'No puede emitirse una certificación sin el cuerpo del documento: compile la plantilla o redacte el texto.',
      });
    }

    const settings = store.getSettings();
    const year = (issued.issuanceDate || new Date().toISOString().slice(0, 10)).slice(0, 4);
    const prefix = settings.numberPrefix || 'CERT';
    const padding = Math.max(1, Number(settings.numberPadding) || 4);
    let seq = Math.max(1, Number(settings.nextSequence) || 1);
    let certificateNumber = `${prefix}-${year}-${String(seq).padStart(padding, '0')}`;
    // Evita folios duplicados si el consecutivo configurado quedó por debajo
    // de uno ya emitido (por ejemplo, al restaurar un respaldo).
    while (store.certificateNumberExists(certificateNumber) && seq < 1_000_000) {
      seq += 1;
      certificateNumber = `${prefix}-${year}-${String(seq).padStart(padding, '0')}`;
    }

    const now = new Date().toISOString();
    issued.certificateNumber = certificateNumber;
    issued.status = 'emitida';
    issued.issuedAt = now;
    issued.annulledAt = null;
    issued.annulledReason = '';
    issued.updatedAt = now;

    store.updateCertification(issued);
    store.saveSettings({ ...settings, nextSequence: seq + 1 });

    const client = store.getClient(issued.clientId);
    const auditLogs = appendAudit({
      action: 'Certificación Emitida',
      entityType: 'certificacion',
      entityId: issued.id,
      entityLabel: certificateNumber,
      actor: settings.accountantName,
      details: `Emisión oficial con consecutivo ${certificateNumber} y código ${
        issued.verificationCode
      } para ${client?.name || 'Cliente'} (USD ${issued.totalNetUsd.toFixed(2)}).`,
    });
    res.json({
      certification: issued,
      settings: store.getSettings(),
      auditLogs,
    });
  });

  app.post('/api/certifications/:id/annul', requireAuth, (req, res) => {
    const existing = store.getCertification(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (existing.status === 'anulada') {
      return res.status(409).json({ error: 'Esta certificación ya se encuentra anulada.' });
    }
    if (existing.status !== 'emitida') {
      return res.status(409).json({
        error: 'Solo puede anularse un folio emitido. Un borrador puede descartarse sin anulación.',
      });
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ error: 'Debe indicar el motivo de anulación para la auditoría.' });
    }
    const now = new Date().toISOString();
    const updated: Certification = {
      ...existing,
      status: 'anulada',
      annulledAt: now,
      annulledReason: reason,
      updatedAt: now,
    };
    store.updateCertification(updated);
    const auditLogs = appendAudit({
      action: 'Certificación Anulada',
      entityType: 'certificacion',
      entityId: updated.id,
      entityLabel: updated.certificateNumber || updated.draftCode,
      actor: store.getSettings().accountantName,
      details: `Anulación registrada. Motivo: ${reason}`,
    });
    res.json({ certification: updated, auditLogs });
  });

  // Descartar un borrador: el propio sistema indicaba "un borrador puede
  // descartarse", pero no existía ninguna vía para hacerlo.
  app.delete('/api/certifications/:id', requireAuth, (req, res) => {
    const existing = store.getCertification(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (existing.status === 'emitida' || existing.status === 'anulada') {
      return res.status(409).json({
        error:
          'Solo pueden descartarse borradores o expedientes en revisión; un folio emitido debe anularse con motivo.',
      });
    }
    if (!store.deleteCertification(existing.id)) {
      return res.status(404).json({ error: 'Certificación no encontrada.' });
    }
    const auditLogs = appendAudit({
      action: 'Borrador Descartado',
      entityType: 'certificacion',
      entityId: existing.id,
      entityLabel: existing.draftCode || existing.id,
      actor: store.getSettings().accountantName,
      details: `Se descartó el expediente en estado ${existing.status} sin emisión de folio.`,
    });
    res.json({ deletedId: existing.id, auditLogs });
  });

  app.post('/api/certifications/:id/reprint', requireAuth, (req, res) => {
    const existing = store.getCertification(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (existing.status !== 'emitida') {
      return res.status(409).json({
        error: 'Solo se registran reimpresiones de folios emitidos oficialmente.',
      });
    }
    const updated: Certification = {
      ...existing,
      reprintCount: (existing.reprintCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    store.updateCertification(updated);
    const auditLogs = appendAudit({
      action: 'PDF Generado / Reimpreso',
      entityType: 'certificacion',
      entityId: updated.id,
      entityLabel: updated.certificateNumber || updated.draftCode,
      actor: store.getSettings().accountantName,
      details: `Descarga / reimpresión N° ${updated.reprintCount} del documento PDF.`,
    });
    res.json({ certification: updated, auditLogs });
  });

  // ----------------------------------------------------- fee payments

  app.post('/api/certifications/:id/payments', requireAuth, (req, res) => {
    const cert = store.getCertification(req.params.id);
    if (!cert) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (cert.status === 'anulada') {
      return res.status(409).json({ error: 'No se registran pagos sobre folios anulados.' });
    }

    const payload = req.body as Partial<FeePayment> & { markExempt?: boolean };
    const settings = store.getSettings();

    if (payload.markExempt) {
      if (cert.fee.payments.length > 0) {
        return res.status(409).json({
          error: 'No se puede exonerar un honorario después de registrar abonos. Revierta o concilie los pagos antes de cambiar el estado.',
        });
      }
      if (cert.fee.paymentStatus === 'exonerado') {
        return res.status(409).json({ error: 'Este honorario ya está exonerado.' });
      }
      cert.fee = { ...cert.fee, paymentStatus: 'exonerado' };
      cert.updatedAt = new Date().toISOString();
      store.updateCertification(cert);
      const auditLogs = appendAudit({
        action: 'Honorario Exonerado',
        entityType: 'honorario',
        entityId: cert.id,
        entityLabel: cert.certificateNumber || cert.draftCode,
        actor: settings.accountantName,
        details: 'Honorario profesional marcado como exonerado.',
      });
      return res.json({ certification: cert, auditLogs });
    }

    if (cert.fee.paymentStatus === 'exonerado') {
      return res.status(409).json({ error: 'Este honorario está exonerado; no admite abonos.' });
    }

    const amountUsd = Number(payload.amountUsd || 0);
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return res.status(400).json({ error: 'El monto del abono debe ser mayor a cero.' });
    }
    if (payload.date != null && !isValidIsoDate(payload.date)) {
      return res.status(400).json({ error: 'La fecha del abono no es válida (AAAA-MM-DD).' });
    }
    const paymentDate = payload.date ?? new Date().toISOString().slice(0, 10);
    const paymentRates = store.listRates();
    const rateUsed = paymentRates.find((r) => r.date === paymentDate)?.usdToVes
      ?? paymentRates.filter((r) => r.date <= paymentDate).sort((a, b) => b.date.localeCompare(a.date))[0]?.usdToVes
      ?? cert.appliedSummaryRate
      ?? 0;
    if (!(rateUsed > 0)) {
      return res.status(400).json({ error: 'No existe una tasa BCV válida para la fecha del pago. Registre o sincronice la tasa antes de continuar.' });
    }
    const outstandingUsd = Math.max(0, cert.fee.agreedAmountUsd - cert.fee.payments.reduce((sum, p) => sum + p.amountUsd, 0));
    if (amountUsd > outstandingUsd + 0.01) {
      return res.status(400).json({ error: `El abono supera el saldo pendiente (${outstandingUsd.toFixed(2)} USD).` });
    }
    const validPaymentMethods: PaymentMethod[] = ['Transferencia Bancaria','Pago Móvil','Zelle','Efectivo USD','Efectivo VES','Otro'];
    const paymentMethod = validPaymentMethods.includes(payload.method as PaymentMethod) ? payload.method as PaymentMethod : 'Otro';

    const payment: FeePayment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      date: paymentDate,
      amountUsd,
      amountVes: Number((amountUsd * rateUsed).toFixed(2)),
      rateUsed,
      method: paymentMethod,
      reference: String(payload.reference || 'S/N'),
      notes: String(payload.notes || ''),
    };

    cert.fee = {
      ...cert.fee,
      payments: [...cert.fee.payments, payment],
      paymentStatus: derivePaymentStatus({
        ...cert.fee,
        payments: [...cert.fee.payments, payment],
      }),
    };
    cert.updatedAt = new Date().toISOString();
    store.updateCertification(cert);

    const auditLogs = appendAudit({
      action: 'Pago de Honorario Registrado',
      entityType: 'honorario',
      entityId: cert.id,
      entityLabel: cert.certificateNumber || cert.draftCode,
      actor: settings.accountantName,
      details: `Abono de USD ${amountUsd.toFixed(2)} (${payment.method}, Ref. ${
        payment.reference
      }). Estado: ${cert.fee.paymentStatus}.`,
    });
    res.json({ certification: cert, auditLogs });
  });

  app.put('/api/certifications/:id/fee', requireAuth, (req, res) => {
    const cert = store.getCertification(req.params.id);
    if (!cert) return res.status(404).json({ error: 'Certificación no encontrada.' });
    if (cert.status === 'anulada') {
      return res.status(409).json({ error: 'No se modifican honorarios de folios anulados.' });
    }
    const agreedUsd = Number(req.body?.agreedAmountUsd ?? cert.fee.agreedAmountUsd);
    if (!Number.isFinite(agreedUsd) || agreedUsd < 0) {
      return res.status(400).json({ error: 'El monto pactado no es válido.' });
    }
    const totalPaidUsd = cert.fee.payments.reduce((sum, payment) => sum + payment.amountUsd, 0);
    if (agreedUsd + 0.01 < totalPaidUsd) {
      return res.status(400).json({ error: `El honorario pactado no puede ser inferior a los abonos ya registrados (USD ${totalPaidUsd.toFixed(2)}).` });
    }
    const agreedVes = Number(
      req.body?.agreedAmountVes ?? cert.fee.agreedAmountVes
    );
    if (!Number.isFinite(agreedVes) || agreedVes < 0) {
      return res.status(400).json({ error: 'El monto pactado en bolívares no es válido.' });
    }
    const fee = {
      ...cert.fee,
      agreedAmountUsd: agreedUsd,
      agreedAmountVes: Number.isFinite(agreedVes) ? agreedVes : cert.fee.agreedAmountVes,
    };
    cert.fee = { ...fee, paymentStatus: derivePaymentStatus(fee) };
    cert.updatedAt = new Date().toISOString();
    store.updateCertification(cert);
    const auditLogs = appendAudit({
      action: 'Honorario Actualizado',
      entityType: 'honorario',
      entityId: cert.id,
      entityLabel: cert.certificateNumber || cert.draftCode,
      actor: store.getSettings().accountantName,
      details: `Monto pactado ajustado a USD ${agreedUsd.toFixed(2)}. Estado: ${
        cert.fee.paymentStatus
      }.`,
    });
    res.json({ certification: cert, auditLogs });
  });

  // --------------------------------------------------------------- rates

  app.post('/api/rates', requireAuth, (req, res) => {
    const payload = req.body as Partial<ExchangeRate>;
    if (!isValidIsoDate(payload.date)) {
      return res.status(400).json({ error: 'Indique una fecha válida (AAAA-MM-DD).' });
    }
    const value = Number(payload.usdToVes);
    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ error: 'La tasa BCV debe ser un número mayor a cero.' });
    }
    const allowedSources: ExchangeRate['source'][] = ['BCV Oficial', 'Referencial', 'Manual'];
    const source = allowedSources.includes(payload.source as ExchangeRate['source'])
      ? (payload.source as ExchangeRate['source'])
      : 'BCV Oficial';

    const rate = store.upsertRate({
      id: `r-${payload.date}`,
      date: payload.date!,
      usdToVes: Number(Number(value).toFixed(4)),
      source,
      notes: payload.notes?.trim() || '',
    });

    const auditLogs = appendAudit({
      action: 'Tasa BCV Registrada',
      entityType: 'tasa',
      entityId: rate.id,
      entityLabel: `${rate.date} · Bs. ${rate.usdToVes.toFixed(4)}`,
      actor: store.getSettings().accountantName,
      details: `Tasa ${rate.source} fijada en Bs. ${rate.usdToVes.toFixed(4)} / USD.`,
    });
    res.json({ rates: store.listRates(), auditLogs });
  });


  app.delete('/api/rates/:id', requireAuth, (req, res) => {
    const rate = store.getRate(req.params.id);
    if (!rate) return res.status(404).json({ error: 'Tasa no encontrada.' });
    if (store.countRates() <= 1) {
      return res.status(400).json({ error: 'Debe mantener al menos una tasa de cambio de referencia.' });
    }
    store.deleteRate(rate.id);
    const auditLogs = appendAudit({
      action: 'Tasa BCV Eliminada',
      entityType: 'tasa',
      entityId: rate.id,
      entityLabel: `${rate.date} · Bs. ${rate.usdToVes.toFixed(4)}`,
      actor: store.getSettings().accountantName,
      details: `Se eliminó la tasa ${rate.source} del ${rate.date}.`,
    });
    res.json({ rates: store.listRates(), auditLogs });
  });

  // ----------------------------------------------------------- templates

  app.put('/api/templates/:id', requireAuth, (req, res) => {
    const templates = store.listTemplates();
    const existing = templates.find((t) => t.id === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Plantilla no encontrada.' });
    const payload = req.body as Partial<CertificationTemplate>;
    const updated: CertificationTemplate = {
      ...existing,
      ...payload,
      id: existing.id,
      name: payload.name?.trim() || existing.name,
      bodyTemplate: payload.bodyTemplate ?? existing.bodyTemplate,
      updatedAt: new Date().toISOString(),
    };
    store.updateTemplate(updated);
    const auditLogs = appendAudit({
      action: 'Plantilla Actualizada',
      entityType: 'plantilla',
      entityId: updated.id,
      entityLabel: updated.name,
      actor: store.getSettings().accountantName,
      details: `Modificación de plantilla normativa (${updated.normativeRef}).`,
    });
    res.json({ template: updated, auditLogs });
  });

  app.post('/api/templates', requireAuth, (req, res) => {
    const payload = req.body as Partial<CertificationTemplate>;
    if (!payload.name?.trim() || !payload.bodyTemplate?.trim()) {
      return res.status(400).json({ error: 'Nombre y cuerpo de la plantilla son obligatorios.' });
    }
    const created: CertificationTemplate = {
      id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
      type:
        payload.type && CERTIFICATION_TYPE_LABELS[payload.type]
          ? payload.type
          : 'ingresos_personales',
      name: payload.name.trim(),
      normativeRef: payload.normativeRef?.trim() || 'NIEA 4410',
      headerTitle: payload.headerTitle?.trim() || 'CERTIFICACIÓN DE INGRESOS',
      bodyTemplate: payload.bodyTemplate,
      closingClause: payload.closingClause || '',
      isDefault: false,
      updatedAt: new Date().toISOString(),
    };
    store.insertTemplate(created);
    const auditLogs = appendAudit({
      action: 'Plantilla Creada',
      entityType: 'plantilla',
      entityId: created.id,
      entityLabel: created.name,
      actor: store.getSettings().accountantName,
      details: `Nueva plantilla normativa (${created.normativeRef}).`,
    });
    res.status(201).json({ template: created, auditLogs });
  });

  // ------------------------------------------------------------ settings

  app.put('/api/settings', requireAuth, (req, res) => {
    const payload = req.body as Partial<FirmSettings>;
    const current = store.getSettings();
    const merged: FirmSettings = {
      ...current,
      ...payload,
      stampConfig: { ...current.stampConfig, ...(payload.stampConfig || {}) },
      nextSequence: Math.max(1, Math.floor(Number(payload.nextSequence ?? current.nextSequence) || 1)),
      numberPadding: Math.min(
        10,
        Math.max(1, Math.floor(Number(payload.numberPadding ?? current.numberPadding) || 4))
      ),
      numberPrefix: (payload.numberPrefix ?? current.numberPrefix).trim().toUpperCase() || 'CERT',
    };
    store.saveSettings(merged);
    const auditLogs = appendAudit({
      action: 'Configuración Actualizada',
      entityType: 'configuracion',
      entityId: 'firm-settings',
      entityLabel: merged.accountantName,
      actor: merged.accountantName,
      details: 'Actualización de perfil profesional, firma, sello o numeración consecutiva.',
    });
    res.json({ settings: store.getSettings(), auditLogs });
  });

  // -------------------------------------- verificación pública (QR / folio)

  app.get('/api/verify/:query', (req, res) => {
    // Express ya entrega el parámetro decodificado; volver a decodificarlo
    // lanzaba URIError con entradas que contienen "%".
    const q = String(req.params.query || '').trim();
    if (!q) {
      return res.status(400).json({
        error: 'Ingrese un número de certificación o código de verificación.',
      });
    }
    const cert = store.findCertificationByQuery(q);
    // Los borradores y expedientes en revisión no son documentos públicos:
    // no deben poder consultarse ni filtrarse por este endpoint abierto.
    if (!cert || (cert.status !== 'emitida' && cert.status !== 'anulada')) {
      return res.status(404).json({
        valid: false,
        error:
          'No se encontró ninguna certificación emitida con ese número o código de verificación.',
      });
    }
    const settings = store.getSettings();
    res.json({
      valid: cert.status === 'emitida',
      certification: toPublicCertification(cert),
      client: toPublicClient(store.getClient(cert.clientId)),
      settings: {
        firmName: settings.firmName,
        accountantName: settings.accountantName,
        cpcNumber: settings.cpcNumber,
      },
    });
  });


  // Cualquier ruta /api desconocida responde JSON y no el index.html del SPA.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de la API no encontrada.' });
  });

  // ----------------------------------------------------- Vite / estáticos

  if (process.env.NODE_ENV !== 'production') {
    // Importación dinámica: en la versión de escritorio (producción) Vite no se
    // carga ni se necesita dentro del instalador.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // APP_DIST_DIR lo define el proceso de Electron, donde el directorio de
    // trabajo no es el de la aplicación.
    const distDir = path.resolve(process.env.APP_DIST_DIR || path.join(process.cwd(), 'dist'));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Respuestas JSON ante errores inesperados, en lugar de HTML del stack.
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] Error no controlado:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Error interno del servidor.' });
  });

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`CERTIFICACIONES VE desktop-local server running on http://127.0.0.1:${PORT}`);
    console.log(`[db] SQLite local: ${store.filePath}`);
    // El arranque y toda la operación son locales y no realizan conexiones externas.
  });
}

startServer().catch((err) => {
  console.error('No se pudo iniciar CERTIFICACIONES VE:', err);
  process.exit(1);
});
