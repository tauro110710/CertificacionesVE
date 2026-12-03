import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { makeCertification, makeClient, makeTempDir, removeTempDir } from './helpers.ts';
import { INITIAL_SEED_DB } from '../src/data/seedData';

/**
 * Estas pruebas deben depender solo de la semilla del código y no de los datos
 * reales del repositorio: se apunta el JSON legado a un archivo inexistente.
 */
const cwdSandbox = makeTempDir('certificaciones-db-cwd-');
process.env.SQLITE_LEGACY_JSON_PATH = path.join(cwdSandbox, 'sin-legado.json');

const { SqliteStore, derivePaymentStatus } = await import('../server/database.ts');

test.after(() => {
  delete process.env.SQLITE_LEGACY_JSON_PATH;
  removeTempDir(cwdSandbox);
});

function newStore(): { store: InstanceType<typeof SqliteStore>; dir: string } {
  const dir = makeTempDir('certificaciones-db-');
  const store = new SqliteStore(path.join(dir, 'test.db'));
  return { store, dir };
}

test('backupTo genera copia SQLite consistente e independiente', () => {
  const { store, dir } = newStore();
  const backupPath = path.join(dir, 'respaldo.sqlite3');
  try {
    const cliente = makeClient({ name: 'Cliente respaldado' });
    store.insertClient(cliente);
    store.backupTo(backupPath);
    assert.equal(fs.existsSync(backupPath), true);
    const backupDb = new DatabaseSync(backupPath);
    try {
      const result = backupDb.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
      assert.deepEqual(result.map((row) => row.integrity_check), ['ok']);
      const row = backupDb.prepare('SELECT name FROM clients WHERE id = ?').get(cliente.id) as { name: string };
      assert.equal(row.name, 'Cliente respaldado');
    } finally {
      backupDb.close();
    }
    assert.throws(() => store.backupTo(backupPath), /ya existe/);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('integrityCheck confirma integridad SQLite y checkpoint WAL no falla', () => {
  const { store, dir } = newStore();
  try {
    assert.deepEqual(store.integrityCheck(), ['ok']);
    store.checkpointWal();
    assert.deepEqual(store.integrityCheck(), ['ok']);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('derivePaymentStatus calcula el estado desde los abonos reales', () => {
  const base = { agreedAmountUsd: 100, payments: [] as { amountUsd: number }[] };
  assert.equal(derivePaymentStatus({ ...base, paymentStatus: 'pendiente' }), 'pendiente');
  assert.equal(
    derivePaymentStatus({ ...base, paymentStatus: 'parcial', payments: [{ amountUsd: 40 }] }),
    'parcial'
  );
  assert.equal(
    derivePaymentStatus({ ...base, paymentStatus: 'parcial', payments: [{ amountUsd: 100 }] }),
    'pagado'
  );
  assert.equal(
    derivePaymentStatus({ ...base, paymentStatus: 'pendiente', payments: [{ amountUsd: 0 }] }),
    'pendiente'
  );
  // Un monto pactado en cero no debe quedar eternamente pendiente.
  assert.equal(
    derivePaymentStatus({ ...base, agreedAmountUsd: 0, paymentStatus: 'pendiente' }),
    'pagado'
  );
  // La exoneración es una decisión manual y se conserva.
  assert.equal(
    derivePaymentStatus({ ...base, paymentStatus: 'exonerado', payments: [{ amountUsd: 10 }] }),
    'exonerado'
  );
});

test('los borradores reciben consecutivos basados en el máximo existente', () => {
  const { store, dir } = newStore();
  try {
    const start = Number(store.nextDraftCode().replace('BORR-', ''));
    assert.ok(start > 0);

    const salto = start + 5;
    store.insertCertification(
      makeCertification({ draftCode: `BORR-${String(salto).padStart(4, '0')}` })
    );
    assert.equal(store.nextDraftCode(), `BORR-${String(salto + 1).padStart(4, '0')}`);

    // Un código menor insertado después no retrocede el consecutivo.
    store.insertCertification(makeCertification({ draftCode: 'BORR-0002' }));
    assert.equal(store.nextDraftCode(), `BORR-${String(salto + 1).padStart(4, '0')}`);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('certificateNumberExists ignora mayúsculas y minúsculas', () => {
  const { store, dir } = newStore();
  try {
    store.insertCertification(
      makeCertification({ certificateNumber: 'CERT-2026-0777', status: 'emitida' })
    );
    assert.equal(store.certificateNumberExists('CERT-2026-0777'), true);
    assert.equal(store.certificateNumberExists('cert-2026-0777'), true);
    assert.equal(store.certificateNumberExists('CERT-2026-0778'), false);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('los clientes nuevos se insertan al inicio y respetan el orden', () => {
  const { store, dir } = newStore();
  try {
    const primero = makeClient({ name: 'Primero en llegar' });
    const segundo = makeClient({ name: 'Segundo en llegar' });
    store.insertClient(primero);
    store.insertClient(segundo);

    const listado = store.listClients();
    assert.equal(listado[0].id, segundo.id);
    assert.equal(listado[1].id, primero.id);
    assert.ok(listado.length >= 2);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('upsertRate actualiza la tasa de una fecha sin duplicarla ni cambiar su id', () => {
  const { store, dir } = newStore();
  try {
    // Una instalación nueva arranca sin tasas de ejemplo.
    assert.equal(store.countRates(), 0);
    const existente = store.upsertRate({
      id: 'r-2026-11-28',
      date: '2026-11-28',
      usdToVes: 56.842,
      source: 'BCV Oficial',
      notes: 'Tasa inicial',
    });
    assert.equal(store.countRates(), 1);

    const resultado = store.upsertRate({
      id: 'id-nuevo-ignorado',
      date: '2026-11-28',
      usdToVes: 60.1234,
      source: 'Manual',
      notes: 'Corrección',
    });

    assert.equal(store.countRates(), 1);
    assert.equal(resultado.id, existente.id);
    const actualizada = store.getRate(existente.id);
    assert.equal(actualizada?.usdToVes, 60.1234);
    assert.equal(actualizada?.source, 'Manual');
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('la bitácora se antepone y queda acotada a 500 registros', () => {
  const { store, dir } = newStore();
  try {
    const inicial = store.listAudit().length;
    const primero = store.appendAudit({
      action: 'Prueba',
      entityType: 'configuracion',
      entityId: 'cfg',
      entityLabel: 'cfg',
      actor: 'tests',
      details: 'Entrada inicial',
    });
    assert.equal(store.listAudit()[0].id, primero.id);

    for (let i = 0; i < 510; i += 1) {
      store.appendAudit({
        action: `Relleno ${i}`,
        entityType: 'configuracion',
        entityId: `filler-${i}`,
        entityLabel: `filler-${i}`,
        actor: 'tests',
        details: 'Entrada de relleno',
      });
    }

    const final = store.listAudit(1000);
    assert.equal(final.length, inicial + 511);
    assert.equal(final[0].entityId, 'filler-509');
    assert.equal(store.listAudit().length, 500);
    assert.ok(inicial <= 500);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('deleteCertification elimina solo el expediente indicado', () => {
  const { store, dir } = newStore();
  try {
    const uno = makeCertification();
    const dos = makeCertification();
    store.insertCertification(uno);
    store.insertCertification(dos);

    assert.equal(store.deleteCertification(uno.id), true);
    assert.equal(store.getCertification(uno.id), null);
    assert.ok(store.getCertification(dos.id));
    assert.equal(store.deleteCertification('cert-inexistente'), false);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('findCertificationByQuery localiza por folio o código sin distinguir mayúsculas', () => {
  const { store, dir } = newStore();
  try {
    store.insertCertification(
      makeCertification({
        certificateNumber: 'CERT-2026-0500',
        verificationCode: 'AT-2026-DEAD-BEEF',
        status: 'emitida',
      })
    );

    assert.equal(
      store.findCertificationByQuery('cert-2026-0500')?.verificationCode,
      'AT-2026-DEAD-BEEF'
    );
    assert.equal(
      store.findCertificationByQuery('at-2026-dead-beef')?.certificateNumber,
      'CERT-2026-0500'
    );
    assert.equal(store.findCertificationByQuery('inexistente'), null);
    assert.equal(store.findCertificationByQuery('   '), null);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('loadForClient nunca expone las credenciales del contador', () => {
  const { store, dir } = newStore();
  try {
    store.setAuthAccount({
      username: 'contador',
      passwordHash: 'salt:hash',
      displayName: 'Contador',
      updatedAt: '2026-11-20T10:00:00.000Z',
    });

    const publico = store.loadForClient();
    assert.equal('authAccount' in publico, false);
    assert.ok(Array.isArray(publico.clients));
    assert.equal(store.loadDatabase().authAccount?.username, 'contador');
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('el secreto de sesión y la cuenta persisten entre reinicios', () => {
  const dir = makeTempDir('certificaciones-persist-');
  const dbPath = path.join(dir, 'persist.db');
  try {
    const primera = new SqliteStore(dbPath);
    const secreto = primera.getOrCreateSecret('session_secret');
    primera.setAuthAccount({
      username: 'contador',
      passwordHash: 'salt:hash',
      displayName: 'Contador Persistente',
      updatedAt: '2026-11-20T10:00:00.000Z',
    });
    primera.close();

    const segunda = new SqliteStore(dbPath);
    assert.equal(segunda.getOrCreateSecret('session_secret'), secreto);
    assert.equal(segunda.getAuthAccount()?.displayName, 'Contador Persistente');
    segunda.close();
  } finally {
    removeTempDir(dir);
  }
});

test('los ajustes importados se fusionan con los valores por defecto', () => {
  const { store, dir } = newStore();
  try {
    const settings = store.getSettings();
    // La instalación nueva no trae identidad de firma precargada.
    assert.equal(settings.firmName, '');
    assert.equal(settings.nextSequence, 1);
    assert.ok(settings.stampConfig.shape === 'circular' || settings.stampConfig.shape === 'rectangular');

    store.saveSettings({ ...settings, firmName: 'Firma Editada', nextSequence: 12 });
    const recargado = store.getSettings();
    assert.equal(recargado.firmName, 'Firma Editada');
    assert.equal(recargado.nextSequence, 12);
    assert.equal(recargado.numberPrefix, settings.numberPrefix);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});


test('una instalación nueva arranca sin clientes, certificaciones, tasas ni actividad demo', () => {
  const { store, dir } = newStore();
  try {
    const data = store.loadDatabase();
    assert.deepEqual(data.clients, []);
    assert.deepEqual(data.certifications, []);
    assert.deepEqual(data.rates, []);
    assert.deepEqual(data.auditLogs, []);
    assert.equal(data.settings.firmName, '');
    assert.equal(INITIAL_SEED_DB.clients.length, 0);
    assert.equal(INITIAL_SEED_DB.certifications.length, 0);
    assert.equal(INITIAL_SEED_DB.rates.length, 0);
    assert.equal(INITIAL_SEED_DB.auditLogs.length, 0);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});

test('el color azul predeterminado de versiones anteriores migra a vino tinto', () => {
  const { store, dir } = newStore();
  try {
    const settings = store.getSettings();
    store.saveSettings({
      ...settings,
      stampConfig: { ...settings.stampConfig, inkColor: '#0F2942' },
    });
    assert.equal(store.getSettings().stampConfig.inkColor, '#6b1028');

    store.saveSettings({
      ...settings,
      stampConfig: { ...settings.stampConfig, inkColor: '#881337' },
    });
    assert.equal(store.getSettings().stampConfig.inkColor, '#881337');
  } finally {
    store.close();
    removeTempDir(dir);
  }
});


test('restoreFromBackup valida y restaura datos preservando la licencia local', () => {
  const source = newStore();
  const target = newStore();
  const backupPath = path.join(source.dir, 'restore-source.sqlite3');
  try {
    source.store.setMeta('license_paid_token', 'token-del-respaldo');
    source.store.insertClient(makeClient({ name: 'Cliente del respaldo' }));
    source.store.backupTo(backupPath);

    target.store.setMeta('license_paid_token', 'licencia-de-este-equipo');
    target.store.setMeta('license_installation_id', 'equipo-actual');
    target.store.insertClient(makeClient({ name: 'Cliente que será sustituido' }));
    target.store.restoreFromBackup(backupPath);

    assert.deepEqual(target.store.listClients().map((client) => client.name), ['Cliente del respaldo']);
    assert.equal(target.store.getMeta('license_paid_token'), 'licencia-de-este-equipo');
    assert.equal(target.store.getMeta('license_installation_id'), 'equipo-actual');
    assert.deepEqual(target.store.integrityCheck(), ['ok']);
  } finally {
    source.store.close();
    target.store.close();
    removeTempDir(source.dir);
    removeTempDir(target.dir);
  }
});

test('resetToFactory elimina datos y credenciales pero conserva licencia del equipo', () => {
  const { store, dir } = newStore();
  try {
    store.setMeta('license_paid_token', 'licencia-vitalicia');
    store.setMeta('license_installation_id', 'equipo-actual');
    store.setAuthAccount({ username: 'contador', passwordHash: 'hash', displayName: 'Contador', updatedAt: new Date().toISOString() });
    store.insertClient(makeClient({ name: 'Cliente real' }));
    store.insertCertification(makeCertification());
    store.resetToFactory();

    assert.deepEqual(store.listClients(), []);
    assert.deepEqual(store.listCertifications(), []);
    assert.equal(store.getAuthAccount(), null);
    assert.equal(store.getMeta('license_paid_token'), 'licencia-vitalicia');
    assert.equal(store.getMeta('license_installation_id'), 'equipo-actual');
    assert.equal(store.getSettings().firmName, '');
    assert.deepEqual(store.integrityCheck(), ['ok']);
  } finally {
    store.close();
    removeTempDir(dir);
  }
});


test('restoreFromBackup conserva la base activa si falla el primer movimiento del archivo', () => {
  const source = newStore();
  const target = newStore();
  const backupPath = path.join(source.dir, 'restore-failure-source.sqlite3');
  const originalRenameSync = fs.renameSync;
  let injectedFailure = false;
  try {
    source.store.insertClient(makeClient({ name: 'Cliente del archivo de respaldo' }));
    source.store.backupTo(backupPath);
    target.store.insertClient(makeClient({ name: 'Cliente que debe conservarse' }));

    fs.renameSync = ((oldPath: fs.PathLike, newPath: fs.PathLike) => {
      if (!injectedFailure && String(newPath).includes('.pre-restore-')) {
        injectedFailure = true;
        throw new Error('Fallo simulado al mover la base original');
      }
      return originalRenameSync(oldPath, newPath);
    }) as typeof fs.renameSync;

    assert.throws(() => target.store.restoreFromBackup(backupPath), /Fallo simulado/);
    assert.equal(injectedFailure, true);
    assert.deepEqual(target.store.listClients().map((client) => client.name), ['Cliente que debe conservarse']);
    assert.deepEqual(target.store.integrityCheck(), ['ok']);
  } finally {
    fs.renameSync = originalRenameSync;
    source.store.close();
    target.store.close();
    removeTempDir(source.dir);
    removeTempDir(target.dir);
  }
});
