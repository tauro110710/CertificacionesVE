'use strict';

/**
 * Proceso principal de Electron.
 *
 * El backend Express (server.ts) viaja compilado dentro del instalador en
 * build/server.cjs y se ejecuta aquí, en el proceso principal, para que el
 * renderer pueda usar la interfaz ya construida y la base SQLite local.
 */
const { app, BrowserWindow, dialog, nativeImage, shell } = require('electron');
const path = require('path');
const net = require('net');
const http = require('http');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');

// Algunos entornos Electron pueden devolver handles nulos durante el cierre/arranque.
// Nunca permitimos que una optimización de ciclo de eventos bloquee el inicio.
function safeUnref(handle) {
  try { handle?.unref?.(); } catch (error) {
    console.warn('[CertificacionesVE] No se pudo liberar el handle:', error?.message || error);
  }
}
const DIST_DIR = path.join(ROOT, 'dist');
const SERVER_BUNDLE = path.join(ROOT, 'build', 'server.cjs');

let mainWindow = null;

/**
 * Telemetría mínima enviada al endpoint de analítica del CRM. No contiene datos de clientes,
 * expedientes, montos, credenciales ni uso de módulos. El envío es no bloqueante.
 * install se mide en la primera ejecución (no desde el instalador NSIS).
 */
function enqueueLifecycleTelemetry(dataDir) {
  const endpoint = (process.env.CERTIFICACIONESVE_TELEMETRY_URL || 'https://crm-sicoven.vercel.app/api/analytics/events').trim();
  let target;
  try {
    target = new URL(endpoint);
    if (target.protocol !== 'https:') return;
  } catch {
    console.warn('[telemetry] CERTIFICACIONESVE_TELEMETRY_URL inválida; telemetría omitida.');
    return;
  }

  const stateFile = path.join(dataDir, 'telemetry-state.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  if (!state.installationId) state.installationId = require('crypto').randomUUID();
  if (!Array.isArray(state.pending)) state.pending = [];
  for (const eventType of ['install', 'first_launch']) {
    if (!state.queued || !state.queued[eventType]) {
      state.pending.push({
        product_code: 'CERTIFICACIONESVE_DESKTOP',
        event_type: eventType,
        installation_id: state.installationId,
        app_version: app.getVersion(),
        platform: process.platform,
      });
      state.queued = { ...(state.queued || {}), [eventType]: true };
    }
  }
  // One app_launch heartbeat per execution, with persistent queue/retry like lifecycle events.
  state.pending.push({
    product_code: 'CERTIFICACIONESVE_DESKTOP',
    event_type: 'app_launch',
    installation_id: state.installationId,
    app_version: app.getVersion(),
    platform: process.platform,
  });

  try { fs.writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 }); } catch (err) {
    console.warn('[telemetry] No se pudo guardar la cola local:', err.message);
    return;
  }

  const sendNext = () => {
    const event = state.pending[0];
    if (!event) return;
    const body = Buffer.from(JSON.stringify(event));
    const req = require('https').request(target, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': body.length },
      timeout: 5000,
    }, (res) => {
      res.resume();
      if (res.statusCode >= 200 && res.statusCode < 300) {
        state.pending.shift();
        try { fs.writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 }); } catch {}
        if (state.pending.length) sendNext();
      }
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => {}); // se reintenta en la próxima apertura
    req.end(body);
  };
  sendNext();
}



/**
 * Actualizador: consulta el release estable oficial y descarga el instalador
 * en segundo plano. Nunca ejecuta la instalación sin confirmación explícita.
 */
let updateCheckRunning = false;
let updatePromptOpen = false;
let updateCheckTimer = null;
const UPDATE_RELEASE_API = 'https://api.github.com/repos/tauro110710/CertificacionesVE/releases/latest';

function compareVersions(a, b) {
  const parse = value => String(value).replace(/^v/i, '').split(/[.+-]/).slice(0, 3).map(n => Number(n) || 0);
  const left = parse(a), right = parse(b);
  for (let i = 0; i < 3; i++) {
    if (left[i] > right[i]) return 1;
    if (left[i] < right[i]) return -1;
  }
  return 0;
}

