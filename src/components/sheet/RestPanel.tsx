import { BedDouble } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useChar } from '../../context/CharacterContext';
import { useCombat } from '../../context/CombatContext';
import { REST_LEVELS, RestLevel, applyRest, restInfo } from '../../utils/rest';

/** The rest buttons (Short rest, Long rest, Full rest, Full Restore), using the one shared rest rule. The Breather is
 * listed too but happens by itself at End Combat. Resting is blocked during combat. `card` is the Resources tab
 * version; `button` is a small Rest button that opens the same list (NPC cards). */
export default function RestPanel({ variant }: { variant: 'card' | 'button' }) {
  const { character: c, setCharacter } = useChar();
  const { inCombat } = useCombat();

  const rest = (level: RestLevel) => {
    const { summary } = applyRest(c, level);
    setCharacter(p => applyRest(p, level).character);
    toast.success(`${c.name || 'Character'}: ${restInfo(level).label}`, {
      description: summary.length ? `${summary.join('. ')}.` : 'Already fully rested; nothing changed.', duration: 7000,
    });
  };

  const list = (
    <div className="space-y-2">
      {REST_LEVELS.map(r => (
        <div key={r.id} className="flex items-start justify-between gap-2 rounded-md border border-border bg-muted/20 p-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              {r.label} <span className="text-xs font-normal text-muted-foreground">· {r.time}</span>
            </p>
            <p className="text-xs text-muted-foreground">{r.needs}{r.untracked ? ' (not really tracked)' : ''}</p>
            <p className="text-xs text-foreground/80">{r.gives}</p>
          </div>
          {r.id === 'breather'
            ? <span className="text-[11px] text-muted-foreground shrink-0 pt-1">Automatic</span>
            : <Button size="sm" variant="outline" className="h-7 text-xs shrink-0 touch:h-9" disabled={inCombat}
                onClick={() => rest(r.id)} title={inCombat ? 'End combat before resting' : `Take a ${r.label.toLowerCase()}`}>
                Rest
              </Button>}
        </div>
      ))}
      {inCombat && <p className="text-xs text-amber-500">In combat: end combat before resting.</p>}
    </div>
  );

  if (variant === 'button') {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" title="Rest: short, long, full rest or full restore">
            <BedDouble className="h-3 w-3" />Rest
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)] p-3">
          <h4 className="text-sm font-semibold text-foreground mb-2">Rest</h4>
          {list}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-2">
      <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><BedDouble className="h-4 w-4" />Rest</h4>
      {list}
    </div>
  );
}
