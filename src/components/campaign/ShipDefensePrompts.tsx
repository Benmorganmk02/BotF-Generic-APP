import { useEffect, useRef, useState } from 'react';
import { DiceRollProvider, useDiceRoll } from '../../context/DiceRollContext';
import DiceResultModal from '../dice/DiceResultModal';
import RollButton from '../dice/RollButton';
import { shipSkillDice, shipSkillDisadv, getManeuverDivisor } from '../../utils/shipData';
import type { CampaignShipsApi, LoadedCampaignShip } from '../../hooks/useCampaignShips';
import type { DefenseRequest } from '../../lib/api/campaignShips';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ShieldAlert, Send, X } from 'lucide-react';

/** "Raven is attacking your ship": shown to whoever runs the target (its owner and the GM), so the target's own side rolls its
 * Sublight Maneuvering, with its own crew's skills and vocations, and the successes go straight back to the attacker. */
/** `note`: on the campaign page, a short warning that points to the Ship combat history, where the roll is made. */
export default function ShipDefensePrompts({ api, onlyShipId, className = '', note = false }: { api: CampaignShipsApi; onlyShipId?: string; className?: string; note?: boolean }) {
  const mine = api.requests
    .map(r => ({ r, ship: api.ships.find(s => s.id === r.targetShipId) }))
    .filter((x): x is { r: DefenseRequest; ship: LoadedCampaignShip } => !!x.ship && x.ship.canEdit && (!onlyShipId || x.ship.id === onlyShipId))
    // one roll a ship this round, however many ships attack it
    .filter((x, i, all) => all.findIndex(y => y.ship.id === x.ship.id) === i);
  if (mine.length === 0) return null;
  if (note) {
    return (
      <div className={`space-y-1.5 ${className}`}>
        {mine.map(({ r, ship }) => (
          <div key={r.attackId} className="rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-1.5 flex items-center gap-2 flex-wrap text-xs" data-ship-threat={ship.id}>
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="flex-1 min-w-0 text-foreground"><span className="font-semibold text-amber-400">{r.attackerName}</span> is attacking {ship.name}: roll its maneuvering in Ship combat history.</span>
            <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" onClick={() => document.querySelector('[data-ship-log]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Go to it</Button>
          </div>
        ))}
      </div>
    );
  }
  return (
    <DiceRollProvider>
      <div className={`space-y-2 ${className}`}>
        {mine.map(({ r, ship }) => <Prompt key={r.attackId} req={r} target={ship} api={api} />)}
      </div>
      <DiceResultModal />
    </DiceRollProvider>
  );
}

export function Prompt({ req, target, api }: { req: DefenseRequest; target: LoadedCampaignShip; api: CampaignShipsApi }) {
  const { currentRoll } = useDiceRoll();
  const label = `Defend vs ${req.attackerName}: ${target.name} maneuvering`;
  const [typed, setTyped] = useState('');
  const seen = useRef(currentRoll?.id);
  const by = api.isGM && !target.isMine ? 'The GM' : target.name;
  useEffect(() => {
    if (!currentRoll || currentRoll.id === seen.current) return;
    seen.current = currentRoll.id;
    if (currentRoll.label === label) api.answerDefense(req, currentRoll.successes, by);
  }, [currentRoll, label, req, api, by]);
  const dice = shipSkillDice(target.ship, 'sublightManeuvering');
  const disadv = shipSkillDisadv(target.ship, 'sublightManeuvering');
  const divisor = getManeuverDivisor(target.ship);
  return (
    <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 flex items-center gap-x-3 gap-y-2 flex-wrap">
      <ShieldAlert className="h-4 w-4 text-destructive shrink-0" />
      <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-1.75rem)] text-xs">
        <p className="font-semibold text-foreground"><span className="text-destructive">{req.attackerName}</span> is attacking {target.name}!</p>
        <p className="text-muted-foreground">Roll {target.name}'s Sublight Maneuvering ({dice}d6{divisor > 1 ? `, divided by ${divisor} for its engines` : ''}). It is its roll for this round: it defends against every attacker and sets how far it may turn. They can't fire until it is made.</p>
      </div>
      <div className="flex items-center gap-1.5 max-sm:w-full max-sm:justify-end">
        {disadv !== 'auto-fail' && <RollButton label={label} diceCount={dice} inherentDisadvLvl={disadv as number} extras={{ inherentDisadvLvl: disadv as number, ...(divisor > 1 ? { successDivisor: divisor } : {}) }} />}
        <Input type="number" min={0} value={typed} onChange={e => setTyped(e.target.value)} placeholder="or type" className="h-8 w-20 text-xs" aria-label={`${target.name} maneuvering successes`} />
        <Button size="sm" className="h-8 px-2 text-xs" disabled={typed === ''} onClick={() => api.answerDefense(req, Math.max(0, parseInt(typed) || 0), by)}><Send className="h-3 w-3 mr-1" />Send</Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Dismiss" onClick={() => api.dismissRequest(req.attackId)}><X className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}
