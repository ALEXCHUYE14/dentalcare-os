import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Contrast, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { errorMessage } from '../../lib/supabase';
import { getFileUrl } from '../../services/files';
import type { PatientFile } from '../../types';
import { FILE_CATEGORIES } from '../../utils/constants';
import { cn, fmtDate } from '../../utils/format';
import { Button } from '../ui/Button';
import { ErrorBox, Spinner } from '../ui/Feedback';
import { Select } from '../ui/Field';
import { Modal } from '../ui/Modal';

const fileLabel = (f: PatientFile) => f.description || f.file_name;

function Pane({ file, filter, zoom }: { file: PatientFile; filter: string; zoom: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fileRef = useRef(file);
  fileRef.current = file;

  useEffect(() => {
    let alive = true;
    setUrl(null);
    setError(null);
    getFileUrl(fileRef.current).then(
      (u) => alive && setUrl(u),
      (e) => alive && setError(errorMessage(e)),
    );
    return () => {
      alive = false;
    };
  }, [file.id, attempt]);

  return (
    <figure className="min-w-0 flex-1">
      <div className="flex h-[55dvh] overflow-auto rounded-lg bg-slate-950">
        {error ? (
          <div className="m-auto p-4">
            <ErrorBox message={error} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : url ? (
          <img
            src={url}
            alt={fileLabel(file)}
            draggable={false}
            onError={() => setError('No se pudo cargar la imagen.')}
            className={cn('m-auto', zoom === 1 ? 'max-h-full max-w-full object-contain' : 'max-w-none')}
            style={{ filter, width: zoom === 1 ? undefined : `${zoom * 100}%` }}
          />
        ) : (
          <div className="m-auto">
            <Spinner />
          </div>
        )}
      </div>
      <figcaption className="mt-1.5 truncate text-xs text-slate-500">
        {fmtDate(file.created_at)} · {FILE_CATEGORIES[file.category]} · {fileLabel(file)}
      </figcaption>
    </figure>
  );
}

/** Visor de radiografías y fotos: zoom, brillo, contraste, negativo y comparación lado a lado. No altera el archivo original. */
export function ImageViewer({ images, fileId, onSelect, onClose }: { images: PatientFile[]; fileId: string | null; onSelect: (id: string) => void; onClose: () => void }) {
  const [zoom, setZoom] = useState(1);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [invert, setInvert] = useState(false);
  const [compareId, setCompareId] = useState('');

  const reset = () => {
    setZoom(1);
    setBrightness(100);
    setContrast(100);
    setInvert(false);
  };
  useEffect(reset, [fileId]);
  useEffect(() => {
    if (!fileId) setCompareId('');
  }, [fileId]);

  const index = images.findIndex((f) => f.id === fileId);
  const file = images[index];
  if (!file) return null;
  const other = images.find((f) => f.id === compareId && f.id !== file.id);
  const filter = `brightness(${brightness}%) contrast(${contrast}%)${invert ? ' invert(1)' : ''}`;

  return (
    <Modal open onClose={onClose} size="xl" title={fileLabel(file)} subtitle={`Imagen ${index + 1} de ${images.length}`}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="secondary" disabled={index === 0} onClick={() => onSelect(images[index - 1].id)} aria-label="Imagen anterior">
            <ChevronLeft />
          </Button>
          <Button size="icon-sm" variant="secondary" disabled={index === images.length - 1} onClick={() => onSelect(images[index + 1].id)} aria-label="Imagen siguiente">
            <ChevronRight />
          </Button>
          <Button size="icon-sm" variant="secondary" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Alejar">
            <ZoomOut />
          </Button>
          <span className="w-11 text-center text-xs tabular-nums text-slate-500">{zoom * 100}%</span>
          <Button size="icon-sm" variant="secondary" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Acercar">
            <ZoomIn />
          </Button>
          <Button size="sm" variant={invert ? 'primary' : 'secondary'} icon={<Contrast />} aria-pressed={invert} onClick={() => setInvert((v) => !v)}>
            Negativo
          </Button>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Brillo
            <input type="range" min={40} max={200} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-24" />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Contraste
            <input type="range" min={40} max={250} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-24" />
          </label>
          <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={reset}>
            Restablecer
          </Button>
        </div>
        {images.length > 1 && (
          <Select value={other?.id ?? ''} onChange={(e) => setCompareId(e.target.value)} aria-label="Comparar con otra imagen">
            <option value="">Comparar con otra imagen…</option>
            {images
              .filter((f) => f.id !== file.id)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {fmtDate(f.created_at)} · {FILE_CATEGORIES[f.category]} · {fileLabel(f)}
                </option>
              ))}
          </Select>
        )}
        <div className="flex flex-col gap-3 md:flex-row">
          <Pane file={file} filter={filter} zoom={zoom} />
          {other && <Pane file={other} filter={filter} zoom={zoom} />}
        </div>
      </div>
    </Modal>
  );
}
