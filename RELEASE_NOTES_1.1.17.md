# CertificacionesVE 1.1.17

## Activación de licencias emitidas por CRM-SICOVEN
- Un único botón **ACTIVAR LICENCIA** para introducir la clave emitida por CRM-SICOVEN.
- La pantalla no obliga a comprar ni activar una licencia vitalicia; debe aceptar la modalidad que corresponda al producto y vigencia de la clave emitida.
- Se eliminó el inicio de prueba local desde la pantalla de licencia para dejar la emisión de pruebas bajo control del CRM.

## Actualización automática de escritorio
- Al abrir la aplicación instalada en Windows, consulta la última release estable y comienza la descarga del instalador en segundo plano si existe una versión nueva.
- Verifica tamaño y SHA-256 publicados por GitHub antes de ofrecer instalar.
- Al terminar, muestra **Instalar** o **Más tarde**; no instala sin consentimiento explícito.
- Si se elige Más tarde, conserva el instalador validado y vuelve a comprobar versiones mientras la aplicación permanezca abierta.

Las licencias temporales mantienen la fecha de vencimiento emitida por CRM-SICOVEN. La activación inicial requiere conexión; el estado autorizado se conserva según el mecanismo local de licencia.
