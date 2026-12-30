import { FunctionsHttpError } from '@supabase/supabase-js';
import { AppError, supabase } from '../lib/supabase';
import type { Surface, ToothCondition } from '../types';

export interface DictationResult {
  texto: string;
  hallazgos: {
    pieza: number;
    condicion: ToothCondition;
    superficies: Surface[];
    estado: 'en_tratamiento' | 'realizado' | 'no_indicado';
    fragmento: string;
  }[];
  no_interpretado: string[];
  /** Se transcribió el audio, pero falló la interpretación */
  aviso?: string;
}

const NOT_DEPLOYED =
  'La función "dictado-odontograma" no está desplegada en Supabase. Revisa la sección "Dictado por voz" del README.';

async function invoke(body: FormData | { texto: string }): Promise<DictationResult> {
  const { data, error } = await supabase.functions.invoke('dictado-odontograma', { body });
  if (!error) return data as DictationResult;
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response;
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    if (payload?.error) throw new AppError(payload.error);
    throw new AppError(res.status === 404 ? NOT_DEPLOYED : `Error del servidor (${res.status})`);
  }
  throw new AppError(`No se pudo contactar con el servicio de dictado. Revisa tu conexión. Si es la primera vez: ${NOT_DEPLOYED}`);
}

export function dictateAudio(audio: Blob): Promise<DictationResult> {
  const ext = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('audio', audio, `dictado.${ext}`);
  return invoke(form);
}

export const interpretText = (texto: string) => invoke({ texto });
