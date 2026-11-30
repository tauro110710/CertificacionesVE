import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { INITIAL_SEED_DB } from './src/data/seedData';
import {
  AppDatabase,
  AuditEntry,
  AuthUser,
  Certification,
  Client,
  ExchangeRate,
  FeePayment,
  FirmSettings,
  CertificationTemplate,
  CERTIFICATION_TYPE_LABELS,
  CONVERSION_RULE_LABELS,
} from './src/types';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'atesta-db.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const revokedSessionIds = new Set<string>();

function ensureDb(): AppDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(INITIAL_SEED_DB, null, 2), 'utf-8');
    return structuredClone(INITIAL_SEED_DB);
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw) as AppDatabase;
  } catch {
    fs.writeFileSync(DB_FILE, JSON.stringify(INITIAL_SEED_DB, null, 2), 'utf-8');
    return structuredClone(INITIAL_SEED_DB);
  }
}

function saveDb(db: AppDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

function appendAudit(
  db: AppDatabase,
  entry: Omit<AuditEntry, 'id' | 'timestamp'>
): void {
  const full: AuditEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  db.auditLogs.unshift(full);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

function generateVerificationCode(year: string): string {
  const hex1 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const hex2 = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `AT-${year}-${hex1}-${hex2}`;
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
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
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
    if (revokedSessionIds.has(payload.jti)) return null;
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

function sanitizeDbForClient(db: AppDatabase): Omit<AppDatabase, 'authAccount'> {
  const { authAccount: _omitted, ...safeDb } = db;
  return safeDb;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Auth status & session endpoints
  app.get('/api/auth/status', (req, res) => {
    const db = ensureDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    res.json({
      configured: Boolean(envPasscode || db.authAccount),
      envManaged: Boolean(envPasscode),
      authenticated: Boolean(session),
      user: session ? { username: session.sub, displayName: session.name } : null,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const db = ensureDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode || db.authAccount) {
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

    const displayName = db.settings.accountantName || username;
    db.authAccount = {
      username,
      passwordHash: hashPasswordScrypt(password),
      displayName,
      updatedAt: new Date().toISOString(),
    };
    appendAudit(db, {
      action: 'Acceso Inicial Configurado',
      entityType: 'configuracion',
      entityId: 'auth-account',
      entityLabel: username,
      actor: displayName,
      details: `Credenciales iniciales del sistema CERTIFICACIONES VE registradas para el usuario "${username}".`,
    });
    saveDb(db);

    const user: AuthUser = { username, displayName };
    const token = signSessionToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = ensureDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const envUsername = (process.env.ADMIN_USERNAME || 'contador').trim();

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password) {
      return res.status(400).json({ error: 'Ingrese su usuario y contraseña.' });
    }

    if (envPasscode) {
      const userOk = timingSafeStringMatch(username.toLowerCase(), envUsername.toLowerCase());
      const passOk = timingSafeStringMatch(password, envPasscode);
      if (!userOk || !passOk) {
        return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      }
      const user: AuthUser = {
        username: envUsername,
        displayName: db.settings.accountantName || envUsername,
      };
      const token = signSessionToken(user);
      return res.json({ token, user });
    }

    if (!db.authAccount) {
      return res.status(400).json({
        error: 'Aún no se ha configurado el usuario inicial del sistema.',
      });
    }

    const userOk = timingSafeStringMatch(
      username.toLowerCase(),
      db.authAccount.username.toLowerCase()
    );
    const passOk = verifyPasswordScrypt(password, db.authAccount.passwordHash);
    if (!userOk || !passOk) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    }

    const user: AuthUser = {
      username: db.authAccount.username,
      displayName: db.settings.accountantName || db.authAccount.displayName,
    };
    const token = signSessionToken(user);
    res.json({ token, user });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const session = verifySessionToken(token);
      if (session) {
        revokedSessionIds.add(session.jti);
      }
    }
    res.json({ ok: true });
  });

  // Bootstrap full database (protected)
  app.get('/api/bootstrap', requireAuth, (_req, res) => {
    const db = ensureDb();
    res.json(sanitizeDbForClient(db));
  });

  // Clients CRUD
  app.post('/api/clients', requireAuth, (req, res) => {
    const db = ensureDb();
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
    db.clients.unshift(client);
    appendAudit(db, {
      action: 'Cliente Registrado',
      entityType: 'cliente',
      entityId: client.id,
      entityLabel: `${client.name} (${client.taxId})`,
      actor: db.settings.accountantName,
      details: `Expediente abierto como Persona ${client.personType === 'juridica' ? 'Jurídica' : 'Natural'}.`,
    });
    saveDb(db);
    res.status(201).json({ client, auditLogs: db.auditLogs });
  });

  app.put('/api/clients/:id', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.clients.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Cliente no encontrado.' });
    const existing = db.clients[idx];
    const payload = req.body as Partial<Client>;
    const updated: Client = {
      ...existing,
      ...payload,
      id: existing.id,
      taxId: (payload.taxId ?? existing.taxId).trim().toUpperCase(),
      name: (payload.name ?? existing.name).trim(),
      updatedAt: new Date().toISOString(),
    };
    db.clients[idx] = updated;
    appendAudit(db, {
      action: 'Expediente Actualizado',
      entityType: 'cliente',
      entityId: updated.id,
      entityLabel: `${updated.name} (${updated.taxId})`,
      actor: db.settings.accountantName,
      details: `Actualización de datos del expediente (${updated.status}).`,
    });
    saveDb(db);
    res.json({ client: updated, auditLogs: db.auditLogs });
  });

  // Certifications Create / Update
  app.post('/api/certifications', requireAuth, (req, res) => {
    const db = ensureDb();
    const payload = req.body as Partial<Certification>;
    if (!payload.clientId) {
      return res.status(400).json({ error: 'Debe seleccionar un cliente del expediente.' });
    }
    const now = new Date().toISOString();
    const year = (payload.issuanceDate || now.slice(0, 10)).slice(0, 4);
    const nextDraftSeq = db.certifications.length + 1;
    const cert: Certification = {
      ...(payload as Certification),
      id: `cert-${crypto.randomUUID().slice(0, 8)}`,
      certificateNumber: null,
      draftCode: `BORR-${String(nextDraftSeq).padStart(4, '0')}`,
      verificationCode: generateVerificationCode(year),
      status: payload.status === 'en_revision' ? 'en_revision' : 'borrador',
      reprintCount: 0,
      issuedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    db.certifications.unshift(cert);
    const client = db.clients.find((c) => c.id === cert.clientId);
    appendAudit(db, {
      action: 'Borrador Creado',
      entityType: 'certificacion',
      entityId: cert.id,
      entityLabel: cert.draftCode,
      actor: db.settings.accountantName,
      details: `Nuevo expediente de certificación (${CERTIFICATION_TYPE_LABELS[cert.type]}) para ${client?.name || cert.clientId}.`,
    });
    saveDb(db);
    res.status(201).json({ certification: cert, auditLogs: db.auditLogs });
  });

  app.put('/api/certifications/:id', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.certifications.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Certificación no encontrada.' });
    const existing = db.certifications[idx];
    if (existing.status === 'emitida' || existing.status === 'anulada') {
      return res.status(409).json({
        error: 'Una certificación emitida o anulada no puede modificarse directamente. Cree una nueva o anule el folio.',
      });
    }
    const payload = req.body as Partial<Certification>;
    const updated: Certification = {
      ...existing,
      ...payload,
      id: existing.id,
      certificateNumber: existing.certificateNumber,
      draftCode: existing.draftCode,
      verificationCode: existing.verificationCode,
      updatedAt: new Date().toISOString(),
    };
    db.certifications[idx] = updated;
    appendAudit(db, {
      action: 'Certificación Guardada',
      entityType: 'certificacion',
      entityId: updated.id,
      entityLabel: updated.certificateNumber || updated.draftCode,
      actor: db.settings.accountantName,
      details: `Actualización de cálculos, documentos o redacción (${updated.status}).`,
    });
    saveDb(db);
    res.json({ certification: updated, auditLogs: db.auditLogs });
  });

  // Issue Certification (Assign consecutive number atomically)
  app.post('/api/certifications/:id/issue', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.certifications.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Certificación no encontrada.' });
    const cert = db.certifications[idx];
    if (cert.status === 'emitida') {
      return res.status(409).json({ error: 'Esta certificación ya fue emitida oficialmente.' });
    }
    if (cert.status === 'anulada') {
      return res.status(409).json({ error: 'No se puede emitir una certificación anulada.' });
    }

    const year = (cert.issuanceDate || new Date().toISOString().slice(0, 10)).slice(0, 4);
    const seq = db.settings.nextSequence || 1;
    const padded = String(seq).padStart(db.settings.numberPadding || 4, '0');
    const prefix = db.settings.numberPrefix || 'CERT';
    const certificateNumber = `${prefix}-${year}-${padded}`;

    const now = new Date().toISOString();
    const issuedCert: Certification = {
      ...cert,
      ...(req.body as Partial<Certification>),
      id: cert.id,
      certificateNumber,
      status: 'emitida',
      issuedAt: now,
      updatedAt: now,
    };

    db.certifications[idx] = issuedCert;
    db.settings.nextSequence = seq + 1;

    const client = db.clients.find((c) => c.id === issuedCert.clientId);
    appendAudit(db, {
      action: 'Certificación Emitida',
      entityType: 'certificacion',
      entityId: issuedCert.id,
      entityLabel: certificateNumber,
      actor: db.settings.accountantName,
      details: `Emisión oficial con consecutivo ${certificateNumber} y código ${issuedCert.verificationCode} para ${client?.name || 'Cliente'} (USD ${issuedCert.totalNetUsd.toFixed(2)}).`,
    });
    saveDb(db);
    res.json({ certification: issuedCert, settings: db.settings, auditLogs: db.auditLogs });
  });

  // Annul Certification
  app.post('/api/certifications/:id/annul', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.certifications.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Certificación no encontrada.' });
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ error: 'Debe indicar el motivo de anulación para la auditoría.' });
    }
    const existing = db.certifications[idx];
    const now = new Date().toISOString();
    const updated: Certification = {
      ...existing,
      status: 'anulada',
      annulledAt: now,
      annulledReason: reason,
      updatedAt: now,
    };
    db.certifications[idx] = updated;
    appendAudit(db, {
      action: 'Certificación Anulada',
      entityType: 'certificacion',
      entityId: updated.id,
      entityLabel: updated.certificateNumber || updated.draftCode,
      actor: db.settings.accountantName,
      details: `Anulación registrada. Motivo: ${reason}`,
    });
    saveDb(db);
    res.json({ certification: updated, auditLogs: db.auditLogs });
  });

  // Log PDF Reprint
  app.post('/api/certifications/:id/reprint', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.certifications.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Certificación no encontrada.' });
    const existing = db.certifications[idx];
    const updated: Certification = {
      ...existing,
      reprintCount: (existing.reprintCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    db.certifications[idx] = updated;
    appendAudit(db, {
      action: 'PDF Generado / Reimpreso',
      entityType: 'certificacion',
      entityId: updated.id,
      entityLabel: updated.certificateNumber || updated.draftCode,
      actor: db.settings.accountantName,
      details: `Descarga / reimpresión N° ${updated.reprintCount} del documento PDF.`,
    });
    saveDb(db);
    res.json({ certification: updated, auditLogs: db.auditLogs });
  });

  // Fee Payments
  app.post('/api/certifications/:id/payments', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.certifications.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Certificación no encontrada.' });

    const cert = db.certifications[idx];
    const payload = req.body as Partial<FeePayment> & { markExempt?: boolean };

    if (payload.markExempt) {
      cert.fee.paymentStatus = 'exonerado';
      cert.updatedAt = new Date().toISOString();
      appendAudit(db, {
        action: 'Honorario Exonerado',
        entityType: 'honorario',
        entityId: cert.id,
        entityLabel: cert.certificateNumber || cert.draftCode,
        actor: db.settings.accountantName,
        details: 'Honorario profesional marcado como exonerado.',
      });
      saveDb(db);
      return res.json({ certification: cert, auditLogs: db.auditLogs });
    }

    const amountUsd = Number(payload.amountUsd || 0);
    if (amountUsd <= 0) {
      return res.status(400).json({ error: 'El monto del abono debe ser mayor a cero.' });
    }

    const payment: FeePayment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      date: payload.date || new Date().toISOString().slice(0, 10),
      amountUsd,
      amountVes: Number(payload.amountVes || 0),
      rateUsed: Number(payload.rateUsed || cert.appliedSummaryRate || 56.84),
      method: payload.method || 'Transferencia Bancaria',
      reference: String(payload.reference || 'S/N'),
      notes: String(payload.notes || ''),
    };

    cert.fee.payments.push(payment);
    const totalPaid = cert.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
    if (totalPaid >= cert.fee.agreedAmountUsd - 0.01) {
      cert.fee.paymentStatus = 'pagado';
    } else if (totalPaid > 0) {
      cert.fee.paymentStatus = 'parcial';
    } else {
      cert.fee.paymentStatus = 'pendiente';
    }
    cert.updatedAt = new Date().toISOString();

    appendAudit(db, {
      action: 'Pago de Honorario Registrado',
      entityType: 'honorario',
      entityId: cert.id,
      entityLabel: cert.certificateNumber || cert.draftCode,
      actor: db.settings.accountantName,
      details: `Abono de USD ${amountUsd.toFixed(2)} (${payment.method}, Ref. ${payment.reference}). Estado: ${cert.fee.paymentStatus}.`,
    });
    saveDb(db);
    res.json({ certification: cert, auditLogs: db.auditLogs });
  });

  // Update Fee Agreed Amount
  app.put('/api/certifications/:id/fee', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.certifications.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Certificación no encontrada.' });
    const cert = db.certifications[idx];
    const agreedUsd = Number(req.body?.agreedAmountUsd ?? cert.fee.agreedAmountUsd);
    const agreedVes = Number(req.body?.agreedAmountVes ?? cert.fee.agreedAmountVes);
    cert.fee.agreedAmountUsd = agreedUsd;
    cert.fee.agreedAmountVes = agreedVes;
    const totalPaid = cert.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
    if (cert.fee.paymentStatus !== 'exonerado') {
      if (agreedUsd <= 0 || totalPaid >= agreedUsd - 0.01) {
        cert.fee.paymentStatus = 'pagado';
      } else if (totalPaid > 0) {
        cert.fee.paymentStatus = 'parcial';
      } else {
        cert.fee.paymentStatus = 'pendiente';
      }
    }
    cert.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ certification: cert });
  });

  // Exchange Rates CRUD
  app.post('/api/rates', requireAuth, (req, res) => {
    const db = ensureDb();
    const payload = req.body as Partial<ExchangeRate>;
    if (!payload.date || !payload.usdToVes || Number(payload.usdToVes) <= 0) {
      return res.status(400).json({ error: 'Fecha y tasa BCV válida son obligatorias.' });
    }
    const existingIdx = db.rates.findIndex((r) => r.date === payload.date);
    const rate: ExchangeRate = {
      id: existingIdx >= 0 ? db.rates[existingIdx].id : `r-${payload.date}`,
      date: payload.date,
      usdToVes: Number(Number(payload.usdToVes).toFixed(4)),
      source: payload.source || 'BCV Oficial',
      notes: payload.notes?.trim() || '',
    };
    if (existingIdx >= 0) {
      db.rates[existingIdx] = rate;
    } else {
      db.rates.push(rate);
      db.rates.sort((a, b) => b.date.localeCompare(a.date));
    }
    appendAudit(db, {
      action: 'Tasa BCV Registrada',
      entityType: 'tasa',
      entityId: rate.id,
      entityLabel: `${rate.date} · Bs. ${rate.usdToVes.toFixed(4)}`,
      actor: db.settings.accountantName,
      details: `Tasa ${rate.source} fijada en Bs. ${rate.usdToVes.toFixed(4)} / USD.`,
    });
    saveDb(db);
    res.json({ rates: db.rates, auditLogs: db.auditLogs });
  });

  app.delete('/api/rates/:id', requireAuth, (req, res) => {
    const db = ensureDb();
    if (db.rates.length <= 1) {
      return res.status(400).json({ error: 'Debe mantener al menos una tasa de cambio de referencia.' });
    }
    db.rates = db.rates.filter((r) => r.id !== req.params.id);
    saveDb(db);
    res.json({ rates: db.rates });
  });

  // Templates CRUD
  app.put('/api/templates/:id', requireAuth, (req, res) => {
    const db = ensureDb();
    const idx = db.templates.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Plantilla no encontrada.' });
    const updated: CertificationTemplate = {
      ...db.templates[idx],
      ...(req.body as Partial<CertificationTemplate>),
      id: db.templates[idx].id,
      updatedAt: new Date().toISOString(),
    };
    db.templates[idx] = updated;
    appendAudit(db, {
      action: 'Plantilla Actualizada',
      entityType: 'plantilla',
      entityId: updated.id,
      entityLabel: updated.name,
      actor: db.settings.accountantName,
      details: `Modificación de plantilla normativa (${updated.normativeRef}).`,
    });
    saveDb(db);
    res.json({ template: updated, auditLogs: db.auditLogs });
  });

  app.post('/api/templates', requireAuth, (req, res) => {
    const db = ensureDb();
    const payload = req.body as Partial<CertificationTemplate>;
    if (!payload.name?.trim() || !payload.bodyTemplate?.trim()) {
      return res.status(400).json({ error: 'Nombre y cuerpo de la plantilla son obligatorios.' });
    }
    const created: CertificationTemplate = {
      id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
      type: payload.type || 'ingresos_personales',
      name: payload.name.trim(),
      normativeRef: payload.normativeRef?.trim() || 'NIEA 4410',
      headerTitle: payload.headerTitle?.trim() || 'CERTIFICACIÓN DE INGRESOS',
      bodyTemplate: payload.bodyTemplate,
      closingClause: payload.closingClause || '',
      isDefault: false,
      updatedAt: new Date().toISOString(),
    };
    db.templates.push(created);
    saveDb(db);
    res.status(201).json({ template: created });
  });

  // Firm Settings
  app.put('/api/settings', requireAuth, (req, res) => {
    const db = ensureDb();
    const payload = req.body as Partial<FirmSettings>;
    db.settings = {
      ...db.settings,
      ...payload,
      stampConfig: {
        ...db.settings.stampConfig,
        ...(payload.stampConfig || {}),
      },
    };
    appendAudit(db, {
      action: 'Configuración Actualizada',
      entityType: 'configuracion',
      entityId: 'firm-settings',
      entityLabel: db.settings.accountantName,
      actor: db.settings.accountantName,
      details: 'Actualización de perfil profesional, firma, sello o numeración consecutiva.',
    });
    saveDb(db);
    res.json({ settings: db.settings, auditLogs: db.auditLogs });
  });

  // Verification Lookup (Public QR endpoint — sanitized)
  app.get('/api/verify/:query', (req, res) => {
    const db = ensureDb();
    const q = decodeURIComponent(req.params.query || '').trim().toUpperCase();
    if (!q) {
      return res.status(400).json({ error: 'Ingrese un número de certificación o código de verificación.' });
    }
    const cert = db.certifications.find(
      (c) =>
        (c.certificateNumber && c.certificateNumber.toUpperCase() === q) ||
        c.verificationCode.toUpperCase() === q
    );
    if (!cert) {
      return res.status(404).json({
        valid: false,
        error: 'No se encontró ninguna certificación registrada con ese número o código de verificación.',
      });
    }
    const client = db.clients.find((cl) => cl.id === cert.clientId);
    res.json({
      valid: cert.status === 'emitida',
      certification: cert,
      client,
      settings: {
        firmName: db.settings.firmName,
        accountantName: db.settings.accountantName,
        cpcNumber: db.settings.cpcNumber,
      },
    });
  });

  // AI Assisted Drafting using @google/genai (Server-side only, protected)
  app.post('/api/ai/draft', requireAuth, async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        error:
          'No hay una clave GEMINI_API_KEY configurada en el entorno del servidor. Puede utilizar el compilador de plantilla normativa o configurar la clave en Ajustes > Secrets.',
      });
    }

    const { certification, client, settings, tone = 'Formal Bancario', extraInstructions = '' } = req.body as {
      certification: Certification;
      client: Client;
      settings: FirmSettings;
      tone?: string;
      extraInstructions?: string;
    };

    if (!certification || !client) {
      return res.status(400).json({ error: 'Faltan datos de la certificación o del cliente.' });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const docsList =
        certification.supportingDocuments
          .map(
            (d) =>
              `- ${d.docType} (Ref: ${d.referenceNumber || 'S/N'}, Fecha: ${d.issueDate}, Emisor: ${d.issuer}, Monto: ${d.currency} ${d.amount})`
          )
          .join('\n') || '- Documentación financiera suministrada por el cliente';

      const prompt = `Eres un Contador Público Colegiado experto en redacción técnica contable (normativa NIEA 4410 / NIER).
Redacta el cuerpo principal y la cláusula de cierre de una ${CERTIFICATION_TYPE_LABELS[certification.type]} con tono "${tone}".

DATOS DEL CONTADOR Y FIRMA:
- Contador: ${settings.accountantName}
- Colegiatura: ${settings.cpcNumber} / ${settings.inpreNumber}
- Firma: ${settings.firmName}
- Ciudad: ${certification.city || settings.city}

DATOS DEL CLIENTE:
- Tipo de persona: ${client.personType === 'juridica' ? 'Persona Jurídica' : 'Persona Natural'}
- Nombre / Razón Social: ${client.name}
- Cédula / RIF: ${client.taxId}
${client.legalRepresentative ? `- Representante Legal: ${client.legalRepresentative} (${client.legalRepId || ''})` : ''}
- Actividad económica: ${client.activity}
- Domicilio: ${client.address}

DATOS FINANCIEROS CERTIFICADOS:
- Destinatario: ${certification.recipient || 'A quien pueda interesar'}
- Período certificado: del ${certification.periodStart} al ${certification.periodEnd} (${certification.monthsCount} meses)
- Regla de conversión monetaria aplicada: ${CONVERSION_RULE_LABELS[certification.conversionRule]}
- Tasa BCV de referencia: Bs. ${certification.appliedSummaryRate.toFixed(4)} / USD
- Ingreso bruto total: USD ${certification.totalGrossUsd.toFixed(2)} / Bs. ${certification.totalGrossVes.toFixed(2)}
- Deducciones / Costos: USD ${certification.totalDeductionsUsd.toFixed(2)} / Bs. ${certification.totalDeductionsVes.toFixed(2)}
- Ingreso neto certificado: USD ${certification.totalNetUsd.toFixed(2)} / Bs. ${certification.totalNetVes.toFixed(2)}
- Promedio mensual neto: USD ${certification.monthlyAverageUsd.toFixed(2)} / Bs. ${certification.monthlyAverageVes.toFixed(2)}
- Fecha de emisión: ${certification.issuanceDate}

DOCUMENTOS PROBATORIOS VERIFICADOS:
${docsList}

${extraInstructions ? `INSTRUCCIONES ADICIONALES DEL CONTADOR:\n${extraInstructions}` : ''}

Reglas estrictas:
1. Redacta en español jurídico-contable formal, preciso y claro, en 2 o 3 párrafos fluidos para el cuerpo principal (sin markdown, sin asteriscos ni viñetas).
2. Incluye las cifras exactas tanto en dólares estadounidenses (USD) como su equivalente en Bolívares (Bs.), mencionando la tasa BCV aplicable y los documentos probatorios verificados.
3. No inventes cifras ni documentos que no estén arriba.
4. Genera también una cláusula de cierre breve y formal indicando el destinatario, ciudad y fecha de expedición.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              draftBodyText: {
                type: Type.STRING,
                description: 'Cuerpo principal de la certificación en 2-3 párrafos sin markdown.',
              },
              closingClause: {
                type: Type.STRING,
                description: 'Cláusula de cierre formal.',
              },
            },
            required: ['draftBodyText', 'closingClause'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text) as { draftBodyText?: string; closingClause?: string };
      if (!parsed.draftBodyText) {
        return res.status(502).json({ error: 'La respuesta del modelo no incluyó texto redactado.' });
      }
      res.json({
        draftBodyText: parsed.draftBodyText,
        closingClause: parsed.closingClause || certification.closingClause,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido al invocar Gemini API.';
      res.status(500).json({ error: `No se pudo generar la redacción asistida: ${message}` });
    }
  });

  // Vite integration in development / static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CERTIFICACIONES VE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
