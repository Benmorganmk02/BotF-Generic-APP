import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCombat } from '../../context/CombatContext';
import { multiTargetPenalty, singleShotNote } from '../../utils/multiTarget';

/** Number of opponents being attacked. Shared across all weapons on the sheet. */
/** `singleShot`: a single-shot ranged weapon, which rolls once per target instead of taking dice off one roll. */
export default function OpponentCounter({ singleShot = false }: { singleShot?: boolean }) {
  const { opponents, setOpponents, noMultiPenalty, setNoMultiPenalty } = useCombat();
  const penalty = multiTargetPenalty(opponents, 0, noMultiPenalty);
  return (
    <div className="flex items-center gap-1 flex-wrap" title="Opponents you are attacking with one roll (shared by every weapon). The first added one costs 2 attack dice, each after that 1 more.">
      <span className="text-xs text-muted-foreground shrink-0">Opponents:</span>
      <Button size="icon" variant="outline" className="h-6 w-6 shrink-0"
        onClick={() => setOpponents(opponents - 1)} disabled={opponents <= 1}>
        <Minus className="h-3 w-3" />
      </Button>
      <Input type="number" min={1} value={opponents}
        onChange={e => setOpponents(parseInt(e.target.value))}
        className="h-6 w-11 text-xs px-1 text-center" />
      <Button size="icon" variant="outline" className="h-6 w-6 shrink-0"
        onClick={() => setOpponents(opponents + 1)}>
        <Plus className="h-3 w-3" />
      </Button>
      {opponents > 1 && (
        <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground basis-full justify-end">
          {singleShot ? <span className={noMultiPenalty ? '' : 'text-amber-400 font-semibold'}>{singleShotNote(opponents, 0, noMultiPenalty)}</span>
            : <span className={penalty ? 'text-amber-400 font-semibold' : ''}>{penalty ? `-${penalty} attack dice` : 'No penalty'}</span>}
          <label className="flex items-center gap-1 cursor-pointer" title="Tick when a weapon or ability removes the multi-target penalty (a Greatsword's first added target is free on its own)">
            <input type="checkbox" className="h-3 w-3 accent-primary" checked={noMultiPenalty} onChange={e => setNoMultiPenalty(e.target.checked)} />penalty removed
          </label>
        </span>
      )}
    </div>
  );
}
