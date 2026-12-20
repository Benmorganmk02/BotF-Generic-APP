import { useState } from 'react';
import type { BattleState } from '../../utils/battle';
import type { Declaration, DeclKind, Initiative } from '../../utils/turnOrder';
import { phaseOrder, missingInitiative, setInitiative, nextStep, prevStep, dropFromOrder, meleeAttackersOf, DECL_KINDS, MAX_NOTE } from '../../utils/turnOrder';
import { targetsNote, rollsPerTarget } from '../../utils/combat';
import type { FamiliarityKind } from '../../utils/gunData';
import { stepCost, movementLeft, WALK_SPEED } from '../../utils/battle';
import { slotOf, squadLabel } from '../../utils/squads';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronLeft, ChevronRight, Dices, ListOrdered, Megaphone, X } from 'lucide-react';

/** The turn order of the running combat. Each round: everyone declares, lowest initiative first, then everyone acts,
 * highest initiative first. The GM rolls initiative and moves it on; everyone sees whose step it is. */
export default function TurnOrder({ battle, isGM, mine, nameOf, onChange, rollFor, onDeclare, attacksFor, planned, onClearPlan, onMoveNow, onEndTurn, controls, shownId, onShow, card, threats = [], onNextRound }: {
  battle: BattleState; isGM: boolean;
  /** Token ids this screen runs (the GM's NPCs, or a player's own characters): highlighted as "you". */
  mine: ReadonlySet<string>;
  nameOf: (id: string) => string;
  onChange: (next: BattleState) => void;
  /** Rolls initiative for these characters. */
  rollFor: (ids: string[]) => Record<string, Initiative>;
  /** Saves a declaration (the GM's screen keeps it in the battle). */
  onDeclare: (charId: string, d: Declaration) => void;
  /** The attacks a character can declare (its weapons). */
  attacksFor: (charId: string) => { key: string; name: string; freeTargets: number; kind: string; automatic?: boolean; burst?: boolean; volley?: { kind: FamiliarityKind; profLevel: number; shots: number; label: string }; fullAuto?: { familiarity: number; profLevel: number } }[];
  /** Moves planned on this screen by dragging tokens in the Declare phase (not declared yet). */
  planned: Record<string, { x: number; y: number }>;
  onClearPlan: (charId: string) => void;
  /** Moves the token now (making its declared move on its turn to act). */
  onMoveNow: (charId: string, x: number, y: number) => void;
  /** Ends the acting character's turn (after the last one, the next round starts). */
  onEndTurn: (charId: string) => void;
  /** The characters this screen runs (the GM's NPCs, a player's own), whose controls show here during the turn order. */
  controls?: { id: string; name: string }[];
  /** Whose controls are showing, and picking another one (on its step it is picked by itself). */
  shownId?: string; onShow?: (id: string) => void;
  /** The shown character's controls (its card: health, attacks, magic, turn tracker). */
  card?: React.ReactNode;
  /** Characters this screen runs that are being targeted on someone else's turn, and by whom: they can react. */
  threats?: { id: string; name: string; by: string[] }[];
  /** The GM's Next round (after Last moves): it waits until every player is ready. */
  onNextRound?: () => void;
}) {
  const t = battle.turns;
  const missing = missingInitiative(battle);
  const order = t ? phaseOrder(battle, t.phase) : [];
  const at = order.findIndex(k => k.id === t?.currentId);
  const [editing, setEditing] = useState<Record<string, string>>({});
  const roll = (ids: string[]) => { if (ids.length) onChange(setInitiative(battle, rollFor(ids))); };
  const type = (id: string, raw: string) => {
    setEditing(e => ({ ...e, [id]: raw }));
    const v = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(v)) onChange(setInitiative(battle, { [id]: { v, tb: t?.init[id]?.tb ?? 0 } }));
  };
  const decl = t?.decl ?? {};
  const current = t?.currentId ? battle.tokens.find(k => k.id === t.currentId) : undefined;
  // whoever runs the character whose step it is declares for it (the GM can declare for anyone, for a missing player)
  const canDeclare = !!(t && t.phase === 'declare' && current && (mine.has(current.id) || isGM));
  const describe = (d: Declaration) => describeDecl(battle, nameOf, Object.keys(decl).find(id => decl[id] === d) ?? '', d);
  // a character whose controls show in this section declares and acts from its own card; anyone else (the GM running
  // a player's character for them) does it here
  const inCard = (id?: string) => !!(card && id && controls?.some(c => c.id === id));
  // a squad's place shows the squad (the GM sees its name, a player its front member and how many)
  const rowName = (id: string) => squadLabel(battle, id, nameOf, isGM) ?? nameOf(id);
  const nextLabel = !t || !order.length ? 'Next' : t.phase === 'move' ? 'Next round' : at < order.length - 1 ? 'Next' : t.phase === 'declare' ? 'Start acting' : 'Last moves';

  return (
    <div className="rounded-xl border border-primary/30 bg-card p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <ListOrdered className="h-4 w-4 text-primary shrink-0" />
        <h2 className="text-sm font-semibold text-foreground">{card ? 'Combat' : 'Turn order'}</h2>
        {t && order.length > 0 && (
          <span className="text-xs text-muted-foreground">
            Round {t.round} · <span className={`font-semibold ${t.phase === 'declare' ? 'text-amber-400' : t.phase === 'act' ? 'text-emerald-400' : 'text-sky-400'}`}>{t.phase === 'declare' ? 'Declare' : t.phase === 'act' ? 'Act' : 'Last moves'}</span>
            {t.phase === 'declare' ? ' (lowest initiative first)' : t.phase === 'act' ? ' (highest initiative first)' : ' (anyone with walking left can move)'}
          </span>
        )}
        {isGM && (
          <div className="flex items-center gap-1.5 ml-auto flex-wrap">
            {missing.length > 0 && (
              <Button size="sm" variant={t ? 'outline' : 'default'} className="h-7 text-xs gap-1" onClick={() => roll(missing.map(k => k.id))}
                title="Roll initiative for everyone on the map who has none yet">
                <Dices className="h-3 w-3" />{t ? `Roll for ${missing.length} new` : 'Roll initiative'}
              </Button>
            )}
            {t && order.length > 0 && (
              <>
                <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => onChange(setInitiative({ ...battle, turns: undefined }, rollFor(battle.tokens.filter(k => !k.down).map(k => k.id))))}
                  title="Roll everyone's initiative again and start over at round 1">Reroll all</Button>
                <Button size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => onChange(prevStep(battle))} aria-label="Back one step" title="Back one step"><ChevronLeft className="h-4 w-4" /></Button>
                <Button size="sm" className="h-7 text-xs gap-1" onClick={() => (t.phase === 'move' && onNextRound ? onNextRound() : onChange(nextStep(battle)))}>{nextLabel}<ChevronRight className="h-3 w-3" /></Button>
              </>
            )}
          </div>
        )}
      </div>

      {!t || !order.length ? (
        <p className="text-xs text-muted-foreground">
          {isGM ? 'Roll initiative to start. Everyone declares lowest first, then acts highest first, so quicker characters can react to what slower ones declared.'
            : 'Waiting for the GM to roll initiative.'}
        </p>
      ) : (
        <ol className="space-y-1">
          {order.map((k, i) => {
            const cur = i === at, done = at >= 0 && i < at, you = mine.has(k.id);
            const init = t.init[k.id];
            return (
              <li key={k.id} className={`flex items-center flex-wrap gap-x-2 gap-y-0.5 rounded-md border px-2 py-1 text-xs
                ${cur ? (t.phase === 'declare' ? 'border-amber-500/70 bg-amber-500/10' : 'border-emerald-500/70 bg-emerald-500/10') : 'border-border'} ${done ? 'opacity-50' : ''}`}
                aria-current={cur ? 'step' : undefined}>
                <span className="w-4 text-right text-muted-foreground tabular-nums shrink-0">{i + 1}</span>
                <span className={`flex-1 min-w-0 truncate ${cur ? 'font-semibold text-foreground' : 'text-foreground'}`}>
                  {you && onShow ? <button className={`underline-offset-2 hover:underline ${shownId === k.id ? 'text-primary' : ''}`} onClick={() => onShow(k.id)} title="Show its controls below">{rowName(k.id)}</button> : rowName(k.id)}{you && <span className="text-primary font-normal"> (you)</span>}
                  {cur && <span className="text-muted-foreground font-normal"> · {t.phase === 'declare' ? 'declaring' : 'acting'}</span>}
                  {t.phase === 'move' && <span className={`font-normal ${movementLeft(k) ? 'text-sky-400' : 'text-muted-foreground'}`}> · {movementLeft(k)} / {WALK_SPEED} m left</span>}
                </span>
                {isGM ? (
                  <Input type="number" inputMode="numeric" aria-label={`Initiative of ${nameOf(k.id)}`} title="Initiative (type to change it)"
                    className="h-6 w-14 text-xs px-1 text-center shrink-0" value={editing[k.id] ?? String(init?.v ?? '')}
                    onChange={e => type(k.id, e.target.value)} onBlur={() => setEditing(e => { const n = { ...e }; delete n[k.id]; return n; })} />
                ) : (
                  <span className="text-muted-foreground tabular-nums shrink-0" title="Initiative">{init?.v}</span>
                )}
                {isGM && (
                  <button className="text-muted-foreground hover:text-destructive shrink-0 p-0.5" onClick={() => onChange(dropFromOrder(battle, k.id))}
                    aria-label={`Take ${rowName(k.id)} out of the turn order`} title="Take out of the turn order (stays on the map)"><X className="h-3.5 w-3.5" /></button>
                )}
                {decl[k.id] && <span className="basis-full pl-6 text-[11px] text-muted-foreground break-words">{describe(decl[k.id])}</span>}
              </li>
            );
          })}
        </ol>
      )}
      {canDeclare && current && !inCard(current.id) && (
        <DeclareForm key={`${t!.round}:${current.id}`} name={nameOf(current.id)} selfId={current.id} tokens={battle.tokens.filter(k => k.id !== current.id && !k.down)}
          nameOf={nameOf} attacks={attacksFor(current.id)} attackers={meleeAttackersOf(battle, current.id)}
          plan={planned[current.id] ? { ...planned[current.id], cost: stepCost(current, planned[current.id]), left: battle.combat === false ? null : movementLeft(current) } : undefined}
          onClearPlan={() => onClearPlan(current.id)} gmForPlayer={isGM && !mine.has(current.id)} onDeclare={d => onDeclare(current.id, d)} />
      )}
      {/* the acting character's player (or the GM) ends its turn; after the last one a new round starts by itself */}
      {t?.phase === 'act' && current && (mine.has(current.id) || isGM) && !inCard(current.id) && (
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <Button size="sm" className="h-7 text-xs bg-emerald-600 hover:bg-emerald-600/90 text-white" onClick={() => onEndTurn(current.id)}>
            End {nameOf(current.id)}'s turn
          </Button>
          {at === order.length - 1 && <span className="text-[11px] text-muted-foreground">Last to act: then anyone with walking left can still move, and the next round starts.</span>}
        </div>
      )}
      {t?.phase === 'move' && (
        <p className="text-[11px] text-muted-foreground">
          Anyone with walking left can drag their token now. {isGM ? 'Press Next round once every player is ready; it also starts by itself when they are all ready and nobody has walking left.' : 'Press Ready under the map when you are done; the next round starts once every player is ready.'} The next round is a new turn for everybody: actions, reactions and walking come back.
        </p>
      )}
      {/* on its turn to act, a character with a declared move can make it in one tap */}
      {t?.phase === 'act' && current && (mine.has(current.id) || isGM) && !inCard(current.id) && decl[current.id]?.move && (decl[current.id].move!.x !== current.x || decl[current.id].move!.y !== current.y) && (
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onMoveNow(current.id, decl[current.id].move!.x, decl[current.id].move!.y)}>
            Make the declared move ({stepCost(current, decl[current.id].move!)} m)
          </Button>
          <span className="text-[11px] text-muted-foreground">Or drag {nameOf(current.id)} on the map.</span>
        </div>
      )}
      {t && order.length > 0 && missing.length > 0 && (
        <p className="text-[11px] text-muted-foreground">Not in the order yet: {missing.map(k => nameOf(k.id)).join(', ')}.</p>
      )}
      {/* Everything a character does happens here: on its step its controls open by themselves; at other times they
          are for reactions (a defense, a Shield spell) */}
      {card && controls && controls.length > 0 && (() => {
        const shown = controls.find(c => c.id === shownId);
        const acting = !!(t?.phase === 'act' && shown && current?.id === shown.id);
        const declaring = !!(t?.phase === 'declare' && shown && current?.id === shown.id);
        return (
          <div className="space-y-2 pt-2 border-t border-border">
            {threats.map(th => (
              <div key={th.id} className="flex items-center gap-2 flex-wrap rounded-md border border-amber-500/60 bg-amber-500/10 px-2 py-1 text-[11px]">
                <span className="text-amber-400 font-semibold flex-1">{th.by.join(', ')} {th.by.length === 1 ? 'is' : 'are'} targeting {th.name}: it can react.</span>
                {shownId !== th.id && <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" onClick={() => onShow?.(th.id)}>Show {th.name}'s reactions</Button>}
              </div>
            ))}
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Whose controls to show">
              <span className="text-[11px] text-muted-foreground">{isGM ? 'NPC controls:' : 'Your controls:'}</span>
              {controls.map(c => (
                <Button key={c.id} size="sm" variant={c.id === shownId ? 'default' : 'outline'} aria-pressed={c.id === shownId}
                  className={`h-6 text-[11px] px-2 max-w-[12rem] ${isGM && c.id === shownId ? 'bg-amber-500 hover:bg-amber-500/90 text-black' : ''}`} onClick={() => onShow?.(c.id)}>
                  <span className="truncate">{c.name}</span>{current?.id === c.id && <span className="ml-1 opacity-80">· {t?.phase === 'declare' ? 'declaring' : t?.phase === 'act' ? 'acting' : ''}</span>}
                </Button>
              ))}
            </div>
            {shown && !acting && !declaring && t && order.length > 0 && (
              <p className="text-[11px] text-muted-foreground">Not {shown.name}'s step: its reactions (a defense roll, a Shield spell) work any time; attacks open on its turn to act.</p>
            )}
            {card}
          </div>
        );
      })()}
    </div>
  );
}

