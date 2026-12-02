import type { SpellArea, SpellShape, Point, Square } from '../../utils/spellGeometry';
import { coneTriangle, tokenCenter, TOKEN_SIZE } from '../../utils/spellGeometry';

/** A spell drawn on the battle map: the one being aimed (with a crosshair to drag) or one just cast (fading away). */
export interface SpellDraw {
  key: string;
  shape: SpellShape;
  area: SpellArea;
  aim: Point;
  color: string;
  /** Just cast: drawn without the markers, and fades out. */
  cast?: boolean;
}

const FOLLOW_COLOR = '#fb923c';
/** How long a cast spell stays on the map before it has faded away. */
export const CAST_SHOW_MS = 6000;
/** The keyframes the overlay uses; put once inside the map's svg. */
export const SPELL_KEYFRAMES = '@keyframes botv-spell-fade{0%,50%{opacity:1}100%{opacity:0}}@keyframes botv-spell-blink{50%{stroke-opacity:0.25}}';
const pts = (ps: Point[]) => ps.map(p => `${p.x},${p.y}`).join(' ');
const squareRects = (key: string, squares: Set<Square>, color: string) => [...squares].map(s => {
  const [x, y] = s.split(',').map(Number);
  return <rect key={`${key}-${s}`} x={x} y={y} width={1} height={1} fill={color} fillOpacity={0.38} stroke={color} strokeOpacity={0.7} strokeWidth={0.03} />;
});

/** Under the tokens: the true shapes, the squares they touch, the bolt line and the Chain's path. */
export function SpellUnder({ d }: { d: SpellDraw }) {
  const { area: a, shape, color, aim } = d;
  const caster = { x: a.casterC.x - TOKEN_SIZE / 2, y: a.casterC.y - TOKEN_SIZE / 2 };
  const trueShape = { fill: color, fillOpacity: 0.14, stroke: color, strokeWidth: 0.08, strokeOpacity: 0.95 };
  const chainPath = [a.primary, ...a.chainTargets].filter(Boolean).map(t => tokenCenter(t!));
  return (
    <g data-spell={d.key} style={{ pointerEvents: 'none', animation: d.cast ? `botv-spell-fade ${CAST_SHOW_MS}ms ease-in forwards` : undefined }}>
      {shape.blastMana > 0 && <circle cx={aim.x} cy={aim.y} r={a.blastRadius} {...trueShape} />}
      {a.cone?.mode === 'cone' && <polygon points={pts(coneTriangle(caster, a.cone.angle, a.cone.length, a.cone.width))} {...trueShape} />}
      {a.cone?.mode === 'wave' && (
        <rect x={caster.x - a.waveRadius} y={caster.y - a.waveRadius} width={TOKEN_SIZE + a.waveRadius * 2} height={TOKEN_SIZE + a.waveRadius * 2} rx={a.waveRadius} {...trueShape} />
      )}
      {a.followShapes.map(({ src, angle }) => {
        const c = tokenCenter(src);
        return shape.followShape === 'blast'
          ? <circle key={`fs-${src.id}`} cx={c.x} cy={c.y} r={a.followBlastR} fill={FOLLOW_COLOR} fillOpacity={0.12} stroke={FOLLOW_COLOR} strokeWidth={0.08} strokeDasharray="0.25 0.16" />
          : <polygon key={`fs-${src.id}`} points={pts(coneTriangle(src, angle, a.followHalf, a.followHalf))} fill={FOLLOW_COLOR} fillOpacity={0.12} stroke={FOLLOW_COLOR} strokeWidth={0.08} strokeDasharray="0.25 0.16" />;
      })}
      {Object.entries(a.squaresByKey).map(([k, sq]) => squareRects(k, sq, color))}
      {squareRects('follow', a.followSquares, FOLLOW_COLOR)}
      <line x1={a.casterC.x} y1={a.casterC.y} x2={aim.x} y2={aim.y} stroke={color} strokeWidth={0.08} strokeDasharray="0.2 0.16" />
      {chainPath.length > 1 && <polyline points={pts(chainPath)} fill="none" stroke="#facc15" strokeWidth={0.1} />}
    </g>
  );
}

/** Over the tokens: a ring on everyone the spell hits, and (while aiming) the crosshair and the Chain jump markers. */
export function SpellOver({ d, tokens, hopDrag, onAimDown, onHopDown }: {
  d: SpellDraw;
  tokens: Array<{ id: string; x: number; y: number }>;
  /** A jump marker being dragged: drawn where the pointer is. */
  hopDrag?: { index: number; p: Point } | null;
  onAimDown?: (e: React.PointerEvent) => void;
  onHopDown?: (e: React.PointerEvent, index: number) => void;
}) {
  const { area: a, color, aim } = d;
  return (
    <g data-spell-over={d.key} style={{ animation: d.cast ? `botv-spell-fade ${CAST_SHOW_MS}ms ease-in forwards` : undefined }}>
      {tokens.filter(t => a.hitIds.has(t.id)).map(t => (
        <rect key={`hit-${t.id}`} data-spell-hit={t.id} x={t.x - 0.15} y={t.y - 0.15} width={TOKEN_SIZE + 0.3} height={TOKEN_SIZE + 0.3} rx={0.45}
          fill="none" stroke={color} strokeWidth={0.14} style={{ pointerEvents: 'none', animation: d.cast ? 'botv-spell-blink 0.6s 5' : undefined }} />
      ))}
      {!d.cast && a.chainTargets.map((t, i) => {
        const c = hopDrag?.index === i ? hopDrag.p : tokenCenter(t);
        return (
          <g key={`hop${i}`} data-spell-hop={i} onPointerDown={e => onHopDown?.(e, i)} style={{ cursor: 'grab' }}>
            <circle cx={c.x} cy={c.y} r={0.42} fill="#facc15" stroke="#111827" strokeWidth={0.06} />
            <text x={c.x} y={c.y + 0.16} textAnchor="middle" fontSize={0.45} fontWeight="bold" fill="#111827" style={{ pointerEvents: 'none', userSelect: 'none' }}>{i + 1}</text>
          </g>
        );
      })}
      {!d.cast && (
        <g data-spell-aim onPointerDown={onAimDown} style={{ cursor: 'crosshair' }}>
          <circle cx={aim.x} cy={aim.y} r={1.2} fill="transparent" />
          <circle cx={aim.x} cy={aim.y} r={0.28} fill="none" stroke="#ffffff" strokeWidth={0.08} />
          <line x1={aim.x - 0.45} y1={aim.y} x2={aim.x + 0.45} y2={aim.y} stroke="#ffffff" strokeWidth={0.06} />
          <line x1={aim.x} y1={aim.y - 0.45} x2={aim.x} y2={aim.y + 0.45} stroke="#ffffff" strokeWidth={0.06} />
        </g>
      )}
    </g>
  );
}
