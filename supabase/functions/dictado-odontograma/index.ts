// DentalCare OS · Edge Function "dictado-odontograma"
// Convierte el dictado del doctor en hallazgos PROPUESTOS. No escribe en la base de datos:
// el doctor los revisa y los guarda desde el odontograma con sus propios permisos.
//
// Entrada: multipart con "audio", o JSON { texto } para volver a interpretar una transcripción corregida.
// Secreto: GROQ_API_KEY (tiene prioridad) u OPENAI_API_KEY. Basta con uno; nunca se pasa de un
// proveedor al otro por su cuenta, porque el dictado iría a una empresa distinta de la elegida.
// Opcionales: GROQ_MODELO_AUDIO, GROQ_MODELO_TEXTO, OPENAI_MODELO_AUDIO, OPENAI_MODELO_TEXTO
// Despliegue:  supabase functions deploy dictado-odontograma --no-verify-jwt
// (el JWT se valida dentro de la función con auth.getUser)

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { CONTEXTO_AUDIO, ESQUEMA, INSTRUCCIONES, TERMINOS, leerRespuesta, leerRespuestaChat, textoConVoz, validar } from './interpretacion.ts';

const MAX_AUDIO = 8 * 1024 * 1024;
const MAX_TEXTO = 4000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const fail = (error: string, status = 400) => json({ error }, status);

class ErrorIA extends Error {}

interface Proveedor {
  nombre: 'Groq' | 'OpenAI';
  base: string;
  apiKey: string;
}

function elegirProveedor(): Proveedor | null {
  const groq = Deno.env.get('GROQ_API_KEY')?.trim();
  if (groq) return { nombre: 'Groq', base: 'https://api.groq.com/openai/v1', apiKey: groq };
  const openai = Deno.env.get('OPENAI_API_KEY')?.trim();
  if (openai) return { nombre: 'OpenAI', base: 'https://api.openai.com/v1', apiKey: openai };
  return null;
}

async function llamar(p: Proveedor, ruta: string, body: BodyInit, headers: Record<string, string> = {}) {
  let res: Response;
  try {
    res = await fetch(`${p.base}/${ruta}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p.apiKey}`, ...headers },
      body,
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new ErrorIA('El servicio de IA no respondió. Inténtalo de nuevo.');
  }
  if (res.ok) return await res.json();

  // Solo el código del error: el cuerpo podría repetir contenido clínico
  const detalle = await res.json().catch(() => null);
  console.error(p.nombre, ruta, res.status, detalle?.error?.code ?? detalle?.error?.type ?? '');
  if (res.status === 401 || res.status === 403) throw new ErrorIA(`La clave de ${p.nombre} no es válida o no tiene permisos.`);
  if (res.status === 429) {
    throw new ErrorIA(
      p.nombre === 'Groq'
        ? 'Se alcanzó el límite de uso de Groq. Espera un minuto y vuelve a intentarlo; si continúa, se agotó el límite del día.'
        : 'Se alcanzó el límite de uso o el saldo de OpenAI. Revisa la cuenta.',
    );
  }
  throw new ErrorIA('El servicio de IA no pudo procesar el dictado. Inténtalo de nuevo.');
}

async function transcribir(audio: File, p: Proveedor): Promise<string> {
  const form = new FormData();
  form.append('file', audio, audio.name || 'dictado.webm');
  if (p.nombre === 'Groq') {
    form.append('model', Deno.env.get('GROQ_MODELO_AUDIO') || 'whisper-large-v3');
    form.append('prompt', `${CONTEXTO_AUDIO} ${TERMINOS.join(', ')}.`);
    form.append('language', 'es');
    form.append('temperature', '0');
    form.append('response_format', 'verbose_json');
    return textoConVoz(await llamar(p, 'audio/transcriptions', form));
  }
  form.append('model', Deno.env.get('OPENAI_MODELO_AUDIO') || 'gpt-transcribe');
  form.append('prompt', CONTEXTO_AUDIO);
  form.append('languages[]', 'es');
  for (const t of TERMINOS) form.append('keywords[]', t);
  const r = await llamar(p, 'audio/transcriptions', form);
  return typeof r?.text === 'string' ? r.text.trim() : '';
}

