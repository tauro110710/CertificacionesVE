# CertificacionesVE 1.1.16

## Integridad del actualizador automático
- El actualizador exige que el release oficial de GitHub publique un digest SHA-256 válido del instalador.
- Verifica tamaño y SHA-256 del archivo descargado antes de mostrar la opción de instalar.
- También vuelve a comprobar la huella de un instalador temporal ya existente; si no coincide, lo elimina y rechaza la actualización.
- La instalación sigue requiriendo confirmación expresa del usuario.
- Se agregaron guardas automatizadas para evitar regresiones en la validación de integridad.

## Auditoría de dependencias
- CI conserva el informe npm audit como artefacto diagnóstico, sin cambiar dependencias automáticamente.
- El análisis de v1.1.15 detectó seis vulnerabilidades moderadas transitivas de herramientas de empaquetado, sin vulnerabilidades altas o críticas. Se mantiene pendiente una actualización de electron-builder/minimatch que no comprometa la generación del instalador Windows.

Las fichas y referencias normativas son auxiliares: el profesional debe verificar la normativa vigente, la evidencia y el alcance del encargo antes de emitir.