/** The declaration for the character whose step it is: what it will do, at whom, and a note. */
function DeclareForm({ name, tokens, nameOf, attacks, attackers, plan, onClearPlan, gmForPlayer, onDeclare }: {
  name: string; selfId: string; tokens: BattleState['tokens']; nameOf: (id: string) => string;
  /** Who already declared a melee attack on this character: they count as its targets for the multi-target rule. */
  attackers: string[];
  /** The move planned by dragging the token on the map (how far, and how far it can walk). */
  plan?: { x: number; y: number; cost: number; left: number | null }; onClearPlan: () => void;
  attacks: { key: string; name: string; freeTargets: number; kind: string; automatic?: boolean; burst?: boolean; volley?: { kind: FamiliarityKind; profLevel: number; shots: number; label: string }; fullAuto?: { familiarity: number; profLevel: number } }[]; gmForPlayer: boolean; onDeclare: (d: Declaration) => void;
}) {
  const [kind, setKind] = useState<DeclKind>('attack');
  const [attack, setAttack] = useState(attacks[0]?.key ?? '');
  const [targets, setTargets] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const chosen = attacks.find(a => a.key === attack);
  const aims = kind === 'attack' || kind === 'spell';
  // melee attackers declared against this character count as targets too; its attack only hits the ones picked
  // single-shot ranged weapons and bursts only hit who is picked, so melee attackers don't count there
  const engaged = chosen && rollsPerTarget(chosen) ? targets.length : new Set([...targets, ...attackers]).size;
  const toggle = (id: string) => setTargets(l => (l.includes(id) ? l.filter(k => k !== id) : [...l, id]));
  const submit = () => onDeclare({
    kind, attack: kind === 'attack' ? chosen?.key : undefined, attackName: kind === 'attack' ? chosen?.name : undefined,
    targets: aims ? targets : [], note: note.trim().slice(0, MAX_NOTE), at: Date.now(),
    move: plan ? { x: plan.x, y: plan.y } : undefined,
  });
  return (
    <div className="rounded-md border border-amber-500/50 bg-amber-500/5 p-2 space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground"><Megaphone className="h-3.5 w-3.5 text-amber-400" />{name}: declare what you will do
        {gmForPlayer && <span className="font-normal text-muted-foreground">(you are declaring for the player)</span>}</p>
      {attackers.length > 0 && (
        <p className="text-[11px] text-amber-400">Attacked in melee by {attackers.map(nameOf).join(', ')}. They count as targets for the multi-target rule; your attack only hits who you pick.</p>
      )}
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Action">
        {DECL_KINDS.map(k => (
          <Button key={k.key} size="sm" role="radio" aria-checked={kind === k.key} variant={kind === k.key ? 'default' : 'outline'} className="h-7 text-xs" onClick={() => setKind(k.key)}>{k.label}</Button>
        ))}
      </div>
      {kind === 'attack' && attacks.length > 0 && (
        <select value={attack} onChange={e => setAttack(e.target.value)} aria-label="Weapon" className="h-7 w-full sm:w-auto max-w-full rounded-md border border-input bg-background px-1.5 text-xs">
          {attacks.map(a => <option key={a.key} value={a.key}>{a.name}</option>)}
        </select>
      )}
      {aims && (
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">{kind === 'attack' ? 'Target (pick several to attack them all with one roll):' : 'Aimed at:'}</p>
          <div className="flex flex-wrap gap-1.5">
            {tokens.map(k => (
              <Button key={k.id} size="sm" variant={targets.includes(k.id) ? 'default' : 'outline'} aria-pressed={targets.includes(k.id)} className="h-7 text-xs max-w-[11rem]" onClick={() => toggle(k.id)}>
                <span className="truncate">{nameOf(k.id)}</span>
              </Button>
            ))}
          </div>
          {kind === 'attack' && engaged > 1 && <p className="text-[11px] text-amber-400">{targetsNote(chosen, engaged)}</p>}
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap text-[11px]">
        {plan ? (
          <>
            <span className="text-foreground">Movement: <span className="font-semibold">{plan.cost} m</span>{plan.left !== null ? ` of ${plan.left} m` : ''} (the outline on the map)</span>
            <button className="underline underline-offset-2 text-muted-foreground" onClick={onClearPlan}>No movement</button>
          </>
        ) : <span className="text-muted-foreground">Movement: drag {name} on the map to plan where it moves (it moves when it acts).</span>}
      </div>
      <Input value={note} maxLength={MAX_NOTE} onChange={e => setNote(e.target.value)} placeholder="Anything else (optional): flank left, guard the door..." className="h-8 text-xs" aria-label="Declaration note" />
      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" className="h-8 gap-1" onClick={submit} disabled={aims && kind === 'attack' && !targets.length}><Megaphone className="h-3.5 w-3.5" />Declare</Button>
        <span className="text-[11px] text-muted-foreground">Everyone sees it. Characters with higher initiative declare after you and can react.</span>
      </div>
    </div>
  );
}

/** One line for a declaration: what, with which weapon, at whom, how far it moves, and the note. */
export function describeDecl(battle: BattleState, nameOf: (id: string) => string, charId: string, d: Declaration): string {
  const kind = DECL_KINDS.find(k => k.key === d.kind)?.label ?? d.kind;
  const who = d.targets.map(nameOf).filter(Boolean).join(', ');
  const tok = battle.tokens.find(k => k.id === charId);
  const mv = d.move && tok ? ` · moves ${stepCost(tok, d.move)} m` : '';
  return `${kind}${d.kind === 'attack' && d.attackName ? ` with ${d.attackName}` : ''}${who ? ` → ${who}` : ''}${mv}${d.note ? ` · "${d.note}"` : ''}`;
}

/** Which step of the turn order a character is on: declaring, acting, or waiting (reactions only). Undefined
 * when no turn order is running. */
export type TurnStepOf = 'declare' | 'act' | 'wait' | undefined;
export function turnStepOf(battle: BattleState | null | undefined, id: string): TurnStepOf {
  const t = battle?.active && battle.combat !== false ? battle.turns : undefined;
  if (!t) return undefined;
  // a squad member is on its squad's step
  const slot = slotOf(battle, id);
  if (t.currentId === slot && t.phase === 'declare') return 'declare';
  if (t.currentId === slot && t.phase === 'act') return 'act';
  return 'wait';
}

/** The turn part of a character's card, shown on its own step: the declaration form while it declares; while it
 * acts, what it declared, its declared move in one tap, and End turn. */
export function TurnPanel({ battle, charId, isGM, mine, nameOf, attacksFor, planned, onClearPlan, onDeclare, onMoveNow, onEndTurn }: {
  battle: BattleState; charId: string; isGM: boolean; mine: ReadonlySet<string>; nameOf: (id: string) => string;
  attacksFor: (charId: string) => { key: string; name: string; freeTargets: number; kind: string; automatic?: boolean; burst?: boolean; volley?: { kind: FamiliarityKind; profLevel: number; shots: number; label: string }; fullAuto?: { familiarity: number; profLevel: number } }[];
  planned: Record<string, { x: number; y: number }>; onClearPlan: (charId: string) => void;
  onDeclare: (charId: string, d: Declaration) => void;
  onMoveNow: (charId: string, x: number, y: number) => void; onEndTurn: (charId: string) => void;
}) {
  const t = battle.turns;
  const me = battle.tokens.find(k => k.id === charId);
  const step = turnStepOf(battle, charId);
  if (!t || !me || !step || step === 'wait') return null;
  // a squad member declares and acts for its squad (the declaration is kept on the squad's place)
  const slot = slotOf(battle, charId);
  const d = t.decl?.[slot];
  if (step === 'declare') {
    return (
      <DeclareForm key={`${t.round}:${charId}`} name={nameOf(charId)} selfId={charId} tokens={battle.tokens.filter(k => k.id !== charId && !k.down)}
        nameOf={nameOf} attacks={attacksFor(charId)} attackers={meleeAttackersOf(battle, charId)}
        plan={planned[charId] ? { ...planned[charId], cost: stepCost(me, planned[charId]), left: battle.combat === false ? null : movementLeft(me) } : undefined}
        onClearPlan={() => onClearPlan(charId)} gmForPlayer={isGM && !mine.has(charId)} onDeclare={dd => onDeclare(charId, dd)} />
    );
  }
  const order = phaseOrder(battle, 'act');
  const last = order.length > 0 && order[order.length - 1].id === slot;
  const moveLeft = d?.move && (d.move.x !== me.x || d.move.y !== me.y) ? d.move : undefined;
  return (
    <div className="rounded-md border border-emerald-500/60 bg-emerald-500/5 p-2 space-y-1.5 text-xs">
      <p className="font-semibold text-foreground">{squadLabel(battle, charId, nameOf, isGM) ?? nameOf(charId)}'s turn to act</p>
      <p className="text-[11px] text-muted-foreground break-words">
        {d ? <>Declared: <span className="text-foreground">{describeDecl(battle, nameOf, slot, d)}</span>. Follow it through below (the declared attack is picked for you), or change it: use any tab.</>
          : 'Nothing was declared: do what you like below.'}
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        {moveLeft && (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onMoveNow(charId, moveLeft.x, moveLeft.y)}>
            Make the declared move ({stepCost(me, moveLeft)} m)
          </Button>
        )}
        <Button size="sm" className="h-7 text-xs bg-emerald-600 hover:bg-emerald-600/90 text-white" onClick={() => onEndTurn(charId)}>End {squadLabel(battle, charId, nameOf, isGM) ?? nameOf(charId)}'s turn</Button>
      </div>
      {last && <p className="text-[11px] text-muted-foreground">Last to act: then anyone with walking left can still move, and the next round starts.</p>}
    </div>
  );
}
