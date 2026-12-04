import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir, removeTempDir } from './helpers.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workDir = makeTempDir('certificaciones-api-');
const dbPath = path.join(workDir, 'smoke.db');

let server: ChildProcess | null = null;
let baseUrl = '';
let serverLog = '';

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (!address || typeof address === 'string') {
        srv.close();
        reject(new Error('No se pudo reservar un puerto libre.'));
        return;
      }
      const { port } = address;
      srv.close(() => resolve(port));
    });
  });
}

interface ApiResult {
  status: number;
  json: any;
}

async function api(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<ApiResult> {
  const response = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json };
}

async function waitUntilReady(timeoutMs = 40_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (server?.exitCode !== null) {
      throw new Error(`El servidor terminó antes de iniciar.\n${serverLog}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/auth/status`);
      if (response.ok) return;
    } catch {
      // aún no escucha
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`El servidor no respondió a tiempo.\n${serverLog}`);
}

test.before(async () => {
  // Seed a valid, signed perpetual test entitlement so API smoke tests exercise
  // the production license gate without depending on CRM or the public Internet.
  const seedDb = new DatabaseSync(dbPath);
  try {
    seedDb.exec('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    const putMeta = seedDb.prepare('INSERT OR REPLACE INTO app_meta (key,value) VALUES (?,?)');
    putMeta.run('license_installation_id', 'test-installation-id');
    putMeta.run('license_paid_token', 'eyJ2IjoxLCJsaWNlbnNlSWQiOiJ0ZXN0LWxpY2Vuc2UiLCJwcm9kdWN0Q29kZSI6IkNFUlRJRklDQUNJT05FU1ZFX0RFU0tUT1AiLCJpbnN0YWxsYXRpb25JZCI6InRlc3QtaW5zdGFsbGF0aW9uLWlkIiwiaXNzdWVkQXQiOiIyMDI2LTEyLTAyVDAwOjAwOjAwLjAwMFoiLCJvZmZsaW5lVW50aWwiOm51bGwsInBlcnBldHVhbE9mZmxpbmUiOnRydWUsImV4cGlyZXNBdCI6bnVsbH0.OQ2tTgUD3jpgZoS7Sjwb98FCQSYNxyDt0TPNf0wWCkj8sPpxDZB3Le9tNI3dNjB1OlZN-EjYUC0Zidpa4dGNBQ');
  } finally {
    seedDb.close();
  }
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      SQLITE_DB_PATH: dbPath,
      NODE_ENV: 'production',
      ADMIN_PASSCODE: '',
      ADMIN_USERNAME: '',
      // Sin respaldo legado: la base de la prueba parte de la semilla del código.
      SQLITE_LEGACY_JSON_PATH: path.join(workDir, 'sin-legado.json'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const capture = (chunk: Buffer) => {
    serverLog += chunk.toString();
    if (serverLog.length > 20_000) serverLog = serverLog.slice(-20_000);
  };
  server.stdout?.on('data', capture);
  server.stderr?.on('data', capture);
  await waitUntilReady();
});

test.after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        server?.kill('SIGKILL');
        resolve();
      }, 5_000);
      server?.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  removeTempDir(workDir);
});

test('protege los endpoints privados y exige configuración inicial válida', async () => {
  const estado = await api('/api/auth/status');
  assert.equal(estado.status, 200);
  assert.equal(estado.json.configured, false);

  const sinSesion = await api('/api/bootstrap');
  assert.equal(sinSesion.status, 401);

  const debil = await api('/api/auth/setup', {
    method: 'POST',
    body: { username: 'ab', password: '123' },
  });
  assert.equal(debil.status, 400);

  const tokenInvalido = await api('/api/bootstrap', { token: 'no-es-un-token' });
  assert.equal(tokenInvalido.status, 401);

  const backupSinSesion = await api('/api/database/backup');
  assert.equal(backupSinSesion.status, 401);
});

let token = '';

