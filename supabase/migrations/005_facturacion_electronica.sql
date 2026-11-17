-- =====================================================================
-- DentalCare OS · 005 · Facturación electrónica SUNAT (MAFC Facturación)
-- =====================================================================
-- · Tabla `comprobantes_electronicos`: UNA boleta o factura por pago (abono),
--   con número (B001-00000012), estado en SUNAT, cliente, hash, QR y enlaces al PDF.
-- · Solo la escribe la Edge Function `emitir-comprobante` (service role).
--   El personal solo puede LEER.
-- · Protección: no se puede borrar un pago que tenga un comprobante VIGENTE en
--   SUNAT; primero se anula el comprobante (la app lo hace sola al "Anular pago").
--
-- No modifica datos existentes. Seguro de ejecutar más de una vez.
-- Cómo: Supabase → SQL Editor → New query → pegar todo → Run.
-- =====================================================================

create table if not exists public.comprobantes_electronicos (
  id                uuid          primary key default gen_random_uuid(),
  payment_id        uuid          references public.payments (id) on delete set null,
  payment_number    bigint,                          -- R-000012 (se conserva aunque se borre el pago)
  treatment_id      uuid          references public.treatments (id) on delete set null,
  patient_id        uuid          references public.patients (id) on delete set null,
  api_id            text          not null,          -- id en MAFC Facturación
  tipo_doc          text          not null check (tipo_doc in ('01', '03')),
  numero            text          not null,          -- B001-00000012
  estado            text          not null default 'pendiente',
  sunat_codigo      text,
  sunat_descripcion text,
  cliente_tipo_doc  text,
  cliente_numero    text,
  cliente_nombre    text,
  total             numeric(12,2) not null,
  hash              text,
  qr                text,
  enlace_pdf        text,
  enlace_ticket     text,
  anulacion         jsonb,
  emitido_por       uuid          references public.profiles (id) on delete set null,
  emitido_por_nombre text,
  created_at        timestamptz   not null default now(),
  updated_at        timestamptz   not null default now()
);

create unique index if not exists comprobantes_electronicos_payment_uidx
  on public.comprobantes_electronicos (payment_id) where payment_id is not null;
create index if not exists comprobantes_electronicos_treatment_idx
  on public.comprobantes_electronicos (treatment_id);
create index if not exists comprobantes_electronicos_created_idx
  on public.comprobantes_electronicos (created_at desc);

alter table public.comprobantes_electronicos enable row level security;

drop policy if exists ce_select on public.comprobantes_electronicos;
create policy ce_select on public.comprobantes_electronicos
  for select to authenticated using (public.is_staff());
-- Sin políticas de escritura a propósito: solo la Edge Function (service role).

-- No borrar un pago con comprobante vigente (sin baja pedida a SUNAT)
create or replace function public.proteger_pago_facturado()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_numero text;
begin
  select c.numero into v_numero
    from public.comprobantes_electronicos c
   where c.payment_id = old.id
     and c.estado not in ('anulado', 'rechazado', 'error')
     and coalesce(c.anulacion ->> 'estado', '') not in ('pendiente', 'en_proceso', 'aceptado')
   limit 1;
  if v_numero is not null then
    raise exception 'Este pago tiene el comprobante % vigente en SUNAT: anúlalo primero.', v_numero;
  end if;
  return old;
end $$;

drop trigger if exists trg_payments_proteger_facturado on public.payments;
create trigger trg_payments_proteger_facturado before delete on public.payments
  for each row execute function public.proteger_pago_facturado();

do $$ begin
  alter publication supabase_realtime add table public.comprobantes_electronicos;
exception when duplicate_object or undefined_object then null; end $$;

notify pgrst, 'reload schema';