async function interpretar(texto: string, p: Proveedor) {
  const bruto = p.nombre === 'Groq' ? await interpretarGroq(texto, p) : await interpretarOpenAI(texto, p);
  if (!bruto) throw new ErrorIA('No se pudo interpretar el dictado. Inténtalo de nuevo.');
  return validar(bruto);
}

async function interpretarGroq(texto: string, p: Proveedor) {
  const r = await llamar(
    p,
    'chat/completions',
    JSON.stringify({
      model: Deno.env.get('GROQ_MODELO_TEXTO') || 'openai/gpt-oss-120b',
      reasoning_effort: 'low',
      temperature: 0,
      messages: [
        { role: 'system', content: INSTRUCCIONES },
        { role: 'user', content: texto },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'odontograma', strict: true, schema: ESQUEMA } },
    }),
    { 'Content-Type': 'application/json' },
  );
  return leerRespuestaChat(r);
}

async function interpretarOpenAI(texto: string, p: Proveedor) {
  const r = await llamar(
    p,
    'responses',
    JSON.stringify({
      model: Deno.env.get('OPENAI_MODELO_TEXTO') || 'gpt-6.1-terra',
      store: false,
      reasoning: { effort: 'low' },
      input: [
        { role: 'system', content: INSTRUCCIONES },
        { role: 'user', content: texto },
      ],
      text: { format: { type: 'json_schema', name: 'odontograma', strict: true, schema: ESQUEMA } },
    }),
    { 'Content-Type': 'application/json' },
  );
  return leerRespuesta(r);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('Método no permitido', 405);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return fail('La función no tiene configuradas las variables de Supabase', 500);

  // 1) Mismos roles que pueden editar el odontograma (política odo_write)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return fail('No autenticado', 401);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth.user) return fail('Sesión inválida o expirada. Vuelve a iniciar sesión.', 401);
  const { data: caller } = await admin.from('profiles').select('role, active').eq('id', auth.user.id).maybeSingle();
  if (!caller?.active || !['admin', 'doctor'].includes(caller.role)) {
    return fail('Solo un doctor o administrador activo puede dictar en el odontograma', 403);
  }

  const proveedor = elegirProveedor();
  if (!proveedor) return fail('Falta configurar GROQ_API_KEY en los secretos de Supabase', 500);

  // 2) Audio nuevo o texto corregido
  if (Number(req.headers.get('content-length') ?? 0) > MAX_AUDIO + 100_000) return fail('El audio es demasiado largo', 413);
  let audio: File | null = null;
  let texto = '';
  try {
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
      const f = (await req.formData()).get('audio');
      if (f instanceof File) audio = f;
    } else {
      const body = await req.json();
      if (typeof body?.texto === 'string') texto = body.texto.trim();
    }
  } catch {
    return fail('Solicitud inválida');
  }
  if (audio && audio.size > MAX_AUDIO) return fail('El audio es demasiado largo', 413);
  if (!audio?.size && !texto) return fail('No se recibió ningún dictado');

  // 3) Transcribir e interpretar
  try {
    if (audio) texto = await transcribir(audio, proveedor);
    if (!texto) return fail('No se escuchó ningún dictado. Acércate al micrófono e inténtalo de nuevo.', 422);
    if (texto.length > MAX_TEXTO) return fail('El dictado es demasiado largo. Divídelo en partes.', 413);
    // Si falla la interpretación se conserva la transcripción para no obligar a dictar otra vez
    try {
      return json({ texto, ...(await interpretar(texto, proveedor)) });
    } catch (e) {
      if (!(e instanceof ErrorIA)) console.error('interpretar', e instanceof Error ? e.name : 'error');
      const aviso = e instanceof ErrorIA ? e.message : 'No se pudo interpretar el dictado. Inténtalo de nuevo.';
      return json({ texto, hallazgos: [], no_interpretado: [], aviso });
    }
  } catch (e) {
    if (e instanceof ErrorIA) return fail(e.message, 502);
    console.error('dictado', e instanceof Error ? e.name : 'error');
    return fail('Error interno al procesar el dictado', 500);
  }
});
