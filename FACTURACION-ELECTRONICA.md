# DentalCare OS + MAFC Facturación (boletas y facturas SUNAT)

```
Abono / pago ──> Edge Function "emitir-comprobante" ──> MAFC Facturación ──> SUNAT
                 (valida la sesión, guarda la API key,    (firma, numera,
                  lee el pago de la base de datos)          CDR, PDF y ticket)
```

## Qué hace

- Al **registrar un abono**, se abre **Comprobante electrónico** con **Boleta** o **Factura**,
  con el **DNI y nombre del paciente ya llenos** (se pueden cambiar: por ejemplo, si paga el papá
  o una empresa). **Solo recibo interno** abre el recibo de siempre.
- En **Abonos registrados**, cada pago muestra su número (`B001-00000012`) o el botón
  **Boleta/Factura** para emitirlo después (hasta 3 días).
- Botones **Ticket**, **PDF A4**, **WhatsApp** (al celular del paciente) y **Estado SUNAT**.

## Cómo se arma el comprobante

| Caso | Detalle del comprobante |
| --- | --- |
| Un solo pago por el **total** del presupuesto | Un ítem por procedimiento (con la pieza dental), descuento repartido |
| **Abono parcial** | Una línea: *Servicio odontológico: {tratamiento} - abono R-000012 (presupuesto P-000005)* |

Los servicios van con unidad **ZZ** (servicio) e IGV 18 %.

> Confirma con el contador de la clínica: (1) que sus servicios están **gravados con IGV**, y
> (2) si prefiere otro tratamiento para los **anticipos** (abonos antes de terminar el tratamiento).

## Reglas

| Caso | Qué pasa |
| --- | --- |
| Quién emite | **Admin** y **Recepcionista** (los mismos que cobran) |
| Quién anula ante SUNAT | Solo **Admin** |
| Boleta desde **S/ 700** | Pide documento y nombre (regla SUNAT) |
| Documentos | DNI, RUC, carné de extranjería, pasaporte |
| **Anular pago** con comprobante vigente | Primero se pide la baja a SUNAT y luego se borra el pago. La **base de datos impide** borrar un pago con comprobante vigente |

Todo se activa con `VITE_FACTURACION_ELECTRONICA=1`. Sin esa variable el sistema funciona igual que antes.

---

## Instalación (pruebas con SUNAT beta)

1. **API key** (en `C:\mafc-facturacion`):
   `docker compose run --rm app php artisan mafc:api-key 20000000001 dentalcare`
2. **Base de datos**: Supabase → SQL Editor → pega `supabase/migrations/005_facturacion_electronica.sql` → **Run**.
3. **Función** (terminal de VS Code, en la carpeta del proyecto):
   ```
   npx.cmd supabase login
   npx.cmd supabase functions deploy emitir-comprobante --project-ref ltqkpalufkcfbfhpxcgu --no-verify-jwt
   ```
4. **Secretos** (con `cloudflared tunnel --url http://localhost:8000` abierto), en PowerShell:
   ```powershell
   $t=$null; foreach($p in 20241..20245){try{$t=(Invoke-RestMethod "http://127.0.0.1:$p/quicktunnel" -TimeoutSec 2).hostname; if($t){break}}catch{}}; if($t){npx.cmd supabase secrets set --project-ref ltqkpalufkcfbfhpxcgu "MAFC_API_URL=https://$t/api/v1" MAFC_API_KEY=TU_KEY} else {Write-Host "Abre cloudflared primero" -ForegroundColor Red}
   ```
   Con el VPS: `MAFC_API_URL=https://api.TU-DOMINIO.com/api/v1`.
5. **Activar**: agrega al final de `.env.local` → `VITE_FACTURACION_ELECTRONICA=1` → `npm.cmd run dev`.
6. Abre un presupuesto → **Registrar abono** → **Emitir boleta** → **Ticket**.

En producción (Vercel): `VITE_FACTURACION_ELECTRONICA=1` en Settings → Environment Variables, solo
en la clínica que contrató la facturación, y vuelve a desplegar.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `supabase/migrations/005_facturacion_electronica.sql` | Tabla `comprobantes_electronicos` + protección de pagos |
| `supabase/functions/emitir-comprobante/` | Edge Function: emitir, consultar estado, anular (admin) |
| `src/services/facturacion.ts` | Cliente de la función |
| `src/components/billing/ComprobanteModal.tsx` | Ventana Boleta / Factura / Ticket / PDF / WhatsApp |
| `src/components/billing/TreatmentDetailModal.tsx` | Comprobante al registrar abono, número en cada pago, anular pago |
