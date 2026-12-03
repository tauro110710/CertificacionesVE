import { Router, Request, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.env.TELEMETRY_DB_PATH || path.join(process.cwd(), 'data', 'telemetry.sqlite3'));
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`
  CREATE TABLE IF NOT EXISTS telemetry_events (
    id TEXT PRIMARY KEY, event_type TEXT NOT NULL, installation_id TEXT NOT NULL,
    app_version TEXT NOT NULL DEFAULT '', platform TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
    ip_hash TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    UNIQUE(event_type, installation_id)
  );
  CREATE INDEX IF NOT EXISTS telemetry_created_idx ON telemetry_events(created_at);
`);
const router = Router();
const validEvents = new Set(['install', 'first_launch']);
function safeString(value: unknown, max = 120): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());
}
router.post('/events', (req: Request, res: Response) => {
  const eventType = safeString(req.body?.eventType, 30);
  const installationId = safeString(req.body?.installationId, 128);
  if (!validEvents.has(eventType) || !/^[a-f0-9-]{32,128}$/i.test(installationId)) {
    return res.status(400).json({ ok: false, error: 'Evento o identificador inválido.' });
  }
  const forwarded = safeString(req.headers['x-forwarded-for'], 250).split(',')[0];
  const ip = forwarded || req.socket.remoteAddress || '';
  const country = safeString(req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry'], 8);
  const region = safeString(req.headers['x-vercel-ip-country-region'] || req.headers['x-region'], 80);
  const city = safeString(req.headers['x-vercel-ip-city'], 80);
  const ipHash = ip ? crypto.createHash('sha256').update('CERTVE_TELEMETRY_IP_V1:').update(ip).digest('hex') : '';
  try {
    db.prepare(`INSERT OR IGNORE INTO telemetry_events
      (id,event_type,installation_id,app_version,platform,country,region,city,ip_hash,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(crypto.randomUUID(), eventType, installationId,
      safeString(req.body?.appVersion, 30), safeString(req.body?.platform, 40),
      country, region, city, ipHash, new Date().toISOString());
    return res.status(202).json({ ok: true, accepted: true });
  } catch {
    return res.status(500).json({ ok: false, error: 'No se pudo guardar el evento.' });
  }
});
router.get('/events', (req: Request, res: Response) => {
  const expected = (process.env.TELEMETRY_ADMIN_TOKEN || '').trim();
  const supplied = safeString(req.headers.authorization, 300).replace(/^Bearer\\s+/i, '');
  if (!expected || !constantTimeEqual(supplied, expected)) return res.status(401).json({ error: 'No autorizado.' });
  const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 100));
  const rows = db.prepare('SELECT id,event_type,installation_id,app_version,platform,country,region,city,created_at FROM telemetry_events ORDER BY created_at DESC LIMIT ?').all(limit);
  const summary = db.prepare('SELECT event_type,COUNT(*) AS total FROM telemetry_events GROUP BY event_type').all();
  return res.json({ ok: true, summary, events: rows });
});
export default router;
