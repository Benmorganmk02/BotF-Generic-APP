import { useRef, useState } from 'react';
import type { BattleState, BattleToken, Drawing, EffectKind, MapEffect } from '../../utils/battle';
import EffectView from './EffectView';
import MapMenu from './MapMenu';
import type { MapMenuTarget } from './MapMenu';
import { squadOf, squadDestinations } from '../../utils/squads';
import { TOKEN_SIZE, WALK_SPEED, OVERRIDE_RESISTANCE, stepCost, stopAlong, MAX_POINTS, MIN_EFFECT_RADIUS, MAX_EFFECT_RADIUS, movementLeft, playerRole, tokenColor, tokenName, strokeNear, effectAt, removeStroke } from '../../utils/battle';
import type { MapPing } from '../../lib/api/social';
import { SpellUnder, SpellOver, SPELL_KEYFRAMES } from './SpellOverlay';
import type { SpellDraw } from './SpellOverlay';
import type { Point } from '../../utils/spellGeometry';

/** What a click or drag on the map does: move tokens, draw or put down a magic effect (GM), or ping a spot for everyone. */
export type MapTool = 'move' | 'draw' | 'erase' | 'ping' | 'effect';

// long names are cut short, but a trailing number ("Hooded Stranger 2") always stays
const short = (name: string) => {
  const m = name.match(/^(.+?)( \d+)$/);
  const [base, n] = m ? [m[1], m[2]] : [name, ''];
  const room = Math.max(3, 9 - n.length);
  return (base.length > room ? `${base.slice(0, room - 1)}…` : base) + n;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const strokePath = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ') + (pts.length === 1 ? ' l0 0.01' : '');

/** The battle grid: 1 metre squares, characters as 2x2 tokens. The GM can drag every token, a player only their own.
 * With the Draw tool the GM draws on the map; with the Ping tool anyone drops a marker everyone sees for a moment. */
/** Combat on the map: the reach of the attack being aimed on this screen and who is in it, and the attacks going on. */
export interface MapTargeting { attackerId: string; range: number; targetIds: readonly string[]; inRange: ReadonlySet<string> }
/** A move someone has planned (declared) for a token: drawn as an outline where it will go, with its path. */
export interface MapPlan { id: string; x: number; y: number }
export interface AttackLine { key: string; from: string; to: string; state: 'pending' | 'hit' | 'miss' }
const LINE_COLORS = { pending: '#facc15', hit: '#ef4444', miss: '#9ca3af' } as const;

export default function BattleMap({ battle, isGM, viewerId, canMove, onMove, plans = [], tool = 'move', drawColor = '#ffffff', pings = [], onPing, onStroke, effectKind = 'fire', effectRadius = 2, onEffect, onEdit, spells = [], onAim, onHop, targeting, onPickTarget, attackLines = [] }: {
  battle: BattleState; isGM: boolean; viewerId: string; canMove: (t: BattleToken) => boolean;
  /** A token was dragged and let go here. Dragging only shows an outline; nothing moves until it is let go.
   * `override`: the GM dragged on past the token's movement (and its resistance) to move it anyway. */
  onMove: (id: string, x: number, y: number, override: boolean) => void;
  /** Planned (declared) moves, drawn as outlines with their paths. */
  plans?: MapPlan[];
  tool?: MapTool; drawColor?: string; pings?: MapPing[];
  onPing?: (x: number, y: number) => void;
  /** The GM's stroke so far (called while drawing and once more when the pen lifts). */
  onStroke?: (stroke: Drawing) => void;
  /** The GM's Effect tool: the kind and radius a new effect gets, and a callback for placing or moving one. */
  effectKind?: EffectKind; effectRadius?: number; onEffect?: (e: MapEffect) => void;
  /** The GM changes the map itself (erase a line, the right-click menu); gets the newest map to change. */
  onEdit?: (fn: (b: BattleState) => BattleState) => void;
  /** Spells on the map: the one being aimed on this device (its crosshair can be dragged whatever the tool) and ones just cast. */
  spells?: SpellDraw[];
  /** The aimed spell's crosshair was dragged here. */
  onAim?: (p: Point) => void;
  /** A Chain jump marker was dropped here (null: dropped on nothing, so back to automatic). */
  onHop?: (index: number, p: Point | null) => void;
  /** Combat: an attack being aimed here (tap a token to target it), and the attacks in progress (a line from attacker to target). */
  targeting?: MapTargeting | null; onPickTarget?: (id: string) => void; attackLines?: AttackLine[];
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  // a token being dragged: it stays put; the outline shows where it would go, and how far that is
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; cost: number; limit: number; override: boolean; strain: number } | null>(null);
  const [live, setLive] = useState<Drawing | null>(null);
  const [fxDrag, setFxDrag] = useState<{ id: string; x: number; y: number; radius: number } | null>(null);
  const [menu, setMenu] = useState<MapMenuTarget | null>(null);
  const [hopDrag, setHopDrag] = useState<{ index: number; p: Point } | null>(null);
  const latest = useRef(battle);
  latest.current = battle;
  const { cols, rows } = battle;

  const toGrid = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * cols, y: ((clientY - r.top) / r.height) * rows };
  };
  const inside = (q: { x: number; y: number }): [number, number] => [r1(Math.max(0, Math.min(cols, q.x))), r1(Math.max(0, Math.min(rows, q.y)))];

  const startDrag = (e: React.PointerEvent, t: BattleToken) => {
    // aiming an attack: a tap on another token targets it (a token that can be moved still drags if the pointer moves)
    const picking = !!(targeting && onPickTarget && t.id !== targeting.attackerId);
    if (picking && (tool !== 'move' || !canMove(t))) { e.preventDefault(); e.stopPropagation(); onPickTarget!(t.id); return; }
    if (tool !== 'move' || !canMove(t)) return;
    if (picking) e.stopPropagation();
    const { id, x: tx, y: ty } = t;
    e.preventDefault();
    const p = toGrid(e.clientX, e.clientY);
    const dx = p.x - tx, dy = p.y - ty;
    const clampPos = (q: { x: number; y: number }) => ({
      x: Math.max(0, Math.min(cols - TOKEN_SIZE, Math.round(q.x - dx))), y: Math.max(0, Math.min(rows - TOKEN_SIZE, Math.round(q.y - dy))),
    });
    // how far it may walk: its movement left during a combat, as far as you like outside one
    const limit = battle.combat === false ? Infinity : movementLeft(t);
    let ghost = { x: tx, y: ty }, override = false;
    setDrag({ id, x: tx, y: ty, cost: 0, limit, override: false, strain: 0 });
    const move = (ev: PointerEvent) => {
      const want = clampPos(toGrid(ev.clientX, ev.clientY));
      const cost = stepCost({ x: tx, y: ty }, want);
      let strain = 0;
      // once the GM has overridden, it stays overridden for this drag until the token is brought back to where it started
      if (override && cost > 0) { ghost = want; }
      else if (cost <= limit) { ghost = want; override = false; }
      else if (isGM && cost - limit >= OVERRIDE_RESISTANCE) { ghost = want; override = true; }
      else {
        // held at the edge of its movement; the GM feels the pull and can drag on past it
        ghost = stopAlong({ x: tx, y: ty }, want, limit); override = false;
        strain = isGM ? (cost - limit) / OVERRIDE_RESISTANCE : 0;
      }
      setDrag({ id, x: ghost.x, y: ghost.y, cost: stepCost({ x: tx, y: ty }, ghost), limit, override, strain });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (ghost.x === tx && ghost.y === ty) { if (picking) onPickTarget!(id); return; }
      onMove(id, ghost.x, ghost.y, override);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // The aimed spell: drag its crosshair, or a Chain jump marker onto another enemy (only on this device until it is cast)
  const aimDown = (e: React.PointerEvent) => {
    if (!onAim) return;
    e.stopPropagation();
    e.preventDefault();
    const at = (ev: { clientX: number; clientY: number }) => { const [x, y] = inside(toGrid(ev.clientX, ev.clientY)); return { x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2 }; };
    const move = (ev: PointerEvent) => onAim(at(ev));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const hopDown = (e: React.PointerEvent, index: number) => {
    if (!onHop) return;
    e.stopPropagation();
    e.preventDefault();
    let last: Point | null = null;
    const move = (ev: PointerEvent) => { last = toGrid(ev.clientX, ev.clientY); setHopDrag({ index, p: last }); };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setHopDrag(null);
      if (last) onHop(index, last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Ping and Draw act on the map itself (a token under the pointer does not block them)
  const onMapDown = (e: React.PointerEvent) => {
    if (tool === 'move') {
      // on a touch screen, press and hold on a drawing or effect opens its menu (there is no right click)
      if (isGM && onEdit && e.pointerType === 'touch' && !(e.target as Element).closest?.('[data-token]')) {
        const { clientX, clientY } = e;
        const cancel = () => { window.clearTimeout(timer); window.removeEventListener('pointerup', cancel); window.removeEventListener('pointermove', moved); };
        const start = { x: clientX, y: clientY };
        const moved = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) cancel(); };
        const timer = window.setTimeout(() => { cancel(); openMenuAt(clientX, clientY); }, 550);
        window.addEventListener('pointerup', cancel);
        window.addEventListener('pointermove', moved);
      }
      return;
    }
    e.preventDefault();
    if (tool === 'erase') {
      // drag across a line to erase just that line
      if (!isGM || !onEdit) return;
      const eraseAt = (cx: number, cy: number) => {
        const id = strokeNear(latest.current.drawings, toGrid(cx, cy));
        if (id) onEdit(b => removeStroke(b, id));
      };
      eraseAt(e.clientX, e.clientY);
      const move = (ev: PointerEvent) => eraseAt(ev.clientX, ev.clientY);
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    const p = toGrid(e.clientX, e.clientY);
    if (tool === 'ping') { const [x, y] = inside(p); onPing?.(x, y); return; }
    if (tool === 'effect') {
      if (!isGM || !onEffect) return;
      const snap = (n: number) => Math.round(n * 2) / 2;
      const handle = (e.target as Element).closest?.('[data-fx-handle]');
      const hit = handle ?? (e.target as Element).closest?.('[data-effect]');
      const old = hit ? battle.effects?.find(k => k.id === (hit.getAttribute('data-fx-handle') ?? hit.getAttribute('data-effect'))) : undefined;
      if (old && handle) {
        // the handle on the edge: drag to make the effect as big or as small as needed
        let lastR = old.radius;
        setFxDrag({ id: old.id, x: old.x, y: old.y, radius: lastR });
        const resize = (ev: PointerEvent) => {
          const q = toGrid(ev.clientX, ev.clientY);
          const radius = Math.max(MIN_EFFECT_RADIUS, Math.min(MAX_EFFECT_RADIUS, Math.round(Math.hypot(q.x - old.x, q.y - old.y) * 2) / 2));
          if (radius === lastR) return;
          lastR = radius;
          setFxDrag({ id: old.id, x: old.x, y: old.y, radius });
          onEffect({ ...old, radius });
        };
        const done = () => { window.removeEventListener('pointermove', resize); window.removeEventListener('pointerup', done); setFxDrag(null); };
        window.addEventListener('pointermove', resize);
        window.addEventListener('pointerup', done);
        return;
      }
      if (!old) {
        // empty ground: put a new effect down
        const [x, y] = inside(p);
        onEffect({ id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind: effectKind, x: snap(x), y: snap(y), radius: effectRadius });
        return;
      }
      // on an effect: drag it (a fire that spreads, a wall of ice that moves)
      const dx = p.x - old.x, dy = p.y - old.y;
      let last = { x: old.x, y: old.y };
      setFxDrag({ id: old.id, ...last, radius: old.radius });
      const move = (ev: PointerEvent) => {
        const q = toGrid(ev.clientX, ev.clientY);
        const [nx, ny] = inside({ x: q.x - dx, y: q.y - dy });
        const next = { x: snap(nx), y: snap(ny) };
        if (next.x === last.x && next.y === last.y) return;
        last = next;
        setFxDrag({ id: old.id, ...last, radius: old.radius });
        onEffect({ ...old, ...last });
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setFxDrag(null); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    if (!isGM || !onStroke) return;
    const id = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    let pts: [number, number][] = [inside(p)];
    let lastSent = 0;
    const stroke = (): Drawing => ({ id, color: drawColor, points: pts });
    setLive(stroke());
    const move = (ev: PointerEvent) => {
      const [x, y] = inside(toGrid(ev.clientX, ev.clientY));
      const prev = pts[pts.length - 1];
      if (Math.hypot(x - prev[0], y - prev[1]) < 0.25 || pts.length >= MAX_POINTS) return;
      pts = [...pts, [x, y]];
      setLive(stroke());
      const now = Date.now();
      if (now - lastSent > 120) { lastSent = now; onStroke(stroke()); }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onStroke(stroke());
      setLive(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Right click (or press and hold) on a drawing or an effect: edit or remove it
  const openMenuAt = (cx: number, cy: number) => {
    const p = toGrid(cx, cy);
    const strokeId = strokeNear(latest.current.drawings, p);
    if (strokeId) { setMenu({ cx, cy, kind: 'stroke', id: strokeId }); return; }
    const fxId = effectAt(latest.current.effects, p);
    if (fxId) setMenu({ cx, cy, kind: 'effect', id: fxId });
  };
  const onContextMenu = (e: React.MouseEvent) => {
    if (!isGM || !onEdit) return;
    e.preventDefault();
    openMenuAt(e.clientX, e.clientY);
  };

  const pingColor = (p: MapPing) => (p.gm ? '#fbbf24' : p.senderId === viewerId ? '#3b82f6' : isGM ? '#a855f7' : '#22c55e');
  const strokes = [...(battle.drawings ?? []).filter(d => d.id !== live?.id), ...(live ? [live] : [])];

  return (
    <>
    <svg ref={svgRef} viewBox={`0 0 ${cols} ${rows}`} className="w-full h-auto block select-none touch-none rounded-lg border border-border" role="img" aria-label="Battle map"
      style={{ cursor: tool === 'move' ? undefined : 'crosshair' }} onPointerDown={onMapDown} onContextMenu={onContextMenu}>
      <style>{SPELL_KEYFRAMES}</style>
      <rect x={0} y={0} width={cols} height={rows} fill="#0b0a14" />
      {Array.from({ length: cols + 1 }, (_, i) => <line key={`v${i}`} x1={i} y1={0} x2={i} y2={rows} stroke="#ffffff" strokeOpacity={i % 5 === 0 ? 0.14 : 0.07} strokeWidth={0.03} />)}
      {Array.from({ length: rows + 1 }, (_, i) => <line key={`h${i}`} x1={0} y1={i} x2={cols} y2={i} stroke="#ffffff" strokeOpacity={i % 5 === 0 ? 0.14 : 0.07} strokeWidth={0.03} />)}
      {(battle.effects ?? []).map(fx => {
        const at = fxDrag?.id === fx.id ? { ...fx, x: fxDrag.x, y: fxDrag.y, radius: fxDrag.radius } : fx;
        return <EffectView key={fx.id} fx={at} interactive={tool === 'effect' && isGM} />;
      })}
      {spells.map(d => <SpellUnder key={d.key} d={d} />)}
      {targeting && (() => {
        const a = battle.tokens.find(k => k.id === targeting.attackerId);
        if (!a) return null;
        const ax = a.x, ay = a.y, r = targeting.range;
        return <rect data-reach={a.id} x={ax - r} y={ay - r} width={TOKEN_SIZE + 2 * r} height={TOKEN_SIZE + 2 * r} rx={Math.min(0.6, r)} fill="#facc15" fillOpacity={0.07}
          stroke="#facc15" strokeOpacity={0.8} strokeWidth={0.08} strokeDasharray="0.4 0.25" style={{ pointerEvents: 'none' }} />;
      })()}
      {strokes.map(d => (
        <path key={d.id} data-drawing={d.id} d={strokePath(d.points)} fill="none" stroke={d.color} strokeWidth={0.22} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.9} style={{ pointerEvents: 'none' }} />
      ))}
      {/* planned moves (declared this round): an outline where the token will go, and the path there */}
      {plans.map(pl => {
        const t = battle.tokens.find(k => k.id === pl.id);
        if (!t || (t.x === pl.x && t.y === pl.y) || drag?.id === t.id) return null;
        const c = tokenColor(t, viewerId, isGM), h = TOKEN_SIZE / 2;
        return (
          <g key={`plan-${pl.id}`} data-plan={pl.id} style={{ pointerEvents: 'none' }}>
            <line x1={t.x + h} y1={t.y + h} x2={pl.x + h} y2={pl.y + h} stroke={c} strokeWidth={0.1} strokeOpacity={0.7} strokeDasharray="0.3 0.2" strokeLinecap="round" />
            <rect x={pl.x} y={pl.y} width={TOKEN_SIZE} height={TOKEN_SIZE} rx={0.35} fill={c} fillOpacity={0.12} stroke={c} strokeOpacity={0.8} strokeWidth={0.08} strokeDasharray="0.3 0.2" />
            <text x={pl.x + h} y={pl.y + h + 0.2} textAnchor="middle" fontSize={0.5} fill="#ffffff" stroke="#000000" strokeWidth={0.12} paintOrder="stroke">{stepCost(t, pl)} m</text>
          </g>
        );
      })}
      {/* the token being dragged: how far it can walk, the outline where it would land and the path there */}
      {drag && (() => {
        const t = battle.tokens.find(k => k.id === drag.id);
        if (!t) return null;
        const h = TOKEN_SIZE / 2, L = drag.limit;
        const c = drag.override ? '#f97316' : tokenColor(t, viewerId, isGM);
        const label = drag.override ? `${drag.cost} m · GM override` : Number.isFinite(L) ? `${drag.cost} / ${L} m` : `${drag.cost} m`;
        const below = drag.y + TOKEN_SIZE + 0.9 <= rows;
        return (
          <g data-drag-preview={t.id} style={{ pointerEvents: 'none' }}>
            {Number.isFinite(L) && <rect x={t.x - L} y={t.y - L} width={TOKEN_SIZE + 2 * L} height={TOKEN_SIZE + 2 * L} rx={0.4} fill="#38bdf8" fillOpacity={0.06}
              stroke="#38bdf8" strokeOpacity={0.7} strokeWidth={0.08} strokeDasharray="0.4 0.25" />}
            {drag.strain > 0 && <rect x={t.x - L - OVERRIDE_RESISTANCE} y={t.y - L - OVERRIDE_RESISTANCE} width={TOKEN_SIZE + 2 * (L + OVERRIDE_RESISTANCE)} height={TOKEN_SIZE + 2 * (L + OVERRIDE_RESISTANCE)} rx={0.4}
              fill="none" stroke="#f97316" strokeOpacity={0.25 + 0.6 * Math.min(1, drag.strain)} strokeWidth={0.08} strokeDasharray="0.2 0.3" />}
            <line x1={t.x + h} y1={t.y + h} x2={drag.x + h} y2={drag.y + h} stroke={c} strokeWidth={0.12} strokeOpacity={0.9} strokeDasharray="0.35 0.2" strokeLinecap="round" />
            <rect x={drag.x} y={drag.y} width={TOKEN_SIZE} height={TOKEN_SIZE} rx={0.35} fill={c} fillOpacity={0.25} stroke={c} strokeWidth={0.1} strokeDasharray="0.3 0.18" />
            {/* a squad that moves together: where each other member lands, in formation */}
            {isGM && squadDestinations(battle, t.id, drag.x, drag.y).filter(d => d.id !== t.id).map(d => (
              <rect key={d.id} data-squad-ghost={d.id} x={d.x} y={d.y} width={TOKEN_SIZE} height={TOKEN_SIZE} rx={0.35} fill={c} fillOpacity={0.12} stroke={c} strokeWidth={0.07} strokeDasharray="0.2 0.18" />
            ))}
            <text x={drag.x + h} y={below ? drag.y + TOKEN_SIZE + 0.7 : drag.y - 0.3} textAnchor="middle" fontSize={0.55} fontWeight={700} fill="#ffffff" stroke="#000000" strokeWidth={0.14} paintOrder="stroke">{label}</text>
            {drag.strain > 0 && <text x={drag.x + h} y={below ? drag.y + TOKEN_SIZE + 1.3 : drag.y - 0.9} textAnchor="middle" fontSize={0.42} fill="#fdba74" stroke="#000000" strokeWidth={0.12} paintOrder="stroke">keep dragging to override</text>}
          </g>
        );
      })()}
      {battle.tokens.map(t => {
        const x = t.x;
        const y = t.y;
        const color = tokenColor(t, viewerId, isGM);
        const shown = tokenName(t, viewerId, isGM);
        const named = true;
        // movement left this turn: a player sees their own, the GM sees it once a token has moved
        const showMove = battle.combat === false ? false : isGM ? (t.moved ?? 0) > 0 : t.kind === 'pc' && playerRole(t, viewerId) === 'self';
        const left = movementLeft(t);
        return (
          <g key={t.id} data-token={t.id} data-color={color} transform={`translate(${x} ${y})`} onPointerDown={e => startDrag(e, t)}
            style={{ cursor: tool === 'move' && canMove(t) ? 'grab' : undefined }}>
            <title>{shown}</title>
            {/* a shield (Shield spell): a blue ring, with its points */}
            {(t.shield ?? 0) > 0 && !t.down && <rect x={-0.22} y={-0.22} width={TOKEN_SIZE + 0.44} height={TOKEN_SIZE + 0.44} rx={0.55} fill="#60a5fa" fillOpacity={0.15} stroke="#60a5fa" strokeWidth={0.12} data-shield={t.shield} />}
            <g opacity={t.down ? 0.4 : 1} data-down={t.down ? '1' : undefined}>
              <rect width={TOKEN_SIZE} height={TOKEN_SIZE} rx={0.35} fill={t.down ? '#4b5563' : color} fillOpacity={0.9} stroke="#ffffff" strokeOpacity={0.85} strokeWidth={0.08} />
              <text x={TOKEN_SIZE / 2} y={TOKEN_SIZE / 2 + 0.28} textAnchor="middle" fontSize={0.9} fontWeight={700} fill="#ffffff" style={{ pointerEvents: 'none' }}>
                {t.kind === 'npc' && t.num ? t.num : shown.charAt(0).toUpperCase()}
              </text>
            </g>
            {/* GM: a squad member carries its squad's number in the corner */}
            {isGM && squadOf(battle, t.id) && (() => {
              const n = (battle.squads ?? []).findIndex(sq => sq.members.includes(t.id)) + 1;
              return <g data-squad-mark={n} style={{ pointerEvents: 'none' }}>
                <rect x={-0.25} y={-0.25} width={0.95} height={0.7} rx={0.2} fill="#f59e0b" stroke="#000000" strokeWidth={0.05} />
                <text x={0.22} y={0.28} textAnchor="middle" fontSize={0.45} fontWeight={700} fill="#000000">S{n}</text>
              </g>;
            })()}
            {/* down at 0 health: greyed out and crossed through, out of active play */}
            {t.down && <g style={{ pointerEvents: 'none' }} stroke="#ef4444" strokeWidth={0.14} strokeLinecap="round" opacity={0.85}>
              <line x1={0.3} y1={0.3} x2={TOKEN_SIZE - 0.3} y2={TOKEN_SIZE - 0.3} /><line x1={TOKEN_SIZE - 0.3} y1={0.3} x2={0.3} y2={TOKEN_SIZE - 0.3} />
            </g>}
            {(t.shield ?? 0) > 0 && !t.down && (
              <g style={{ pointerEvents: 'none' }}>
                <circle cx={TOKEN_SIZE} cy={0} r={0.42} fill="#1d4ed8" stroke="#ffffff" strokeWidth={0.06} />
                <text x={TOKEN_SIZE} y={0.16} textAnchor="middle" fontSize={0.42} fontWeight={700} fill="#ffffff">{t.shield}</text>
              </g>
            )}
            {named && (
              <text x={TOKEN_SIZE / 2} y={TOKEN_SIZE + 0.62} textAnchor="middle" fontSize={0.55} fill="#ffffff" stroke="#000000" strokeWidth={0.14} paintOrder="stroke" style={{ pointerEvents: 'none' }}>
                {short(shown)}{t.down ? ' (down)' : ''}
              </text>
            )}
            {showMove && named && !t.down && (
              <text x={TOKEN_SIZE / 2} y={TOKEN_SIZE + 1.22} textAnchor="middle" fontSize={0.45} fill={left === 0 ? '#fca5a5' : '#e5e7eb'} stroke="#000000" strokeWidth={0.12} paintOrder="stroke" style={{ pointerEvents: 'none' }}>
                {left} / {WALK_SPEED} m
              </text>
            )}
          </g>
        );
      })}
      {targeting && battle.tokens.filter(t => t.id !== targeting.attackerId && (targeting.inRange.has(t.id) || targeting.targetIds.includes(t.id))).map(t => {
        const isTarget = targeting.targetIds.includes(t.id), ok = targeting.inRange.has(t.id);
        const x = t.x, y = t.y;
        return (
          <g key={`tg-${t.id}`} data-target-mark={t.id} data-in-range={ok ? '1' : '0'} style={{ pointerEvents: 'none' }}>
            <rect x={x - 0.18} y={y - 0.18} width={TOKEN_SIZE + 0.36} height={TOKEN_SIZE + 0.36} rx={0.5} fill="none"
              stroke={isTarget ? (ok ? '#ef4444' : '#9ca3af') : '#facc15'} strokeWidth={isTarget ? 0.16 : 0.08} strokeDasharray={isTarget ? undefined : '0.3 0.2'} />
            {isTarget && <>
              <line x1={x + TOKEN_SIZE / 2} y1={y - 0.5} x2={x + TOKEN_SIZE / 2} y2={y + 0.2} stroke={ok ? '#ef4444' : '#9ca3af'} strokeWidth={0.1} />
              <line x1={x + TOKEN_SIZE / 2} y1={y + TOKEN_SIZE - 0.2} x2={x + TOKEN_SIZE / 2} y2={y + TOKEN_SIZE + 0.5} stroke={ok ? '#ef4444' : '#9ca3af'} strokeWidth={0.1} />
              <line x1={x - 0.5} y1={y + TOKEN_SIZE / 2} x2={x + 0.2} y2={y + TOKEN_SIZE / 2} stroke={ok ? '#ef4444' : '#9ca3af'} strokeWidth={0.1} />
              <line x1={x + TOKEN_SIZE - 0.2} y1={y + TOKEN_SIZE / 2} x2={x + TOKEN_SIZE + 0.5} y2={y + TOKEN_SIZE / 2} stroke={ok ? '#ef4444' : '#9ca3af'} strokeWidth={0.1} />
            </>}
          </g>
        );
      })}
      {attackLines.map(l => {
        const a = battle.tokens.find(k => k.id === l.from), b = battle.tokens.find(k => k.id === l.to);
        if (!a || !b) return null;
        const c = LINE_COLORS[l.state], h = TOKEN_SIZE / 2;
        return (
          <g key={l.key} data-attack-line={l.state} style={{ pointerEvents: 'none' }}>
            <line x1={a.x + h} y1={a.y + h} x2={b.x + h} y2={b.y + h} stroke={c} strokeWidth={0.12} strokeOpacity={0.9} strokeDasharray={l.state === 'pending' ? '0.35 0.2' : undefined} strokeLinecap="round" />
            <circle cx={b.x + h} cy={b.y + h} r={0.3} fill={c} stroke="#111827" strokeWidth={0.05} />
          </g>
        );
      })}
      {spells.map(d => <SpellOver key={d.key} d={d} tokens={battle.tokens} hopDrag={d.cast ? null : hopDrag} onAimDown={d.cast ? undefined : aimDown} onHopDown={d.cast ? undefined : hopDown} />)}
      {pings.map(p => {
        const c = pingColor(p);
        return (
          <g key={p.id} data-ping={p.id} data-color={c} transform={`translate(${p.x} ${p.y})`} style={{ pointerEvents: 'none' }}>
            <circle r={0.32} fill={c} stroke="#ffffff" strokeWidth={0.08} />
            <circle r={0.3} fill="none" stroke={c} strokeWidth={0.16}>
              <animate attributeName="r" from="0.3" to="2.6" dur="1.1s" repeatCount="4" />
              <animate attributeName="opacity" from="1" to="0" dur="1.1s" repeatCount="4" />
            </circle>
            {p.name && (
              <text y={-0.7} textAnchor="middle" fontSize={0.55} fontWeight={700} fill="#ffffff" stroke="#000000" strokeWidth={0.14} paintOrder="stroke">{short(p.name)}</text>
            )}
          </g>
        );
      })}
    </svg>
    {menu && onEdit && <MapMenu target={menu} battle={battle} onEdit={onEdit} onClose={() => setMenu(null)} />}
    </>
  );
}
