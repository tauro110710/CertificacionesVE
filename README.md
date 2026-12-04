# CertificacionesVE

**Aplicación exclusivamente de escritorio Windows.** La aplicación utiliza SQLite local como única fuente de verdad. No hay despliegue web ni servicios cloud para operar.

## Principios

- Operación offline: no requiere conexión a Internet para iniciar, crear/editar expedientes, calcular, emitir, verificar, imprimir, controlar honorarios o guardar.
- SQLite local es la base autoritativa para clientes, certificaciones, tasas, plantillas, configuración, credenciales y bitácora.
- Los datos de expedientes no se transmiten a servicios externos. Se retiró la redacción asistida por IA en nube y la sincronización de tasas BCV.
- Las tasas de cambio se registran manualmente por fecha y fuente, y quedan en SQLite.
- La interfaz y sus recursos gráficos se empaquetan dentro de Electron. La CI genera un instalador Windows; no publica un artefacto web.
- Los JSON de versiones antiguas solo se pueden importar como migración inicial. Después de migrar, SQLite es el único origen operativo.

## Datos locales

En Windows, el archivo de base de datos está en la carpeta de datos del usuario de Electron:

`<Electron userData>/data/SQLite.sqlite3`

La carpeta `userData` se ubica bajo el perfil local de Windows (AppData/Roaming) y su nombre depende del nombre de la aplicación.

## Respaldar

Desde el panel principal, seleccione **Respaldo SQLite**. La aplicación crea una copia consistente usando SQLite (`VACUUM INTO`) y descarga el archivo `.sqlite3`. Guarde esa copia en un medio seguro, preferiblemente externo o distinto al equipo donde trabaja.

El respaldo contiene datos personales y profesionales: manténgalo bajo acceso controlado. Los respaldos descargados no están cifrados por la aplicación.

## Restauración manual

1. Cierre completamente CertificacionesVE.
2. Localice el archivo `SQLite.sqlite3` en la carpeta de datos de usuario de Electron.
3. Copie el archivo actual a un lugar seguro antes de reemplazarlo.
4. Copie el respaldo elegido a esa carpeta y renómbrelo exactamente como `SQLite.sqlite3`.
5. Inicie la aplicación. El sistema verifica la integridad SQLite al arrancar.

No intente reemplazar la base mientras la aplicación está abierta.

## Desarrollo y validación

- `npm test`: pruebas automatizadas con SQLite temporal.
- `npx tsc --noEmit`: validación TypeScript.
- `npm run build`: compila los recursos de la interfaz que se empaquetan en Electron.
- `npm run build:server`: empaqueta el backend local.
- `npm run dist:win`: crea el instalador Windows NSIS.
- `npm run electron`: compila e inicia la app Electron local.

La aplicación se liga a `127.0.0.1` solamente. La CI verifica pruebas, compilación y paquete de escritorio; no despliega un sitio web.


## Licenciamiento (v1.1.0)

- La primera activación o inicio de prueba requiere conexión a Internet y se valida con CRM-SICOVEN.
- Cada instalación conserva un identificador local estable en SQLite; el CRM registra una única prueba de 48 horas por identificador.
- El token de prueba está firmado digitalmente y se valida localmente. La aplicación puede trabajar sin conexión durante el período de prueba ya iniciado.
- Al vencer la prueba, las funciones privadas quedan bloqueadas y se solicita activar una licencia.
- La licencia comercial vigente es **Vitalicio · 1 equipo · US$50 pago único**. El CRM limita las activaciones según el plan y entrega un token firmado para uso offline permanente.
- El acceso público a la verificación de folios se mantiene disponible sin licencia.
- No se realizan cobros automáticos al terminar la prueba.
- Los datos del despacho y expedientes permanecen en SQLite local; solo se envía al CRM el identificador seudonimizado de instalación y la clave de licencia al activar.


## Telemetría anónima integrada al CRM

CertificacionesVE envía eventos mínimos de ciclo de vida directamente al endpoint existente de CRM-SICOVEN:
`POST https://crm-sicoven.vercel.app/api/analytics/events`

