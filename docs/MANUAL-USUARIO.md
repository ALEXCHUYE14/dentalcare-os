# Manual de usuario · DentalCare OS

Guía para el personal de la clínica. Funciona en computadora, tableta y celular desde el navegador.

## 1. Entrar al sistema

1. Abre la dirección web de la clínica.
2. Escribe tu correo y tu contraseña y pulsa **Ingresar**.
3. La primera vez, cambia tu contraseña temporal en **Configuración → Mi perfil → Actualizar contraseña** (mínimo 8 caracteres).

Si la olvidaste, usa **¿Olvidaste tu contraseña?** o pide al administrador que la restablezca.

## 2. Qué puede hacer cada rol

| | Administrador | Doctor | Recepcionista | Asistente |
|---|:-:|:-:|:-:|:-:|
| Agenda | Sí | Sí | Sí | Sí |
| Registrar y editar pacientes | Sí | Sí | Sí | No |
| Notas clínicas y recetas | Sí | Sí | No | Solo ver |
| Marcar en el odontograma | Sí | Sí | Solo ver | Solo ver |
| Radiografías y fotos | Sí | Sí | No | Ver y subir |
| Historial de tratamientos (sin precios) | Sí | Sí | Sí | Ver, sin marcar |
| Presupuestos | Sí | Sí | Sí | No |
| Cobrar | Sí | No | Sí | No |
| Anular pagos | Sí | No | No | No |
| Caja y gastos | Sí | No | Sí | No |
| Entradas y salidas de inventario | Sí | Sí | Sí | Sí |
| Crear y editar materiales | Sí | Sí | No | Sí |
| Reportes, usuarios, auditoría y respaldo | Sí | No | No | No |

## 3. El día a día

### Agenda
- **Agenda clínica** tiene vistas de día, semana y mes, con filtros por doctor, sillón y tratamiento.
- Para una cita nueva pulsa **Nueva cita** o haz clic en el horario libre.
- El sistema no permite dos citas a la misma hora en el mismo sillón o con el mismo doctor.
- Estados: Programada → Confirmada → En espera → Atendida, o Cancelada.

### Pacientes
- **Pacientes → Nuevo paciente**. Los campos con * son obligatorios.
- Registra siempre las **alergias críticas** y las **alertas médicas**: aparecen destacadas en el expediente.
- Los pacientes no se borran: se **archivan** y se pueden reactivar.

### Expediente del paciente

| Pestaña | Para qué sirve |
|---|---|
| Ficha | Datos personales y antecedentes médicos |
| Odontograma | Estado de cada pieza y superficie. Cada diente se ve de frente (corona, raíces y encía) y desde arriba. Para marcar una superficie, elige la herramienta y toca su zona en la vista de arriba; tocar la corona de frente marca la cara vestibular |
| Historial clínico | Evolución de cada sesión, con **Registrar evolución** |
| Tratamientos | Lo realizado y lo pendiente, con fecha y quién lo registró |
| Recetas y documentos | Recetas, consentimientos, indicaciones, constancias y referencias |
| Radiografías y fotos | Imágenes y PDF de hasta 10 MB; el visor permite acercar y comparar |
| Presupuestos | Planes de tratamiento y saldos |
| Citas | Todas las citas del paciente |

Las recetas y documentos no se editan después de emitirlos. Si hay un error, emite uno nuevo.

### Presupuestos y cobros
1. En **Facturación y pagos** pulsa **Nuevo presupuesto**, elige el paciente y agrega los procedimientos.
2. Cuando el paciente acepte, cambia el estado a **Aprobado**. Solo los presupuestos aceptados cuentan como deuda.
3. Para cobrar, abre el presupuesto y pulsa **Registrar abono**. No se puede cobrar más que el saldo.
4. Imprime con **Presupuesto** o con el icono de impresora de cada pago.

El recibo es un documento interno. No reemplaza a la boleta o factura electrónica.

### Imprimir
En la vista previa elige **Ticket 80 mm** u **Hoja A4 / PDF**; el equipo recuerda tu elección. Para la tiquetera, en la ventana del navegador selecciona la impresora, papel de 80 mm y escala al 100 %. Los consentimientos salen siempre en A4.

### Caja y gastos
1. Al empezar, **Abrir caja** con el sencillo disponible.
2. Durante el día, registra los gastos con **Nuevo gasto**.
3. Al terminar, **Cerrar caja**: cuenta el efectivo y el sistema calcula si sobra o falta.

### Seguimiento
Recordatorios de citas, cobranza, controles pendientes y cumpleaños, con mensajes de WhatsApp ya escritos. El envío lo confirmas tú en WhatsApp.

### Laboratorio e inventario
- **Laboratorio → Nueva orden**: coronas, prótesis y otros trabajos, con aviso de entregas vencidas.
- **Inventario**: el stock solo cambia con entradas, salidas o ajustes, y avisa cuando queda poco.

## 4. Tareas del administrador

Todo está en **Configuración**.

- **Negocio:** nombre, RUC, dirección y teléfonos que salen en los documentos.
- **Marca y cobros:** logo, código QR de pago y cuentas bancarias.
- **Agenda y sillones:** horario de atención y sillones.
- **Procedimientos:** lista de precios.
- **Usuarios y roles:** pulsa **Nuevo usuario**, elige el rol y entrega la contraseña temporal en privado. Cuando alguien deje la clínica, apaga su **Acceso activo**; no borres la cuenta, así se conserva su firma en el historial.
- **Auditoría:** quién creó, modificó o eliminó cada dato.
- **Respaldo:** descarga una copia de los datos. Consulta [RESPALDO.md](RESPALDO.md).

**Reportes** muestra ingresos, gastos, utilidad y productividad por doctor, y se exporta a Excel.

## 5. Problemas frecuentes

| Problema | Solución |
|---|---|
| «Pendiente» al entrar | El administrador debe activar la cuenta en Usuarios y roles |
| No aparece un módulo | Tu rol no tiene acceso; consúltalo con el administrador |
| El ticket sale pequeño o borroso | Elige **Ticket 80 mm** y escala al 100 % |
| No deja agendar | El sillón o el doctor ya están ocupados en ese horario |
| No deja registrar un pago | El monto supera el saldo o el presupuesto está anulado |
| El dictado por voz no responde | Se alcanzó el límite gratuito (espera un minuto o hasta el día siguiente) o la clave del servicio no es válida |

## 6. Cuidado de los datos

- Cada persona usa su propia cuenta. No compartas contraseñas.
- Cierra sesión en equipos compartidos.
- No envíes historias clínicas ni copias de datos por chat.
