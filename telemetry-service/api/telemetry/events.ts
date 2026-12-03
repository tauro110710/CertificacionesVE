import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@libsql/client';
import crypto from 'node:crypto';

const validEvents = new Set(['install', 'first_launch']);
const safe = (v: unknown, max = 120) => typeof v === 'string' ? v.trim().slice(0, max) : '';
function equalToken(a: string, b: string) {
  return crypto.timingSafeEqual(
    crypto.createHash('sha256').update(a).digest(),
    crypto.createHash('sha256').update(b).digest(),
  );
}
function dbClient() {
  const url = (process.env.TURSO_DATABASE_URL || '').trim();
  const authToken = (process.env.TURSO_AUTH_TOKEN || '').trim();
  if (!url || !authToken) throw new Error('Falta configurar Turso.');
  return createClient({ url, authToken });
}
async function ensureSchema(db: ReturnType<typeof createClient>) {
  await db.execute(`CREATE TABLE IF NOT EXISTS telemetry_events (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    installation_id TEXT NOT NULL,
    app_version TEXT NOT NULL DEFAULT '',
    platform TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(event_type, installation_id)
  )`);
  await db.execute('CREATE INDEX IF NOT EXISTS telemetry_created_idx ON telemetry_events(created_at)');
}
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST') {
    const eventType = safe(req.body?.eventType, 30);
    const installationId = safe(req.body?.installationId, 128);
    if (!validEvents.has(eventType) || !/^[a-f0-9-]{32,128}$/i.test(installationId)) {
      return res.status(400).json({ ok: false, error: 'Evento o identificador inválido.' });
    }
    try {
      const db = dbClient();
      await ensureSchema(db);
      await db.execute({
        sql: `INSERT OR IGNORE INTO telemetry_events
          (id,event_type,installation_id,app_version,platform,country,region,city,created_at)
          VALUES (?,?,?,?,?,?,?,?,?)`,
        args: [
          crypto.randomUUID(), eventType, installationId,
          safe(req.body?.appVersion, 30), safe(req.body?.platform, 40),
          safe(req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry'], 8),
          safe(req.headers['x-vercel-ip-country-region'] || req.headers['x-region'], 80),
          safe(req.headers['x-vercel-ip-city'], 80), new Date().toISOString(),
        ],
      });
      await db.close();
      return res.status(202).json({ ok: true, accepted: true });
    } catch {
      return res.status(503).json({ ok: false, error: 'Receptor no disponible.' });
    }
  }
  if (req.method === 'GET') {
    const expected = (process.env.TELEMETRY_ADMIN_TOKEN || '').trim();
    const supplied = safe(req.headers.authorization, 300).replace(/^Bearer\s+/i, '');
    if (!expected || !equalToken(supplied, expected)) return res.status(401).json({ error: 'No autorizado.' });
    const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 100));
    try {
      const db = dbClient();
      await ensureSchema(db);
      const [rows, summary] = await Promise.all([
        db.execute({ sql: 'SELECT id,event_type,installation_id,app_version,platform,country,region,city,created_at FROM telemetry_events ORDER BY created_at DESC LIMIT ?', args: [limit] }),
        db.execute('SELECT event_type,COUNT(*) AS total FROM telemetry_events GROUP BY event_type'),
      ]);
      await db.close();
      return res.status(200).json({ ok: true, summary: summary.rows, events: rows.rows });
    } catch {
      return res.status(503).json({ error: 'Almacenamiento no disponible.' });
    }
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Método no permitido.' });
}
