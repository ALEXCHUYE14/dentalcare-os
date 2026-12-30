-- =====================================================================
--  DentalCare OS · Migración 006
--  Historial de tratamientos · integridad del dinero · permisos por rol
--
--  Ejecutar en: Supabase Dashboard → SQL Editor (después de la 005).
--  Es idempotente y no borra ni modifica datos existentes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. HISTORIAL DE TRATAMIENTOS: cuándo se realizó cada procedimiento y quién lo registró
-- ---------------------------------------------------------------------
alter table public.treatment_items add column if not exists done_at timestamptz;
alter table public.treatment_items add column if not exists done_by uuid references public.profiles (id) on delete set null;

-- Pieza válida en notación FDI (NOT VALID: no revisa filas antiguas)
alter table public.treatment_items drop constraint if exists treatment_items_tooth_fdi;
alter table public.treatment_items add constraint treatment_items_tooth_fdi check (
  tooth_number is null
  or tooth_number between 11 and 18 or tooth_number between 21 and 28
  or tooth_number between 31 and 38 or tooth_number between 41 and 48
  or tooth_number between 51 and 55 or tooth_number between 61 and 65
  or tooth_number between 71 and 75 or tooth_number between 81 and 85
) not valid;

-- La fecha y el autor los pone el servidor; el navegador no puede inventarlos
create or replace function public.stamp_item_done()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not new.done then
    new.done_at := null;
    new.done_by := null;
  elsif tg_op = 'UPDATE' and old.done then
    new.done_at := old.done_at;
    new.done_by := old.done_by;
  else
    new.done_at := now();
    new.done_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists trg_items_done on public.treatment_items;
create trigger trg_items_done before insert or update on public.treatment_items
  for each row execute function public.stamp_item_done();

