import { useState } from 'react';
import { usePersistedState } from '../../utils/usePersistedState';
import type { Advantage } from '../../context/DiceRollContext';
import type { CombatExchange, DefenseOption, RollRecord } from '../../utils/combat';
import { hitTierLabel } from '../../utils/gunData';
import { INJURY_LOCATION_LABELS } from '../../types/character';
import { COVER_INFO, effectiveArmor } from '../../utils/combat';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronDown, ChevronRight, Dices, Shield, Swords, X } from 'lucide-react';

const KIND_WORD = { melee: 'melee', ranged: 'ranged', magic: 'spell' } as const;

/** The dice of a roll, successes highlighted. */
function DiceRow({ r }: { r: RollRecord }) {
  if (!r.rolls.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-0.5 align-middle">
      {r.rolls.map((d, i) => (
        <span key={i} className={`inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold ${d >= r.threshold ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{d}</span>
      ))}
    </span>
  );
}

function DefensePicker({ options, onRoll }: { options: DefenseOption[]; onRoll: (o: DefenseOption, adv: Advantage) => void }) {
  const [adv, setAdv] = useState<Advantage>('normal');
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {options.map(o => (
          <Button key={o.key} size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={o.dice <= 0 && o.guaranteed <= 0} onClick={() => onRoll(o, adv)}
            title={o.note}>
            <Shield className="h-3 w-3" />{o.name} <span className="font-bold">{o.dice}d6</span>{o.note && <span className="text-muted-foreground">({o.note})</span>}
          </Button>
        ))}
      </div>
      <div className="inline-flex rounded-md border border-border overflow-hidden" role="radiogroup" aria-label="Defense advantage">
        {(['normal', 'advantage', 'disadvantage'] as Advantage[]).map(a => (
          <button key={a} role="radio" aria-checked={adv === a} onClick={() => setAdv(a)}
            className={`px-2 py-0.5 text-[11px] capitalize ${adv === a ? 'bg-primary text-primary-foreground' : 'bg-muted/40 text-muted-foreground hover:bg-muted'}`}>{a}</button>
        ))}
      </div>
    </div>
  );
}

/** A short result for the one-line view: "Hit, 12 dmg torso", "Miss", "Waiting for defense"... */
function shortResult(ex: CombatExchange, whom: string): { text: string; tone: string } {
  if (ex.stage === 'defend') return { text: `waiting for ${whom}'s defense`, tone: 'text-amber-500' };
  if (!ex.outcome?.hit) return { text: ex.shield ? 'blocked by shield' : ex.kind === 'magic' ? 'avoided' : 'miss', tone: ex.shield ? 'text-sky-400' : 'text-muted-foreground' };
  if (ex.stage === 'damage') return { text: 'hit, waiting for damage', tone: 'text-amber-500' };
  const dmg = ex.dmg ? (ex.dmg.total > 0 ? `${ex.dmg.total} dmg${ex.dmg.location ? ` ${INJURY_LOCATION_LABELS[ex.dmg.location].toLowerCase()}` : ''}` : 'no damage') : 'hit';
  return { text: `${ex.dmg ? `hit, ${dmg}` : dmg}${ex.down ? ', down' : ''}`, tone: 'text-destructive' };
}

function Entry({ ex, nameOf, defense, canOverride, canDamage, applierName, needsMe, onDefend, onTyped, onDamage, onDismiss }: {
  ex: CombatExchange; nameOf: (id: string) => string;
  /** This screen has something to do on it (defend, type a defense, roll damage): always shown in full. */
  needsMe: boolean;
  /** The defenses this screen can roll for the target (null: it is not this screen's roll). */
  defense: DefenseOption[] | null;
  canOverride: boolean; canDamage: boolean; applierName: string;
  onDefend: (o: DefenseOption, adv: Advantage) => void; onTyped: (n: number | null) => void; onDamage: () => void; onDismiss: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const who = nameOf(ex.attackerId) || 'Someone', whom = nameOf(ex.targetId) || 'someone';
  const border = ex.stage === 'miss' ? 'border-border' : ex.outcome?.hit ? 'border-destructive/50' : 'border-amber-500/50';
  if (!needsMe && !open) {
    const r = shortResult(ex, whom);
    return (
      <div className="flex items-center gap-1.5 text-[11px] leading-tight px-1 py-0.5 rounded hover:bg-muted/40" data-exchange={ex.stage}>
        <button onClick={() => setOpen(true)} className="flex-1 min-w-0 flex items-center gap-1.5 text-left" aria-expanded={false} title="Show the full roll">
          <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="truncate text-foreground">{ex.counter && <span className="text-amber-400">Counter: </span>}<span className="font-semibold">{who}</span> <span className="text-muted-foreground">→</span> <span className="font-semibold">{whom}</span> <span className="text-muted-foreground">({ex.attack.name})</span></span>
          <span className={`shrink-0 font-semibold ${r.tone}`}>{r.text}</span>
        </button>
        <button onClick={onDismiss} className="text-muted-foreground hover:text-foreground shrink-0" aria-label="Hide this attack" title="Hide this attack (only on your screen)"><X className="h-3 w-3" /></button>
      </div>
    );
  }
  return (
    <div className={`rounded-md border ${border} bg-card px-2.5 py-2 space-y-1.5 text-xs`} data-exchange={ex.stage}>
      <div className="flex items-start gap-2">
        {needsMe ? <Swords className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />
          : <button onClick={() => setOpen(false)} aria-expanded title="Shrink to one line" className="text-muted-foreground hover:text-foreground"><ChevronDown className="h-3.5 w-3.5 mt-0.5 shrink-0" /></button>}
        <p className="flex-1 text-foreground">{ex.counter && <span className="text-amber-400 font-semibold">Counter: </span>}<span className="font-semibold">{who}</span> {ex.counter ? 'hits back at' : 'attacks'} <span className="font-semibold">{whom}</span> with {ex.attack.name} <span className="text-muted-foreground">({KIND_WORD[ex.kind]}, {ex.gap} m, {ex.targeted ? 'aimed at the ' : ''}{INJURY_LOCATION_LABELS[ex.location].toLowerCase()})</span></p>
        <button onClick={onDismiss} className="text-muted-foreground hover:text-foreground" aria-label="Hide this attack" title="Hide this attack (only on your screen)"><X className="h-3.5 w-3.5" /></button>
      </div>
      {ex.difficulty && <p className="text-muted-foreground">Difficulty to hit: <span className="font-semibold text-foreground">{ex.difficulty.base + COVER_INFO[ex.difficulty.cover].add}</span>{ex.stage === 'defend' ? '. The target can raise it.' : ''}</p>}
      {ex.kind === 'magic'
        ? <p className="flex items-center gap-1.5 flex-wrap"><span className="text-muted-foreground">Spell:</span> <span className="font-bold text-foreground">{ex.attack.successes} point{ex.attack.successes === 1 ? '' : 's'}</span> <span className="text-muted-foreground">({ex.damage.amount ?? 0} damage, no attack roll)</span></p>
        : <p className="flex items-center gap-1.5 flex-wrap"><span className="text-muted-foreground">Attack:</span> <span className="font-bold text-foreground">{ex.attack.successes} successes</span> <span className="text-muted-foreground">({ex.attack.dice}d6)</span> <DiceRow r={ex.attack} /></p>}
      {ex.shield && <p className="text-sky-400">{whom}'s shield cancelled {ex.shield.used} {ex.kind === 'magic' ? (ex.shield.used === 1 ? 'point' : 'points') : (ex.shield.used === 1 ? 'success' : 'successes')} ({ex.shield.had - ex.shield.used > 0 ? `${ex.shield.had - ex.shield.used} shield left` : 'the shield broke'}).</p>}

      {ex.defense && !(ex.kind === 'magic' && ex.defense.by === 'none') ? (
        <p className="flex items-center gap-1.5 flex-wrap"><span className="text-muted-foreground">Defense:</span>
          {ex.defense.by === 'none' ? <span className="text-foreground">none</span> : <>
            <span className="font-bold text-foreground">{ex.defense.successes} successes</span>
            <span className="text-muted-foreground">({ex.defense.by === 'typed' ? 'typed in' : `${ex.defense.name}, ${ex.defense.dice}d6`})</span> <DiceRow r={ex.defense} />
          </>}
        </p>
      ) : null}
      {ex.mutual && !ex.counter && ex.defense && <p className="text-[11px] text-amber-400">{whom}'s defense roll was also its attack on {who} (one melee roll each){ex.defense.successes > ex.attack.successes ? ': it won, see the counter.' : '.'}</p>}
      {ex.defense ? null : defense ? (
        <div className="space-y-1">
          <p className="font-semibold text-amber-500">{whom} must defend: {ex.kind === 'melee' ? 'roll melee against it (equal successes cancel out)' : ex.kind === 'ranged' ? 'roll Acrobatics or Intuition to raise the difficulty (one roll covers every shot at them this round)' : 'pick a roll'}</p>
          <DefensePicker options={defense} onRoll={onDefend} />
        </div>
      ) : (
        <p className="text-muted-foreground italic">Waiting for {whom}'s defense roll ({applierName})...</p>
      )}

      {!ex.defense && canOverride && (
        <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-muted-foreground">
          <span>Rolled real dice, or they are away?</span>
          <Input type="number" min={0} value={typed} onChange={e => setTyped(e.target.value)} placeholder="0" className="h-6 w-12 text-xs px-1 text-center" aria-label="Their defense successes" />
          <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" disabled={typed === ''} onClick={() => onTyped(Math.max(0, parseInt(typed) || 0))}>Use these successes</Button>
          <Button size="sm" variant="ghost" className="h-6 text-[11px] px-2" onClick={() => onTyped(null)}>No defense</Button>
        </div>
      )}

      {ex.outcome && (
        <p className={`font-semibold ${ex.outcome.hit ? 'text-destructive' : 'text-muted-foreground'}`}>
          {ex.kind === 'magic'
            ? ex.outcome.hit ? `The spell lands: ${ex.outcome.net} point${ex.outcome.net === 1 ? '' : 's'} get${ex.outcome.net === 1 ? 's' : ''} through.` : ex.shield ? 'The shield stopped all of it.' : `${whom} avoided it.`
            : !ex.outcome.hit
              ? ex.outcome.challenge !== undefined ? `Miss: it needed more than ${ex.outcome.challenge} success${ex.outcome.challenge === 1 ? '' : 'es'}.` : `No hit: equal or fewer successes than ${whom}'s.`
              : `${ex.outcome.tier ? `${hitTierLabel(ex.outcome.tier)}! ` : 'Hit! '}Won by ${ex.outcome.net}${ex.outcome.challenge !== undefined ? ` over ${ex.outcome.challenge}` : ''}. ${ex.outcome.armor ? `Armor ${ex.outcome.armor}${ex.damage.ap ? ` (AP ${ex.damage.ap > 0 ? '+' : ''}${ex.damage.ap}: counts as ${effectiveArmor(ex.outcome.armor, ex.damage.ap)})` : ''}: ${ex.outcome.through > 0 ? `${ex.outcome.through} get${ex.outcome.through === 1 ? 's' : ''} through.` : ((ex.damage.ap ?? 0) > 0 ? 'it stops the damage (an armor-piercing round does not wear it down).' : 'it stops the damage but is worn down.')}` : 'No armor there.'}`}
        </p>
      )}

      {ex.stage === 'damage' && (canDamage ? (
        <div className="flex items-end gap-2 flex-wrap">
          <Button size="sm" variant="destructive" className="h-7 text-xs gap-1" onClick={onDamage}>
            <Dices className="h-3 w-3" />Roll damage ({ex.damage.label}{ex.damage.kind === 'perSuccess' ? ` × ${ex.outcome?.through}` : ''})
          </Button>
        </div>
      ) : <p className="text-muted-foreground italic">Waiting for {who}'s damage roll...</p>)}

      {ex.dmg && (
        <p className="text-foreground"><span className="font-bold text-destructive">{ex.dmg.total > 0 ? `${ex.dmg.total} damage` : 'No damage'}</span>{ex.dmg.location ? ` to the ${INJURY_LOCATION_LABELS[ex.dmg.location].toLowerCase()}` : ''} <span className="text-muted-foreground">({ex.dmg.formula})</span></p>
      )}
      {ex.stage === 'done' && (
        ex.applied
          ? <p className={ex.applied.auto ? 'text-emerald-500' : 'text-amber-500'}>{ex.applied.auto ? `${whom}'s sheet took it: ${ex.applied.note}.` : ex.applied.note}{ex.down ? <span className="text-destructive font-semibold"> {whom} is down.</span> : null}</p>
          : <p className="text-muted-foreground italic">Waiting for {applierName} to take it on {whom}'s sheet (change health by hand if they are away).</p>
      )}
    </div>
  );
}

/** The attacks on the map, newest first, under the map for everyone in the campaign. Each one asks the target's screen
 * for a defense, then the attacker for damage, then the target's screen takes the hit. */
export default function CombatLog({ exchanges, nameOf, defenseFor, canOverride, canDamage, applierName, onDefend, onTyped, onDamage, onDismiss, onClear }: {
  exchanges: CombatExchange[]; nameOf: (id: string) => string;
  defenseFor: (ex: CombatExchange) => DefenseOption[] | null;
  canOverride: (ex: CombatExchange) => boolean; canDamage: (ex: CombatExchange) => boolean; applierName: (ex: CombatExchange) => string;
  onDefend: (ex: CombatExchange, o: DefenseOption, adv: Advantage) => void; onTyped: (ex: CombatExchange, n: number | null) => void;
  onDamage: (ex: CombatExchange) => void; onDismiss: (id: string) => void; onClear: () => void;
}) {
  const [shown, setShown] = usePersistedState('botv_combat_log_open', true, 365 * 24 * 60 * 60 * 1000);
  const [more, setMore] = useState(false);
  if (!exchanges.length) return null;
  const needs = (ex: CombatExchange) => (ex.stage === 'defend' && (!!defenseFor(ex) || canOverride(ex))) || (ex.stage === 'damage' && canDamage(ex));
  const newest = [...exchanges].reverse();
  const mine = newest.filter(needs);
  const rest = newest.filter(ex => !needs(ex));
  const LIMIT = 3;
  const visible = shown ? (more ? rest : rest.slice(0, LIMIT)) : [];
  const render = (ex: CombatExchange) => (
    <Entry key={ex.id} ex={ex} nameOf={nameOf} defense={ex.stage === 'defend' ? defenseFor(ex) : null} canOverride={canOverride(ex)} canDamage={canDamage(ex)}
      applierName={applierName(ex)} needsMe={needs(ex)} onDefend={(o, a) => onDefend(ex, o, a)} onTyped={n => onTyped(ex, n)} onDamage={() => onDamage(ex)} onDismiss={() => onDismiss(ex.id)} />
  );
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex items-center gap-2">
        <button onClick={() => setShown(v => !v)} className="flex items-center gap-1.5 text-xs font-semibold text-foreground hover:text-primary" aria-expanded={shown}>
          {shown ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
          Combat history <span className="font-normal text-muted-foreground">({exchanges.length})</span>
        </button>
        <div className="flex-1 h-px bg-border" />
        <Button size="sm" variant="ghost" className="h-6 text-[11px] px-2" onClick={onClear}>Clear</Button>
      </div>
      {mine.map(render)}
      {visible.length > 0 && <div className="divide-y divide-border/40">{visible.map(render)}</div>}
      {shown && rest.length > LIMIT && (
        <button onClick={() => setMore(m => !m)} className="text-[11px] text-muted-foreground hover:text-foreground px-1">
          {more ? 'Show fewer' : `Show ${rest.length - LIMIT} older`}
        </button>
      )}
    </div>
  );
}
