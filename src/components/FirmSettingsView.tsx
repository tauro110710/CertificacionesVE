import React, { useRef, useState } from 'react';
import { Eraser, Save, Upload } from 'lucide-react';
import { FirmSettings } from '../types';
import { buildStampSvgString } from '../utils/stampSvg';

interface FirmSettingsViewProps {
  settings: FirmSettings;
  onSaveSettings: (next: FirmSettings) => Promise<void>;
}

export const FirmSettingsView: React.FC<FirmSettingsViewProps> = ({
  settings,
  onSaveSettings,
}) => {
  const [draft, setDraft] = useState<FirmSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * canvas.height) / rect.height;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f2942';
    isDrawingRef.current = true;
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * canvas.height) / rect.height;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setDraft((prev) => ({ ...prev, signatureDataUrl: canvas.toDataURL('image/png') }));
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setDraft((prev) => ({ ...prev, signatureDataUrl: '' }));
  };

  const handleUploadImage = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'signature' | 'stamp'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (target === 'signature') {
        setDraft((prev) => ({ ...prev, signatureDataUrl: result }));
      } else {
        setDraft((prev) => ({
          ...prev,
          stampConfig: { ...prev.stampConfig, customStampDataUrl: result },
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setSaveError(null);
    try {
      await onSaveSettings(draft);
      setSavedMsg('Configuración del despacho, firma y sello guardada correctamente.');
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  const previewStampSvg = buildStampSvgString(
    draft.stampConfig,
    draft.accountantName,
    draft.cpcNumber
  );

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-main)]">
            Despacho Contable, Firma y Sello Digital
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Configure los datos profesionales del Contador Público, numeración consecutiva, firma autógrafa y sello húmedo.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Guardando...' : 'Guardar Configuración'}</span>
        </button>
      </div>

      {savedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-md">
          {savedMsg}
        </div>
      )}

      {saveError && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-2.5 rounded-md">
          {saveError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Datos del Contador y Numeración */}
        <div className="lg:col-span-7 ui-card p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--text-main)] border-b border-[var(--border-hairline)] pb-3">
            Perfil Profesional y Membrete
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Nombre del Despacho / Firma
              </label>
              <input
                type="text"
                value={draft.firmName}
                onChange={(e) => setDraft({ ...draft, firmName: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                RIF del Despacho
              </label>
              <input
                type="text"
                value={draft.firmRif}
                onChange={(e) => setDraft({ ...draft, firmRif: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Contador Público Colegiado
              </label>
              <input
                type="text"
                value={draft.accountantName}
                onChange={(e) => setDraft({ ...draft, accountantName: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">N° CPC</label>
              <input
                type="text"
                value={draft.cpcNumber}
                onChange={(e) => setDraft({ ...draft, cpcNumber: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                N° Inprecontador
              </label>
              <input
                type="text"
                value={draft.inpreNumber}
                onChange={(e) => setDraft({ ...draft, inpreNumber: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Ciudad</label>
              <input
                type="text"
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">Teléfono</label>
              <input
                type="text"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Correo Profesional
              </label>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Dirección del Despacho
              </label>
              <input
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
            <h4 className="text-xs font-semibold text-[var(--text-main)]">
              Numeración Consecutiva Automática
            </h4>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">Prefijo</label>
                <input
                  type="text"
                  value={draft.numberPrefix}
                  onChange={(e) =>
                    setDraft({ ...draft, numberPrefix: e.target.value.toUpperCase() })
                  }
                  className="ui-input w-full px-3 py-1.5 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  Próximo Consecutivo
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={String(draft.nextSequence)}
                  onChange={(e) =>
                    setDraft({ ...draft, nextSequence: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })
                  }
                  className="ui-input w-full px-3 py-1.5 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">Vista previa</label>
                <p className="font-mono-num text-xs font-semibold text-[var(--accent-link)] py-1.5">
                  {draft.numberPrefix}-{new Date().getFullYear()}-
                  {String(draft.nextSequence).padStart(draft.numberPadding || 4, '0')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Firma Digital y Sello */}
        <div className="lg:col-span-5 space-y-6">
          {/* Firma */}
          <div className="ui-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-main)]">Firma Digital del Contador</h3>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-red-600 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            </div>

            <div className="border border-dashed border-[var(--border-hairline)] rounded bg-[var(--surface-subtle)] p-2">
              <canvas
                ref={canvasRef}
                width={380}
                height={120}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full h-28 bg-white rounded border border-slate-200 touch-none cursor-crosshair"
              />
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5 text-center">
                Dibuje su firma en el recuadro blanco o cargue una imagen PNG transparente.
              </p>
            </div>

            {draft.signatureDataUrl && (
              <div className="flex items-center justify-between bg-white px-3 py-2 rounded border border-slate-200">
                <span className="text-[11px] text-slate-600">Firma activa:</span>
                <img
                  src={draft.signatureDataUrl}
                  alt="Firma actual"
                  className="h-10 object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}

            <label className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Subir imagen de firma</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => handleUploadImage(e, 'signature')}
                className="hidden"
              />
            </label>
          </div>

          {/* Sello */}
          <div className="ui-card p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-main)]">Sello Profesional (CPC)</h3>

            <div className="flex items-center justify-center py-3 bg-white border border-slate-200 rounded">
              {draft.stampConfig.customStampDataUrl ? (
                <img
                  src={draft.stampConfig.customStampDataUrl}
                  alt="Sello personalizado"
                  className="max-h-28 object-contain"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div
                  className="w-32 h-32 flex items-center justify-center"
                  dangerouslySetInnerHTML={{ __html: previewStampSvg }}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">Formato</label>
                <select
                  value={draft.stampConfig.shape}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      stampConfig: {
                        ...draft.stampConfig,
                        shape: e.target.value as 'circular' | 'rectangular',
                        customStampDataUrl: '',
                      },
                    })
                  }
                  className="ui-input w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="circular">Circular CPC</option>
                  <option value="rectangular">Rectangular</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">Color de tinta</label>
                <select
                  value={draft.stampConfig.inkColor}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      stampConfig: { ...draft.stampConfig, inkColor: e.target.value },
                    })
                  }
                  className="ui-input w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="#6b1028">Vino tinto institucional</option>
                  <option value="#0f172a">Negro Notarial</option>
                  <option value="#881337">Carmín</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={draft.stampConfig.topText}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    stampConfig: { ...draft.stampConfig, topText: e.target.value },
                  })
                }
                placeholder="Texto superior del sello"
                className="ui-input w-full px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={draft.stampConfig.centerText}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    stampConfig: { ...draft.stampConfig, centerText: e.target.value },
                  })
                }
                placeholder="Nombre en sello"
                className="ui-input w-full px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={draft.stampConfig.bottomText}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    stampConfig: { ...draft.stampConfig, bottomText: e.target.value },
                  })
                }
                placeholder="Número CPC"
                className="ui-input w-full px-2.5 py-1.5 text-xs font-mono-num"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Subir sello personalizado</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => handleUploadImage(e, 'stamp')}
                  className="hidden"
                />
              </label>
              {draft.stampConfig.customStampDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      stampConfig: { ...draft.stampConfig, customStampDataUrl: '' },
                    })
                  }
                  className="text-xs text-[var(--status-err)] hover:underline cursor-pointer"
                >
                  Usar sello automático
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
