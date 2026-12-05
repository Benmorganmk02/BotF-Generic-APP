import { BedDouble } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useChar } from '../../context/CharacterContext';
import { useCombat } from '../../context/CombatContext';
import { restStaminaDice, restManaDice, restHealth, rollRest, applyRest, restSummary, RestFocus } from '../../utils/rest';

/** The rests, from the one shared rest rule (utils/rest.ts). The Breather happens by itself at End Combat; the Short
 * rest is a button (pick stamina or mana first). Resting is blocked during combat. `card` is the Resources tab
 * version; `button` is a small Rest button that opens the same thing (campaign NPC cards). */
export default function RestPanel({ variant = 'card' }: { variant?: 'card' | 'button' }) {
  const { character: c, setCharacter } = useChar();
  const { inCombat } = useCombat();
  const sta = restStaminaDice(c), mana = restManaDice(c);

  const shortRest = (focus: RestFocus) => {
    const r = rollRest(c, 'short', focus);
    const lines = restSummary(c, r);
    setCharacter(p => applyRest(p, r));
    toast.success(`${c.name || 'Character'}: Short rest (${focus})`, { description: `${lines.join('. ')}.`, duration: 9000 });
  };

  const body = (
    <div className="space-y-2">
      <div className="rounded-md border border-border bg-muted/20 p-2 space-y-0.5">
        <p className="text-sm font-medium text-foreground">
          Breather <span className="text-xs font-normal text-muted-foreground">· happens by itself at End Combat</span>
        </p>
        <p className="text-xs text-foreground/80">
          Roll stamina ({sta}d6) and mana ({mana}d6): each gets back half its successes, rounded down. Health +{restHealth(c, 'breather')} (your level).
        </p>
      </div>
      <div className="rounded-md border border-border bg-muted/20 p-2 space-y-1.5">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            Short rest <span className="text-xs font-normal text-muted-foreground">· 1 hour, uninterrupted, no immediate danger</span>
          </p>
          <p className="text-xs text-foreground/80">
            Pick stamina or mana: it gets back all its roll's successes, the other half (rounded down). Health +{restHealth(c, 'short')} (5 × level).
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant="outline" className="h-7 text-xs touch:h-9" disabled={inCombat} onClick={() => shortRest('stamina')}
            title={inCombat ? 'End combat before resting' : 'Short rest: all stamina successes, half mana successes'}>
            Short rest: stamina
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs touch:h-9" disabled={inCombat} onClick={() => shortRest('mana')}
            title={inCombat ? 'End combat before resting' : 'Short rest: all mana successes, half stamina successes'}>
            Short rest: mana
          </Button>
        </div>
        {inCombat && <p className="text-xs text-amber-500">In combat: end combat before resting.</p>}
      </div>
      <p className="text-xs text-muted-foreground">Rests don't heal injuries or repair armor. Long rest, Full rest and Full Restore are coming next.</p>
    </div>
  );

  if (variant === 'button') {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" title="Rest (Short rest)">
            <BedDouble className="h-3 w-3" />Rest
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)] p-3">
          <h4 className="text-sm font-semibold text-foreground mb-2">Rest</h4>
          {body}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-2">
      <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><BedDouble className="h-4 w-4" />Rest</h4>
      {body}
    </div>
  );
}
