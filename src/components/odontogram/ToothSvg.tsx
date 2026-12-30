import type { OdontogramRecord, Surface } from '../../types';
import { CONDITIONS, SURFACE_LABELS, TOOTH_STATUS, isUpper, surfaceLayout, toothName } from '../../utils/teeth';
import { cn } from '../../utils/format';
import { FORMS, OCCLUSAL_BOX, toothShape } from './toothShapes';

type Zone = 'top' | 'bottom' | 'left' | 'right' | 'center';

/** Zonas que reciben el toque: cubren todo el recuadro, aunque el dibujo del diente sea más pequeño. */
const HIT: Record<Zone, string> = {
  top: '2,2 38,2 27,13 13,13',
  bottom: '13,27 27,27 38,38 2,38',
  left: '2,2 13,13 13,27 2,38',
  right: '38,2 38,38 27,27 27,13',
  center: '13,13 27,13 27,27 13,27',
};
/** Lo que se pinta: las laterales llegan al centro para que no queden huecos bajo la zona central redondeada. */
const PAINT: Record<Exclude<Zone, 'center'>, string> = {
  top: '0,0 40,0 20,20',
  bottom: '0,40 40,40 20,20',
  left: '0,0 0,40 20,20',
  right: '40,0 40,40 20,20',
};
const ZONES: Zone[] = ['top', 'bottom', 'left', 'right', 'center'];

function describe(n: number, rec?: OdontogramRecord) {
  const parts = [`${n} · ${toothName(n)}`];
  if (rec && rec.condition !== 'sano') parts.push(CONDITIONS[rec.condition].label);
  for (const [s, c] of Object.entries(rec?.surfaces ?? {})) {
    if (c) parts.push(`${CONDITIONS[c].label} (${SURFACE_LABELS[s as Surface]})`);
  }
  if (rec && rec.status !== 'sano') parts.push(TOOTH_STATUS[rec.status].label);
  return parts.join(' · ');
}

/** Degradados y recortes compartidos por todas las piezas. Se monta una sola vez por odontograma. */
export function ToothDefs() {
  return (
    <svg width={0} height={0} className="absolute" aria-hidden focusable={false}>
      <defs>
        <linearGradient id="odo-enamel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F0E0BF" />
          <stop offset="0.45" stopColor="#FCF6E8" />
          <stop offset="1" stopColor="#FFFFFF" />
        </linearGradient>
        <linearGradient id="odo-root" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#D9BC8A" />
          <stop offset="0.45" stopColor="#F6E6C6" />
          <stop offset="1" stopColor="#CFAF7B" />
        </linearGradient>
        <linearGradient id="odo-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FDE9B0" />
          <stop offset="0.5" stopColor="#F59E0B" />
          <stop offset="1" stopColor="#FCD680" />
        </linearGradient>
        <linearGradient id="odo-metal" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#64748B" />
          <stop offset="0.4" stopColor="#E2E8F0" />
          <stop offset="1" stopColor="#7C8BA0" />
        </linearGradient>
        <linearGradient id="odo-gum" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF1F1" />
          <stop offset="1" stopColor="#F5ABAB" />
        </linearGradient>
        {/* Volumen: brillo arriba a la izquierda y sombra en el borde; deja ver el color de la condición */}
        <radialGradient id="odo-volume" cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="1" stopColor="#7C5A2B" stopOpacity="0.32" />
        </radialGradient>
        {Object.entries(FORMS).map(([form, f]) => (
          <g key={form}>
            <clipPath id={`odo-crown-${form}`}>
              <path d={f.crown} />
            </clipPath>
            <clipPath id={`odo-occ-${form}-u`}>
              <path d={f.occlusal} />
            </clipPath>
            <clipPath id={`odo-occ-${form}-l`}>
              <path d={f.occlusal} transform="matrix(1 0 0 -1 0 40)" />
            </clipPath>
          </g>
        ))}
      </defs>
    </svg>
  );
}

/**
 * Pieza dental: vista vestibular (corona, raíces y encía) y vista oclusal con 5 superficies clicables (V, L/P, M, D, O).
 * Necesita <ToothDefs /> montado en la misma página.
 */
