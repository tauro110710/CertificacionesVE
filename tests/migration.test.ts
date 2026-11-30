import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeLegacyFixture, makeTempDir, removeTempDir } from './helpers.ts';

/**
 * La ruta del JSON legado se fija al cargar el módulo (node --test aísla cada
 * archivo en su propio proceso), así que se configura antes del import.
 */
const workDir = makeTempDir('certificaciones-migracion-');
const legacyPath = path.join(workDir, 'atesta-db.json');
const dbPath = path.join(workDir, 'migrada.db');

const fixture = makeLegacyFixture();
const fixtureText = `${JSON.stringify(fixture, null, 2)}\n`;
fs.writeFileSync(legacyPath, fixtureText);
process.env.SQLITE_LEGACY_JSON_PATH = legacyPath;

const { SqliteStore } = await import('../server/database.ts');

test.after(() => {
  delete process.env.SQLITE_LEGACY_JSON_PATH;
  removeTempDir(workDir);
});

test('importa el JSON legado completo a una base SQLite vacía', () => {
  const store = new SqliteStore(dbPath);
  try {
    assert.deepEqual(
      {
        clients: store.listClients().length,
        certifications: store.listCertifications().length,
        rates: store.countRates(),
        templates: store.listTemplates().length,
        auditLogs: store.listAudit().length,
      },
      { clients: 2, certifications: 1, rates: 2, templates: 1, auditLogs: 1 }
    );

    assert.equal(store.getSettings().firmName, 'Firma Legada, C.A.');
    assert.equal(store.getAuthAccount()?.username, 'contador-legado');
    assert.equal(store.findCertificationByQuery('CERT-2025-0007')?.status, 'emitida');
    assert.equal(store.getMeta('schema_version'), '1');
  } finally {
    store.close();
  }
});

test('el JSON original queda intacto como respaldo', () => {
  assert.equal(fs.readFileSync(legacyPath, 'utf-8'), fixtureText);
});

test('reabrir la base no vuelve a importar ni duplica registros', () => {
  // Si la migración se ejecutara de nuevo, estos conteos se duplicarían.
  const store = new SqliteStore(dbPath);
  try {
    assert.equal(store.listClients().length, 2);
    assert.equal(store.listCertifications().length, 1);
    assert.equal(store.countRates(), 2);
    assert.equal(store.listTemplates().length, 1);
    assert.equal(store.listAudit().length, 1);
  } finally {
    store.close();
  }
});

test('una base ya migrada ignora los cambios posteriores del JSON', () => {
  const alterado = makeLegacyFixture();
  alterado.clients = [
    ...alterado.clients,
    {
      ...alterado.clients[0],
      id: 'cli-intruso',
      name: 'Cliente que no debe entrar',
      taxId: 'V-9.999.999',
    },
  ];
  fs.writeFileSync(legacyPath, JSON.stringify(alterado));

  const store = new SqliteStore(dbPath);
  try {
    assert.equal(store.listClients().length, 2);
    assert.equal(
      store.listClients().some((client) => client.id === 'cli-intruso'),
      false
    );
  } finally {
    store.close();
    fs.writeFileSync(legacyPath, fixtureText);
  }
});

test('la migración conserva los datos íntegros y el orden de los expedientes', () => {
  const store = new SqliteStore(dbPath);
  try {
    const clientes = store.listClients();
    assert.deepEqual(
      clientes.map((client) => client.id),
      ['cli-legado-1', 'cli-legado-2']
    );
    assert.equal(clientes[0].name, 'Cliente Legado Uno');
    assert.equal(clientes[1].personType, 'juridica');

    const audit = store.listAudit();
    assert.equal(audit[0].action, 'Importación Legada');
  } finally {
    store.close();
  }
});
