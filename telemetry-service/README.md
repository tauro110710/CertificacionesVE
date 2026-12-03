# Receptor remoto de telemetría CertificacionesVE

Este subproyecto es un endpoint independiente para desplegar en Vercel con **Root Directory = `telemetry-service`**. Usa Turso como almacenamiento persistente, no SQLite efímero de la función serverless.

## Variables de entorno de Vercel

Configurar para Production (y Preview solo si se decide probarlo):
- `TURSO_DATABASE_URL`: URL de una base Turso dedicada a telemetría.
- `TURSO_AUTH_TOKEN`: token de acceso a esa base.
- `TELEMETRY_ADMIN_TOKEN`: secreto aleatorio largo para proteger el endpoint de consulta.

La tabla e índice se crean automáticamente en la primera petición. Recomendado: base Turso dedicada, sin tablas de expedientes ni información de clientes.

## API

- `POST /api/telemetry/events`: acepta únicamente `install` y `first_launch`; inserción idempotente por evento/installationId.
- `GET /api/telemetry/events`: resumen y últimos 1–500 eventos; requiere `Authorization: Bearer <TELEMETRY_ADMIN_TOKEN>`.

## Configurar el cliente Electron

Definir `TELEMETRY_API_BASE=https://<dominio-del-receptor>/api/telemetry`. El cliente agrega `/events` y solo usa HTTPS. Si no se define, no transmite nada.

## Datos almacenados

UUID de instalación generado por la app, evento, versión, plataforma, fecha y geolocalización aproximada de hosting (país/región/ciudad si Vercel la aporta). No usa GPS, no recibe MachineGuid, ni datos de clientes, expedientes, pagos o uso de módulos.

## Despliegue

1. Crear un proyecto Vercel conectado a este repositorio y elegir `telemetry-service` como Root Directory.
2. Configurar las tres variables anteriores en Production.
3. Desplegar y probar POST/GET con una instalación de prueba.
4. Configurar `TELEMETRY_API_BASE` para la build de escritorio y generar instalador.
5. No compartir el token administrativo ni dejarlo en el cliente Electron.
