import { useState } from 'react';
import type { BattleState } from '../../utils/battle';
import { makeSquad, joinSquad, leaveSquad, disbandSquad, renameSquad, squadOf, MAX_SQUADS } from '../../utils/squads';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Users, X } from 'lucide-react';

/** GM: group NPCs on the map into squads (one place in the turn order; they move and attack together), and change or
 * break up the squads. */
export default function SquadManager({ battle, onChange }: { battle: BattleState; onChange: (next: BattleState) => void }) {
  const npcs = battle.tokens.filter(t => t.kind === 'npc');
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const squads = battle.squads ?? [];
  if (npcs.length < 2 && squads.length === 0) return null;
  const toggle = (id: string) => setPicked(l => (l.includes(id) ? l.filter(k => k !== id) : [...l, id]));
  const create = () => { onChange(makeSquad(battle, name, picked)); setPicked([]); setName(''); };
  const live = picked.filter(id => npcs.some(t => t.id === id));
  return (
    <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 space-y-2" data-squads>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground"><Users className="h-3.5 w-3.5 text-amber-400" />Squads
        <span className="font-normal text-[11px] text-muted-foreground">One place in the turn order; they move and attack together. Only you see the squads.</span></p>
      {squads.map((sq, i) => {
        const others = npcs.filter(t => !sq.members.includes(t.id));
        return (
          <div key={sq.id} className="rounded-md border border-border bg-card/50 px-2 py-1.5 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold rounded bg-amber-500 text-black px-1">S{i + 1}</span>
              <Input key={sq.name} defaultValue={sq.name} maxLength={40} aria-label={`Name of squad ${i + 1}`} className="h-6 w-40 text-[11px] px-2 max-sm:flex-1"
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                onBlur={e => { const v = e.target.value.trim(); if (v && v !== sq.name) onChange(renameSquad(battle, sq.id, v)); }} />
              <Button size="sm" variant="outline" className="h-6 text-[11px] px-2 ml-auto" onClick={() => onChange(disbandSquad(battle, sq.id))} title="Break the squad up: its members carry on as single NPCs">Break up</Button>
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {sq.members.map((id, k) => {
                const t = battle.tokens.find(x => x.id === id);
                if (!t) return null;
                return (
                  <span key={id} className={`inline-flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] ${t.down ? 'opacity-50 line-through' : ''}`}>
                    {k === 0 && <span className="text-amber-400" title="Leader">★</span>}{t.name}
                    <button className="text-muted-foreground hover:text-destructive" onClick={() => onChange(leaveSquad(battle, id))} aria-label={`Take ${t.name} out of ${sq.name}`} title="Take out of the squad"><X className="h-3 w-3" /></button>
                  </span>
                );
              })}
              {others.length > 0 && (
                <select value="" onChange={e => e.target.value && onChange(joinSquad(battle, sq.id, e.target.value))} aria-label={`Add an NPC to ${sq.name}`}
                  className="h-6 rounded-md border border-input bg-background px-1 text-[11px]">
                  <option value="">+ Add NPC</option>
                  {others.map(t => <option key={t.id} value={t.id}>{t.name}{squadOf(battle, t.id) ? ' (moves from its squad)' : ''}</option>)}
                </select>
              )}
            </div>
          </div>
        );
      })}
      {npcs.length >= 2 && squads.length < MAX_SQUADS && (
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">New squad: tap the NPCs to put in it (the first one tapped leads), then make it.</p>
          <div className="flex flex-wrap gap-1">
            {npcs.map(t => (
              <Button key={t.id} size="sm" variant={live.includes(t.id) ? 'default' : 'outline'} aria-pressed={live.includes(t.id)} className="h-6 text-[11px] px-2 max-w-[10rem]" onClick={() => toggle(t.id)}>
                <span className="truncate">{live.includes(t.id) && live[0] === t.id ? '★ ' : ''}{t.name}</span>
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder={`Squad ${squads.length + 1}`} aria-label="New squad name" className="h-7 w-44 text-xs max-sm:flex-1" />
            <Button size="sm" className="h-7 text-xs gap-1" disabled={live.length < 2} onClick={create}><Plus className="h-3 w-3" />Make squad{live.length ? ` of ${live.length}` : ''}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
