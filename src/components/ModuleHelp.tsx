import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, HelpCircle, X } from 'lucide-react';

type ModuleHelpProps = { moduleId: string; floating?: boolean };

const GUIDES: Record<string, { title: string; intro: string; steps: string[]; tips: string[] }> = {
  resumen: {
    title: 'Resumen y panel de control',
    intro: 'Vista de indicadores generales de certificaciones, expedientes y honorarios. Los datos se calculan a partir de los registros guardados.',
    steps: ['Revisa los indicadores de emitidas, pendientes, montos certificados y honorarios por cobrar.', 'Usa los avisos de pendientes o vencimientos como acceso rápido para localizar el expediente relacionado.', 'Abre Certificaciones o Clientes y Expedientes para consultar, editar o continuar un trámite.'],
    tips: ['El resumen no crea ni modifica expedientes.', 'Si un indicador aparece en cero, verifica que existan registros guardados y que sus estados sean correctos.'],
  },
  servicios: {
    title: 'Servicios Profesionales',
    intro: 'Catálogo de tipos de certificación y servicios que ofrece el contador.',
    steps: ['Consulta las tarjetas de servicios para identificar el tipo de trabajo y su alcance.', 'Selecciona el servicio adecuado antes de iniciar una certificación desde el módulo Certificaciones.', 'Verifica que el tipo de certificación corresponda a la documentación y al propósito del cliente.'],
    tips: ['El catálogo orienta la selección; no genera por sí solo un folio oficial.', 'No sustituyas la revisión profesional ni los requisitos aplicables al caso.'],
  },
  certificaciones: {
    title: 'Certificaciones',
    intro: 'Registro, elaboración, emisión, consulta, descarga y seguimiento de certificaciones.',
    steps: ['Pulsa Nueva Certificación y selecciona o registra primero el cliente si no existe.', 'Completa el tipo, destinatario, fechas, período, tasa de conversión y detalle de ingresos/deducciones según el caso.', 'Revisa montos USD y su equivalente en Bs., cláusulas, observaciones, documentos de soporte y datos de firma/sello.', 'Guarda como borrador para continuar luego; usa Emitir solo cuando hayas revisado los datos y el documento final.', 'En la lista, filtra por texto, estado o tipo; Abrir permite continuar, Duplicar crea un borrador nuevo reutilizando los datos del expediente previo y PDF descarga una copia. Al duplicar, revisa y actualiza el período, documentos, tasa y redacción antes de emitir.'],
    tips: ['La emisión asigna el folio definitivo y deja registro de auditoría; revisa antes de confirmar.', 'No inventes tasas, períodos ni soportes: usa los datos del expediente y las tasas registradas para la fecha pertinente.', 'Anular un folio emitido requiere motivo y queda auditado; no es lo mismo que descartar un borrador.'],
  },
  clientes: {
    title: 'Clientes y Expedientes',
    intro: 'Administración de datos del cliente y acceso a sus certificaciones asociadas.',
    steps: ['Crea un cliente y completa identificación fiscal, nombre y datos de contacto que correspondan.', 'Busca o filtra clientes para abrir su ficha y revisar los expedientes vinculados.', 'Usa la acción de nueva certificación desde el cliente para iniciar un documento asociado a su ficha.', 'Abre una certificación existente desde el listado de expedientes para revisar o continuar su trabajo.'],
    tips: ['Comprueba el RIF o documento identificador antes de guardar para evitar duplicados.', 'Mantén los datos de contacto actualizados; el historial documental se relaciona con el cliente registrado.'],
  },
  tasas: {
    title: 'Tasas BCV',
    intro: 'Registro y consulta de tasas USD/Bs. con fecha, utilizadas en cálculos y conversiones.',
    steps: ['Registra la fecha de vigencia y el valor de la tasa USD a Bs. con el formato numérico indicado.', 'Guarda la tasa y confirma que aparece en el historial para esa fecha.', 'Corrige o elimina una entrada solo después de comprobar que no sea un dato necesario para la trazabilidad de documentos ya elaborados.', 'Al crear una certificación, revisa la tasa asignada para la fecha del cálculo y la tasa de referencia del resumen.'],
    tips: ['La tasa debe corresponder a la fecha aplicable; no uses la tasa de hoy para períodos anteriores sin fundamento.', 'Las certificaciones guardan su tasa aplicada y valores calculados: una modificación posterior del historial no reemplaza automáticamente la revisión del documento emitido.'],
  },
  honorarios: {
    title: 'Honorarios y pagos',
    intro: 'Control de honorarios acordados, abonos y saldos pendientes asociados a certificaciones.',
    steps: ['Localiza la certificación o cliente a quien corresponde el honorario.', 'Registra el abono con fecha, importe y moneda según los campos disponibles.', 'Consulta el estado pendiente, parcial, pagado o exonerado y el saldo restante.', 'Abre la certificación vinculada para verificar el acuerdo y el historial de pagos.'],
    tips: ['Registra únicamente pagos efectivamente recibidos y conserva su soporte.', 'Confirma la moneda y la equivalencia antes de guardar; evita registrar dos veces el mismo abono.'],
  },
  plantillas: {
    title: 'Plantillas',
    intro: 'Modelos de texto y cláusulas usados como punto de partida para redactar certificaciones.',
    steps: ['Revisa las plantillas disponibles y su tipo de certificación.', 'Crea o edita una plantilla para ajustar encabezado, referencias normativas, cuerpo y cláusula de cierre.', 'Guarda los cambios y selecciona el modelo adecuado al iniciar un nuevo documento.', 'Verifica el texto generado en el editor de certificación y completa los datos específicos del caso.'],
    tips: ['Los marcadores se reemplazan con datos del cliente y expediente; revisa que no queden campos sin completar.', 'Una plantilla es un modelo editable, no una validación legal automática del contenido.'],
  },
  verificar: {
    title: 'Verificar Folio',
    intro: 'Consulta pública o interna de la autenticidad y datos de un folio mediante su código de verificación.',
    steps: ['Escribe o abre el código de verificación/folio desde el QR o enlace recibido.', 'Ejecuta la consulta y compara el resultado con el documento presentado.', 'Revisa el estado y los datos visibles para detectar diferencias o un folio anulado.', 'Si estás autenticado y corresponde, abre el expediente para consultar detalles o registrar una reimpresión.'],
    tips: ['La verificación confirma coincidencias de registro, no la veracidad material de los soportes aportados.', 'Si hay discrepancias, no des por válido el documento hasta realizar la comprobación profesional.'],
  },
  auditoria: {
    title: 'Auditoría',
    intro: 'Bitácora de acciones registradas en el sistema para facilitar seguimiento y trazabilidad.',
    steps: ['Consulta las entradas por fecha, usuario, acción y referencia del registro cuando estén disponibles.', 'Usa la bitácora para revisar emisión, cambios, pagos, anulaciones y reimpresiones.', 'Ante una incidencia, identifica el evento y su expediente antes de tomar medidas correctivas.'],
    tips: ['La bitácora es informativa y de trazabilidad; no edites registros de auditoría como si fueran expedientes.', 'Una entrada de auditoría no reemplaza el respaldo de documentos o comprobantes.'],
  },
  configuracion: {
    title: 'Firma, Despacho y mantenimiento',
    intro: 'Datos institucionales usados en documentos y operaciones de respaldo/restauración de la base local.',
    steps: ['Actualiza nombre del despacho, contador, número CPC, ciudad, datos de contacto y elementos de firma/sello según los campos disponibles.', 'Guarda la configuración y revisa una vista previa o PDF de una certificación para comprobar el encabezado.', 'Crear respaldo: genera y descarga un archivo SQLite y guárdalo en un lugar seguro.', 'Restaurar respaldo: selecciona una copia válida; el sistema verifica integridad y crea una copia preventiva de la base actual antes de reemplazarla.', 'Restablecer fábrica: escribe la palabra de confirmación requerida y confirma la acción solo si deseas eliminar los registros locales operativos.'],
    tips: ['El restablecimiento elimina expedientes y datos locales; no lo uses para solucionar errores sin tener respaldo verificado.', 'La licencia y el vínculo del equipo se conservan según el mecanismo implementado.', 'Verifica el archivo de respaldo y su fecha antes de restaurarlo.'],
  },
  'cert-editor': {
    title: 'Editor de Certificación',
    intro: 'Área de trabajo para completar, revisar, guardar y emitir el documento profesional.',
    steps: ['Comprueba cliente, tipo, destinatario, ciudad, fechas y período certificado.', 'En Datos, selecciona el catálogo ampliado PN o PJ si el encargo no es una certificación clásica de ingresos; la ficha carga campos especializados y sus soportes sugeridos.', 'Completa las tablas con + Agregar fila; captura importes, cantidades, fechas, referencias y criterios según la ficha. Elige moneda y registra tasa, fecha y fuente cuando proceda. Revisa los totales, conversiones y diferencias auxiliares: son ayudas de cálculo, no validación de evidencia.', 'Pulsa Preparar borrador de redacción para trasladar los campos de la ficha al editor de texto. El contenido es preliminar y editable; completa procedimientos, alcance, hallazgos y limitaciones con tu criterio profesional.', 'Adjunta documentos de soporte en la pestaña Documentos, revisa destinatario, período, normativa, texto, firma/sello y vista previa. Descarga DOCX editable para ajustes de Word o PDF formal para impresión/entrega. Guarda como borrador para continuar luego.', 'Emite solo después de revisar datos y soportes. El expediente se guarda en SQLite y entra al folio, historial, auditoría, verificación y honorarios del circuito normal.', 'Desde un documento emitido, registra pagos, descarga PDF o reimprime cuando corresponda.'],
    tips: ['La ficha PN/PJ guarda sus datos estructurados en el expediente junto con el cliente, folio, estado, documentos y honorarios.', 'Los cálculos se especializan por ficha; los importes de tabla deben estar en la moneda declarada y las conversiones solo se muestran si se registró tasa y fecha. Verifica redondeo, fuente y período antes de usar resultados.', 'Las referencias NIEA/NISR mostradas son orientativas: valida la denominación, edición vigente, alcance, independencia y aplicabilidad con la normativa FCCPV/IFAC correspondiente.', 'Compilación, procedimientos convenidos y constancias puntuales no son auditoría ni opinión de aseguramiento. No afirmar titularidad, solvencia futura, origen lícito o cumplimiento integral sin evidencia y alcance suficientes.', 'No alteres datos respaldatorios para hacer cuadrar un resultado; corrige la fuente y vuelve a revisar.', 'Los botones de anulación y descarte tienen efectos distintos y requieren atención.', 'La emisión de un folio es una acción oficial e irreversible en su trazabilidad: revisa antes de ejecutarla.'],
  },
};

