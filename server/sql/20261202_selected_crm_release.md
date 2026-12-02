# Publicacion CRM: presupuestos, sucursales y equipos

Este paquete parte de `73a8b9c`. Incluye presupuestos industriales, items y
fecha comercial, importacion de cotizacion del proveedor, IVA exento en facturas
de compra, sucursales y estado de cuenta por sucursal, busqueda global, equipos
y ficha tecnica RP. No incluye trabajos vinculados Industrial-Cargo, visitas
tecnicas, WhatsApp, app movil ni cambios de acceso Nexo.

## Antes de publicar

1. Con `root`, hacer y verificar un respaldo completo de `crmdb` con
   `mysqldump --single-transaction --routines --triggers` y `gzip -t`.
2. Comprobar el esquema actual en produccion. Aplicar, como `root` y solo si
   faltan sus objetos, los cambios de estos documentos en este orden:
   - `20261116_organization_branches.md`
   - `20261116_service_door_branch_codes.md`
   - `20261116_service_door_technical.md`
3. No rellenar retrospectivamente `invoices.org_branch_id`: las facturas
   anteriores deben conservar `NULL`.
4. Confirmar que el usuario de la API puede escribir en
   `server/private_uploads/service-doors/`, que esa carpeta queda fuera de
   Nginx y que entra en los respaldos de adjuntos.
5. Confirmar que `service_stages` contiene la etapa `A cotizar` en el embudo
   de servicio. El alta nueva la requiere.

## Codigo y frontend

1. Con `deploy`, verificar `git status --short` en `/opt/crm`. Conservar las
   modificaciones existentes de `Login.jsx`, `auth.js` y `private_uploads/`.
2. Actualizar con `git pull --ff-only origin main` solo cuando el commit
   seleccionado este publicado en `main`. No usar `git restore`, `stash -u`,
   `git add .` ni eliminar la carpeta publica para resolver conflictos.
3. Ejecutar las pruebas focalizadas, `npm run build` en `client` y verificar
   que el build corresponde al commit esperado.
4. Respaldar `/var/www/atmcargosoft`. Copiar primero `dist/assets/` y despues
   `dist/index.html`; dejar directorios legibles (755) y archivos legibles
   (644) para Nginx. Reiniciar `crm-api` con PM2 despues de aplicar el esquema.
5. Verificar `/api/health`, el hash del JS publicado y los logs nuevos del
   proceso. No modificar variables de FactPy para esta publicacion.

## Pruebas funcionales

- Abrir una cotizacion Industrial existente y una de Servicio. Comprobar que
  los controles ocultos solo desaparecen en Industrial y que sus terminos
  guardados siguen siendo editables.
- Leer una proforma PDF de proveedor, corregir el borrador importado, guardar
  y reabrir la oferta. Comprobar Nombre/Sector y el PDF formal.
- Cargar una factura de compra exenta en una operacion de prueba y comprobar
  `tax_mode = exento`, base exenta igual al total e IVA cero.
- Crear y editar una sucursal de prueba, asignar su punto y contactos; buscarla
  globalmente y filtrar su estado de cuenta. Confirmar que las facturas antiguas
  continuan sin sucursal asignada.
- Crear un equipo de prueba en una sucursal, guardar ficha RP, adjuntar un PDF
  y hasta dos fotos, reabrirlo y comprobar permisos y descarga privada.
