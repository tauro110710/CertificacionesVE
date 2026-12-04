import fs from 'node:fs';
import process from 'node:process';

const failures = [];
const server = fs.readFileSync('server.ts', 'utf8');
const electron = fs.readFileSync('electron/main.cjs', 'utf8');
const preview = fs.readFileSync('src/components/DocumentPreview.tsx', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

if (!server.includes("app.listen(PORT, '127.0.0.1'")) failures.push('El backend no está limitado a loopback 127.0.0.1.');
if (/app\.listen\([^,]+,\s*['"]0\.0\.0\.0['"]/.test(server)) failures.push('El backend no debe escuchar en 0.0.0.0.');
if (!electron.includes('contextIsolation: true') || !electron.includes('nodeIntegration: false') || !electron.includes('sandbox: true')) failures.push('Electron requiere contextIsolation, nodeIntegration deshabilitado y sandbox.');
if (!electron.includes("if (/^https:\\/\\//i.test(url)) shell.openExternal(url)") && !electron.includes("if (/^https:\\/\\//i.test(url)) shell.openExternal(url);")) failures.push('La apertura de enlaces externos debe limitarse a HTTPS.');
if (!preview.includes('QRCode.toDataURL(verifyPayload')) failures.push('El QR debe codificar el identificador de verificación, sin URL remota/local.');
if (/window\.location\.origin/.test(preview)) failures.push('El QR no debe depender del origen de la aplicación.');
const remoteServices = Object.keys(pkg.dependencies || {}).filter(name => /firebase|vercel|supabase|google-genai/i.test(name));
if (remoteServices.length) failures.push('Dependencias de servicios cloud detectadas en dependencias de runtime: ' + remoteServices.join(', '));

if (!electron.includes('https://crm-sicoven.vercel.app/api/analytics/events')) failures.push('La telemetría de escritorio debe apuntar al endpoint existente del CRM.');
if (!electron.includes("product_code: 'CERTIFICACIONESVE_DESKTOP'") || !electron.includes("event_type: eventType") || !electron.includes("installation_id: state.installationId")) failures.push('La telemetría debe identificar el producto y enviar solo evento e ID de instalación.');
if (fs.existsSync('telemetry-service')) failures.push('No debe quedar un receptor de telemetría Vercel separado en este repositorio.');

if (/(?:^|[^?])\.unref\s*\(/m.test(electron)) failures.push('Toda llamada unref debe tolerar handles nulos mediante safeUnref.');
if (!electron.includes('function safeUnref(handle)')) failures.push('El proceso principal debe usar safeUnref para handles opcionales.');
if (!electron.includes('function sha256File(filePath)') || !electron.includes('actualDigest !== expectedDigest')) failures.push('El actualizador debe verificar SHA-256 del instalador antes de ofrecer ejecutarlo.');
if (!electron.includes("asset.digest || ''")) failures.push('El actualizador debe exigir el digest SHA-256 publicado en GitHub Releases.');

if (failures.length) {
  console.error('FALLO: Guardas de arquitectura escritorio/local:');
  failures.forEach(message => console.error('- ' + message));
  process.exit(1);
}
console.log('OK: arquitectura local/desktop — loopback, Electron aislado, QR offline y sin dependencias cloud operativas.');