test('configura el acceso inicial y emite sesión', async () => {
  const setup = await api('/api/auth/setup', {
    method: 'POST',
    body: { username: 'contador', password: 'clave-segura-123' },
  });
  assert.equal(setup.status, 201);
  assert.equal(setup.json.user.username, 'contador');
  assert.ok(typeof setup.json.token === 'string' && setup.json.token.length > 20);
  token = setup.json.token;

  const repetido = await api('/api/auth/setup', {
    method: 'POST',
    body: { username: 'otro', password: 'otra-clave-123' },
  });
  assert.equal(repetido.status, 409);

  const estado = await api('/api/auth/status', { token });
  assert.equal(estado.json.authenticated, true);
  assert.equal(estado.json.user.username, 'contador');

  const bootstrap = await api('/api/bootstrap', { token });
  assert.equal(bootstrap.status, 200);
  assert.equal('authAccount' in bootstrap.json, false);
  assert.ok(Array.isArray(bootstrap.json.clients));
  assert.ok(Array.isArray(bootstrap.json.certifications));
  assert.equal(typeof bootstrap.json.settings.firmName, 'string');
  assert.deepEqual(bootstrap.json.clients, []);
  assert.deepEqual(bootstrap.json.certifications, []);
  assert.deepEqual(bootstrap.json.rates, []);

  const backupResponse = await fetch(`${baseUrl}/api/database/backup`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(backupResponse.status, 200);
  assert.match(backupResponse.headers.get('content-type') || '', /application\/octet-stream/);
  assert.match(backupResponse.headers.get('content-disposition') || '', /CertificacionesVE-respaldo/);
  const backupBytes = new Uint8Array(await backupResponse.arrayBuffer());
  assert.ok(backupBytes.length > 100);
  assert.equal(new TextDecoder().decode(backupBytes.slice(0, 15)), 'SQLite format 3');
  const afterBackup = await api('/api/bootstrap', { token });
  assert.ok(afterBackup.json.auditLogs.some((entry: any) => entry.action === 'Respaldo SQLite Generado'));
});

let clientId = '';
let certId = '';
let secondId = '';
let firstDraftCode = '';

test('crea clientes validando los campos obligatorios', async () => {
  const invalido = await api('/api/clients', {
    method: 'POST',
    token,
    body: { name: '   ' },
  });
  assert.equal(invalido.status, 400);

  const creado = await api('/api/clients', {
    method: 'POST',
    token,
    body: {
      name: 'Cliente de Prueba API',
      taxId: 'v-12.345.678',
      personType: 'natural',
      activity: 'Consultoría',
    },
  });
  assert.equal(creado.status, 201);
  assert.equal(creado.json.client.taxId, 'V-12.345.678');
  assert.ok(creado.json.auditLogs.length > 0);
  clientId = creado.json.client.id;

  const inexistente = await api('/api/clients/cli-inexistente', {
    method: 'PUT',
    token,
    body: { name: 'X' },
  });
  assert.equal(inexistente.status, 404);
});

test('crea borradores con consecutivo y código de verificación únicos', async () => {
  const sinCliente = await api('/api/certifications', {
    method: 'POST',
    token,
    body: { clientId: 'cli-inexistente' },
  });
  assert.equal(sinCliente.status, 400);

  const base = {
    clientId,
    issuanceDate: '2026-11-20',
    totalNetUsd: 999999,
    totalNetVes: 99999999,
    appliedSummaryRate: 9999,
    conversionRule: 'manual',
    incomeItems: [{
      id: 'line-1',
      periodLabel: 'Noviembre 2026',
      date: '2026-11-20',
      concept: 'Ingresos de prueba',
      originalCurrency: 'USD',
      originalAmount: 1200,
      appliedRate: 40,
      rateDate: '2026-11-20',
      usdEquivalent: 1200,
      vesEquivalent: 48000,
      deductionAmount: 0,
      deductionUsd: 0,
      deductionVes: 0,
    }],
    draftBodyText: 'Cuerpo de prueba de la certificación.',
    fee: { agreedAmountUsd: 100, agreedAmountVes: 4000, billingCurrency: 'USD' },
  };

  const primero = await api('/api/certifications', { method: 'POST', token, body: base });
  assert.equal(primero.status, 201);
  assert.equal(primero.json.certification.status, 'borrador');
  assert.match(primero.json.certification.draftCode, /^BORR-\d{4,}$/);
  assert.match(primero.json.certification.verificationCode, /^AT-2026-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(primero.json.certification.certificateNumber, null);
  certId = primero.json.certification.id;
  firstDraftCode = primero.json.certification.draftCode;
  // Server-side recomputation ignores totals supplied in the payload.
  assert.equal(primero.json.certification.totalNetUsd, 1200);
  assert.equal(primero.json.certification.totalNetVes, 48000);

  const segundo = await api('/api/certifications', { method: 'POST', token, body: base });
  assert.equal(segundo.status, 201);
  const siguiente = Number(segundo.json.certification.draftCode.replace('BORR-', ''));
  assert.equal(siguiente, Number(firstDraftCode.replace('BORR-', '')) + 1);
  assert.notEqual(
    segundo.json.certification.verificationCode,
    primero.json.certification.verificationCode
  );
  secondId = segundo.json.certification.id;
});

test('persiste el paso a revisión y permite descartar el borrador', async () => {
  const revision = await api(`/api/certifications/${secondId}`, {
    method: 'PUT',
    token,
    body: { status: 'en_revision' },
  });
  assert.equal(revision.status, 200);
  assert.equal(revision.json.certification.status, 'en_revision');

  // Un borrador no es un documento público: la verificación no debe exponerlo.
  const draftCode = revision.json.certification.draftCode;
  const publico = await api(`/api/verify/${encodeURIComponent(draftCode)}`);
  assert.equal(publico.status, 404);
  assert.equal(publico.json.valid, false);

  const descarte = await api(`/api/certifications/${secondId}`, { method: 'DELETE', token });
  assert.equal(descarte.status, 200);
  assert.equal(descarte.json.deletedId, secondId);

  const bootstrap = await api('/api/bootstrap', { token });
  assert.equal(
    bootstrap.json.certifications.some((item: { id: string }) => item.id === secondId),
    false
  );
});

test('ignora los abonos inyectados en el cuerpo de la certificación', async () => {
  const intento = await api(`/api/certifications/${certId}`, {
    method: 'PUT',
    token,
    body: { fee: { agreedAmountUsd: 100, payments: [{ amountUsd: 999 }] } },
  });
  assert.equal(intento.status, 200);
  assert.equal(intento.json.certification.fee.payments.length, 0);
  assert.equal(intento.json.certification.fee.paymentStatus, 'pendiente');
});

test('las rutas de API inexistentes responden JSON 404', async () => {
  const respuesta = await api('/api/ruta-que-no-existe');
  assert.equal(respuesta.status, 404);
  assert.match(String(respuesta.json.error), /no encontrada/i);
});

test('recalcula el estado de honorarios a partir de los abonos', async () => {
  const pactado = await api(`/api/certifications/${certId}/fee`, {
    method: 'PUT',
    token,
    body: { agreedAmountUsd: 100, agreedAmountVes: 4000 },
  });
  assert.equal(pactado.status, 200);
  assert.equal(pactado.json.certification.fee.paymentStatus, 'pendiente');

  const vesNegativo = await api(`/api/certifications/${certId}/fee`, {
    method: 'PUT',
    token,
    body: { agreedAmountVes: -500 },
  });
  assert.equal(vesNegativo.status, 400);

  const abonoInvalido = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { amountUsd: 0 },
  });
  assert.equal(abonoInvalido.status, 400);

  const fechaInvalida = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { amountUsd: 10, date: '2026-99-99', method: 'Zelle' },
  });
  assert.equal(fechaInvalida.status, 400);
  assert.match(String(fechaInvalida.json.error), /fecha del abono/i);

  const parcial = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { amountUsd: 40, date: '2026-11-21', method: 'Zelle', reference: 'Z-1' },
  });
  assert.equal(parcial.status, 200);
  assert.equal(parcial.json.certification.fee.paymentStatus, 'parcial');

  const exonerarTrasAbono = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { markExempt: true },
  });
  assert.equal(exonerarTrasAbono.status, 409);

  const sobrepago = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { amountUsd: 61, date: '2026-11-22', method: 'Transferencia Bancaria' },
  });
  assert.equal(sobrepago.status, 400);
  assert.match(String(sobrepago.json.error), /saldo pendiente/i);

  const total = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { amountUsd: 60, date: '2026-11-22', method: 'Transferencia Bancaria' },
  });
  assert.equal(total.status, 200);
  assert.equal(total.json.certification.fee.paymentStatus, 'pagado');
  assert.equal(total.json.certification.fee.payments.length, 2);

  // No permitir pactar honorarios por debajo de los pagos ya asentados.
  const reduccionInvalida = await api(`/api/certifications/${certId}/fee`, {
    method: 'PUT',
    token,
    body: { agreedAmountUsd: 80 },
  });
  assert.equal(reduccionInvalida.status, 400);

  // Bajar el monto pactado debe devolver el estado a parcial.
  const ampliado = await api(`/api/certifications/${certId}/fee`, {
    method: 'PUT',
    token,
    body: { agreedAmountUsd: 200 },
  });
  assert.equal(ampliado.json.certification.fee.paymentStatus, 'parcial');
});

