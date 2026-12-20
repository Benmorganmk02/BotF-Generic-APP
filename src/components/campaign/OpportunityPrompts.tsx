import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Zap } from 'lucide-react';
import type { AttackOption } from '../../utils/combat';
import type { OpportunityOffer } from '../../utils/opportunity';
import { ENGAGEMENT_LABELS, rangeDis } from '../../utils/engagement';

/** Opportunity attacks waiting on this screen (the GM's for NPCs, a player's for their own characters): who may make one,
 * on whom and why, with the weapon to use. Attack spends a reaction and rolls with advantage; the target defends as
 * usual in Combat history below. */
export default function OpportunityPrompts({ offers, nameOf, optionsFor, reactionsLeft, onTake, onDrop }: {
  offers: OpportunityOffer[];
  nameOf: (id: string) => string;
  optionsFor: (attackerId: string) => AttackOption[];
  /** Reactions the attacker has left (undefined: its card is not open here). */
  reactionsLeft: (attackerId: string) => number | undefined;
  onTake: (o: OpportunityOffer, key: string) => void;
  onDrop: (o: OpportunityOffer) => void;
}) {
  if (!offers.length) return null;
  return (
    <div className="rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-2 space-y-2" data-opportunities>
      <div className="flex items-center gap-1.5">
        <Zap className="h-3.5 w-3.5 text-amber-400" />
        <span className="text-xs font-semibold text-foreground">Opportunity attacks</span>
        <span className="text-[11px] text-muted-foreground">1 reaction each, rolled with advantage; the target defends normally</span>
      </div>
      {offers.map(o => <Offer key={o.id} o={o} nameOf={nameOf} options={optionsFor(o.attackerId)} left={reactionsLeft(o.attackerId)} onTake={onTake} onDrop={onDrop} />)}
    </div>
  );
}

function Offer({ o, nameOf, options, left, onTake, onDrop }: {
  o: OpportunityOffer; nameOf: (id: string) => string; options: AttackOption[]; left: number | undefined;
  onTake: (o: OpportunityOffer, key: string) => void; onDrop: (o: OpportunityOffer) => void;
}) {
  const [key, setKey] = useState(options[0]?.key ?? '');
  const chosen = options.find(x => x.key === key) ?? options[0];
  const dis = chosen?.length ? rangeDis(chosen.length, o.at) : 0;
  const why = o.reason === 'leave' ? `${nameOf(o.targetId)} ran out of its reach without disengaging` : `${nameOf(o.targetId)} closed in to fight it, and its weapon reaches further`;
  const blocked = !chosen ? 'No melee weapon to attack with' : left === 0 ? 'No reactions left this turn' : '';
  return (
    <div className="space-y-1 border-t border-amber-500/30 pt-1.5 first:border-0 first:pt-0">
      <p className="text-[11px] text-foreground"><span className="font-semibold">{nameOf(o.attackerId)}</span> may attack <span className="font-semibold">{nameOf(o.targetId)}</span>: {why} (at {ENGAGEMENT_LABELS[o.at]}).</p>
      <div className="flex items-center gap-1.5 flex-wrap">
        {options.length > 1 && (
          <select className="h-7 rounded-md border border-input bg-background px-1.5 text-[11px] max-w-[14rem]" value={chosen?.key ?? ''} onChange={e => setKey(e.target.value)} aria-label="Weapon for the opportunity attack">
            {options.map(x => <option key={x.key} value={x.key}>{x.name} ({x.dice} dice)</option>)}
          </select>
        )}
        {options.length === 1 && chosen && <span className="text-[11px] text-muted-foreground">{chosen.name}, {chosen.dice} dice</span>}
        <Button size="sm" className="h-7 text-[11px] px-2" disabled={!!blocked} title={blocked || undefined} onClick={() => chosen && onTake(o, chosen.key)}>Opportunity attack</Button>
        <Button size="sm" variant="ghost" className="h-7 text-[11px] px-2" onClick={() => onDrop(o)}>Let it go</Button>
        <span className="text-[11px] text-muted-foreground">
          {blocked || [left !== undefined ? `${left} reaction${left === 1 ? '' : 's'} left` : 'card not open here: take the reaction off by hand', dis ? `${ENGAGEMENT_LABELS[o.at]} is outside this weapon's ranges: ${dis >= 2 ? 'double disadvantage, so it rolls with disadvantage' : 'its disadvantage cancels the advantage'}` : ''].filter(Boolean).join(' · ')}
        </span>
      </div>
    </div>
  );
}
