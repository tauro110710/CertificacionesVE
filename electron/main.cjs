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
const DIST_DIR = path.join(ROOT, 'dist');
const SERVER_BUNDLE = path.join(ROOT, 'build', 'server.cjs');

let mainWindow = null;

/**
 * Telemetría mínima y opcional por configuración. No contiene datos de clientes,
 * expedientes, montos, credenciales ni uso de módulos. El envío es no bloqueante.
 * install se mide en la primera ejecución (no desde el instalador NSIS).
 */
function enqueueLifecycleTelemetry(dataDir) {
  const endpoint = (process.env.CERTIFICACIONESVE_TELEMETRY_URL || 'https://crm-sicoven.vercel.app/api/analytics/events').trim();
  let target;
  try {
    target = new URL(endpoint.replace(/\/+$/, '') + '/events');
    if (target.protocol !== 'https:') return;
  } catch {
    console.warn('[telemetry] TELEMETRY_API_BASE inválida; telemetría omitida.');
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


/** Pide al sistema un puerto libre para no chocar con otros programas. */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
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

  app.on('window-all-closed', () => {
    app.quit();
  });
}