async function downloadUpdateAsset(assetUrl, destination) {
  const response = await fetch(assetUrl, {
    headers: { 'User-Agent': 'CertificacionesVE-Desktop-Updater', 'Accept': 'application/octet-stream' },
    redirect: 'follow',
    signal: AbortSignal.timeout(10 * 60 * 1000)
  });
  if (!response.ok || !response.body) throw new Error('GitHub no entregó el instalador (HTTP ' + response.status + ').');
  const { pipeline } = require('node:stream/promises');
  const { Readable } = require('node:stream');
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(destination + '.part'));
  fs.renameSync(destination + '.part', destination);
}

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = require('crypto').createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function checkForDesktopUpdate() {
  if (!app.isPackaged || process.platform !== 'win32' || updateCheckRunning) return;
  updateCheckRunning = true;
  try {
    const response = await fetch(UPDATE_RELEASE_API, {
      headers: { 'User-Agent': 'CertificacionesVE-Desktop-Updater', 'Accept': 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error('Consulta de release falló (HTTP ' + response.status + ').');
    const release = await response.json();
    if (release.draft || release.prerelease || !release.tag_name) return;
    const latest = String(release.tag_name).replace(/^v/i, '');
    const current = app.getVersion();
    if (compareVersions(latest, current) <= 0) return;

    const expectedName = 'CertificacionesVE-Setup-' + latest + '.exe';
    const asset = Array.isArray(release.assets) && release.assets.find(item =>
      item.name === expectedName && /^https:\/\/github\.com\/tauro110710\/CertificacionesVE\/releases\/download\//.test(item.browser_download_url || '')
    );
    if (!asset) throw new Error('El release ' + latest + ' no contiene el instalador esperado.');
    const expectedDigest = String(asset.digest || '').match(/^sha256:([a-f0-9]{64})$/i)?.[1]?.toLowerCase();
    if (!expectedDigest) throw new Error('El release no publica una huella SHA-256 válida para el instalador.');

    const updateDir = path.join(app.getPath('temp'), 'CertificacionesVE-Updates');
    fs.mkdirSync(updateDir, { recursive: true });
    const installerPath = path.join(updateDir, expectedName);
    if (!fs.existsSync(installerPath) || fs.statSync(installerPath).size !== Number(asset.size)) {
      if (fs.existsSync(installerPath)) fs.rmSync(installerPath, { force: true });
      await downloadUpdateAsset(asset.browser_download_url, installerPath);
    }
    if (fs.statSync(installerPath).size !== Number(asset.size)) {
      fs.rmSync(installerPath, { force: true });
      throw new Error('El tamaño del instalador descargado no coincide con el release.');
    }
    const actualDigest = await sha256File(installerPath);
    if (actualDigest !== expectedDigest) {
      fs.rmSync(installerPath, { force: true });
      throw new Error('La huella SHA-256 del instalador no coincide con la publicada por GitHub; actualización descartada.');
    }

    if (updatePromptOpen) return;
    updatePromptOpen = true;
    const window = BrowserWindow.getAllWindows().find(item => !item.isDestroyed());
    const result = await dialog.showMessageBox(window || undefined, {
      type: 'info',
      title: 'Actualización de Certificaciones VE lista',
      message: 'La versión ' + latest + ' ya se descargó en segundo plano.',
      detail: 'La versión instalada es ' + current + '. Guarda tu trabajo antes de instalar. Puedes actualizar ahora o continuar y hacerlo más tarde.',
      buttons: ['Instalar', 'Más tarde'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    updatePromptOpen = false;
    if (result.response === 0) {
      const { spawn } = require('node:child_process');
      app.isQuitting = true;
      const installer = spawn(installerPath, [], { detached: true, stdio: 'ignore' });
      installer.on('error', error => {
        app.isQuitting = false;
        dialog.showErrorBox('No se pudo iniciar la actualización', error.message);
      });
      safeUnref(installer);
      app.quit();
    }
  } catch (error) {
    console.warn('[CertificacionesVE updater] Actualización pendiente:', error?.message || error);
    updatePromptOpen = false;
  } finally {
    updateCheckRunning = false;
  }
}

function startAutomaticUpdates() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const initialUpdateTimer = setTimeout(() => checkForDesktopUpdate(), 12000);
  safeUnref(initialUpdateTimer);
  // Revisa releases mientras la app permanece abierta; detectar una publicación no requiere reiniciar.\n  updateCheckTimer = setInterval(checkForDesktopUpdate, 3 * 60 * 1000);
  safeUnref(updateCheckTimer);
}

/** Pide al sistema un puerto libre para no chocar con otros programas. */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    safeUnref(probe);
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Espera a que el backend responda antes de mostrar la ventana. */
function waitForServer(port, timeoutMs = 30000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(
        { host: '127.0.0.1', port, path: '/api/auth/status', timeout: 2000 },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) {
            resolve();
            return;
          }
          retry();
        },
      );
      req.on('timeout', () => req.destroy());
      req.on('error', retry);
    };
    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error('El servidor interno no respondió a tiempo.'));
        return;
      }
      setTimeout(attempt, 250);
    };
    attempt();
  });
}