export function ModuleHelp({ moduleId, floating = false }: ModuleHelpProps) {
  const [open, setOpen] = useState(false);
  const guide = GUIDES[moduleId] || GUIDES.certificaciones;

  // Close any guide immediately when its owning module changes.
  useEffect(() => {
    setOpen(false);
  }, [moduleId]);

  // Escape is a reliable close path even when the dialog is scrolled.
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={floating
          ? 'no-print fixed right-4 top-4 z-50 inline-flex items-center gap-2 rounded-lg border border-[#C9A34A]/60 bg-white px-3 py-2 text-sm font-semibold text-[#6b1028] shadow-lg hover:bg-amber-50'
          : 'no-print inline-flex items-center gap-1.5 rounded-md border border-[#C9A34A]/60 bg-white px-3 py-2 text-xs font-semibold text-[#6b1028] hover:bg-amber-50 whitespace-nowrap cursor-pointer'}
        aria-label={`Abrir instrucciones de uso: ${guide.title}`}
      >
        <BookOpen className="w-4 h-4" />
        <span>Instrucciones de Uso</span>
      </button>
      {open && createPortal(
        <div className="no-print fixed inset-0 z-[2147483000] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="module-help-title">
          <section className="w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-xl bg-white shadow-2xl border border-slate-200 flex flex-col">
            <header className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-[#6b1028] text-white">
              <div className="flex items-start gap-3">
                <BookOpen className="w-5 h-5 mt-1 text-[#E3C583] shrink-0" />
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#E3C583] font-semibold">Guía del módulo</p>
                  <h2 id="module-help-title" className="text-lg font-semibold">{guide.title}</h2>
                  <p className="text-sm text-white/80 mt-1">{guide.intro}</p>
                </div>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="p-1.5 rounded hover:bg-white/15" aria-label="Cerrar instrucciones">
                <X className="w-5 h-5" />
              </button>
            </header>
            <div className="overflow-y-auto p-5 space-y-5 text-sm text-slate-700">
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Procedimiento de uso</h3>
                <ol className="list-decimal pl-5 space-y-2">
                  {guide.steps.map((step, index) => <li key={index}>{step}</li>)}
                </ol>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                <h3 className="font-semibold text-amber-950 mb-2">Precauciones y recomendaciones</h3>
                <ul className="list-disc pl-5 space-y-2 text-amber-950">
                  {guide.tips.map((tip, index) => <li key={index}>{tip}</li>)}
                </ul>
              </div>
            </div>
            <footer className="border-t border-slate-200 p-3 flex justify-end">
              <button type="button" onClick={() => setOpen(false)} className="rounded-md bg-[#6b1028] px-4 py-2 text-sm font-semibold text-white hover:bg-[#851b38]">Entendido</button>
            </footer>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}