test('emite el folio, lo bloquea y registra la reimpresión', async () => {
  // Sin redacción la emisión debe rechazarse y no consumir consecutivo.
  const sinCuerpo = await api('/api/certifications', {
    method: 'POST',
    token,
    body: {
      clientId,
      issuanceDate: '2026-11-20',
      totalNetUsd: 500,
      totalNetVes: 20000,
      appliedSummaryRate: 40,
      conversionRule: 'manual',
      incomeItems: [{
        id: 'line-sin-body',
        periodLabel: 'Noviembre 2026',
        date: '2026-11-20',
        concept: 'Ingreso de prueba',
        originalCurrency: 'USD',
        originalAmount: 500,
        appliedRate: 40,
        rateDate: '2026-11-20',
        usdEquivalent: 500,
        vesEquivalent: 20000,
        deductionAmount: 0,
        deductionUsd: 0,
        deductionVes: 0,
      }],
      draftBodyText: '   ',
      fee: { agreedAmountUsd: 50 },
    },
  });
  assert.equal(sinCuerpo.status, 201);
  const rechazo = await api(`/api/certifications/${sinCuerpo.json.certification.id}/issue`, {
    method: 'POST',
    token,
    body: {},
  });
  assert.equal(rechazo.status, 400);
  assert.match(String(rechazo.json.error), /cuerpo del documento/i);
  const limpieza = await api(`/api/certifications/${sinCuerpo.json.certification.id}`, {
    method: 'DELETE',
    token,
  });
  assert.equal(limpieza.status, 200);

  const emitida = await api(`/api/certifications/${certId}/issue`, {
    method: 'POST',
    token,
    body: { totalNetUsd: 999999, totalNetVes: 99999999, clientId: 'cliente-externo' },
  });
  assert.equal(emitida.status, 200);
  assert.match(emitida.json.certification.certificateNumber, /^CERT-2026-\d{4}$/);
  assert.equal(emitida.json.certification.status, 'emitida');
  assert.ok(emitida.json.certification.issuedAt);
  assert.equal(emitida.json.certification.totalNetUsd, 1200);
  assert.equal(emitida.json.certification.totalNetVes, 48000);
  assert.equal(emitida.json.certification.clientId, clientId);

  const repetida = await api(`/api/certifications/${certId}/issue`, {
    method: 'POST',
    token,
    body: {},
  });
  assert.equal(repetida.status, 409);

  const modificada = await api(`/api/certifications/${certId}`, {
    method: 'PUT',
    token,
    body: { title: 'Intento de cambio' },
  });
  assert.equal(modificada.status, 409);

  const reimpresa = await api(`/api/certifications/${certId}/reprint`, {
    method: 'POST',
    token,
    body: {},
  });
  assert.equal(reimpresa.status, 200);
  assert.equal(reimpresa.json.certification.reprintCount, 1);
});

