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


## API de telemetría anónima (opt-in técnico del servidor)

El backend incluye `/api/telemetry/events` para registrar eventos de ciclo de vida:
- `POST`: `install` y `first_launch`, con identificador seudónimo, versión y plataforma. Inserción idempotente por tipo e instalación.
- `GET`: consulta administrativa con resumen y hasta 500 eventos. Requiere `Authorization: Bearer <TELEMETRY_ADMIN_TOKEN>`.
- Persistencia en `data/telemetry.sqlite3` (o `TELEMETRY_DB_PATH`). En escritorio, la ruta predeterminada es local al proceso; en despliegues serverless debe configurarse almacenamiento persistente externo o volumen duradero.
- Geo aproximada solo se completa si el proveedor de hosting aporta headers de país/región/ciudad. No se usa GPS ni se guarda la IP en claro; se conserva un hash de IP para deduplicación/diagnóstico.
- No enviar nombres, clientes, expedientes, importes, credenciales ni actividad de módulos. Electron ya incorpora una cola local mínima para `install` y `first_launch`. Ambos se generan en la primera ejecución de la app (no durante el paso NSIS de instalación), se envían solo si `TELEMETRY_API_BASE` está configurada con un endpoint HTTPS y se reintentan en la siguiente apertura si falla la conexión. La cola usa un UUID aleatorio persistido en `userData/data/telemetry-state.json`; no consulta MachineGuid ni GPS. Configurar `TELEMETRY_API_BASE` como URL base del receptor y `TELEMETRY_ADMIN_TOKEN` en el servidor. La telemetría queda desactivada por defecto mientras no se configure un receptor remoto.

Para habilitar la consulta administrativa, configurar `TELEMETRY_ADMIN_TOKEN` como secreto del entorno.


## Receptor remoto Vercel + Turso

Se añadió el subproyecto independiente `telemetry-service/` para desplegar el receptor en Vercel con Root Directory `telemetry-service`. Guarda eventos en una base Turso dedicada y ofrece POST/GET en `/api/telemetry/events`. Requiere configurar `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` y `TELEMETRY_ADMIN_TOKEN` en Vercel; no se han inventado ni incluido secretos. Instrucciones: [telemetry-service/README.md](telemetry-service/README.md). El servicio todavía debe ser creado/configurado y desplegado en la cuenta Vercel del propietario antes de activar la telemetría en un instalador público.
