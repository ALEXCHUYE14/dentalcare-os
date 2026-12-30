-- =====================================================================
--  DentalCare OS · Limpieza de datos de prueba
--
--  ⚠ BORRA TODOS los pacientes y todos los movimientos. No se puede deshacer.
--    Úsalo solo ANTES de empezar a trabajar con pacientes reales.
--
--  SE BORRA:    pacientes, odontogramas, notas, recetas y documentos, registro de
--               fotos y radiografías, citas, presupuestos, pagos, gastos, caja,
--               laboratorio, inventario y auditoría.
--  SE CONSERVA: usuarios y roles, datos de la clínica, sillones y procedimientos.
--
--  Si existe algún comprobante electrónico (SUNAT), se detiene sin borrar nada.
--  Los números de presupuesto, recibo, documento y laboratorio vuelven a empezar en 1.
--  Ejecutar en: Supabase Dashboard → SQL Editor (todo el archivo de una vez).
-- =====================================================================
do $$
declare
  v_max_pacientes constant int := 10;  -- freno: con más pacientes que esto, no borra nada
  v_pacientes int;
begin
  select count(*) into v_pacientes from public.patients;
  if v_pacientes > v_max_pacientes then
    raise exception 'No se borró nada: hay % pacientes y el límite de seguridad es %. Revisa que no sean pacientes reales.',
      v_pacientes, v_max_pacientes;
  end if;

  if exists (select 1 from public.comprobantes_electronicos) then
    raise exception 'No se borró nada: hay comprobantes electrónicos emitidos. Revísalos antes de limpiar.';
  end if;

  -- Sin CASCADE a propósito: si otra tabla dependiera de estas, falla y no borra nada
  truncate table
    public.comprobantes_electronicos,
    public.payments,
    public.treatment_items,
    public.treatments,
    public.clinical_documents,
    public.patient_files,
    public.lab_orders,
    public.clinical_notes,
    public.appointments,
    public.odontogram_records,
    public.patients,
    public.expenses,
    public.cash_sessions,
    public.inventory_movements,
    public.inventory_items,
    public.audit_log
  restart identity;
end $$;

-- Comprobación: los seis primeros deben salir en 0
select (select count(*) from public.patients)      as pacientes,
       (select count(*) from public.appointments)  as citas,
       (select count(*) from public.treatments)    as presupuestos,
       (select count(*) from public.payments)      as pagos,
       (select count(*) from public.patient_files) as archivos,
       (select count(*) from public.cash_sessions) as cajas,
       (select count(*) from public.profiles)      as usuarios_conservados,
       (select count(*) from public.procedures)    as procedimientos_conservados,
       (select count(*) from public.chairs)        as sillones_conservados;