test('emite una ficha PN del catálogo sin exigir ingresos clásicos ni tasa BCV', async () => {
  const draft = await api('/api/certifications', {
    method: 'POST',
    token,
    body: {
      clientId,
      type: 'ingresos_personales',
      catalogCode: 'PN-ORIG-FOND',
      catalogData: {
        amount: 120,
        purpose: 'Compra de equipo',
        period: '2026',
        recipient: 'Banco receptor',
        sources: [{ source: 'Ahorros bancarios', date: '2026-12-04', amount: '120', document: 'Extracto' }],
      },
      issuanceDate: '2026-12-04',
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
      title: 'Certificación de Origen de Fondos',
      normativeRef: 'NIEA 3000*',
      draftBodyText: 'Certificación PN de origen de fondos con evidencia y alcance limitado.',
      totalNetUsd: 0,
      totalNetVes: 0,
      appliedSummaryRate: 0,
      fee: { agreedAmountUsd: 25 },
    },
  });
  assert.equal(draft.status, 201);
  const invalidDraft = await api(`/api/certifications/${draft.json.certification.id}`, {
    method: 'PUT', token,
    body: { catalogData: { ...draft.json.certification.catalogData, sources: [{ source: '', amount: '' }] } },
  });
  assert.equal(invalidDraft.status, 200);
  const invalidIssue = await api(`/api/certifications/${draft.json.certification.id}/issue`, { method: 'POST', token, body: {} });
  assert.equal(invalidIssue.status, 400);
  assert.match(String(invalidIssue.json.error), /columnas obligatorias/i);
  const correctedDraft = await api(`/api/certifications/${draft.json.certification.id}`, {
    method: 'PUT', token,
    body: { catalogData: { ...draft.json.certification.catalogData, sources: [{ source: 'Ahorros bancarios', date: '2026-12-04', amount: '120', document: 'Extracto' }] } },
  });
  assert.equal(correctedDraft.status, 200);

  const issued = await api(`/api/certifications/${draft.json.certification.id}/issue`, {
    method: 'POST',
    token,
    body: {},
  });
  assert.equal(issued.status, 200, String(issued.json.error));
  assert.equal(issued.json.certification.status, 'emitida');
  assert.equal(issued.json.certification.catalogCode, 'PN-ORIG-FOND');
  assert.equal(issued.json.certification.catalogData.amount, 120);
  assert.equal(issued.json.certification.totalNetUsd, 0);
  assert.equal(issued.json.certification.totalNetVes, 0);
});

