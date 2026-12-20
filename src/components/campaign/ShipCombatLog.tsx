import { useState } from 'react';
import type { CampaignShipsApi, LoadedCampaignShip, ShipLogEntry } from '../../hooks/useCampaignShips';
import type { DefenseRequest } from '../../lib/api/campaignShips';
import { describeShipHit } from '../../utils/shipData';
import { usePersistedState } from '../../utils/usePersistedState';
import { DiceRollProvider } from '../../context/DiceRollContext';
import DiceResultModal from '../dice/DiceResultModal';
import { Prompt } from './ShipDefensePrompts';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, Flame } from 'lucide-react';

/** The ship combat history under the space map, like the character combat history under the battle map: each attack on one
 * line (asked for the target's maneuvering, the roll back, the hit). An attack waiting for a ship this screen runs shows its
 * maneuvering roll right there. */
export default function ShipCombatLog({ api }: { api: CampaignShipsApi }) {
  const [shown, setShown] = usePersistedState('botv_ship_log_open', true, 365 * 24 * 60 * 60 * 1000);
  const [more, setMore] = useState(false);
  // the maneuvering rolls this screen has to make: every ship it runs that is being attacked and has not rolled this round
  // (read from the saved ships, so they are here even if the message about the attack never arrived)
  const mine = api.requests
    .map(req => ({ req, ship: api.ships.find(s => s.id === req.targetShipId) }))
    .filter((x): x is { req: DefenseRequest; ship: LoadedCampaignShip } => !!x.ship && x.ship.canEdit)
    // one roll a ship: several attackers share it
    .filter((x, i, all) => all.findIndex(y => y.ship.id === x.ship.id) === i);
  if (!api.log.length && !mine.length) return null;
  const waiting = new Set(mine.map(m => m.req.attackId));
  const rest = [...api.log].reverse().filter(e => !waiting.has(e.id));
  const LIMIT = 3;
  const visible = shown ? (more ? rest : rest.slice(0, LIMIT)) : [];
  return (
    <DiceRollProvider>
      <div className="space-y-1" aria-live="polite" data-ship-log>
        <div className="flex items-center gap-2">
          <button onClick={() => setShown(v => !v)} className="flex items-center gap-1.5 text-xs font-semibold text-foreground hover:text-primary" aria-expanded={shown}>
            {shown ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
            Ship combat history <span className="font-normal text-muted-foreground">({api.log.length})</span>
          </button>
          <div className="flex-1 h-px bg-border" />
          <Button size="sm" variant="ghost" className="h-6 text-[11px] px-2" onClick={api.clearLog}>Clear</Button>
        </div>
        {mine.map(p => <Prompt key={p.req.attackId} req={p.req} target={p.ship} api={api} />)}
        {visible.length > 0 && <div className="divide-y divide-border/40">{visible.map(e => <Line key={e.id} e={e} />)}</div>}
        {shown && rest.length > LIMIT && (
          <button onClick={() => setMore(m => !m)} className="text-[11px] text-muted-foreground hover:text-foreground px-1">
            {more ? 'Show fewer' : `Show ${rest.length - LIMIT} older`}
          </button>
        )}
      </div>
      <DiceResultModal />
    </DiceRollProvider>
  );
}

function Line({ e }: { e: ShipLogEntry }) {
  const result = e.hit
    ? { text: `hit: ${describeShipHit({ ...e.hit, attacker: undefined })}`, tone: 'text-destructive' }
    : e.answer ? { text: `${e.answer.by || e.targetName} rolled ${e.answer.successes} maneuvering`, tone: 'text-foreground' }
      : { text: `waiting for ${e.targetName}'s maneuvering roll`, tone: 'text-amber-500' };
  return (
    <div className="flex items-start gap-1.5 px-1 py-1 text-[11px]" data-ship-log-entry={e.hit ? 'hit' : e.answer ? 'answered' : 'asked'}>
      <Flame className="h-3 w-3 mt-0.5 text-muted-foreground shrink-0" />
      <p className="flex-1 min-w-0">
        <span className="font-semibold text-foreground">{e.attackerName}</span> <span className="text-muted-foreground">→</span> <span className="font-semibold text-foreground">{e.targetName}</span>
        {e.hit && e.answer ? <span className="text-muted-foreground"> (their maneuvering {e.answer.successes})</span> : null}{' '}
        <span className={result.tone}>{result.text}</span>
      </p>
    </div>
  );
}
