import React, { useRef, useState } from 'react';
import { AlertTriangle, Database, Download, RotateCcw, ShieldCheck, Upload } from 'lucide-react';

interface DatabaseMaintenanceProps {
  onCreateBackup: () => Promise<void>;
  onRestoreBackup: (file: File) => Promise<void>;
  onFactoryReset: () => Promise<void>;
}

export const DatabaseMaintenance: React.FC<DatabaseMaintenanceProps> = ({ onCreateBackup, onRestoreBackup, onFactoryReset }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<'backup' | 'restore' | 'reset' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [resetPhrase, setResetPhrase] = useState('');

  const run = async (action: 'backup' | 'restore' | 'reset', fn: () => Promise<void>) => {
    setBusy(action);
    setNotice(null);
    try {
      await fn();
      if (action !== 'reset') setNotice({ kind: 'ok', text: action === 'backup' ? 'Respaldo SQLite descargado. Guárdelo fuera del equipo y manténgalo bajo resguardo.' : 'Respaldo restaurado correctamente. La licencia de este equipo se conservó.' });
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'No se pudo completar la operación.' });
    } finally {
      setBusy(null);
    }
  };

  const selectRestoreFile = (file?: File) => {
    if (!file) return;
    if (!/\.(sqlite3?|db)$/i.test(file.name)) {
      setNotice({ kind: 'error', text: 'Seleccione un respaldo SQLite (.sqlite3, .sqlite o .db).' });
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      setNotice({ kind: 'error', text: 'El respaldo supera el límite permitido de 200 MB.' });
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    const accepted = window.confirm('Va a reemplazar los datos actuales con el contenido del respaldo seleccionado. Se guardará primero una copia automática de la base actual. ¿Desea continuar?');
    if (accepted) void run('restore', () => onRestoreBackup(file));
    if (fileRef.current) fileRef.current.value = '';
  };

  const confirmReset = () => {
    if (resetPhrase !== 'RESTABLECER') return;
    const accepted = window.confirm('ÚLTIMA CONFIRMACIÓN: se eliminarán clientes, certificaciones, tasas, plantillas personalizadas, bitácora y credenciales de acceso local. Antes se guardará una copia automática. La licencia de este equipo NO se elimina. ¿Desea continuar?');
    if (accepted) void run('reset', onFactoryReset);
  };

  return (
    <section className="ui-card p-5 md:p-6 space-y-5">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-[#6b1028]/10 p-2.5 text-[#6b1028]"><Database className="h-5 w-5" /></div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--text-main)]">Mantenimiento de base de datos SQLite</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">Cree copias de seguridad, restaure información o reinicie la aplicación. Las operaciones se ejecutan localmente en este equipo.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-[var(--border-hairline)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-main)]"><Download className="h-4 w-4 text-[#6b1028]" /> Crear respaldo</div>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">Descarga una copia íntegra de la base SQLite, incluidos expedientes, clientes, tasas, plantillas y configuración. El archivo contiene información confidencial.</p>
          <button type="button" disabled={busy !== null} onClick={() => void run('backup', onCreateBackup)} className="ui-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-50"><Database className="h-4 w-4" />{busy === 'backup' ? 'Creando respaldo…' : 'Descargar respaldo SQLite'}</button>
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-main)]"><Upload className="h-4 w-4 text-[#6b1028]" /> Restaurar respaldo</div>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">Seleccione una copia de CertificacionesVE. Se valida integridad y compatibilidad antes de sustituir los datos actuales. Se genera automáticamente una copia de seguridad previa.</p>
          <input ref={fileRef} type="file" accept=".sqlite3,.sqlite,.db,application/octet-stream" className="block w-full text-xs text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[#6b1028] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" disabled={busy !== null} onChange={(event) => selectRestoreFile(event.target.files?.[0])} />
          <p className="text-[11px] text-[var(--text-muted)]">La licencia y el identificador de este equipo se conservan; se restauran los demás datos y la cuenta local del respaldo.</p>
        </div>
      </div>

      <div className="rounded-lg border border-red-300 bg-red-50/70 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-red-900"><AlertTriangle className="h-4 w-4" /> Reset de fábrica</div>
        <p className="text-xs leading-relaxed text-red-900">Elimina clientes, certificaciones, tasas, plantillas personalizadas, bitácora y credenciales de acceso local. Restablece la configuración del despacho. La licencia vitalicia o prueba de este equipo y su identificador se mantienen. Se crea una copia automática previa dentro de la carpeta de datos de la aplicación.</p>
        <label className="block text-xs font-semibold text-red-900" htmlFor="factory-reset-confirm">Para habilitar el reset, escriba RESTABLECER</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input id="factory-reset-confirm" value={resetPhrase} onChange={(event) => setResetPhrase(event.target.value.toUpperCase())} autoComplete="off" spellCheck={false} placeholder="Escriba RESTABLECER" disabled={busy !== null} className="ui-input min-w-0 flex-1 border-red-300 px-3 py-2 text-xs" />
          <button type="button" disabled={busy !== null || resetPhrase !== 'RESTABLECER'} onClick={confirmReset} className="inline-flex items-center justify-center gap-2 rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-45"><RotateCcw className="h-4 w-4" />{busy === 'reset' ? 'Restableciendo…' : 'Ejecutar reset de fábrica'}</button>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-red-800"><ShieldCheck className="h-3.5 w-3.5" /> Acción protegida por confirmación escrita y confirmación adicional.</p>
      </div>

      {notice && <p role="status" aria-live="polite" className={'rounded-md border px-3 py-2 text-xs ' + (notice.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800')}>{notice.text}</p>}
    </section>
  );
};
