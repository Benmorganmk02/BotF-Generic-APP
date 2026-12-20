import { useEffect, useRef, useState } from 'react';
import type { CampaignShipsApi, LoadedCampaignShip } from '../../hooks/useCampaignShips';
import type { ShipMapPos } from '../../types/ship';
import {
  SPACE_MAP, TURN_PER_SUCCESS, shipDistance, planForwardMove, forwardMoveFan, forwardMovePaths, overrideMove, SHIP_OVERRIDE_RESISTANCE, isShipDestroyed, attackArc, ARC_LABELS, getWeaponRange, getWeaponArc, getMoveAllowance, getTurnAllowance, getShipPhase, shipsStillMoving,
} from '../../utils/shipData';
import { Button } from '@/components/ui/button';
import { RotateCcw, RotateCw, X, MapPin, Undo2, Check, SkipForward } from 'lucide-react';
import NewRoundButton from '../ship/NewRoundButton';
import { toast } from 'sonner';

const r0 = (n: number) => Math.round(n);
/** The curve a ship flies: leaves along its nose and bends by theta either way (a straight line when theta is 0). */
function curvePath(from: { x: number; y: number }, to: { x: number; y: number }, theta: number): string {
  const chord = Math.hypot(to.x - from.x, to.y - from.y);
  const t = (Math.abs(theta) * Math.PI) / 180;
  if (t < 1e-3 || chord < 0.5) return `M${from.x},${from.y} L${to.x},${to.y}`;
  const radius = chord / (2 * Math.sin(t));
  return `M${from.x},${from.y} A${radius},${radius} 0 0 ${theta > 0 ? 1 : 0} ${to.x},${to.y}`;
}
type Pt = { x: number; y: number };

/** The campaign's 2D space map, without a grid to snap to: ships sit anywhere and point any way. Drag one of your ships to fly it;
 * each round it may fly as far as its engines' speed (1 map unit = 1 speed unit) and turn TURN_PER_SUCCESS° per Sublight Maneuvering
 * success. The GM is not held to those limits. Distance, firing arcs and ranges for attacks are read from here. */
