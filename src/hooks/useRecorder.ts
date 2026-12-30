import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_SECONDS = 120;

const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

function micError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'El navegador bloqueó el micrófono. Permite su uso desde el candado de la barra de direcciones.';
  if (name === 'NotFoundError') return 'No se encontró ningún micrófono conectado.';
  if (name === 'NotReadableError') return 'Otra aplicación está usando el micrófono.';
  return 'No se pudo iniciar la grabación.';
}

/** Graba el micrófono; `onDone` recibe el audio al detenerse. Al desmontar se descarta y se libera el micrófono. */
export function useRecorder(onDone: (audio: Blob) => void, onError: (message: string) => void) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(true);
  const callbacks = useRef({ onDone, onError });
  callbacks.current = { onDone, onError };

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
    };
  }, [stop]);

  useEffect(() => {
    if (state !== 'recording') return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [state, stop]);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      callbacks.current.onError('Este navegador no permite grabar audio. Usa una versión reciente y abre el sistema con https.');
      return;
    }
    setState('starting');
    setSeconds(0);
    let stream: MediaStream | null = null;
    const release = () => stream?.getTracks().forEach((t) => t.stop());
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!mounted.current) return release();
      const mimeType = MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        release();
        if (!mounted.current) return;
        setState('idle');
        callbacks.current.onDone(new Blob(chunks, { type: rec.mimeType || mimeType }));
      };
      recorder.current = rec;
      rec.start();
      setState('recording');
    } catch (e) {
      release();
      if (!mounted.current) return;
      setState('idle');
      callbacks.current.onError(micError(e));
    }
  };

  return { state, seconds, start, stop };
}