test('la verificación pública muestra el folio sin datos internos', async () => {
  const emitida = await api(`/api/bootstrap`, { token });
  const certificacion = emitida.json.certifications.find(
    (item: { id: string }) => item.id === certId
  );
  assert.ok(certificacion?.certificateNumber);

  const porFolio = await api(`/api/verify/${encodeURIComponent(certificacion.certificateNumber)}`);
  assert.equal(porFolio.status, 200);
  assert.equal(porFolio.json.valid, true);
  assert.equal(porFolio.json.certification.certificateNumber, certificacion.certificateNumber);
  assert.equal(porFolio.json.client.taxId, 'V-••.••5.678');
  assert.notEqual(porFolio.json.client.taxId, 'V-12.345.678');
  assert.deepEqual(Object.keys(porFolio.json.client).sort(), ['name', 'taxId']);
  assert.deepEqual(
    Object.keys(porFolio.json.certification).sort(),
    ['certificateNumber', 'id', 'issuanceDate', 'reprintCount', 'status', 'totalNetUsd', 'totalNetVes'].sort()
  );

  for (const interno of [
    'fee',
    'payments',
    'observations',
    'draftBodyText',
    'supportingDocuments',
    'incomeItems',
  ]) {
    assert.equal(interno in porFolio.json.certification, false, `no debe exponer ${interno}`);
  }

  const porCodigo = await api(
    `/api/verify/${encodeURIComponent(certificacion.verificationCode.toLowerCase())}`
  );
  assert.equal(porCodigo.status, 200);
  assert.equal(porCodigo.json.valid, true);

  const inexistente = await api('/api/verify/AT-0000-0000-0000');
  assert.equal(inexistente.status, 404);
  assert.equal(inexistente.json.valid, false);
});

test('anula solo folios emitidos y con motivo', async () => {
  const sinMotivo = await api(`/api/certifications/${certId}/annul`, {
    method: 'POST',
    token,
    body: { reason: '  ' },
  });
  assert.equal(sinMotivo.status, 400);

  const anulada = await api(`/api/certifications/${certId}/annul`, {
    method: 'POST',
    token,
    body: { reason: 'Error en el monto certificado' },
  });
  assert.equal(anulada.status, 200);
  assert.equal(anulada.json.certification.status, 'anulada');

  const otraVez = await api(`/api/certifications/${certId}/annul`, {
    method: 'POST',
    token,
    body: { reason: 'Repetida' },
  });
  assert.equal(otraVez.status, 409);

  const pago = await api(`/api/certifications/${certId}/payments`, {
    method: 'POST',
    token,
    body: { amountUsd: 10 },
  });
  assert.equal(pago.status, 409);

  const verificacion = await api(
    `/api/verify/${encodeURIComponent(anulada.json.certification.certificateNumber)}`
  );
  assert.equal(verificacion.status, 200);
  assert.equal(verificacion.json.valid, false);
});

