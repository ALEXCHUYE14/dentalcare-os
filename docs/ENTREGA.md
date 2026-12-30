# Entrega del sistema

Lista para el traspaso de DentalCare OS. El objetivo es que la clínica sea **dueña de las cuentas**, no solo usuaria.

## 1. Código fuente

- [ ] Repositorio completo de GitHub, con su historial
- [ ] Una copia en `.zip` como respaldo
- [ ] Comprobado que arranca siguiendo el [README](../README.md)

| Carpeta | Contenido |
|---|---|
| `src/` | Aplicación web |
| `supabase/schema.sql` y `supabase/migrations/` | Base de datos y permisos |
| `supabase/functions/` | Funciones del servidor |
| `supabase/scripts/` | Limpieza de datos de prueba |
| `scripts/` | Respaldo y restauración |
| `docs/` | Manual, respaldo y esta lista |

## 2. Documentación

- [ ] [Manual de usuario](MANUAL-USUARIO.md)
- [ ] [Instalación y arquitectura](../README.md)
- [ ] [Respaldo y restauración](RESPALDO.md)
- [ ] [Facturación electrónica](../FACTURACION-ELECTRONICA.md), si se contrata

## 3. Respaldo

- [ ] Respaldo completo hecho el día de la entrega
- [ ] Restauración comprobada con `--simular`
- [ ] Respaldo diario programado y una segunda copia fuera del equipo

## 4. Acceso administrativo

### Dentro del sistema
- [ ] **Configuración → Usuarios y roles → Nuevo usuario**, con el **correo real** de la persona responsable y rol **Administrador**
- [ ] Esa persona entra, cambia su contraseña y prueba **¿Olvidaste tu contraseña?**
- [ ] Desde su cuenta, desactiva la cuenta de administrador usada durante el desarrollo
- [ ] En Supabase → Authentication → Sign In / Providers, registro público desactivado

### Cuentas de los servicios

| Servicio | Para qué | Traspaso |
|---|---|---|
| Supabase | Base de datos, cuentas y archivos | Invitar a la clínica como **Owner** de la organización y, cuando acepte, retirar al desarrollador |
| Vercel | Publicación de la web | Transferir el proyecto a la cuenta de la clínica |
| GitHub | Código fuente | Transferir el repositorio; volver a conectarlo en Vercel |
| Dominio | Dirección web, si tiene una propia | Registrado a nombre de la clínica |
| Groq (u OpenAI) | Dictado por voz (opcional). Groq tiene plan gratuito con límites; OpenAI es de pago por uso | Clave de la cuenta de la clínica en los secretos de Supabase |

### Después del traspaso, cambiar las claves
- [ ] Contraseña de la base de datos
- [ ] Clave secreta de Supabase
- [ ] Clave de Groq u OpenAI
- [ ] Verificación en dos pasos en todas las cuentas

Las contraseñas se entregan en persona o con un gestor de contraseñas, nunca dentro del código ni por chat.

## 5. Antes de empezar con pacientes reales

- [ ] Datos de prueba eliminados con `supabase/scripts/limpiar_datos_prueba.sql`
- [ ] Nombre, RUC, logo, horarios, sillones y precios configurados
- [ ] Prueba completa: paciente, cita, presupuesto, abono, impresión y foto

## 6. Qué depende de terceros

- **Facturación electrónica SUNAT:** este código incluye la conexión, pero emite a través de **MAFC Facturación**, un sistema aparte que no forma parte de este repositorio. Está desactivada; sin ella el sistema funciona igual, con recibos internos.
- **Dictado por voz:** necesita una cuenta de Groq (plan gratuito con límites, que puede cambiar) o de OpenAI con crédito. El audio se procesa en ese servicio externo: inclúyelo en el consentimiento del paciente.
- **Supabase y Vercel:** sus planes gratuitos tienen límites y condiciones de uso. Revisa si corresponde un plan de pago para uso comercial.

## 7. Conformidad

| | Nombre | Firma | Fecha |
|---|---|---|---|
| Entrega | | | |
| Recibe | | | |
