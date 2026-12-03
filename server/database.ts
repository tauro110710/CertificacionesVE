import { DatabaseSync } from 'node:sqlite';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { INITIAL_SEED_DB } from '../src/data/seedData';
import {
  AppDatabase,
  AuditEntry,
  AuthAccount,
  Certification,
  CertificationTemplate,
  Client,
  ExchangeRate,
  FirmSettings,
} from '../src/types';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'SQLite.sqlite3');
// Ruta del respaldo JSON legado; se puede apuntar a otro archivo (pruebas o
// restauración de respaldos) con SQLITE_LEGACY_JSON_PATH.
const LEGACY_JSON_PATH = process.env.SQLITE_LEGACY_JSON_PATH
  ? path.resolve(process.env.SQLITE_LEGACY_JSON_PATH)
  : path.resolve(process.cwd(), 'data', 'atesta-db.json');
const AUDIT_LIMIT = 500;

type Row = Record<string, unknown>;

function toClient(row: Row): Client {
  return {
    id: String(row.id),
    personType: row.person_type === 'juridica' ? 'juridica' : 'natural',
    taxId: String(row.tax_id),
    name: String(row.name),
    tradeName: row.trade_name ? String(row.trade_name) : '',
    legalRepresentative: row.legal_representative ? String(row.legal_representative) : '',
    legalRepId: row.legal_rep_id ? String(row.legal_rep_id) : '',
    activity: String(row.activity),
    address: String(row.address),
    phone: String(row.phone),
    email: String(row.email),
    status: row.status === 'archivado' ? 'archivado' : 'activo',
    notes: String(row.notes),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Recalcula el estado del honorario a partir de los abonos registrados.
 * Se usa al crear/editar certificaciones y al modificar el monto pactado para
 * evitar estados de cobro desincronizados con los pagos reales.
 */
export function derivePaymentStatus(fee: {
  paymentStatus: string;
  agreedAmountUsd: number;
  payments: { amountUsd: number }[];
}): 'pendiente' | 'parcial' | 'pagado' | 'exonerado' {
  if (fee.paymentStatus === 'exonerado') return 'exonerado';
  const paid = fee.payments.reduce((acc, p) => acc + (Number(p.amountUsd) || 0), 0);
  const agreed = Number(fee.agreedAmountUsd) || 0;
  if (agreed <= 0 || paid >= agreed - 0.01) return 'pagado';
  if (paid > 0) return 'parcial';
  return 'pendiente';
}

export class SqliteStore {
  readonly filePath: string;
  private db: DatabaseSync;

  constructor(filePath: string = process.env.SQLITE_DB_PATH || DEFAULT_DB_PATH) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.db = new DatabaseSync(this.filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = FULL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.createSchema();
    this.bootstrapData();
  }

  close(): void {
    this.db.close();
  }

  /** Verificación nativa de integridad SQLite para diagnóstico local. */
  integrityCheck(): string[] {
    return (this.db.prepare('PRAGMA integrity_check').all() as Row[]).map((row) =>
      String(row.integrity_check ?? '')
    );
  }

  /** Conserva licencia y secreto local al reemplazar la base. */
  private readProtectedMeta(): { key: string; value: string }[] {
    return (this.db.prepare("SELECT key, value FROM app_meta WHERE key LIKE 'license_%' OR key = 'session_secret'").all() as Row[])
      .map((row) => ({ key: String(row.key), value: String(row.value) }));
  }

  private configureConnection(): void {
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = FULL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  private validateBackupFile(filePath: string): void {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) throw new Error('El archivo seleccionado no existe.');
    const candidate = new DatabaseSync(filePath);
    try {
      const integrity = candidate.prepare('PRAGMA integrity_check').all() as Row[];
      if (integrity.length !== 1 || String(integrity[0].integrity_check) !== 'ok') throw new Error('El respaldo está dañado: no superó la comprobación de integridad.');
      const tables = new Set((candidate.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Row[]).map((row) => String(row.name)));
      const required = ['app_meta', 'settings', 'auth_account', 'revoked_sessions', 'clients', 'certifications', 'rates', 'templates', 'audit_logs'];
      const missing = required.filter((name) => !tables.has(name));
      if (missing.length) throw new Error('El archivo no es compatible con CertificacionesVE. Faltan tablas: ' + missing.join(', '));
      const settings = candidate.prepare('SELECT COUNT(*) AS n FROM settings WHERE id = 1').get() as Row;
      if (Number(settings.n) !== 1) throw new Error('El respaldo no contiene la configuración principal del despacho.');
    } finally { candidate.close(); }
  }

  /** Consolida el WAL para que una copia/backup posterior sea más sencilla. */
  checkpointWal(): void {
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  }

  /** Exporta una copia consistente mediante SQLite. */
  backupTo(destinationPath: string): void {
    const destination = path.resolve(destinationPath);
    if (destination === this.filePath) throw new Error('El respaldo no puede sobrescribir la base activa.');
    if (fs.existsSync(destination)) throw new Error('El archivo de respaldo ya existe; use otro nombre.');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const escapedPath = destination.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escapedPath}'`);
  }

  /** Restaura una copia compatible conservando licencia e identidad del equipo. */
  restoreFromBackup(sourcePath: string): void {
    const source = path.resolve(sourcePath);
    if (source === this.filePath) throw new Error('Seleccione un archivo distinto de la base activa.');
    this.validateBackupFile(source);
    const protectedMeta = this.readProtectedMeta();
    const suffix = new Date().toISOString().replace(/[:.]/g, '-');
    const stagingPath = this.filePath + '.restore-' + crypto.randomUUID() + '.tmp';
    const rollbackPath = this.filePath + '.pre-restore-' + suffix + '.sqlite3';
    fs.copyFileSync(source, stagingPath);
    this.validateBackupFile(stagingPath);
    this.checkpointWal();
    this.db.close();

    // No se toca la base activa hasta que el archivo original se haya movido
    // correctamente. Esto evita borrar datos si falla el primer rename.
    let originalMoved = false;
    try {
      fs.renameSync(this.filePath, rollbackPath);
      originalMoved = true;
      fs.renameSync(stagingPath, this.filePath);
      this.db = new DatabaseSync(this.filePath);
      this.configureConnection();
      for (const item of protectedMeta) this.setMeta(item.key, item.value);
      const integrity = this.integrityCheck();
      if (integrity.length !== 1 || integrity[0] !== 'ok') {
        throw new Error('La base restaurada no superó la comprobación final.');
      }
    } catch (error) {
      try { this.db.close(); } catch {}

      if (originalMoved) {
        try {
          if (!fs.existsSync(rollbackPath)) {
            throw new Error('No se encuentra la copia de recuperación: ' + rollbackPath);
          }
          fs.rmSync(this.filePath, { force: true });
          fs.renameSync(rollbackPath, this.filePath);
        } catch (rollbackError) {
          throw new Error(
            'Falló la restauración y no se pudo recuperar automáticamente la base original. ' +
            'Conserve el archivo de recuperación ' + rollbackPath + '. Detalle: ' +
            (rollbackError instanceof Error ? rollbackError.message : String(rollbackError))
          );
        }
      }

      // Si falló el primer rename, el archivo original nunca se movió y debe
      // permanecer intacto. En ambos casos se vuelve a abrir la base recuperada.
      this.db = new DatabaseSync(this.filePath);
      this.configureConnection();
      throw error;
    } finally {
      try { fs.rmSync(stagingPath, { force: true }); } catch {}
    }
  }

  /** Restablece datos y credenciales sin eliminar la licencia de este equipo. */
  resetToFactory(): void {
    const protectedMeta = this.readProtectedMeta();
    this.transaction(() => {
      this.db.exec('DELETE FROM clients; DELETE FROM certifications; DELETE FROM rates; DELETE FROM templates; DELETE FROM audit_logs; DELETE FROM settings; DELETE FROM auth_account; DELETE FROM revoked_sessions; DELETE FROM app_meta;');
      this.saveSettings(INITIAL_SEED_DB.settings);
      INITIAL_SEED_DB.templates.forEach((template, index) => this.insertTemplate(template, index));
      for (const item of protectedMeta) this.setMeta(item.key, item.value);
      this.setMeta('schema_version', '1');
    });
  }

  private createSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_account (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        username TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS revoked_sessions (
        jti TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        person_type TEXT NOT NULL,
        tax_id TEXT NOT NULL,
        name TEXT NOT NULL,
        trade_name TEXT NOT NULL DEFAULT '',
        legal_representative TEXT NOT NULL DEFAULT '',
        legal_rep_id TEXT NOT NULL DEFAULT '',
        activity TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'activo',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sort_order INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS certifications (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        sort_order INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rates (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL UNIQUE,
        usd_to_ves REAL NOT NULL,
        source TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        sort_order INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        entity_label TEXT NOT NULL,
        actor TEXT NOT NULL,
        details TEXT NOT NULL,
        sort_order INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_clients_name ON clients (name);
      CREATE INDEX IF NOT EXISTS idx_rates_date ON rates (date);
      CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs (timestamp);
    `);
  }

  private bootstrapData(): void {
    const settingsCount = this.db.prepare('SELECT COUNT(*) AS n FROM settings').get() as Row;
    if (Number(settingsCount.n) > 0) {
      this.pruneRevokedSessions();
      return;
    }

    let source: AppDatabase = INITIAL_SEED_DB;
    let migrated = false;
    if (fs.existsSync(LEGACY_JSON_PATH)) {
      // Migración única: si existe la base JSON de versiones anteriores y la
      // base SQLite está vacía, se importa para no perder expedientes.
      try {
        const parsed = JSON.parse(fs.readFileSync(LEGACY_JSON_PATH, 'utf-8')) as AppDatabase;
        if (parsed && parsed.settings && Array.isArray(parsed.clients)) {
          source = parsed;
          migrated = true;
        }
      } catch (err) {
        console.warn(
          `[db] No se pudo leer ${LEGACY_JSON_PATH}; se inicializa con los datos de ejemplo.`,
          err
        );
      }
    }

    this.importDatabase(source);

    if (migrated) {
      // El JSON legado queda intacto como respaldo histórico; a partir de ahora
      // la aplicación lee y escribe exclusivamente en SQLite.
      console.log(
        `[db] Datos importados desde ${LEGACY_JSON_PATH} a SQLite. El archivo JSON queda como respaldo y no vuelve a utilizarse.`
      );
    }
  }

  private importDatabase(source: AppDatabase): void {
    this.transaction(() => {
      this.saveSettings(source.settings || INITIAL_SEED_DB.settings);
      (source.clients || []).forEach((client, index) => this.insertClient(client, index));
      (source.certifications || []).forEach((cert, index) =>
        this.insertCertification(cert, index)
      );
      (source.rates || []).forEach((rate, index) => this.insertRate(rate, index));
      (source.templates || []).forEach((tpl, index) => this.insertTemplate(tpl, index));
      (source.auditLogs || []).forEach((log, index) => this.insertAudit(log, index));
      if (source.authAccount) this.setAuthAccount(source.authAccount);
      this.setMeta('schema_version', '1');
    });
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private nextSortOrder(
    table: 'clients' | 'certifications' | 'templates' | 'rates' | 'audit_logs'
  ): number {
    const row = this.db
      .prepare(`SELECT COALESCE(MIN(sort_order), 0) AS min FROM ${table}`)
      .get() as Row;
    return Number(row.min) - 1;
  }

  private lastSortOrder(table: 'clients' | 'certifications' | 'templates' | 'rates'): number {
    const row = this.db
      .prepare(`SELECT COALESCE(MAX(sort_order), 0) AS max FROM ${table}`)
      .get() as Row;
    return Number(row.max) + 1;
  }

  // ---------------------------------------------------------------- meta

  getMeta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key) as
      | Row
      | undefined;
    return row ? String(row.value) : null;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare(
        'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(key, value);
  }

  getOrCreateSecret(key: string): string {
    const existing = this.getMeta(key);
    if (existing) return existing;
    const secret = crypto.randomBytes(32).toString('hex');
    this.setMeta(key, secret);
    return secret;
  }

  revokeSession(jti: string, expiresAt: number): void {
    this.db
      .prepare(
        'INSERT INTO revoked_sessions (jti, expires_at) VALUES (?, ?) ON CONFLICT(jti) DO NOTHING'
      )
      .run(jti, Math.floor(expiresAt));
    this.pruneRevokedSessions();
  }

  isSessionRevoked(jti: string): boolean {
    const row = this.db.prepare('SELECT 1 AS hit FROM revoked_sessions WHERE jti = ?').get(jti);
    return Boolean(row);
  }

  private pruneRevokedSessions(): void {
    this.db.prepare('DELETE FROM revoked_sessions WHERE expires_at < ?').run(Date.now());
  }

  // ------------------------------------------------------------ settings

  getSettings(): FirmSettings {
    const row = this.db.prepare('SELECT data FROM settings WHERE id = 1').get() as
      | Row
      | undefined;
    const parsed = row ? parseJson<Partial<FirmSettings>>(row.data, {}) : {};
    const defaults = INITIAL_SEED_DB.settings;
    const stampConfig = { ...defaults.stampConfig, ...(parsed.stampConfig || {}) };
    // Actualiza el color azul predeterminado de versiones anteriores sin
    // sobrescribir una tinta personalizada elegida por el contador.
    if (['#0f2942', '#1e3a8a'].includes(String(stampConfig.inkColor).toLowerCase())) {
      stampConfig.inkColor = '#6b1028';
    }
    return {
      ...defaults,
      ...parsed,
      stampConfig,
    };
  }

  saveSettings(settings: FirmSettings): void {
    this.db
      .prepare('INSERT INTO settings (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
      .run(JSON.stringify(settings));
  }

  // ------------------------------------------------------- auth account

  getAuthAccount(): AuthAccount | null {
    const row = this.db
      .prepare('SELECT username, password_hash, display_name, updated_at FROM auth_account WHERE id = 1')
      .get() as Row | undefined;
    if (!row) return null;
    return {
      username: String(row.username),
      passwordHash: String(row.password_hash),
      displayName: String(row.display_name),
      updatedAt: String(row.updated_at),
    };
  }

  setAuthAccount(account: AuthAccount): void {
    this.db
      .prepare(
        `INSERT INTO auth_account (id, username, password_hash, display_name, updated_at)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           username = excluded.username,
           password_hash = excluded.password_hash,
           display_name = excluded.display_name,
           updated_at = excluded.updated_at`
      )
      .run(account.username, account.passwordHash, account.displayName, account.updatedAt);
  }

  /** Atomically creates the first account; prevents concurrent setup requests from replacing credentials. */
  createAuthAccountIfAbsent(account: AuthAccount): boolean {
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO auth_account (id, username, password_hash, display_name, updated_at)
         VALUES (1, ?, ?, ?, ?)`
      )
      .run(account.username, account.passwordHash, account.displayName, account.updatedAt);
    return Number(result.changes) === 1;
  }

  // ------------------------------------------------------------- clients

  listClients(): Client[] {
    const rows = this.db
      .prepare('SELECT * FROM clients ORDER BY sort_order ASC, rowid ASC')
      .all() as Row[];
    return rows.map(toClient);
  }

  getClient(id: string): Client | null {
    const row = this.db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as Row | undefined;
    return row ? toClient(row) : null;
  }

  insertClient(client: Client, sortOrder?: number): void {
    this.db
      .prepare(
        `INSERT INTO clients (
           id, person_type, tax_id, name, trade_name, legal_representative, legal_rep_id,
           activity, address, phone, email, status, notes, created_at, updated_at, sort_order
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        client.id,
        client.personType,
        client.taxId,
        client.name,
        client.tradeName || '',
        client.legalRepresentative || '',
        client.legalRepId || '',
        client.activity || '',
        client.address || '',
        client.phone || '',
        client.email || '',
        client.status,
        client.notes || '',
        client.createdAt,
        client.updatedAt,
        sortOrder ?? this.nextSortOrder('clients')
      );
  }

  updateClient(client: Client): void {
    this.db
      .prepare(
        `UPDATE clients SET
           person_type = ?, tax_id = ?, name = ?, trade_name = ?, legal_representative = ?,
           legal_rep_id = ?, activity = ?, address = ?, phone = ?, email = ?, status = ?,
           notes = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        client.personType,
        client.taxId,
        client.name,
        client.tradeName || '',
        client.legalRepresentative || '',
        client.legalRepId || '',
        client.activity || '',
        client.address || '',
        client.phone || '',
        client.email || '',
        client.status,
        client.notes || '',
        client.updatedAt,
        client.id
      );
  }

  // ------------------------------------------------------ certifications

  listCertifications(): Certification[] {
    const rows = this.db
      .prepare('SELECT data FROM certifications ORDER BY sort_order ASC, rowid ASC')
      .all() as Row[];
    // Un registro con JSON corrupto no debe romper todo el tablero: se omite.
    return rows
      .map((row) => parseJson<Certification | null>(row.data, null))
      .filter((cert): cert is Certification => Boolean(cert && cert.id && cert.fee));
  }

  getCertification(id: string): Certification | null {
    const row = this.db.prepare('SELECT data FROM certifications WHERE id = ?').get(id) as
      | Row
      | undefined;
    return row ? parseJson<Certification>(row.data, null as unknown as Certification) : null;
  }

  findCertificationByVerificationCode(code: string): Certification | null {
    const rows = this.db
      .prepare(
        "SELECT data FROM certifications WHERE UPPER(json_extract(data, '$.verificationCode')) = ?"
      )
      .all(code.toUpperCase()) as Row[];
    return rows.length > 0
      ? parseJson<Certification>(rows[0].data, null as unknown as Certification)
      : null;
  }

  findCertificationByQuery(query: string): Certification | null {
    const normalized = query.trim().toUpperCase();
    if (!normalized) return null;
    const row = this.db
      .prepare(
        `SELECT data FROM certifications
         WHERE UPPER(json_extract(data, '$.certificateNumber')) = ?
            OR UPPER(json_extract(data, '$.verificationCode')) = ?
         ORDER BY sort_order ASC
         LIMIT 1`
      )
      .get(normalized, normalized) as Row | undefined;
    return row ? parseJson<Certification>(row.data, null as unknown as Certification) : null;
  }

  insertCertification(cert: Certification, sortOrder?: number): void {
    this.db
      .prepare('INSERT INTO certifications (id, data, sort_order) VALUES (?, ?, ?)')
      .run(cert.id, JSON.stringify(cert), sortOrder ?? this.nextSortOrder('certifications'));
  }

  updateCertification(cert: Certification): void {
    this.db
      .prepare('UPDATE certifications SET data = ? WHERE id = ?')
      .run(JSON.stringify(cert), cert.id);
  }

  /** Elimina definitivamente un expediente (solo borradores; lo valida la API). */
  deleteCertification(id: string): boolean {
    const result = this.db.prepare('DELETE FROM certifications WHERE id = ?').run(id);
    return Number(result.changes) > 0;
  }

  nextDraftCode(): string {
    // El consecutivo se deriva del mayor código existente y no del conteo de
    // registros (que se desincroniza al anular o depurar expedientes).
    const row = this.db
      .prepare(
        `SELECT COALESCE(MAX(CAST(substr(json_extract(data, '$.draftCode'), 6) AS INTEGER)), 0) AS max
         FROM certifications
         WHERE json_extract(data, '$.draftCode') LIKE 'BORR-%'`
      )
      .get() as Row;
    return `BORR-${String(Number(row.max) + 1).padStart(4, '0')}`;
  }

  certificateNumberExists(certificateNumber: string): boolean {
    const row = this.db
      .prepare(
        "SELECT 1 AS hit FROM certifications WHERE UPPER(json_extract(data, '$.certificateNumber')) = ? LIMIT 1"
      )
      .get(certificateNumber.toUpperCase());
    return Boolean(row);
  }

  // --------------------------------------------------------------- rates

  listRates(): ExchangeRate[] {
    const rows = this.db
      .prepare('SELECT * FROM rates ORDER BY date DESC')
      .all() as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      date: String(row.date),
      usdToVes: Number(row.usd_to_ves),
      source: String(row.source) as ExchangeRate['source'],
      notes: row.notes ? String(row.notes) : '',
    }));
  }

  countRates(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM rates').get() as Row;
    return Number(row.n);
  }

  getRate(id: string): ExchangeRate | null {
    const row = this.db.prepare('SELECT * FROM rates WHERE id = ?').get(id) as Row | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      date: String(row.date),
      usdToVes: Number(row.usd_to_ves),
      source: String(row.source) as ExchangeRate['source'],
      notes: row.notes ? String(row.notes) : '',
    };
  }

  insertRate(rate: ExchangeRate, sortOrder?: number): void {
    this.db
      .prepare(
        'INSERT OR REPLACE INTO rates (id, date, usd_to_ves, source, notes, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        rate.id,
        rate.date,
        rate.usdToVes,
        rate.source,
        rate.notes || '',
        sortOrder ?? this.lastSortOrder('rates')
      );
  }

  /** Inserta o actualiza la tasa de una fecha conservando el id existente. */
  upsertRate(rate: ExchangeRate): ExchangeRate {
    const existing = this.db.prepare('SELECT id FROM rates WHERE date = ?').get(rate.date) as
      | Row
      | undefined;
    const id = existing ? String(existing.id) : rate.id;
    this.db
      .prepare(
        `INSERT INTO rates (id, date, usd_to_ves, source, notes, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET
           usd_to_ves = excluded.usd_to_ves,
           source = excluded.source,
           notes = excluded.notes`
      )
      .run(id, rate.date, rate.usdToVes, rate.source, rate.notes || '', this.lastSortOrder('rates'));
    return { ...rate, id };
  }

  deleteRate(id: string): boolean {
    const result = this.db.prepare('DELETE FROM rates WHERE id = ?').run(id);
    return Number(result.changes) > 0;
  }

  // ----------------------------------------------------------- templates

  listTemplates(): CertificationTemplate[] {
    const rows = this.db
      .prepare('SELECT data FROM templates ORDER BY sort_order ASC, rowid ASC')
      .all() as Row[];
    return rows.map((row) =>
      parseJson<CertificationTemplate>(row.data, null as unknown as CertificationTemplate)
    );
  }

  insertTemplate(tpl: CertificationTemplate, sortOrder?: number): void {
    this.db
      .prepare('INSERT INTO templates (id, data, sort_order) VALUES (?, ?, ?)')
      .run(tpl.id, JSON.stringify(tpl), sortOrder ?? this.lastSortOrder('templates'));
  }

  updateTemplate(tpl: CertificationTemplate): void {
    this.db.prepare('UPDATE templates SET data = ? WHERE id = ?').run(JSON.stringify(tpl), tpl.id);
  }

  // ---------------------------------------------------------- audit logs

  listAudit(limit = AUDIT_LIMIT): AuditEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY sort_order ASC, rowid ASC LIMIT ?')
      .all(limit) as Row[];
    return rows.map((row) => ({
      id: String(row.id),
      timestamp: String(row.timestamp),
      action: String(row.action),
      entityType: String(row.entity_type) as AuditEntry['entityType'],
      entityId: String(row.entity_id),
      entityLabel: String(row.entity_label),
      actor: String(row.actor),
      details: String(row.details),
    }));
  }

  private insertAudit(entry: AuditEntry, sortOrder?: number): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (
           id, timestamp, action, entity_type, entity_id, entity_label, actor, details, sort_order
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.timestamp,
        entry.action,
        entry.entityType,
        entry.entityId,
        entry.entityLabel,
        entry.actor,
        entry.details,
        sortOrder ?? this.nextSortOrder('audit_logs')
      );
  }

  appendAudit(entry: Omit<AuditEntry, 'id' | 'timestamp'>): AuditEntry {
    const full: AuditEntry = {
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    const min = this.db
      .prepare('SELECT COALESCE(MIN(sort_order), 0) AS min FROM audit_logs')
      .get() as Row;
    this.insertAudit(full, Number(min.min) - 1);
    // La bitácora es histórica: no se eliminan entradas antiguas. El límite
    // de lectura solo reduce la carga del panel, nunca la persistencia.
    return full;
  }

  // ------------------------------------------------------------- reading

  loadDatabase(): AppDatabase {
    return {
      clients: this.listClients(),
      certifications: this.listCertifications(),
      rates: this.listRates(),
      templates: this.listTemplates(),
      settings: this.getSettings(),
      auditLogs: this.listAudit(AUDIT_LIMIT),
      authAccount: this.getAuthAccount() ?? undefined,
    };
  }

  loadForClient(): Omit<AppDatabase, 'authAccount'> {
    const { authAccount: _omitted, ...safe } = this.loadDatabase();
    return safe;
  }
}

let singleton: SqliteStore | null = null;

export function getStore(): SqliteStore {
  if (!singleton) singleton = new SqliteStore();
  return singleton;
}