test('valida y actualiza las tasas BCV', async () => {
  const fechaInvalida = await api('/api/rates', {
    method: 'POST',
    token,
    body: { date: '2026-02-31', usdToVes: 50 },
  });
  assert.equal(fechaInvalida.status, 400);

  const montoInvalido = await api('/api/rates', {
    method: 'POST',
    token,
    body: { date: '2026-11-29', usdToVes: 0 },
  });
  assert.equal(montoInvalido.status, 400);

  const creada = await api('/api/rates', {
    method: 'POST',
    token,
    body: { date: '2026-11-29', usdToVes: 58.12346, source: 'BCV Oficial', notes: 'Prueba' },
  });
  assert.equal(creada.status, 200);
  const tasa = creada.json.rates.find((rate: { date: string }) => rate.date === '2026-11-29');
  assert.equal(tasa.usdToVes, 58.1235);

  const actualizada = await api('/api/rates', {
    method: 'POST',
    token,
    body: { date: '2026-11-29', usdToVes: 59, source: 'Manual' },
  });
  assert.equal(actualizada.status, 200);
  assert.equal(
    actualizada.json.rates.filter((rate: { date: string }) => rate.date === '2026-11-29').length,
    1
  );

  const faltante = await api('/api/rates/r-inexistente', { method: 'DELETE', token });
  assert.equal(faltante.status, 404);

  // Se mantiene una tasa de referencia: la última registrada no se elimina.
  const ultima = await api(`/api/rates/${tasa.id}`, { method: 'DELETE', token });
  assert.equal(ultima.status, 400);

  const segunda = await api('/api/rates', {
    method: 'POST',
    token,
    body: { date: '2026-11-28', usdToVes: 57.5, source: 'BCV Oficial', notes: 'Referencia' },
  });
  assert.equal(segunda.status, 200);

  const eliminada = await api(`/api/rates/${tasa.id}`, { method: 'DELETE', token });
  assert.equal(eliminada.status, 200);
  assert.equal(
    eliminada.json.rates.some((rate: { date: string }) => rate.date === '2026-11-29'),
    false
  );
});

test('crea plantillas y ajustes con auditoría', async () => {
  const plantillaInvalida = await api('/api/templates', {
    method: 'POST',
    token,
    body: { name: 'Sin cuerpo' },
  });
  assert.equal(plantillaInvalida.status, 400);

  const plantilla = await api('/api/templates', {
    method: 'POST',
    token,
    body: {
      name: 'Plantilla de Prueba',
      bodyTemplate: 'Cuerpo {{CLIENTE_NOMBRE}}',
      normativeRef: 'NIEA 4410',
      type: 'ingresos_personales',
    },
  });
  assert.equal(plantilla.status, 201);
  assert.equal(plantilla.json.template.isDefault, false);

  const ajustes = await api('/api/settings', {
    method: 'PUT',
    token,
    body: { nextSequence: -3, numberPadding: 99, numberPrefix: ' cert ' },
  });
  assert.equal(ajustes.status, 200);
  assert.equal(ajustes.json.settings.nextSequence, 1);
  assert.equal(ajustes.json.settings.numberPadding, 10);
  assert.equal(ajustes.json.settings.numberPrefix, 'CERT');
});

test('cierra la sesión e invalida el token', async () => {
  const salida = await api('/api/auth/logout', { method: 'POST', token, body: {} });
  assert.equal(salida.status, 200);

  const posterior = await api('/api/bootstrap', { token });
  assert.equal(posterior.status, 401);

  const estado = await api('/api/auth/status', { token });
  assert.equal(estado.json.authenticated, false);
});

test('los datos creados quedaron persistidos en SQLite', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { username: 'contador', password: 'clave-segura-123' },
  });
  assert.equal(login.status, 200);
  const nuevoToken = login.json.token;

  const bootstrap = await api('/api/bootstrap', { token: nuevoToken });
  assert.equal(bootstrap.status, 200);
  assert.ok(bootstrap.json.clients.some((client: { id: string }) => client.id === clientId));
  const guardada = bootstrap.json.certifications.find(
    (item: { id: string }) => item.id === certId
  );
  assert.equal(guardada.status, 'anulada');
  assert.equal(guardada.fee.payments.length, 2);
  assert.ok(bootstrap.json.auditLogs.length >= 3);
});

test('limita los intentos de acceso fallidos', async () => {
  let ultimo: { status: number; json: any } = { status: 0, json: null };
  for (let intento = 0; intento < 9; intento += 1) {
    ultimo = await api('/api/auth/login', {
      method: 'POST',
      body: { username: `atacante-${intento % 3}`, password: `intento-${intento}` },
    });
  }
  assert.equal(ultimo.status, 429);
  assert.match(String(ultimo.json.error), /Demasiados intentos/i);
});
