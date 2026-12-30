import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Mic, RefreshCw, Square, Trash2, TriangleAlert } from 'lucide-react';
import { MAX_SECONDS, useRecorder } from '../../hooks/useRecorder';
import { errorMessage } from '../../lib/supabase';
import { dictateAudio, interpretText, type DictationResult } from '../../services/dictation';
import type { OdontogramRecord, Surface, ToothCondition, ToothStatus } from '../../types';
import { planDictation, type DictationPlan, type Finding } from '../../utils/dictation';
import { cn } from '../../utils/format';
import {
  CONDITIONS,
  DECIDUOUS_LOWER,
  DECIDUOUS_UPPER,
  PERMANENT_LOWER,
  PERMANENT_UPPER,
  SURFACE_LABELS,
  TOOL_ORDER,
  TOOTH_STATUS,
  toothName,
} from '../../utils/teeth';
import { Button } from '../ui/Button';
import { Field, Select, Textarea } from '../ui/Field';
import { Modal } from '../ui/Modal';

const ALL_TEETH = [...PERMANENT_UPPER, ...PERMANENT_LOWER, ...DECIDUOUS_UPPER, ...DECIDUOUS_LOWER].sort((a, b) => a - b);
const SURFACES: Surface[] = ['O', 'M', 'D', 'V', 'L'];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Dictado del odontograma: grabar → revisar → aplicar. Nada se guarda hasta que el doctor confirma. */
export function VoiceDictation({
  patientId,
  records,
  defaultStatus,
  onApply,
  onClose,
}: {
  patientId: string;
  records: OdontogramRecord[];
  defaultStatus: ToothStatus;
  onApply: (plan: DictationPlan) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<'processing' | 'saving' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DictationResult | null>(null);
  const [text, setText] = useState('');
  const [findings, setFindings] = useState<Finding[]>([]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const process = async (request: Promise<DictationResult>) => {
    setBusy('processing');
    setError(null);
    try {
      const r = await request;
      if (!mounted.current) return;
      setResult(r);
      setText(r.texto);
      setError(r.aviso ?? null);
      setFindings(
        r.hallazgos.map((h, id) => ({
          id,
          tooth: h.pieza,
          condition: h.condicion,
          surfaces: h.superficies,
          status: h.estado === 'no_indicado' ? defaultStatus : h.estado,
          source: h.fragmento,
        })),
      );
    } catch (e) {
      if (mounted.current) setError(errorMessage(e));
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const { state, seconds, start, stop } = useRecorder((audio) => void process(dictateAudio(audio)), setError);
  const plan = useMemo(() => planDictation(records, findings, patientId), [records, findings, patientId]);
  const textChanged = !!result && text.trim() !== result.texto;
  const recording = state === 'recording';

  const update = (id: number, patch: Partial<Finding>) =>
    setFindings((cur) => cur.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const record = () => {
    setError(null);
    void start();
  };

  const apply = async () => {
    setBusy('saving');
    setError(null);
    try {
      await onApply(plan);
    } catch (e) {
      if (!mounted.current) return;
      setError(errorMessage(e));
      setBusy(null);
    }
  };

  const reviewing = result && state === 'idle' && busy !== 'processing';

  return (
    <Modal
      open
      onClose={() => busy !== 'saving' && onClose()}
      size="lg"
      title="Dictar hallazgos"
      subtitle="Revisa lo que entendió el sistema. Nada se guarda hasta que confirmes."
      footer={
        reviewing ? (
          <>
            <Button variant="secondary" icon={<Mic />} disabled={!!busy} onClick={record}>
              Dictar de nuevo
            </Button>
            <Button
              icon={<Check />}
              loading={busy === 'saving'}
              disabled={!findings.length || plan.errors.size > 0 || textChanged}
              onClick={() => void apply()}
            >
              Aplicar {findings.length} hallazgo(s)
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
            {error}
          </p>
        )}

        {!reviewing && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <button
              type="button"
              onClick={recording ? stop : record}
              disabled={busy === 'processing' || state === 'starting'}
              aria-label={recording ? 'Detener grabación' : 'Empezar a dictar'}
              className={cn(
                'flex h-20 w-20 items-center justify-center rounded-full text-white transition disabled:opacity-60',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2',
                recording ? 'bg-rose-600 hover:bg-rose-700' : 'bg-sky-600 hover:bg-sky-700',
              )}
            >
              {busy === 'processing' ? (
                <RefreshCw className="h-8 w-8 animate-spin" />
              ) : recording ? (
                <Square className="h-7 w-7 fill-current" />
              ) : (
                <Mic className="h-8 w-8" />
              )}
            </button>
            <p className="text-sm font-medium tabular-nums text-slate-800" aria-live="polite">
              {busy === 'processing'
                ? 'Interpretando el dictado…'
                : recording
                  ? 'Grabando. Toca para terminar.'
                  : state === 'starting'
                    ? 'Activando el micrófono…'
                    : 'Toca el micrófono y dicta'}
            </p>
            {recording ? (
              <p className="text-sm tabular-nums text-slate-500">
                {clock(seconds)} / {clock(MAX_SECONDS)}
              </p>
            ) : (
              <p className="max-w-md text-sm text-slate-500">
                Ejemplo: “Pieza 16 caries oclusal y mesial. La 24 ausente. 36 endodoncia realizada”.
              </p>
            )}
            <p className="max-w-md text-xs text-slate-500">
              El audio se envía a un servicio externo de inteligencia artificial para procesarlo y este sistema no lo guarda. No menciones el nombre ni datos del paciente.
            </p>
          </div>
        )}

        {reviewing && (
          <>
            <Field label="Transcripción" hint="Si algo se escuchó mal, corrígelo y vuelve a interpretar.">
              <Textarea rows={3} value={text} disabled={!!busy} onChange={(e) => setText(e.target.value)} />
            </Field>
            {(textChanged || result.aviso) && (
              <Button
                size="sm"
                variant="subtle"
                icon={<RefreshCw />}
                disabled={!text.trim() || !!busy}
                onClick={() => void process(interpretText(text.trim()))}
              >
                Volver a interpretar
              </Button>
            )}

            {result.no_interpretado.length > 0 && (
              <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
                <p className="font-medium">Esto no se pudo registrar. Márcalo a mano si corresponde:</p>
                <ul className="mt-1 list-disc pl-5">
                  {result.no_interpretado.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            {findings.length === 0 && !result.aviso && (
              <p className="text-sm text-slate-500">No hay hallazgos para aplicar.</p>
            )}

            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 empty:hidden">
              {findings.map((f) => (
                <li key={f.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: CONDITIONS[f.condition].color }} />
                    <div className="w-20">
                      <Select
                        aria-label="Pieza"
                        value={f.tooth}
                        disabled={!!busy}
                        onChange={(e) => update(f.id, { tooth: Number(e.target.value) })}
                      >
                        {ALL_TEETH.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="min-w-40 flex-1">
                      <Select
                        aria-label={`Condición de la pieza ${f.tooth}`}
                        value={f.condition}
                        disabled={!!busy}
                        onChange={(e) => update(f.id, { condition: e.target.value as ToothCondition })}
                      >
                        {TOOL_ORDER.map((c) => (
                          <option key={c} value={c}>
                            {c === 'sano' ? 'Restablecer a sano' : CONDITIONS[c].label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    {f.condition !== 'sano' && (
                      <div className="w-40">
                        <Select
                          aria-label={`Estado de la pieza ${f.tooth}`}
                          value={f.status}
                          disabled={!!busy}
                          onChange={(e) => update(f.id, { status: e.target.value as ToothStatus })}
                        >
                          <option value="en_tratamiento">{TOOTH_STATUS.en_tratamiento.label}</option>
                          <option value="realizado">{TOOTH_STATUS.realizado.label}</option>
                        </Select>
                      </div>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      icon={<Trash2 />}
                      disabled={!!busy}
                      aria-label={`Descartar hallazgo de la pieza ${f.tooth}`}
                      onClick={() => setFindings((cur) => cur.filter((x) => x.id !== f.id))}
                    />
                  </div>
                  {CONDITIONS[f.condition].scope === 'surface' && (
                    <div className="flex flex-wrap gap-1.5">
                      {SURFACES.map((s) => {
                        const on = f.surfaces.includes(s);
                        return (
                          <button
                            key={s}
                            type="button"
                            aria-pressed={on}
                            disabled={!!busy}
                            onClick={() =>
                              update(f.id, { surfaces: on ? f.surfaces.filter((x) => x !== s) : [...f.surfaces, s] })
                            }
                            className={cn(
                              'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                              on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                            )}
                          >
                            {SURFACE_LABELS[s]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-xs text-slate-500">
                    {toothName(f.tooth)}
                    {f.source && <> · “{f.source}”</>}
                  </p>
                  {plan.errors.has(f.id) && <p className="text-xs font-medium text-rose-600">{plan.errors.get(f.id)}</p>}
                  {plan.warnings.get(f.id)?.map((w) => (
                    <p key={w} className="flex items-start gap-1.5 text-xs text-amber-700">
                      <TriangleAlert className="h-3.5 w-3.5 shrink-0" /> {w}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
