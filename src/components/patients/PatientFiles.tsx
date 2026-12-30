import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, FileImage, FileText, FolderOpen, Pencil, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { errorMessage } from '../../lib/supabase';
import { deletePatientFile, getFileUrl, getThumbUrls, listPatientFiles, updatePatientFile, uploadPatientFile } from '../../services/files';
import type { FileCategory, PatientFile } from '../../types';
import { FILE_CATEGORIES } from '../../utils/constants';
import { cn, fmtDateTime } from '../../utils/format';
import { formatBytes } from '../../utils/image';
import { Button } from '../ui/Button';
import { ConfirmDialog, EmptyState, ErrorBox, LoadingBlock } from '../ui/Feedback';
import { Field, Input, Select } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Badge, Card, CardHeader } from '../ui/Primitives';
import { ImageViewer } from './ImageViewer';

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

function EditFileModal({ file, onClose, onSaved }: { file: PatientFile; onClose: () => void; onSaved: (f: PatientFile) => void }) {
  const toast = useToast();
  const [category, setCategory] = useState(file.category);
  const [description, setDescription] = useState(file.description ?? '');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      onSaved(await updatePatientFile(file.id, { category, description }));
      toast.success('Archivo actualizado');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      size="sm"
      title="Editar archivo"
      subtitle={file.file_name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={save} loading={saving}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Categoría">
          <Select value={category} onChange={(e) => setCategory(e.target.value as FileCategory)}>
            {(Object.keys(FILE_CATEGORIES) as FileCategory[]).map((c) => (
              <option key={c} value={c}>
                {FILE_CATEGORIES[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Descripción">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}

/** Radiografías, fotografías clínicas y documentos del paciente (Storage privado). */
export function PatientFiles({ patientId }: { patientId: string }) {
  const toast = useToast();
  const { can } = useAuth();
  const canView = can(['admin', 'doctor', 'asistente']);
  const canDelete = can(['admin', 'doctor']);
  const { data, loading, error, reload, setData } = useAsync(() => (canView ? listPatientFiles(patientId) : Promise.resolve([])), [patientId, canView]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<FileCategory>('radiografia');
  const [description, setDescription] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toDelete, setToDelete] = useState<PatientFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState<FileCategory | ''>('');
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<PatientFile | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  // Solo se piden las miniaturas que faltan (al subir un archivo no se recargan todas)
  const requested = useRef(new Set<string>());
  useEffect(() => {
    const missing = (data ?? []).filter((f) => !requested.current.has(f.id));
    if (!missing.length) return;
    missing.forEach((f) => requested.current.add(f.id));
    getThumbUrls(missing).then(
      (m) => setThumbs((cur) => ({ ...cur, ...m })),
      () => undefined, // sin miniatura se muestra el icono
    );
  }, [data]);

  const rows = useMemo(() => (data ?? []).filter((f) => !filter || f.category === filter), [data, filter]);
  const images = useMemo(() => rows.filter((f) => f.mime_type?.startsWith('image/')), [rows]);

  if (!canView) {
    return <EmptyState icon={<FolderOpen />} title="Acceso restringido" description="Los archivos clínicos solo son visibles para el personal clínico." />;
  }

  const upload = async (list: FileList | File[] | null | undefined) => {
    const files = Array.from(list ?? []);
    if (!files.length || progress) return;
    setProgress({ done: 0, total: files.length });
    let ok = 0;
    for (const f of files) {
      try {
        const saved = await uploadPatientFile(patientId, f, { category, description: description || null });
        setData((cur) => [saved, ...(cur ?? [])]);
        ok++;
      } catch (e) {
        toast.error(`${f.name}: ${errorMessage(e)}`);
      }
      setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
    setProgress(null);
    setDescription('');
    if (inputRef.current) inputRef.current.value = '';
    if (ok) toast.success(ok === 1 ? 'Archivo subido' : `${ok} archivos subidos`);
  };

  const view = async (f: PatientFile) => {
    if (f.mime_type?.startsWith('image/')) return setViewing(f.id);
    // Se abre la pestaña de inmediato (dentro del clic) para que el navegador no la bloquee
    const w = window.open('', '_blank');
    if (w) w.opener = null;
    try {
      const url = await getFileUrl(f);
      if (w) w.location.href = url;
      else window.location.assign(url);
    } catch (e) {
      w?.close();
      toast.error(errorMessage(e));
    }
  };

  const download = async (f: PatientFile) => {
    try {
      const a = document.createElement('a');
      a.href = await getFileUrl(f, true);
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deletePatientFile(toDelete);
      setData((cur) => (cur ?? []).filter((x) => x.id !== toDelete.id));
      toast.success('Archivo eliminado');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  };

  return (
    <Card>
      <CardHeader title="Radiografías, fotos y archivos" subtitle="JPG, PNG, WEBP o PDF · máx. 10 MB · las imágenes grandes se optimizan al subir" icon={<FolderOpen />} />

      <div
        className={cn(
          'flex flex-col gap-2 border-b border-dashed border-slate-200 p-4 transition sm:flex-row sm:items-center',
          dragging && 'bg-sky-50',
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void upload(e.dataTransfer.files);
        }}
      >
        <Select className="sm:w-48" value={category} onChange={(e) => setCategory(e.target.value as FileCategory)} aria-label="Categoría">
          {(Object.keys(FILE_CATEGORIES) as FileCategory[]).map((c) => (
            <option key={c} value={c}>
              {FILE_CATEGORIES[c]}
            </option>
          ))}
        </Select>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descripción (opcional): periapical pieza 36…" maxLength={200} />
        <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => void upload(e.target.files)} />
        <Button icon={<Upload />} loading={!!progress} onClick={() => inputRef.current?.click()}>
          {progress ? `Subiendo ${progress.done + 1}/${progress.total}` : 'Subir archivos'}
        </Button>
      </div>

      {!!data?.length && (
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
          <Select className="h-9 w-52 text-xs" value={filter} onChange={(e) => setFilter(e.target.value as FileCategory | '')} aria-label="Mostrar categoría">
            <option value="">Mostrar todos ({data.length})</option>
            {(Object.keys(FILE_CATEGORIES) as FileCategory[]).map((c) => (
              <option key={c} value={c}>
                {FILE_CATEGORIES[c]} ({data.filter((f) => f.category === c).length})
              </option>
            ))}
          </Select>
        </div>
      )}

      {loading && !data ? (
        <LoadingBlock />
      ) : error ? (
        <div className="p-4">
          <ErrorBox message={error} onRetry={() => void reload()} />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<FileImage />} title={filter ? 'Sin archivos en esta categoría' : 'Sin archivos'} description="Arrastra aquí radiografías, fotografías o PDFs, o usa el botón “Subir archivos”." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((f) => {
            const isPdf = f.mime_type === 'application/pdf';
            return (
              <li key={f.id} className="flex items-center gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => void view(f)}
                  aria-label={`Abrir ${f.description || f.file_name}`}
                  className={cn(
                    'flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg',
                    isPdf ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600',
                  )}
                >
                  {thumbs[f.id] ? (
                    <img
                      src={thumbs[f.id]}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={() => setThumbs(({ [f.id]: _broken, ...rest }) => rest)}
                    />
                  ) : isPdf ? (
                    <FileText className="h-5 w-5" />
                  ) : (
                    <FileImage className="h-5 w-5" />
                  )}
                </button>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void view(f)}>
                  <p className="truncate text-sm font-medium hover:text-sky-700">{f.description || f.file_name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {f.description ? `${f.file_name} · ` : ''}
                    {fmtDateTime(f.created_at)} · {formatBytes(f.size_bytes)}
                  </p>
                </button>
                <Badge tone={f.category === 'radiografia' ? 'violet' : 'slate'} className="hidden sm:inline-flex">
                  {FILE_CATEGORIES[f.category]}
                </Badge>
                <Button size="icon-sm" variant="ghost" onClick={() => void view(f)} aria-label="Ver">
                  <Eye />
                </Button>
                <Button size="icon-sm" variant="ghost" onClick={() => void download(f)} aria-label="Descargar">
                  <Download />
                </Button>
                {canDelete && (
                  <Button size="icon-sm" variant="ghost" onClick={() => setEditing(f)} aria-label="Editar">
                    <Pencil />
                  </Button>
                )}
                {canDelete && (
                  <Button size="icon-sm" variant="ghost" className="text-slate-400 hover:text-rose-600" onClick={() => setToDelete(f)} aria-label="Eliminar">
                    <Trash2 />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ImageViewer images={images} fileId={viewing} onSelect={setViewing} onClose={() => setViewing(null)} />
      {editing && (
        <EditFileModal
          key={editing.id}
          file={editing}
          onClose={() => setEditing(null)}
          onSaved={(f) => setData((cur) => (cur ?? []).map((x) => (x.id === f.id ? f : x)))}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        title="Eliminar archivo"
        message={`Se eliminará definitivamente “${toDelete?.file_name ?? ''}”.`}
        danger
        confirmLabel="Eliminar"
        loading={deleting}
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
    </Card>
  );
}