export function ToothSvg({
  n,
  rec,
  selected,
  interactive,
  onSurface,
  onTooth,
}: {
  n: number;
  rec?: OdontogramRecord;
  selected?: boolean;
  interactive?: boolean;
  onSurface: (s: Surface) => void;
  onTooth: () => void;
}) {
  const layout = surfaceLayout(n);
  const condition = rec?.condition ?? 'sano';
  const status = rec?.status ?? 'sano';
  const absent = condition === 'ausente';
  const upper = isUpper(n);
  const { form, scale } = toothShape(n);
  const shape = FORMS[form];
  const colorOf = (s: Surface) => {
    const c = rec?.surfaces?.[s];
    return c ? CONDITIONS[c].color : null;
  };
  const description = describe(n, rec);
  const outline = condition === 'corona' ? CONDITIONS.corona.color : condition === 'implante' ? CONDITIONS.implante.color : '#A98F66';
  const crownFill = condition === 'corona' ? 'url(#odo-gold)' : 'url(#odo-enamel)';

  const label = (
    <button
      type="button"
      onClick={onTooth}
      aria-label={description}
      className={cn(
        'w-full rounded text-center text-[10px] font-semibold tabular-nums leading-4 transition-colors',
        selected ? 'bg-sky-600 text-white' : 'text-slate-500 hover:text-slate-900',
      )}
    >
      {n}
    </button>
  );

  const left = colorOf(layout.left);
  const right = colorOf(layout.right);
  const front = colorOf('V');
  const edge = colorOf('O');

  // Los trazos se definen para una pieza superior (raíz arriba); la inferior es su reflejo.
  const side = (
    <g transform={upper ? undefined : `matrix(1 0 0 -1 0 ${OCCLUSAL_BOX + 66})`}>
      <path d="M-6.4 0 H46.4 V41 C42 41 39 33 20 33 C1 33 -2 41 -6.4 41 Z" fill="url(#odo-gum)" />
      <g transform={`matrix(${scale} 0 0 1 ${20 * (1 - scale)} 0)`} opacity={absent ? 0.22 : 1} strokeLinejoin="round">
        {condition === 'implante' ? (
          <g className="odo-mark" stroke={CONDITIONS.implante.color} strokeLinecap="round">
            <path d="M13.5 36 L15 9 Q20 2 25 9 L26.5 36 Z" fill="url(#odo-metal)" strokeWidth={1.2} />
            <path d="M14 13 L26 10 M13.5 18 L26.5 15 M13 23 L27 20 M13 28 L27 25 M12.5 33 L27.5 30" fill="none" strokeWidth={1.3} />
          </g>
        ) : (
          <>
            {shape.backRoot && upper && <path d={shape.backRoot} fill="#D3B582" stroke="#A98F66" strokeWidth={0.7} />}
            <path d={shape.root} fill="url(#odo-root)" stroke="#A98F66" strokeWidth={0.8} />
          </>
        )}
        <g
          className={cn('group', interactive && 'cursor-pointer')}
          onClick={(e) => {
            e.stopPropagation();
            onSurface('V');
          }}
        >
          <path
            d={shape.crown}
            fill={crownFill}
            stroke={outline}
            strokeWidth={condition === 'corona' || condition === 'implante' ? 1.6 : 0.9}
            className={cn(interactive && 'transition-opacity group-hover:opacity-75')}
          />
          <g clipPath={`url(#odo-crown-${form})`} pointerEvents="none">
            {left && <ellipse className="odo-mark" cx={20 - shape.half} cy={49} rx={5} ry={6.5} fill={left} />}
            {right && <ellipse className="odo-mark" cx={20 + shape.half} cy={49} rx={5} ry={6.5} fill={right} />}
            {edge && <ellipse className="odo-mark" cx={20} cy={60} rx={shape.half * 0.6} ry={4.5} fill={edge} />}
            {front && <ellipse className="odo-mark" cx={20} cy={46} rx={shape.half * 0.45} ry={5} fill={front} />}
            <ellipse cx={20 - shape.half * 0.45} cy={45} rx={1.7} ry={6} fill="#FFFFFF" opacity={0.65} />
          </g>
          <title>{description}</title>
        </g>
        {condition === 'endodoncia' && (
          <path className="odo-mark" d={shape.canals} fill="none" stroke={CONDITIONS.endodoncia.color} strokeWidth={2.6} strokeLinecap="round" pointerEvents="none" />
        )}
      </g>
    </g>
  );

  const occlusal = (
    <g transform={`translate(0 ${upper ? 66 : 0})`}>
      <g opacity={absent ? 0.22 : 1}>
        {ZONES.map((z) => {
          const color = colorOf(layout[z]);
          const paint = {
            fill: color ?? (condition === 'corona' ? '#FCD680' : z === 'center' ? '#F7ECD3' : '#FFFDF7'),
            stroke: '#C4AD84',
            strokeWidth: 0.7,
            className: cn('transition-[fill,opacity] duration-200', interactive && 'group-hover:opacity-60'),
          };
          return (
            <g
              key={z}
              className={cn('group', interactive && 'cursor-pointer')}
              onClick={(e) => {
                e.stopPropagation();
                onSurface(layout[z]);
              }}
            >
              <polygon points={HIT[z]} fill="transparent" />
              <g clipPath={`url(#odo-occ-${form}-${upper ? 'u' : 'l'})`} pointerEvents="none">
                {z === 'center' ? <rect x={13} y={13} width={14} height={14} rx={4.5} {...paint} /> : <polygon points={PAINT[z]} {...paint} />}
              </g>
              <title>{`${n} · ${layout[z]}`}</title>
            </g>
          );
        })}
        <g transform={upper ? undefined : 'matrix(1 0 0 -1 0 40)'} pointerEvents="none" fill="none" strokeLinecap="round">
          <path d={shape.occlusal} fill="url(#odo-volume)" stroke={outline} strokeWidth={condition === 'corona' || condition === 'implante' ? 2.4 : 1} />
          <path d={shape.grooves} stroke="#6B4A1F" strokeOpacity={0.45} strokeWidth={0.9} />
        </g>
      </g>
      {condition === 'endodoncia' && <circle className="odo-mark" cx={20} cy={20} r={3.8} fill={CONDITIONS.endodoncia.color} stroke="white" strokeWidth={1} pointerEvents="none" />}
      {condition === 'implante' && (
        <g className="odo-mark" pointerEvents="none">
          <circle cx={20} cy={20} r={4.2} fill="url(#odo-metal)" stroke={CONDITIONS.implante.color} strokeWidth={1.4} />
          <path d="M17.8 20 H22.2 M20 17.8 V22.2" stroke={CONDITIONS.implante.color} strokeWidth={1.2} />
        </g>
      )}
    </g>
  );

  return (
    <div className="flex w-8 flex-col items-center gap-0.5 sm:w-9 xl:w-10 2xl:w-11">
      {upper && label}
      <svg viewBox="-3 -3 46 112" className="w-full overflow-visible" onClick={onTooth}>
        {side}
        {occlusal}

        {/* Marcas de condición de la pieza completa */}
        {(absent || condition === 'extraccion_indicada') && (
          <g className="odo-mark" stroke={CONDITIONS[condition].color} strokeWidth={3} strokeLinecap="round" pointerEvents="none">
            <line x1={5} y1={8} x2={35} y2={98} />
            <line x1={35} y1={8} x2={5} y2={98} />
          </g>
        )}
        {condition === 'pendiente' && (
          <circle className="odo-mark" cx={36} cy={4} r={5} fill={CONDITIONS.pendiente.color} stroke="white" strokeWidth={1.5} pointerEvents="none" />
        )}

        {/* Estado del tratamiento */}
        {status === 'en_tratamiento' && (
          <rect x={-1.2} y={-1.2} width={42.4} height={108.4} rx={5} fill="none" stroke={TOOTH_STATUS.en_tratamiento.color} strokeWidth={2} strokeDasharray="4 3" pointerEvents="none" />
        )}
        {status === 'realizado' && (
          <g className="odo-mark" pointerEvents="none">
            <circle cx={4} cy={4} r={5.5} fill={TOOTH_STATUS.realizado.color} stroke="white" strokeWidth={1.5} />
            <path d="M1.6 4 l1.8 1.8 l3.2 -3.4" stroke="white" strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
        {selected && <rect x={-3} y={-3} width={46} height={112} rx={6} fill="#0284C7" fillOpacity={0.07} stroke="#0284C7" strokeWidth={2} pointerEvents="none" />}
      </svg>
      {!upper && label}
    </div>
  );
}