-- Realizados y pendientes de un paciente, SIN precios: lo puede ver todo el personal
create or replace function public.get_treatment_history(p_patient uuid)
returns table (
  item_id uuid, description text, tooth_number smallint, quantity int, done boolean, done_at timestamptz,
  recorded_by text, plan_id uuid, plan_number bigint, plan_title text,
  plan_status public.treatment_status, plan_date timestamptz, doctor text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
  select i.id, i.description, i.tooth_number, i.quantity, i.done, i.done_at,
         r.full_name, t.id, t.number, t.title, t.status, t.created_at, d.full_name
    from public.treatment_items i
    join public.treatments t on t.id = i.treatment_id
    left join public.profiles d on d.id = t.doctor_id
    left join public.profiles r on r.id = i.done_by
   where t.patient_id = p_patient
     -- Lo realizado siempre consta, aunque el plan se anule después
     and (i.done or t.status in ('aprobado', 'en_curso', 'completado'))
   order by i.done desc, i.done_at desc nulls last, t.created_at desc, i.sort_order;
end $$;

-- ---------------------------------------------------------------------
-- 2. PRESUPUESTOS: subtotal y pagado solo los calcula la base
-- ---------------------------------------------------------------------
-- No es SECURITY DEFINER a propósito: current_user distingue una petición directa
-- (authenticated) de los triggers internos de recálculo (dueño de la base).
create or replace function public.compute_treatment_total()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.subtotal   := 0;
      new.paid       := 0;
      new.created_by := auth.uid();
      new.created_at := now();
    else
      new.subtotal   := old.subtotal;
      new.paid       := old.paid;
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
  end if;
  new.total := greatest(coalesce(new.subtotal, 0) - coalesce(new.discount, 0), 0);
  new.updated_at := now();

  if tg_op = 'UPDATE' then
    if new.patient_id <> old.patient_id
       and exists (select 1 from public.payments p where p.treatment_id = new.id) then
      raise exception 'No se puede cambiar el paciente de un presupuesto con abonos';
    end if;
    if new.total < old.total and new.total < new.paid
       and coalesce(current_setting('app.treatment_save', true), 'off') <> 'on' then
      raise exception 'El total no puede ser menor a lo ya pagado (%)', new.paid;
    end if;
  end if;
  return new;
end $$;

-- Guarda cabecera e ítems en UNA transacción: o se guarda todo o no cambia nada
create or replace function public.save_treatment(p_header jsonb, p_items jsonb, p_id uuid default null)
returns uuid language plpgsql set search_path = public as $$
declare
  v_id     uuid := p_id;
  v_status public.treatment_status;
  v_t      public.treatments;
  v_item   jsonb;
  v_ids    uuid[];
  v_n      int := 0;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos un procedimiento';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'Demasiados procedimientos en un mismo presupuesto (máximo 200)';
  end if;
  perform set_config('app.treatment_save', 'on', true);

  if v_id is null then
    insert into public.treatments (patient_id, doctor_id, title, status, discount, notes, valid_until)
    values ((p_header ->> 'patient_id')::uuid, (p_header ->> 'doctor_id')::uuid, p_header ->> 'title',
            (p_header ->> 'status')::public.treatment_status, (p_header ->> 'discount')::numeric,
            p_header ->> 'notes', (p_header ->> 'valid_until')::date)
    returning id into v_id;
  else
    select status into v_status from public.treatments where id = v_id for update;
    if not found then
      raise exception 'Presupuesto no encontrado o sin permisos para editarlo' using errcode = '42501';
    end if;
    if v_status = 'anulado' then
      raise exception 'Un presupuesto anulado no se puede editar';
    end if;
    update public.treatments
       set doctor_id = (p_header ->> 'doctor_id')::uuid,
           title = p_header ->> 'title',
           status = (p_header ->> 'status')::public.treatment_status,
           discount = (p_header ->> 'discount')::numeric,
           notes = p_header ->> 'notes',
           valid_until = (p_header ->> 'valid_until')::date
     where id = v_id;
  end if;

  select coalesce(array_agg((x ->> 'id')::uuid), '{}') into v_ids
    from jsonb_array_elements(p_items) x where x ->> 'id' is not null;
  delete from public.treatment_items where treatment_id = v_id and not (id = any (v_ids));

  for v_item in select value from jsonb_array_elements(p_items) loop
    if v_item ->> 'id' is not null then
      -- "done" no se toca aquí: quien lo marcó mientras se editaba no pierde su registro
      update public.treatment_items
         set tooth_number = (v_item ->> 'tooth_number')::smallint,
             description = trim(v_item ->> 'description'),
             quantity = (v_item ->> 'quantity')::int,
             unit_price = (v_item ->> 'unit_price')::numeric,
             sort_order = v_n
       where id = (v_item ->> 'id')::uuid and treatment_id = v_id;
      if not found then
        raise exception 'Otra persona modificó este presupuesto. Ciérralo y vuelve a abrirlo.';
      end if;
    else
      insert into public.treatment_items (treatment_id, tooth_number, description, quantity, unit_price, sort_order)
      values (v_id, (v_item ->> 'tooth_number')::smallint, trim(v_item ->> 'description'),
              (v_item ->> 'quantity')::int, (v_item ->> 'unit_price')::numeric, v_n);
    end if;
    v_n := v_n + 1;
  end loop;

  select * into v_t from public.treatments where id = v_id;
  if v_t.discount > v_t.subtotal then
    raise exception 'El descuento no puede superar el subtotal';
  end if;
  if v_t.total < v_t.paid then
    raise exception 'El total no puede ser menor a lo ya pagado (%)', v_t.paid;
  end if;
  perform set_config('app.treatment_save', 'off', true);
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 3. PAGOS: fecha y cajero los pone el servidor
-- ---------------------------------------------------------------------
create or replace function public.validate_payment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_balance numeric;
  v_patient uuid;
  v_status  public.treatment_status;
begin
  select balance, patient_id, status into v_balance, v_patient, v_status
    from public.treatments where id = new.treatment_id for update;
  if not found then raise exception 'Presupuesto no encontrado'; end if;
  if v_status = 'anulado' then raise exception 'No se pueden registrar pagos en un presupuesto anulado'; end if;
  if new.amount > v_balance then
    raise exception 'El abono (%) excede el saldo pendiente (%)', new.amount, v_balance;
  end if;
  new.patient_id := v_patient;
  if auth.uid() is not null then
    new.received_by := auth.uid();
    new.paid_at := now();
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 4. AUTORÍA: nadie puede firmar notas, recetas, gastos o cajas a nombre de otro
--    ni con otra fecha.  Argumentos: columna de autor, columna de fecha.
-- ---------------------------------------------------------------------
create or replace function public.stamp_authorship()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], auth.uid(), tg_argv[1], now()));
  else
    new := jsonb_populate_record(new, jsonb_build_object(
      tg_argv[0], to_jsonb(old) -> tg_argv[0], tg_argv[1], to_jsonb(old) -> tg_argv[1]));
  end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('patients', 'created_by', 'created_at'),
    ('appointments', 'created_by', 'created_at'),
    ('clinical_notes', 'doctor_id', 'created_at'),
    ('clinical_documents', 'doctor_id', 'created_at'),
    ('patient_files', 'uploaded_by', 'created_at'),
    ('expenses', 'created_by', 'created_at'),
    ('cash_sessions', 'opened_by', 'opened_at'),
    ('inventory_movements', 'created_by', 'created_at')
  ) v(tabla, autor, fecha) loop
    execute format('drop trigger if exists trg_authorship on public.%I', r.tabla);
    execute format('create trigger trg_authorship before insert or update on public.%I
                    for each row execute function public.stamp_authorship(%L, %L)', r.tabla, r.autor, r.fecha);
  end loop;
end $$;

-- Odontograma: registra a quien hizo el último cambio (antes quedaba el primero)
create or replace function public.stamp_odontogram()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists trg_odontogram_author on public.odontogram_records;
create trigger trg_odontogram_author before insert or update on public.odontogram_records
  for each row execute function public.stamp_odontogram();

-- El correo del perfil es el de la cuenta: no se edita desde la API
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.email := old.email;
    new.created_at := old.created_at;
    if not public.has_role(array['admin']::public.app_role[])
       and (new.role is distinct from old.role or new.active is distinct from old.active) then
      raise exception 'Solo un administrador puede cambiar roles o el estado de acceso';
    end if;
  end if;
  if old.role = 'admin' and old.active and (new.role <> 'admin' or not new.active) then
    -- Bloqueo: dos administradores no pueden desactivarse mutuamente a la vez
    perform 1 from public.profiles where role = 'admin' and active order by id for update;
    if (select count(*) from public.profiles where role = 'admin' and active and id <> old.id) = 0 then
      raise exception 'Debe existir al menos un administrador activo';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 5. PERMISOS DE LECTURA: el rol asistente no accede a información financiera
-- ---------------------------------------------------------------------
drop policy if exists trt_select on public.treatments;
create policy trt_select on public.treatments for select to authenticated
  using (public.has_role(array['admin', 'doctor', 'recepcionista']::public.app_role[]));
drop policy if exists itm_select on public.treatment_items;
create policy itm_select on public.treatment_items for select to authenticated
  using (public.has_role(array['admin', 'doctor', 'recepcionista']::public.app_role[]));
drop policy if exists pay_select on public.payments;
create policy pay_select on public.payments for select to authenticated
  using (public.has_role(array['admin', 'doctor', 'recepcionista']::public.app_role[]));
do $$ begin
  if to_regclass('public.comprobantes_electronicos') is not null then
    drop policy if exists ce_select on public.comprobantes_electronicos;
    create policy ce_select on public.comprobantes_electronicos for select to authenticated
      using (public.has_role(array['admin', 'doctor', 'recepcionista']::public.app_role[]));
  end if;
end $$;

-- Cada archivo debe apuntar a la carpeta de su propio paciente
drop policy if exists files_insert on public.patient_files;
create policy files_insert on public.patient_files for insert to authenticated
  with check (public.has_role(array['admin', 'doctor', 'asistente']::public.app_role[])
              and storage_path like patient_id::text || '/%');
drop policy if exists files_update on public.patient_files;
create policy files_update on public.patient_files for update to authenticated
  using (public.has_role(array['admin', 'doctor']::public.app_role[]))
  with check (public.has_role(array['admin', 'doctor']::public.app_role[])
              and storage_path like patient_id::text || '/%');

-- El logo y el QR se siguen viendo por su URL pública; solo se impide listar el bucket
drop policy if exists branding_read on storage.objects;
create policy branding_read on storage.objects for select to authenticated
  using (bucket_id = 'branding' and public.has_role(array['admin']::public.app_role[]));

-- ---------------------------------------------------------------------
-- 6. DASHBOARD: importes en null para quien no ve finanzas; "por cobrar"
--    cuenta solo presupuestos aceptados (igual que Seguimiento → Cobranza)
-- ---------------------------------------------------------------------
create or replace function public.get_dashboard_stats()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_tz       text;
  v_open     time;
  v_close    time;
  v_today    date;
  v_month    timestamp;
  v_chairs   int;
  v_booked   numeric;
  v_capacity numeric;
  v_fin      boolean := public.has_role(array['admin', 'doctor', 'recepcionista']::public.app_role[]);
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;

  select timezone, open_time, close_time into v_tz, v_open, v_close from public.tenants_config where id = 1;
  v_today := (now() at time zone v_tz)::date;
  v_month := date_trunc('month', now() at time zone v_tz);

  select count(*) into v_chairs from public.chairs where active;
  select coalesce(sum(extract(epoch from (least(ends_at, starts_at + interval '12 hours') - starts_at)) / 60), 0)
    into v_booked
    from public.appointments
   where status <> 'cancelada' and (starts_at at time zone v_tz)::date = v_today;
  v_capacity := greatest(v_chairs, 1) * extract(epoch from (v_close - v_open)) / 60;

  return json_build_object(
    'appointments_today', (select count(*) from public.appointments
                            where status <> 'cancelada' and (starts_at at time zone v_tz)::date = v_today),
    'waiting_now',        (select count(*) from public.appointments
                            where status = 'en_espera' and (starts_at at time zone v_tz)::date = v_today),
    'attended_today',     (select count(*) from public.appointments
                            where status = 'atendida' and (starts_at at time zone v_tz)::date = v_today),
    'active_patients',    (select count(*) from public.patients where active),
    'new_patients_month', (select count(*) from public.patients where date_trunc('month', created_at at time zone v_tz) = v_month),
    'income_month',       case when v_fin then (select coalesce(sum(amount), 0) from public.payments
                            where date_trunc('month', paid_at at time zone v_tz) = v_month) end,
    'income_prev_month',  case when v_fin then (select coalesce(sum(amount), 0) from public.payments
                            where date_trunc('month', paid_at at time zone v_tz) = v_month - interval '1 month') end,
    'pending_balance',    case when v_fin then (select coalesce(sum(balance), 0) from public.treatments
                            where status in ('aprobado', 'en_curso', 'completado') and balance > 0) end,
    'occupancy_rate',     round(least(v_booked / nullif(v_capacity, 0), 1) * 100, 1)
  );
end $$;

create or replace function public.get_dashboard_series(p_period text default 'week')
returns table (bucket date, income numeric, visits bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  v_tz   text;
  v_unit text;
  v_n    int;
  v_fin  boolean := public.has_role(array['admin', 'doctor', 'recepcionista']::public.app_role[]);
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  select timezone into v_tz from public.tenants_config where id = 1;
  if p_period = 'month' then v_unit := 'month'; v_n := 6; else v_unit := 'week'; v_n := 8; end if;

  return query
  with buckets as (
    select generate_series(
      date_trunc(v_unit, now() at time zone v_tz) - ((v_n - 1) || ' ' || v_unit)::interval,
      date_trunc(v_unit, now() at time zone v_tz),
      ('1 ' || v_unit)::interval
    )::date as b
  )
  select bk.b,
         case when v_fin then coalesce((select sum(p.amount) from public.payments p
                    where date_trunc(v_unit, p.paid_at at time zone v_tz)::date = bk.b), 0)::numeric end,
         (select count(*) from public.appointments a
           where a.status = 'atendida' and date_trunc(v_unit, a.starts_at at time zone v_tz)::date = bk.b)
    from buckets bk
   order by bk.b;
end $$;

-- ---------------------------------------------------------------------
-- 7. AUDITORÍA de cambios en ítems y en datos de archivos
-- ---------------------------------------------------------------------
drop trigger if exists audit_treatment_items_upd on public.treatment_items;
create trigger audit_treatment_items_upd after update on public.treatment_items
  for each row when (old.* is distinct from new.*) execute function public.audit_trigger();
drop trigger if exists audit_treatment_items_del on public.treatment_items;
create trigger audit_treatment_items_del after delete on public.treatment_items
  for each row execute function public.audit_trigger();
drop trigger if exists audit_patient_files on public.patient_files;
create trigger audit_patient_files after insert or update or delete on public.patient_files
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- 8. FUNCIONES: sin acceso anónimo; las de trigger no se llaman por la API
-- ---------------------------------------------------------------------
alter function public.set_updated_at() set search_path = public;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as firma, p.prorettype = 'trigger'::regtype as es_trigger
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f.firma);
    if f.es_trigger then
      execute format('revoke execute on function %s from authenticated', f.firma);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.firma);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
-- FIN ---------------------------------------------------------------------