- Eventos: `install` (primera ejecución detectada después de instalar) y `first_launch` (primera apertura). Se generan una sola vez por instalación local y se reintentan si el envío falla.
- El envío HTTPS es no bloqueante y no interrumpe la operación. La cola local se guarda en `userData/data/telemetry-state.json`.
- El payload incluye código de producto, tipo de evento, identificador aleatorio de instalación, versión y plataforma. El CRM hashea el identificador antes de guardarlo y aplica idempotencia.
- La ubicación aproximada (país/región/ciudad) solo se obtiene de encabezados del hosting Vercel si están disponibles. No se usa GPS ni se guarda la IP en claro.
- No se transmiten nombres, clientes, expedientes, importes, credenciales, datos contables ni actividad de módulos.
- La consulta y gestión se realiza desde el panel autenticado **CRM-SICOVEN → Analítica de productos**. Los datos se almacenan en Turso del CRM; no se crea un proyecto Vercel adicional ni una base de telemetría independiente.
- La telemetría no valida licencias y no cambia la capacidad offline del sistema. El evento `install` se detecta al primer inicio, no en el instante exacto en que termina NSIS.

La URL puede sobrescribirse en la build mediante `CERTIFICACIONESVE_TELEMETRY_URL`; no se requiere token secreto en el cliente.



## Catálogo ampliado de certificaciones PN / PJ

En **Certificaciones → Nueva Certificación → Datos**, el selector **Catálogo ampliado de encargos (PN / PJ)** permite elegir las fichas estructuradas:

- Personas naturales: PN-ING-MENS (ingresos mensuales), PN-ING-ANUAL (ingresos anuales), PN-BAL-PERS (balance personal), PN-ORIG-FOND (origen de fondos) y PN-SOLV-ECON (situación económica / solvencia).
- Personas jurídicas: PJ-INV-CONST (inventario de bienes para constitución/aumento), PJ-COMP-EEFF (compilación EEFF), PJ-PROC-CONV (procedimientos convenidos), PJ-COMISARIO (informe del comisario), PJ-MOV-INV (saldos/movimientos de inventario) y PJ-RET-TRIB (verificación tributaria puntual).

La ficha presenta los campos propios, tablas con filas agregables, soportes sugeridos y advertencias de alcance. Sus datos se guardan en el objeto de certificación junto al expediente existente en SQLite. Incluye moneda de captura (USD o VES), tasa referencial manual con fecha y fuente, conversión visible y cálculos especializados (patrimonio, flujo, diferencia de fuentes, cuadre de inventario, tributos e importes por período). **Preparar borrador de redacción** genera texto preliminar con datos y resultados a partir de la ficha y abre Redacción para que el contador lo revise, complete y adapte. El editor permite exportar el documento editable en **DOCX** y su copia formal en **PDF**. Después se usa el circuito habitual: guardar borrador, revisión, documentos, emisión de folio, PDF/DOCX, verificación, historial, auditoría y honorarios. En el listado de certificaciones, **Duplicar** crea un nuevo borrador con los datos, tabla y ficha del expediente anterior, pero asigna identificador y código provisional nuevos, limpia folio/estado de emisión y reinicia los pagos; revise y cambie el período antes de guardar o emitir.

Los campos estructurados se conservan al guardar, editar, duplicar datos manualmente o reabrir el expediente, sin crear un subsistema contable separado. Las tablas incluyen suma auxiliar general de valores numéricos; no es un total contable inteligente por columna: el contador debe confirmar qué campos son monetarios y validar el cálculo antes de incorporarlo al documento.

**Responsabilidad profesional:** las referencias normativas en las fichas son orientativas y deben verificarse con la normativa vigente y el alcance real del encargo. Compilación, procedimientos convenidos y verificaciones puntuales no equivalen a auditoría ni aseguran exactitud general. El software no valida automáticamente la autenticidad de soportes, titularidad de bienes, origen lícito de fondos, solvencia futura ni cumplimiento tributario integral. No emitir sin evidencia suficiente, revisión profesional y cláusulas adecuadas.