export default function SpaceMap({ api, focusId, targetId }: { api: CampaignShipsApi; focusId?: string; targetId?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<string | null>(focusId ?? null);
  useEffect(() => { if (focusId) setSelected(focusId); }, [focusId]);
  const [drag, setDrag] = useState<{ id: string; from: Pt; to: Pt; facing: number; length: number; turn: number; theta: number; override?: boolean; strain?: number } | null>(null);
  const { width: W, height: H, grid } = SPACE_MAP;
  const placed = api.ships.filter(s => s.ship.map);
  const unplaced = api.ships.filter(s => !s.ship.map && s.canEdit);
  const sel = api.ships.find(s => s.id === selected) ?? null;
  const focus = api.ships.find(s => s.id === focusId);
  const target = api.ships.find(s => s.id === targetId);
  const isGM = api.isGM; // the GM flies by the same rules, but can drag on past them to override (like the battle map)

  const flyLeft = (s: LoadedCampaignShip) => Math.max(0, getMoveAllowance(s.ship) - (s.ship.map?.moved ?? 0));
  const turnLeft = (s: LoadedCampaignShip) => Math.max(0, getTurnAllowance(s.ship.map) - (s.ship.map?.turned ?? 0));

  const save = (id: string, map: Partial<ShipMapPos> | null) => {
    api.moveShip(id, map).catch(e => toast.error(e instanceof Error ? e.message : 'Could not move the ship.'));
  };
  const toMap = (clientX: number, clientY: number): Pt | null => {
    const el = svg.current; if (!el) return null;
    const pt = el.createSVGPoint(); pt.x = clientX; pt.y = clientY;
    const m = el.getScreenCTM(); if (!m) return null;
    const p = pt.matrixTransform(m.inverse());
    return { x: Math.max(0, Math.min(W, p.x)), y: Math.max(0, Math.min(H, p.y)) };
  };
  // Everyone flies forward only, along the movement arc (see planForwardMove). The GM can keep dragging past the cone's edge,
  // by SHIP_OVERRIDE_RESISTANCE, to override it: the ship then goes exactly where it is dragged (it still counts).
  const plan = (sh: LoadedCampaignShip, want: Pt, wasOverride: boolean) => {
    const p = sh.ship.map!;
    const m = planForwardMove(p, want, flyLeft(sh), turnLeft(sh));
    const past = Math.hypot(want.x - m.to.x, want.y - m.to.y);
    const backHome = Math.hypot(want.x - p.x, want.y - p.y) < 1;
    // once overridden it stays overridden, until the GM brings it back inside the cone (or to where it started)
    if (isGM && !backHome && (past >= SHIP_OVERRIDE_RESISTANCE || (wasOverride && past > 5))) {
      const o = overrideMove(p, want);
      return { ...o, theta: 0, override: true, strain: 0 };
    }
    return { ...m, theta: (m.facing - p.facing) / 2, override: false, strain: isGM ? Math.min(1, past / SHIP_OVERRIDE_RESISTANCE) : 0 };
  };
  const onShipDown = (e: React.PointerEvent, s: LoadedCampaignShip) => {
    e.stopPropagation();
    if (!s.canEdit) return;
    setSelected(s.id);
    if (isShipDestroyed(s.ship)) return; // a wreck does not fly
    // between its first move and its attack a ship waits (the GM can still fly it)
    if (!isGM && s.ship.map && getShipPhase(s.ship) === 'attack') {
      toast.info(`${s.name} has made its first move: it attacks next${stillMoving.length ? ` (once ${stillMoving.map(x => x.name).join(', ')} ${stillMoving.length === 1 ? 'has' : 'have'} moved)` : ''}, then finishes its move. Pass on the attack to finish moving now.`);
      return;
    }
    const p = s.ship.map!;
    svg.current?.setPointerCapture(e.pointerId);
    setDrag({ id: s.id, from: { x: p.x, y: p.y }, to: { x: p.x, y: p.y }, facing: p.facing, length: 0, turn: 0, theta: 0 });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const s = api.ships.find(x => x.id === drag.id); const p = toMap(e.clientX, e.clientY);
    if (s && p) setDrag({ ...drag, ...plan(s, p, !!drag.override) });
  };
  const onUp = () => {
    if (!drag) return;
    const s = api.ships.find(x => x.id === drag.id);
    if (s?.ship.map && drag.length >= 1) {
      const m = s.ship.map;
      save(s.id, { x: drag.to.x, y: drag.to.y, facing: drag.facing, moved: (m.moved ?? 0) + drag.length, turned: (m.turned ?? 0) + drag.turn,
        prev: { x: m.x, y: m.y, facing: m.facing, moved: m.moved ?? 0, turned: m.turned ?? 0 } });
    }
    setDrag(null);
  };
  // tapping empty space places a ship that is not on the map yet
  const onTap = (e: React.MouseEvent) => {
    if (!sel || sel.ship.map || !sel.canEdit) return;
    const p = toMap(e.clientX, e.clientY); if (!p) return;
    save(sel.id, { x: p.x, y: p.y, facing: 0 });
  };
  // turning on the spot: a GM override only (ships turn while they fly)
  const turn = (by: number) => { if (sel?.ship.map && isGM) save(sel.id, { facing: sel.ship.map.facing + by }); };
  // the GM returns a ship to where it was before its last move (cancels a move or an override)
  const returnShip = () => {
    const pv = sel?.ship.map?.prev;
    if (!sel || !pv || !isGM) return;
    save(sel.id, { x: pv.x, y: pv.y, facing: pv.facing, moved: pv.moved ?? 0, turned: pv.turned ?? 0, prev: undefined });
  };
  // Round phases: first moves, then attacks (once every ship has made its first move), then finishing moves
  const stillMoving = shipsStillMoving(placed);
  const firstMoveDone = (id: string) => save(id, { firstMove: true });
  const passAttack = (id: string) => save(id, { attacked: true });
  // Ships must fly their full distance every round (in one go, or part now to get in range and the rest later in the round)
  const mustFly = (s: LoadedCampaignShip) => (s.ship.map && !isShipDestroyed(s.ship) ? flyLeft(s) : 0);

  // the focus ship's weapons: the longest range as a ring, the widest firing arc as a wedge
  const weapons = (focus?.ship.modules ?? []).filter(m => m.category === 'weapon');
  const ranges = weapons.map(getWeaponRange).filter((r): r is number => r !== null);
  const maxRange = ranges.length ? Math.max(...ranges) : null;
  const widest = weapons.length ? Math.max(...weapons.map(getWeaponArc)) : null;
  const posOf = (s?: LoadedCampaignShip): ShipMapPos | undefined => (s && drag?.id === s.id && s.ship.map ? { ...s.ship.map, ...drag.to, facing: drag.facing } : s?.ship.map);
  const fPos = posOf(focus), tPos = posOf(target);
  const dist = fPos && tPos ? shipDistance(fPos, tPos) : null;
  const wedge = (p: ShipMapPos, arc: number, rad: number) => {
    if (arc >= 360) return null;
    const a1 = ((p.facing - arc / 2) * Math.PI) / 180, a2 = ((p.facing + arc / 2) * Math.PI) / 180;
    const pt = (a: number) => `${p.x + Math.sin(a) * rad},${p.y - Math.cos(a) * rad}`;
    return `M${p.x},${p.y} L${pt(a1)} A${rad},${rad} 0 ${arc > 180 ? 1 : 0} 1 ${pt(a2)} Z`;
  };
  const selMove = sel && sel.ship.map ? flyLeft(sel) : 0;
  // the selected ship's movement cone (the GM's too: the GM flies by the same rules unless overriding)
  const cone = (() => {
    if (!sel?.ship.map || !sel.canEdit || selMove <= 0 || isShipDestroyed(sel.ship)) return null;
    if (!isGM && getShipPhase(sel.ship) === 'attack') return null; // waiting to attack: no moving now
    const p = sel.ship.map, tl = turnLeft(sel);
    const fan = forwardMoveFan(p, selMove, tl, 24);
    const paths = forwardMovePaths(p, selMove, tl);
    // the label sits just past the tip of the cone, straight ahead
    const a = (p.facing * Math.PI) / 180, d = selMove + 10;
    const lx = p.x + Math.sin(a) * d, ly = p.y - Math.cos(a) * d + 3;
    const inside = lx > 30 && lx < W - 30 && ly > 10 && ly < H - 4;
    return { from: { x: p.x, y: p.y }, fan, paths, label: inside ? { x: lx, y: ly } : null, text: tl >= 1 ? `${r0(selMove)} units · turn up to ${r0(tl)}°` : `${r0(selMove)} units · straight only` };
  })();

  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-border bg-slate-950 overflow-hidden max-sm:overflow-x-auto">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none max-sm:min-w-[540px]" role="img" aria-label="Space map"
          onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)} onClick={onTap}>
          {Array.from({ length: W / grid + 1 }, (_, i) => <line key={`c${i}`} x1={i * grid} y1={0} x2={i * grid} y2={H} stroke="#1e293b" strokeWidth={0.8} />)}
          {Array.from({ length: H / grid + 1 }, (_, i) => <line key={`r${i}`} x1={0} y1={i * grid} x2={W} y2={i * grid} stroke="#1e293b" strokeWidth={0.8} />)}
          {fPos && widest !== null && wedge(fPos, widest, maxRange ?? 120) && <path d={wedge(fPos, widest, maxRange ?? 120)!} fill="#38bdf814" stroke="#38bdf8" strokeWidth={0.8} />}
          {fPos && maxRange !== null && <circle cx={fPos.x} cy={fPos.y} r={maxRange} fill="none" stroke="#38bdf8" strokeWidth={1} strokeDasharray="5 4" />}
          {cone && (
            <g style={{ pointerEvents: 'none' }} opacity={drag ? 0.45 : 1}>
              {/* the movement cone: everywhere the ship can reach this round, flying forward and turning as it goes */}
              <polygon points={cone.fan.map(p => `${p.x},${p.y}`).join(' ')} fill="#22c55e1f" stroke="#22c55e" strokeWidth={0.8} strokeDasharray="3 3" strokeLinejoin="round" />
              <polyline points={cone.fan.slice(1).map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#22c55e" strokeWidth={1.2} />
              {!drag && cone.paths.map((c, i) => (
                <g key={i}>
                  <path d={curvePath(cone.from, c.to, c.theta)} fill="none" stroke="#4ade80" strokeWidth={0.9} opacity={0.75} />
                  {/* which way the ship faces at the end of that curve */}
                  <g transform={`translate(${c.to.x} ${c.to.y}) rotate(${c.facing})`}><polygon points="0,-4 3,2 -3,2" fill="#4ade80" /></g>
                </g>
              ))}
              {!drag && cone.label && (
                <text x={cone.label.x} y={cone.label.y} fontSize={9} fill="#86efac" textAnchor="middle">{cone.text}</text>
              )}
            </g>
          )}
          {drag && drag.length > 0 && <path d={drag.override ? `M${drag.from.x},${drag.from.y} L${drag.to.x},${drag.to.y}` : curvePath(drag.from, drag.to, drag.theta)} fill="none" stroke={drag.override ? '#f97316' : '#22c55e'} strokeWidth={1.4} strokeDasharray="4 3" />}
          {drag && !drag.override && (drag.strain ?? 0) > 0.05 && (
            <text x={drag.to.x} y={drag.to.y - 18} fontSize={9} fill="#fdba74" textAnchor="middle" opacity={0.4 + 0.6 * (drag.strain ?? 0)} style={{ pointerEvents: 'none' }}>keep dragging to override</text>
          )}
          {fPos && tPos && (
            <g>
              <line x1={fPos.x} y1={fPos.y} x2={tPos.x} y2={tPos.y} stroke="#facc15" strokeWidth={1.2} strokeDasharray="4 3" />
              <text x={(fPos.x + tPos.x) / 2} y={(fPos.y + tPos.y) / 2 - 4} fontSize={11} fill="#facc15" textAnchor="middle">{dist}</text>
            </g>
          )}
          {placed.map(s => {
            const p = posOf(s)!;
            const isSel = s.id === selected, isTarget = s.id === targetId;
            const dead = isShipDestroyed(s.ship);
            const color = dead ? '#475569' : s.id === focusId ? '#38bdf8' : s.isMine ? '#3b82f6' : '#f97316';
            return (
              <g key={s.id} transform={`translate(${p.x} ${p.y})`} onPointerDown={e => onShipDown(e, s)} onClick={e => e.stopPropagation()}
                style={{ cursor: s.canEdit && !dead ? 'grab' : 'default', touchAction: 'none' }} opacity={dead ? 0.85 : 1}>
                <circle r={16} fill="transparent" />
                {(isSel || isTarget) && <circle r={14} fill="none" stroke={isTarget ? '#facc15' : '#ffffff'} strokeWidth={1.2} />}
                {s.canEdit && (s.ship.map?.moved ?? 0) >= 1 && mustFly(s) >= 1 && drag?.id !== s.id && (
                  <>
                    <circle r={18} fill="none" stroke="#f59e0b" strokeWidth={1} strokeDasharray="3 2" />
                    <text y={35} fontSize={8.5} fill="#fbbf24" textAnchor="middle" style={{ pointerEvents: 'none' }}>must fly {r0(mustFly(s))} more</text>
                  </>
                )}
                <g transform={`rotate(${p.facing})`}>
                  <polygon points="0,-11 8,9 0,5 -8,9" fill={color} stroke="#0f172a" strokeWidth={1} />
                </g>
                {dead && <path d="M-9,-9 L9,9 M9,-9 L-9,9" stroke="#ef4444" strokeWidth={2.2} strokeLinecap="round" />}
                <text y={24} fontSize={10} fill={dead ? '#94a3b8' : '#e2e8f0'} textAnchor="middle" style={{ pointerEvents: 'none' }}>{s.name.slice(0, 16)}</text>
                {dead && <text y={35} fontSize={8.5} fill="#f87171" fontWeight={700} textAnchor="middle" style={{ pointerEvents: 'none' }}>DESTROYED</text>}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        {sel && sel.canEdit ? (
          <>
            <span className="font-semibold text-foreground">{sel.name}</span>
            {sel.ship.map ? (
              <>
                <span className="text-muted-foreground">
                  {isShipDestroyed(sel.ship) ? 'destroyed' : `drag forward inside the green cone: it turns as it flies${isGM ? ' (GM: drag on past the edge to override)' : ''} · fly ${r0(selMove)} of ${r0(getMoveAllowance(sel.ship))} · turn ${r0(turnLeft(sel))}° of ${r0(getTurnAllowance(sel.ship.map))}°`}
                </span>
                {drag && <span className={drag.override ? 'text-orange-400' : 'text-emerald-400'}>{r0(drag.length)} units{drag.turn ? `, turning ${r0(drag.turn)}°` : ''}{drag.override ? ' · GM override' : ''}</span>}
                {isGM && !isShipDestroyed(sel.ship) && <>
                  <span className="text-muted-foreground">GM turn on the spot:</span>
                  <Button size="icon" variant="outline" className="h-7 w-7" aria-label="Turn left" onClick={() => turn(-5)}><RotateCcw className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="outline" className="h-7 w-7" aria-label="Turn right" onClick={() => turn(5)}><RotateCw className="h-3.5 w-3.5" /></Button>
                </>}
                {!isShipDestroyed(sel.ship) && getShipPhase(sel.ship) === 'move' && (sel.ship.map.moved ?? 0) >= 1 && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => firstMoveDone(sel.id)}><Check className="h-3 w-3 mr-1" />First move done</Button>}
                {!isShipDestroyed(sel.ship) && getShipPhase(sel.ship) === 'move' && (sel.ship.map.moved ?? 0) < 1 && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => firstMoveDone(sel.id)}><Check className="h-3 w-3 mr-1" />Don't move first</Button>}
                {!isShipDestroyed(sel.ship) && getShipPhase(sel.ship) === 'attack' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => passAttack(sel.id)}><SkipForward className="h-3 w-3 mr-1" />{(sel.ship.map.fired ?? []).length ? 'Done attacking' : 'Pass on the attack'}</Button>}
                {isGM && sel.ship.map.prev && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={returnShip}><Undo2 className="h-3 w-3 mr-1" />Return ship</Button>}
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { save(sel.id, null); setSelected(null); }}><X className="h-3 w-3 mr-1" />Take off map</Button>
              </>
            ) : <span className="text-muted-foreground">tap the map to place it</span>}
          </>
        ) : <span className="text-muted-foreground">Tap or drag one of your ships.</span>}
        {placed.some(s => s.canEdit) && <NewRoundButton api={api} className="h-7 px-2 text-xs ml-auto" />}
        {unplaced.length > 0 && (
          <span className="flex items-center gap-1 flex-wrap max-sm:w-full">
            <span className="text-muted-foreground">Not on the map:</span>
            {unplaced.map(s => <Button key={s.id} size="sm" variant={selected === s.id ? 'default' : 'outline'} className="h-6 px-2 text-[11px]" onClick={() => setSelected(s.id)}><MapPin className="h-3 w-3 mr-1" />{s.name}</Button>)}
          </span>
        )}
      </div>
      {placed.length > 1 && (
        <p className="text-[11px] text-muted-foreground" data-ship-phase={stillMoving.length ? 'move' : 'attack'}>
          <span className={stillMoving.length ? 'text-emerald-400 font-semibold' : ''}>1. First moves</span> → <span className={!stillMoving.length ? 'text-sky-400 font-semibold' : ''}>2. Attacks</span> → 3. Finish moves, then New round.{' '}
          {stillMoving.length ? `Attacks wait until every ship has made its first move: still to move ${stillMoving.map(x => x.name).join(', ')}.` : 'Every ship has made its first move: attack (or pass), then finish your move.'}
          {sel?.ship.map && sel.canEdit && !isShipDestroyed(sel.ship) && ` ${sel.name}: ${getShipPhase(sel.ship) === 'move' ? 'making its first move (fly part of the distance, then press First move done)' : getShipPhase(sel.ship) === 'attack' ? 'waiting to attack' : 'attacked: finish its move'}.`}
        </p>
      )}
      {sel?.ship.map && isShipDestroyed(sel.ship) && <p className="text-[11px] text-red-400">{sel.name} is destroyed (its Hull or Structural Integrity is at 0): it can't fly, fire or be targeted.{isGM ? ' To bring it back, raise its Hull and Structure above 0 on its Hull & Reactor tab.' : ''}</p>}
      {sel?.ship.map && sel.canEdit && mustFly(sel) >= 1 && getMoveAllowance(sel.ship) > 0 && <p className="text-[11px] text-amber-400">{sel.name} must fly its full {r0(getMoveAllowance(sel.ship))} units this round: {r0(mustFly(sel))} still to go. You can fly part of it now (to get in range for an attack) and the rest before the round ends.</p>}
      {sel?.ship.map && !isShipDestroyed(sel.ship) && getMoveAllowance(sel.ship) <= 0 && <p className="text-[11px] text-amber-400">{sel.name} has no engine speed: put reactor points into an engine with a Max speed (Hull &amp; Reactor tab).</p>}
      {sel?.ship.map && !isShipDestroyed(sel.ship) && getTurnAllowance(sel.ship.map) <= 0 && <p className="text-[11px] text-muted-foreground">Roll {sel.name}'s Sublight Maneuvering on its Combat tab: each success lets it turn {TURN_PER_SUCCESS}° this round.</p>}
      {dist !== null && target && fPos && tPos && (
        <p className="text-[11px] text-muted-foreground">To {target.name}: <span className="text-foreground font-semibold">{dist} units</span>; you are {ARC_LABELS[attackArc(fPos, tPos)]}.{maxRange !== null ? ` Your longest weapon reaches ${maxRange}.` : ''}</p>
      )}
    </div>
  );
}
