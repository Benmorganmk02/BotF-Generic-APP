import type { BattleState } from '../../utils/battle';
import type { Character } from '../../types/character';
import { getHPMax } from '../../utils/mechanics';
import { squadOf, squadFront, standingMembers, squadTokens, setSquadLeader, setSquadTogether } from '../../utils/squads';
import { Button } from '@/components/ui/button';
import { Crown, Users } from 'lucide-react';

/** Above the GM's NPC card when the NPC shown is in a squad: every member with its health, which one leads, and
 * picking which member's card to show. The member shown leads the squad's attack. */
export default function SquadBar({ battle, shownId, onShow, sheetOf, onChange }: {
  battle: BattleState | null; shownId?: string; onShow: (id: string) => void;
  sheetOf: (id: string) => Character | null;
  /** Changes the battle (the GM's screen saves it). */
  onChange: (next: BattleState) => void;
}) {
  const squad = shownId ? squadOf(battle, shownId) : undefined;
  if (!battle || !squad) return null;
  const members = squadTokens(battle, squad);
  const standing = standingMembers(battle, squad);
  const front = squadFront(battle, squad);
  const total = members.reduce((n, t) => {
    const c = sheetOf(t.id);
    return c ? { hp: n.hp + Math.max(0, c.hitPoints.current), max: n.max + getHPMax(c.level) } : n;
  }, { hp: 0, max: 0 });
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 space-y-1.5" data-squad-bar>
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <Users className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span className="font-semibold text-foreground">{squad.name}</span>
        <span className="text-muted-foreground">{standing.length} of {members.length} standing{total.max > 0 ? ` · health ${total.hp} / ${total.max}` : ''}</span>
        <label className="flex items-center gap-1 ml-auto cursor-pointer text-muted-foreground" title="Dragging one member moves the whole squad the same way">
          <input type="checkbox" className="h-3 w-3 accent-amber-500" checked={squad.together !== false} onChange={e => onChange(setSquadTogether(battle, squad.id, e.target.checked))} />Move together
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Members of ${squad.name}`}>
        {members.map(t => {
          const c = sheetOf(t.id);
          const max = c ? getHPMax(c.level) : 0;
          const hp = c ? Math.max(0, Math.min(max, c.hitPoints.current)) : 0;
          const pct = max > 0 ? (hp / max) * 100 : 0;
          return (
            <button key={t.id} onClick={() => onShow(t.id)} aria-pressed={t.id === shownId}
              title={`${t.name}: ${c ? `${hp} / ${max} health` : 'health not known'}${t.down ? ' (down)' : ''}${t.id === front?.id ? '. Holds the squad\'s place in the turn order.' : ''}`}
              className={`min-w-[5.5rem] max-w-[10rem] rounded-md border px-1.5 py-1 text-left text-[11px] ${t.id === shownId ? 'border-amber-500 bg-amber-500/20' : 'border-border hover:bg-muted/50'} ${t.down ? 'opacity-40' : ''}`}>
              <span className="flex items-center gap-1">
                {t.id === front?.id && <Crown className="h-3 w-3 text-amber-400 shrink-0" />}
                <span className="truncate font-medium text-foreground">{t.name}</span>
              </span>
              <span className="block h-1 mt-0.5 rounded bg-muted overflow-hidden"><span className="block h-full bg-red-500" style={{ width: `${pct}%` }} /></span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 flex-wrap text-[11px] text-muted-foreground">
        <span className="flex-1 min-w-[12rem]">The member shown leads: on its Attack tab, the whole squad makes the same attack, each with its own sheet. Hits land on the member they were aimed at.</span>
        {shownId && front && shownId !== members[0]?.id && !battle.tokens.find(t => t.id === shownId)?.down && (
          <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" onClick={() => onChange(setSquadLeader(battle, shownId))} title="Put this member first: it holds the squad's place in the turn order">Make leader</Button>
        )}
      </div>
    </div>
  );
}
