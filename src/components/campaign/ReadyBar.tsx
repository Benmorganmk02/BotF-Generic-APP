import { Button } from '@/components/ui/button';
import { Check, Hourglass } from 'lucide-react';

/** Ready for the next round: who is ready, who the round is waiting for, and a player's own Ready button. */
export default function ReadyBar({ players, meId, isGM, onReady }: {
  /** The players who have to be ready, by their characters' names. */
  players: { id: string; names: string[]; ready: boolean }[];
  meId: string; isGM: boolean;
  onReady: (ready: boolean) => void;
}) {
  if (!players.length) return null;
  const me = players.find(p => p.id === meId);
  const done = players.filter(p => p.ready).length;
  const all = done === players.length;
  return (
    <div className={`flex items-center gap-2 flex-wrap rounded-md border px-2.5 py-1.5 text-xs ${all ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-border bg-muted/20'}`} aria-live="polite">
      <span className="font-semibold text-foreground whitespace-nowrap">Ready for the next round: {done} of {players.length}</span>
      <span className="flex items-center gap-1 flex-wrap min-w-0">
        {players.map(p => (
          <span key={p.id} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${p.ready ? 'bg-emerald-500/20 text-emerald-400' : 'bg-muted text-muted-foreground'}`}>
            {p.ready ? <Check className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}{p.names.join(' & ')}{p.id === meId ? ' (you)' : ''}
          </span>
        ))}
      </span>
      {me && (
        <Button size="sm" variant={me.ready ? 'outline' : 'default'} className={`h-7 text-xs ml-auto ${me.ready ? '' : 'bg-emerald-600 hover:bg-emerald-600/90 text-white'}`} onClick={() => onReady(!me.ready)}>
          {me.ready ? 'Not ready' : 'Ready'}
        </Button>
      )}
      {!me && isGM && <span className="text-[11px] text-muted-foreground ml-auto">{all ? 'Everyone is ready: press Next round.' : 'Next round waits for everyone (or start it anyway).'}</span>}
    </div>
  );
}
