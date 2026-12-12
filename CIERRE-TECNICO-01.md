# Incremento 01: acreditación tributaria académica
Base: EspaciosChile-Actualizado.zip. No se ejecutaron cambios remotos.
- Nueva solicitud independiente de KYC, PDF ficticio obligatorio (5 MB), consulta simulada que requiere revisión manual.
- Administración descarga el PDF y aprueba/rechaza; rechazo requiere motivo; aprobación asigna rol propietario de forma transaccional. El rol cliente se conserva.
- KYC sigue siendo obligatorio para publicar. La ruta anterior POST /kyc/owner queda bloqueada.
- Propietarios anteriores conservan roles y compromisos; no se les exige una acreditación retroactiva en este incremento.
- Tabla acreditaciones_tributarias (BYTEA, RLS sin políticas públicas, permisos anon/authenticated revocados). No se exponen documentos en listados ni fuera del administrador.
- Solo pruebas académicas: SII_DEMO=true y NODE_ENV distinto de production. No enviar datos tributarios reales. No hay consulta oficial ni validación de autenticidad PDF; se comprueba formato básico. Una integración productiva requeriría autorización oficial, revisión normativa de excepciones, análisis de seguridad documental y retención.
## Aplicación local
Respaldar la base y el código antes de migrar. En backend/.env existente, agregar SII_DEMO=true (no sustituir credenciales). Usar una base de pruebas aislada con PostGIS, no la base real. Ejecutar desde backend:
npm ci
npm run build
npm run migration:show
npm run migration:run
npm test -- --runInBand tributary.controller.spec.ts
npm run start:dev
## Prueba manual
1. Cliente nuevo sin KYC: abrir Acreditación tributaria o Publicar espacio.
2. Intentar enviar sin PDF, utilizar archivo incorrecto o superior a 5 MB: debe impedir envío.
3. Adjuntar PDF ficticio y confirmar consentimiento: estado pendiente. Repetir: no permite duplicado.
4. Administrador: Acreditaciones tributarias, descargar PDF ficticio; rechazar con motivo. Cliente actualiza estado y reenvía.
5. Aprobar solicitud: cliente actualiza estado, recibe rol propietario y mantiene cliente. Sin KYC no puede publicar; tras KYC sí, sujeto a moderación usual.
6. Cliente intenta consultar PDF administrativo o llamar POST /kyc/owner: debe recibir 403. Revisar auditoría.
7. Revisar propietario anterior, publicación, reserva y comisión 15% sin cambios.
## Pendientes
Pruebas de ejecución y migración en base aislada; mapas y geocodificación en incrementos posteriores.

## Verificación realizada
- Compilación NestJS exitosa tras declarar la dependencia transbank-sdk@6.1.1 faltante en el ZIP original (sin cambiar código de pagos).
- Seis pruebas unitarias aprobadas con Jest: formato PDF, permisos, consentimiento, motivo de rechazo, solicitud sin KYC y asignación de rol al aprobar. Usan consultas simuladas, no PostgreSQL real.
- Sintaxis JS de archivos modificados verificada.
