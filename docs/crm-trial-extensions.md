# CRM-SICOVEN: extensiones administrativas de prueba para CertificacionesVE

## Contrato de integración pendiente

La aplicación CertificacionesVE implementa el endpoint local `POST /api/license/trial-refresh` en la rama `fix/crm-trial-extensions`. Este llama al CRM y valida la firma Ed25519 antes de guardar el token renovado.

El CRM debe ampliar `src/app/api/product-trials/route.ts` sin permitir que el cliente autorice sus propias extensiones:

- `refresh: true`: buscar por `productCode` + `installationId`, calcular `installationHash = SHA256("CERTIFICACIONESVE_TRIAL_V1:" + installationId)` y devolver un token firmado con el vencimiento autorizado actual, incluso si la prueba original venció, siempre que el administrador haya extendido previamente el registro.
- Acción administrativa separada (sesión autenticada y rol admin): aceptar `trialId` y `extraDays` (entero positivo acotado, p.ej. 1–365), extender `expires_at` desde la fecha posterior entre el vencimiento actual y ahora, marcar estado `active`, y registrar auditoría con usuario, fecha, días y vencimiento nuevo.
- El token debe conservar `v:1`, `type:"trial"`, `trialId`, `productCode`, `installationHash`, `startedAt` y `expiresAt`, firmado con la misma clave privada Ed25519 configurada en CRM.
- No emitir tokens por `installationId` no registrado ni permitir que el endpoint público incremente días, altere vencimientos o reinicie la prueba inicial de 48 horas.
- El panel administrativo debe permitir buscar por producto/ID de instalación o trial, mostrar fecha original y actual, estado, extensión acumulada, y otorgar días de cortesía con confirmación y registro de auditoría.

## Seguridad y aceptación

1. El usuario cliente no puede enviar `extraDays` o fecha de expiración para autorizarse.
2. El endpoint de refresh devuelve token vigente solo si existe registro y el vencimiento ya fue autorizado por el administrador.
3. CertificacionesVE rechaza token con firma inválida, producto diferente, hash de instalación diferente o vencimiento pasado.
4. Una extensión no debe alterar ni borrar `started_at` ni permitir una nueva prueba inicial.
5. Tras vencer la extensión, el cliente vuelve a quedar bloqueado hasta una nueva autorización CRM o licencia comercial.

Este documento especifica el contrato; la integración en el repositorio CRM-SICOVEN requiere permiso de escritura en ese repositorio.
