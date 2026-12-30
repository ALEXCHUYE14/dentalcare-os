# Respaldo y restauración

Hay dos formas de guardar una copia. Conviene usar las dos.

| | Copia desde la web | Respaldo completo |
|---|---|---|
| Quién la hace | El administrador, con un botón | Quien administra el sistema, en una computadora con el código |
| Pacientes, citas, pagos, auditoría… | Sí | Sí |
| Radiografías, fotos y logo | No | Sí |
| Cuentas de acceso y contraseñas (cifradas) | No | Sí |
| Sirve para recuperar en un proyecto nuevo | No | Sí |

El plan gratuito de Supabase **no incluye copias automáticas**: si no haces estos respaldos, no hay de dónde recuperar.

**Frecuencia recomendada:** respaldo completo cada día de atención, con una segunda copia fuera del equipo (disco externo o nube privada). Haz uno siempre antes de actualizar el sistema.

> Estos archivos contienen datos de salud. Guárdalos en un disco cifrado (por ejemplo, con BitLocker), con acceso restringido. Nunca los subas a GitHub.

## Copia desde la web

**Configuración → Respaldo → Descargar copia.** Se descarga un archivo `dentalcare-datos-….json`.

## Respaldo completo

### Preparación (una sola vez)
1. Instala [Node.js](https://nodejs.org) 22 o superior.
2. En la carpeta del proyecto ejecuta `npm install`.
3. Copia `.env.respaldo.example` con el nombre `.env.respaldo` y complétalo:
   - `RESPALDO_DB_URL`: Supabase → **Connect** → **Session pooler**. Reemplaza `[YOUR-PASSWORD]` por la contraseña de la base de datos.
   - `RESPALDO_SUPABASE_URL`: la dirección del proyecto.
   - `RESPALDO_SECRET_KEY`: Supabase → **Project Settings → API Keys → Secret key**.

Ese archivo da acceso total al sistema. Solo debe estar en la computadora que hace los respaldos.

### Hacer un respaldo
```bash
npm run respaldo
npm run respaldo -- --destino="E:\Respaldos"
```
Crea una carpeta `respaldo-AAAA-MM-DD_HHMMSS`. Solo lee: no cambia nada en el sistema. Si algo falla, avisa y la carpeta termina en `.incompleto`: ese respaldo no sirve, repítelo.

### Automatizarlo en Windows
1. Abre **Programador de tareas → Crear tarea básica** y elige **Diariamente**.
2. Acción **Iniciar un programa**:
   - Programa: `npm.cmd`
   - Argumentos: `run respaldo`
   - Iniciar en: la carpeta del proyecto
3. Revisa una vez por semana que aparezcan carpetas nuevas sin `.incompleto`.

Los respaldos antiguos no se borran solos; elimina los que ya no necesites.

## Restaurar

La base se restaura completa o no cambia nada. Los archivos se comprueban antes de empezar.

### Probar sin cambiar nada
```bash
npm run restaurar -- "respaldos/respaldo-AAAA-MM-DD_HHMMSS" --simular
```
Haz esta prueba cada cierto tiempo. Si el sistema ya tiene pacientes, agrega también `--reemplazar`; con `--simular` no se guarda nada.

### En un proyecto nuevo de Supabase
1. Crea el proyecto y ejecuta `supabase/schema.sql` y todas las migraciones, en orden. **No registres ninguna cuenta todavía.**
2. Pon los datos del proyecto **nuevo** en `.env.respaldo`.
3. Ejecuta el comando con `--simular` y luego sin él.
4. Despliega las funciones y actualiza las variables en Vercel, como indica el [README](../README.md).

El personal entra con sus mismas contraseñas.

### En el mismo proyecto
Haz primero un respaldo de cómo está ahora y después:
```bash
npm run restaurar -- "respaldos/respaldo-AAAA-MM-DD_HHMMSS" --reemplazar
```
**`--reemplazar` borra lo actual** y pone lo del respaldo: se pierde lo registrado después de esa fecha. Antes de empezar, el comando muestra el proyecto de destino; compruébalo con `--simular`.
