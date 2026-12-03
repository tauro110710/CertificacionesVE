# CertificacionesVE v1.1.9

- Telemetría automática de instalación detectada al primer inicio, primer lanzamiento y aperturas posteriores.
- Eventos persistidos y enviados en segundo plano al CRM-SICOVEN sin solicitud de consentimiento ni dependencia de ajustes del usuario.
- Se envía versión y plataforma; geolocalización únicamente aproximada por IP si los encabezados de infraestructura están disponibles.
- Datos de expedientes siguen siendo locales en SQLite; la telemetría no transmite documentos ni datos de clientes.
