import { BedDouble } from 'lucide-react';
import { useChar } from '../../context/CharacterContext';
import { breatherStaminaDice, breatherManaDice } from '../../utils/rest';

/** The rests, on the Resources tab. Only the Breather is built so far: it happens by itself at End Combat. */
export default function RestPanel() {
  const { character: c } = useChar();
  const sta = breatherStaminaDice(c), mana = breatherManaDice(c);
  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-2">
      <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5"><BedDouble className="h-4 w-4" />Rest</h4>
      <div className="rounded-md border border-border bg-muted/20 p-2 space-y-0.5">
        <p className="text-sm font-medium text-foreground">
          Breather <span className="text-xs font-normal text-muted-foreground">· happens by itself at End Combat</span>
        </p>
        <p className="text-xs text-foreground/80">
          Roll stamina ({sta}d6) and mana ({mana}d6): each gets back half its successes, rounded down. Health gets back
          your level (+{Math.max(0, c.level)}).
        </p>
        <p className="text-xs text-muted-foreground">Injuries and armor are not restored.</p>
      </div>
      <p className="text-xs text-muted-foreground">Short rest, Long rest, Full rest and Full Restore are coming next.</p>
    </div>
  );
}
