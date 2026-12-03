import { useEffect, useState } from 'react';
import { useChar } from '../../context/CharacterContext';
import { useCombat } from '../../context/CombatContext';
import { useBattleCombat } from '../../context/BattleCombatContext';
import type { Advantage } from '../../context/DiceRollContext';
import { getRoundsLeft } from '../../utils/gunData';
import { attackOptions, targetsInReach, rollPool, newExchangeId, rangeDifficulty, COVER_INFO, DEFAULT_LOCATION } from '../../utils/combat';
import type { CombatExchange, Cover } from '../../utils/combat';
import { INJURY_LOCATIONS, INJURY_LOCATION_LABELS } from '../../types/character';
import type { InjuryLocation } from '../../types/character';
import { Button } from '@/components/ui/button';
import { Crosshair, Dices, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

const KIND_LABEL = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' } as const;
const ADV: { key: Advantage; label: string }[] = [
  { key: 'normal', label: 'Normal' }, { key: 'advantage', label: 'Advantage' }, { key: 'disadvantage', label: 'Disadvantage' },
];

/** The Attack tab on a character card: pick a weapon, pick a target within its reach (here or by tapping the map), and
 * roll. The target's screen is asked for a defense roll; the result and the damage roll show under the map. */
export default function NpcAttack({ onOpenMagic }: { onOpenMagic?: () => void }) {
  const { character: c, setCharacter } = useChar();
  const { opponents, inCombat, actionsLeft, spendAction } = useCombat();
  const link = useBattleCombat();
  const myId = c.cloudId ?? c.id;
  const battle = link?.battle ?? null;
  const onMap = !!battle?.active && battle.tokens.some(t => t.id === myId);
  const options = attackOptions(c, opponents);
  const [key, setKey] = useState<string>(() => options.find(o => !o.blocked)?.key ?? options[0]?.key ?? '');
  const [adv, setAdv] = useState<Advantage>('normal');
  // A targeted attack aims at a chosen spot; any other attack lands on the torso
  const [targeted, setTargeted] = useState(false);
  const [loc, setLoc] = useState<InjuryLocation>('head');
  const [cover, setCover] = useState<Cover>('none');
  const chosen = options.find(o => o.key === key) ?? null;
  const targeting = link?.targeting?.attackerId === myId ? link.targeting : null;
  const targetId = targeting?.targetId;

  // While an attack is chosen here, the map shows its reach around this character
  const range = chosen?.range;
  const label = chosen?.name;
  useEffect(() => {
    if (!link || !onMap || range === undefined) return;
    link.setTargeting({ attackerId: myId, range, label, targetId: link.targeting?.attackerId === myId ? link.targeting.targetId : undefined });
  }, [range, label, onMap, myId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => link?.clearTargeting(myId), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!link) return null;
  if (!onMap) {
    return <p className="text-xs text-muted-foreground italic">Put {c.name} on the battle map to attack from here. (The GM adds characters from the Map panel.)</p>;
  }

  const targets = chosen ? targetsInReach(battle!, myId, chosen.range) : [];
  const target = targets.find(t => t.token.id === targetId);
  const pick = (id: string) => link.setTargeting({ attackerId: myId, range: chosen?.range ?? 0, label: chosen?.name, targetId: id });
  const noAction = inCombat && actionsLeft <= 0;
  const why = !chosen ? 'Pick an attack' : chosen.blocked ? chosen.blocked : chosen.dice <= 0 ? 'No dice to roll'
    : !target ? 'Pick a target' : !target.inRange ? `Out of reach (${target.gap} m, reach ${chosen.range} m)` : noAction ? 'No action left this turn' : '';

  const difficulty = chosen?.kind === 'ranged' && target ? rangeDifficulty(target.gap, chosen.range) : null;

  const roll = () => {
    if (!chosen || !target || why) return;
    if (inCombat && !spendAction()) { toast.error('No action left this turn', { description: 'New Turn gives it back.' }); return; }
    if (chosen.gunId) {
      const gid = chosen.gunId;
      setCharacter(p => ({ ...p, firearms: (p.firearms ?? []).map(x => (x.id === gid ? { ...x, rounds: Math.max(0, getRoundsLeft(x) - 1) } : x)) }));
    }
    const r = rollPool(chosen.dice, adv);
    const ex: CombatExchange = {
      id: newExchangeId(), at: Date.now(), senderId: '', attackerId: myId, targetId: target.token.id, kind: chosen.kind, gap: target.gap,
      attack: { name: chosen.name, dice: chosen.dice, rolls: r.dice, successes: r.successes, threshold: r.threshold },
      damage: chosen.damage, stage: 'defend',
      location: targeted ? loc : DEFAULT_LOCATION, targeted,
      ...(difficulty !== null ? { difficulty: { base: difficulty, cover } } : {}),
    };
    link.attack(ex);
  };

  return (
    <div className="space-y-2">
      {options.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No weapons yet. Add them on the full sheet.</p>
      ) : (
        <div className="rounded-md border border-border bg-muted/20 divide-y divide-border/50" role="radiogroup" aria-label="Attack">
          {options.map(o => (
            <button key={o.key} role="radio" aria-checked={o.key === key} onClick={() => setKey(o.key)}
              className={`w-full flex items-center gap-x-3 gap-y-0.5 flex-wrap px-2.5 py-1.5 text-left text-xs ${o.key === key ? 'bg-primary/15' : 'hover:bg-muted/50'}`}>
              <span className={`h-3 w-3 rounded-full border shrink-0 ${o.key === key ? 'border-primary bg-primary' : 'border-muted-foreground'}`} />
              <span className="font-semibold text-foreground flex-1 min-w-[7rem] truncate">{o.name}</span>
              <span className="text-muted-foreground">{KIND_LABEL[o.kind]} · reach {o.range} m</span>
              <span><span className="text-muted-foreground">Atk </span><span className="font-bold text-foreground">{o.dice}d6</span></span>
              <span><span className="text-muted-foreground">Dmg </span><span className="font-bold text-foreground">{o.damage.label}</span></span>
              {o.blocked && <span className="w-full text-[11px] text-destructive">{o.blocked}</span>}
            </button>
          ))}
        </div>
      )}

      <button onClick={onOpenMagic} className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
        <Sparkles className="h-3 w-3" />Spells: aim and cast them from the Magic tab. A damaging spell lands on everyone it hits.
      </button>

      {chosen && (
        <div className="space-y-1">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><Crosshair className="h-3.5 w-3.5" />Target <span className="font-normal">(or tap a token on the map)</span></p>
          {targets.length === 0 ? <p className="text-xs text-muted-foreground italic">Nobody else is on the map.</p> : (
            <div className="flex flex-wrap gap-1.5">
              {targets.map(t => (
                <Button key={t.token.id} size="sm" variant={t.token.id === targetId ? 'default' : 'outline'} disabled={!t.inRange}
                  className={`h-7 text-xs gap-1 ${t.enemy ? '' : 'border-dashed'}`} onClick={() => pick(t.token.id)}
                  title={t.inRange ? `${t.gap} m away` : `${t.gap} m away: out of reach`}>
                  {link.nameOf(t.token.id)}<span className={t.inRange ? 'opacity-70' : ''}>{t.gap} m</span>{!t.enemy && <span className="opacity-70">(ally)</span>}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {chosen?.kind === 'ranged' && (
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <select value={cover} onChange={e => setCover(e.target.value as Cover)} className="h-7 rounded-md border border-input bg-background px-1.5 text-xs" aria-label="Target's cover">
            {(Object.keys(COVER_INFO) as Cover[]).map(k => <option key={k} value={k}>{COVER_INFO[k].label}{COVER_INFO[k].add ? ` (+${COVER_INFO[k].add})` : ''}</option>)}
          </select>
          {difficulty !== null && (
            <span className="text-muted-foreground">Difficulty to hit <span className="font-bold text-foreground">{difficulty + COVER_INFO[cover].add}</span> ({difficulty} for {target!.gap} m of {chosen.range} m{COVER_INFO[cover].add ? `, +${COVER_INFO[cover].add} cover` : ''}). The target can raise it with Acrobatics or Intuition.</span>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap text-xs">
        <label className="flex items-center gap-1.5 cursor-pointer text-foreground">
          <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={targeted} onChange={e => setTargeted(e.target.checked)} />Targeted attack
        </label>
        {targeted ? (
          <select value={loc} onChange={e => setLoc(e.target.value as InjuryLocation)} className="h-7 rounded-md border border-input bg-background px-1.5 text-xs" aria-label="Aim at">
            {INJURY_LOCATIONS.map(l => <option key={l} value={l}>{INJURY_LOCATION_LABELS[l]}</option>)}
          </select>
        ) : <span className="text-muted-foreground">Lands on the torso</span>}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex rounded-md border border-border overflow-hidden" role="radiogroup" aria-label="Advantage">
          {ADV.map(a => (
            <button key={a.key} role="radio" aria-checked={adv === a.key} onClick={() => setAdv(a.key)}
              className={`px-2 py-1 text-[11px] font-medium ${adv === a.key ? 'bg-primary text-primary-foreground' : 'bg-muted/40 text-muted-foreground hover:bg-muted'}`}>{a.label}</button>
          ))}
        </div>
        <Button size="sm" className="h-8 gap-1" disabled={!!why} onClick={roll}>
          <Dices className="h-4 w-4" />Attack{chosen && target ? ` ${link.nameOf(target.token.id)}` : ''}{chosen ? ` (${chosen.dice}d6)` : ''}
        </Button>
        {why && <span className="text-[11px] text-muted-foreground">{why}</span>}
      </div>
      <p className="text-[11px] text-muted-foreground">
        The target rolls back on their screen (melee against melee; Acrobatics or Intuition against a shot). The result and your damage roll show under the map.{inCombat ? ' An attack uses your action for the turn.' : ''}
      </p>
    </div>
  );
}
