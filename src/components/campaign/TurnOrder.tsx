import { useState } from 'react';
import type { BattleState } from '../../utils/battle';
import type { Initiative } from '../../utils/turnOrder';
import { phaseOrder, missingInitiative, setInitiative, nextStep, prevStep, dropFromOrder } from '../../utils/turnOrder';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronLeft, ChevronRight, Dices, ListOrdered, X } from 'lucide-react';

/** The turn order of the running combat. Each round: everyone declares, lowest initiative first, then everyone acts,
 * highest initiative first. The GM rolls initiative and moves it on; everyone sees whose step it is. */
export default function TurnOrder({ battle, isGM, mine, nameOf, onChange, rollFor }: {
  battle: BattleState; isGM: boolean;
  /** Token ids this screen runs (the GM's NPCs, or a player's own characters): highlighted as "you". */
  mine: ReadonlySet<string>;
  nameOf: (id: string) => string;
  onChange: (next: BattleState) => void;
  /** Rolls initiative for these characters. */
  rollFor: (ids: string[]) => Record<string, Initiative>;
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
  const nextLabel = !t || !order.length ? 'Next' : at < order.length - 1 ? 'Next' : t.phase === 'declare' ? 'Start acting' : 'Next round';

  return (
    <div className="rounded-xl border border-primary/30 bg-card p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <ListOrdered className="h-4 w-4 text-primary shrink-0" />
        <h2 className="text-sm font-semibold text-foreground">Turn order</h2>
        {t && order.length > 0 && (
          <span className="text-xs text-muted-foreground">
            Round {t.round} · <span className={`font-semibold ${t.phase === 'declare' ? 'text-amber-400' : 'text-emerald-400'}`}>{t.phase === 'declare' ? 'Declare' : 'Act'}</span>
            {t.phase === 'declare' ? ' (lowest initiative first)' : ' (highest initiative first)'}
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
                <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => onChange(setInitiative({ ...battle, turns: undefined }, rollFor(battle.tokens.map(k => k.id))))}
                  title="Roll everyone's initiative again and start over at round 1">Reroll all</Button>
                <Button size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => onChange(prevStep(battle))} aria-label="Back one step" title="Back one step"><ChevronLeft className="h-4 w-4" /></Button>
                <Button size="sm" className="h-7 text-xs gap-1" onClick={() => onChange(nextStep(battle))}>{nextLabel}<ChevronRight className="h-3 w-3" /></Button>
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
              <li key={k.id} className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs
                ${cur ? (t.phase === 'declare' ? 'border-amber-500/70 bg-amber-500/10' : 'border-emerald-500/70 bg-emerald-500/10') : 'border-border'} ${done ? 'opacity-50' : ''}`}
                aria-current={cur ? 'step' : undefined}>
                <span className="w-4 text-right text-muted-foreground tabular-nums shrink-0">{i + 1}</span>
                <span className={`flex-1 min-w-0 truncate ${cur ? 'font-semibold text-foreground' : 'text-foreground'}`}>
                  {nameOf(k.id)}{you && <span className="text-primary font-normal"> (you)</span>}
                  {cur && <span className="text-muted-foreground font-normal"> · {t.phase === 'declare' ? 'declaring' : 'acting'}</span>}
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
                    aria-label={`Take ${nameOf(k.id)} out of the turn order`} title="Take out of the turn order (stays on the map)"><X className="h-3.5 w-3.5" /></button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {t && order.length > 0 && missing.length > 0 && (
        <p className="text-[11px] text-muted-foreground">Not in the order yet: {missing.map(k => nameOf(k.id)).join(', ')}.</p>
      )}
    </div>
  );
}