function resolveAppIcon() {
  try {
    const distFile = process.platform === 'win32' ? 'app-icon.ico' : 'android-chrome-512.png';
    const buildFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
    const candidates = [
      path.join(DIST_DIR, 'brand', distFile),
      path.join(ROOT, 'public', 'brand', distFile),
      path.join(ROOT, 'build-resources', buildFile),
    ];
    const matched = candidates.find((candidate) => fs.existsSync(candidate));
    if (!matched) return undefined;
    const img = nativeImage.createFromPath(matched);
    return img && !img.isEmpty() ? img : matched;
  } catch {
    return undefined;
  }
}

function createWindow(port) {
  const appIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: '#5b1220',
    title: 'Certificaciones VE',
    ...(appIcon ? { icon: appIcon } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const localOrigin = `http://127.0.0.1:${port}`;

  // Las ventanas nuevas y las navegaciones externas no pueden sustituir la app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    let isLocalAppOrigin = false;
    try {
      isLocalAppOrigin = new URL(url).origin === localOrigin;
    } catch {
      isLocalAppOrigin = false;
    }
    if (isLocalAppOrigin) return;
    event.preventDefault();
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
  });

  mainWindow.loadURL(`${localOrigin}/`);
}

async function bootstrap() {
  if (!fs.existsSync(SERVER_BUNDLE) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(
      'Faltan los archivos de la aplicación (build/server.cjs y dist). Reinstale el programa.',
    );
  }

  // Datos del despacho en la carpeta del usuario, nunca dentro de Archivos de programa.
  const dataDir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  enqueueLifecycleTelemetry(dataDir);
  process.env.NODE_ENV = 'production';
  process.env.SQLITE_DB_PATH = path.join(dataDir, 'SQLite.sqlite3');
  process.env.SQLITE_LEGACY_JSON_PATH = path.join(dataDir, 'atesta-db.json');
  process.env.APP_DIST_DIR = DIST_DIR;

  const port = await findFreePort();
  process.env.PORT = String(port);

  // El backend arranca en este mismo proceso y sirve la interfaz compilada.
  require(SERVER_BUNDLE);
  await waitForServer(port);
  createWindow(port);
  startAutomaticUpdates();
}

app.setAppUserModelId('ve.certificaciones.atesta');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(bootstrap).catch((err) => {
    dialog.showErrorBox(
      'Certificaciones VE no pudo iniciarse',
      err && err.message ? err.message : String(err),
    );
    app.quit();
  });

  app.on('before-quit', () => { if (updateCheckTimer) clearInterval(updateCheckTimer); });

app.on('window-all-closed', () => {
    app.quit();
  });
}
