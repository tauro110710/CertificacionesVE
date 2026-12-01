import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeTempDir, removeTempDir } from './helpers.ts';

// La ruta del JSON legado se fija antes de importar el módulo de base de datos.
const workDir = makeTempDir('certificaciones-bcv-');
process.env.SQLITE_LEGACY_JSON_PATH = path.join(workDir, 'sin-legado.json');

const { SqliteStore } = await import('../server/database.ts');
const { fetchBcvQuote, syncBcvRate } = await import('../server/bcv.ts');

test.after(() => {
  delete process.env.SQLITE_LEGACY_JSON_PATH;
  removeTempDir(workDir);
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const oficial = {
  moneda: 'USD',
  fuente: 'oficial',
  nombre: 'Dólar',
  promedio: 930.0032,
  fechaActualizacion: '2026-12-01T00:00:00-04:00',
};

test('fetchBcvQuote normaliza la respuesta de la API pública', async () => {
  const quote = await fetchBcvQuote(async () => jsonResponse(oficial));
  assert.deepEqual(quote, { date: '2026-12-01', usdToVes: 930.0032 });
});

test('fetchBcvQuote rechaza respuestas sin un valor de tasa válido', async () => {
  await assert.rejects(
    fetchBcvQuote(async () => jsonResponse({ promedio: 0 })),
    /no devolvió un valor válido/i
  );
  await assert.rejects(
    fetchBcvQuote(async () => jsonResponse({ error: 'caído' }, 500)),
    /estado 500/i
  );
});

test('syncBcvRate registra la tasa oficial una vez por fecha', async () => {
  const store = new SqliteStore(path.join(workDir, 'bcv.db'));
  try {
    const primera = await syncBcvRate(store, {
      force: true,
      fetchImpl: async () => jsonResponse(oficial),
    });
    assert.equal(primera.ok, true);
    assert.equal(primera.updated, true);
    assert.equal(store.countRates(), 1);
    const registrada = store.listRates()[0];
    assert.equal(registrada.date, '2026-12-01');
    assert.equal(registrada.usdToVes, 930.0032);
    assert.equal(registrada.source, 'BCV Oficial');

    // Una segunda consulta con otro valor actualiza la misma fecha.
    const segunda = await syncBcvRate(store, {
      force: true,
      fetchImpl: async () => jsonResponse({ ...oficial, promedio: 935.42 }),
    });
    assert.equal(segunda.updated, true);
    assert.equal(store.countRates(), 1);
    assert.equal(store.listRates()[0].id, registrada.id);
    assert.equal(store.listRates()[0].usdToVes, 935.42);

    // Sin forzar, respeta la ventana de 30 minutos.
    const tercera = await syncBcvRate(store, {
      fetchImpl: async () => jsonResponse({ ...oficial, promedio: 940 }),
    });
    assert.equal(tercera.skipped, true);
    assert.equal(store.listRates()[0].usdToVes, 935.42);
  } finally {
    store.close();
  }
});

test('un fallo de la API conserva las tasas locales y permite reintentar', async () => {
  const store = new SqliteStore(path.join(workDir, 'bcv-offline.db'));
  try {
    await syncBcvRate(store, {
      force: true,
      fetchImpl: async () => jsonResponse(oficial),
    });
    const fallo = await syncBcvRate(store, {
      force: true,
      fetchImpl: async () => {
        throw new Error('Sin conexión');
      },
    });
    assert.equal(fallo.ok, false);
    assert.equal(fallo.updated, false);
    assert.match(String(fallo.error), /Sin conexión/);
    assert.equal(store.countRates(), 1);
    assert.equal(store.listRates()[0].usdToVes, 930.0032);
  } finally {
    store.close();
  }
});
