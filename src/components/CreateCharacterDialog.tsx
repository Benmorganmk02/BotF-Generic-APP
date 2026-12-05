import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createDefaultCharacter } from '../utils/defaults';
import { Character, MagicSource } from '../types/character';
import { MAGIC_SOURCES, MAGIC_SOURCE_INFO, FABRICATED_NAMES } from '../utils/magic';
import { WORLDS, getWorld, getEra, eraLabel, eraWordOf, characterEras, characterEraNum, raceAllowed, backgroundAllowed, raceInEra, archetypeInEra } from '../data/worlds';

interface Props {
  open: boolean; onClose: () => void; onCreate: (char: Character, opts?: { npc: boolean }) => void;
  /** False hides the GM/NPC type, for players creating a character in a campaign. */
  allowGM?: boolean;
  /** Show a box to add the new character as an NPC in the campaign it is being created for. */
  npcOption?: boolean;
  /** The world to start on (a campaign's type); the picker can still change it. */
  defaultWorld?: string;
  /** The Aeontide to start on (a campaign's era); the picker can still change it. */
  defaultEra?: number;
}

type Mode = 'archetype' | 'custom';
const DEFAULT_WORLD = WORLDS[0].id;

export default function CreateCharacterDialog({ open, onClose, onCreate, allowGM = true, npcOption = false, defaultWorld, defaultEra }: Props) {
  const startWorld = defaultWorld && getWorld(defaultWorld) ? defaultWorld : DEFAULT_WORLD;
  const [name, setName] = useState('');
  const [player, setPlayer] = useState('');
  const [type, setType] = useState<'normal' | 'gm'>('normal');
  const [npc, setNpc] = useState(false);
  const [worldId, setWorldId] = useState(startWorld);
  // Aeontide (era) number for worlds that have eras; undefined = the world's default
  const startEra = startWorld === defaultWorld ? characterEraNum(startWorld, defaultEra) : undefined;
  const [eraNum, setEraNum] = useState<number | undefined>(startEra);
  const [mode, setMode] = useState<Mode>('archetype');
  const [archetypeId, setArchetypeId] = useState('');
  const [raceId, setRaceId] = useState('');
  const [backgroundId, setBackgroundId] = useState('');
  // Casters pick which half of magic is innate (see utils/magic.ts)
  const [magicSource, setMagicSource] = useState<MagicSource | ''>('');

  const world = getWorld(worldId)!;
  const hasContent = world.races.length > 0 || world.backgrounds.length > 0;
  const era = getEra(world.id, eraNum);
  // The era limits archetypes for every build, and races for archetype builds (only Aeltherans remain on Aethelphere in
  // Aeontides 4-5); a custom build can still be any race.
  const eraArchetypes = world.archetypes.filter(a => archetypeInEra(a, era));
  const eraRaces = world.races.filter(r => raceInEra(r, era));
  const archetype = eraArchetypes.find(a => a.id === archetypeId);

  // Archetype heroes only see what crosses over with their archetype and race;
  // custom heroes can be any race with any background.
  const races = !archetype ? [] : mode === 'custom' ? world.races : eraRaces.filter(r => raceAllowed(archetype, r));
  const race = races.find(r => r.id === raceId);
  const backgrounds = !archetype || !race ? []
    : mode === 'custom' ? world.backgrounds : world.backgrounds.filter(b => backgroundAllowed(b, archetype, race));
  const background = backgrounds.find(b => b.id === backgroundId);

  const reset = () => {
    setName(''); setPlayer(''); setType('normal'); setNpc(false); setWorldId(startWorld); setEraNum(startEra);
    setMode('archetype'); setArchetypeId(''); setRaceId(''); setBackgroundId(''); setMagicSource('');
  };
  // opening the dialog starts on the campaign's world
  useEffect(() => {
    if (!open) return;
    setWorldId(startWorld); setEraNum(startEra);
    setArchetypeId(''); setRaceId(''); setBackgroundId(''); setMagicSource('');
  }, [open, startWorld, startEra]);
  const clearPicks = () => { setArchetypeId(''); setRaceId(''); setBackgroundId(''); setMagicSource(''); };

  const changeWorld = (id: string) => { setWorldId(id); setEraNum(undefined); clearPicks(); };
  const changeEra = (n: number) => { setEraNum(n); clearPicks(); };
  const changeMode = (m: Mode) => { setMode(m); setRaceId(''); setBackgroundId(''); };
  const changeArchetype = (id: string) => { setArchetypeId(id); setRaceId(''); setBackgroundId(''); if (id !== 'caster') setMagicSource(''); };
  const changeRace = (id: string) => { setRaceId(id); setBackgroundId(''); };

  const complete = !hasContent || (
    !!archetype
    && (races.length === 0 || !!race)
    && (backgrounds.length === 0 || !!background)
    && (archetype?.id !== 'caster' || !!magicSource)
  );

  const handleCreate = () => {
    if (!complete) return;
    const char = createDefaultCharacter(type, name.trim() || 'New Character', player.trim(), {
      world: world.id,
      aeontide: era?.num,
      archetype: archetype?.name,
      race: race?.name,
      background: background?.name,
      magicSource: archetype?.id === 'caster' && magicSource ? magicSource : undefined,
    });
    onCreate(char, npcOption && type === 'normal' ? { npc } : undefined);
    reset();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Create New Character</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <Label>Character Name</Label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="Enter character name..." autoFocus />
          </div>
          <div className="space-y-1">
            <Label>Player Name</Label>
            <Input value={player} onChange={e => setPlayer(e.target.value)} placeholder="Your name..." />
          </div>
          {npcOption && type === 'normal' && (
            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={npc} onChange={e => setNpc(e.target.checked)} />
              <span>Add as an NPC in this campaign <span className="text-xs text-muted-foreground">(shows in NPC control)</span></span>
            </label>
          )}
          {allowGM && (
            <div className="space-y-1">
              <Label>Character Type</Label>
              <Select value={type} onValueChange={v => setType(v as typeof type)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal — Standard point-buy</SelectItem>
                  <SelectItem value="gm">GM/NPC — Infinite points, no restrictions</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <Label>World</Label>
            <Select value={worldId} onValueChange={changeWorld}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {WORLDS.map(w => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}{w.races.length === 0 && w.backgrounds.length === 0 ? ' — no races or backgrounds yet' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {era && world.eras && (
            <div className="space-y-1">
              <Label>{eraWordOf(world.id)}</Label>
              <Select value={String(era.num)} onValueChange={v => changeEra(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent className="max-sm:max-w-[calc(100vw-1rem)]">
                  {characterEras(world).map(e => <SelectItem key={e.num} className="max-sm:whitespace-normal" value={String(e.num)}>{eraLabel(e)}</SelectItem>)}
                </SelectContent>
              </Select>
              {era.summary && <p className="text-xs text-muted-foreground">{era.summary}</p>}
            </div>
          )}

          {hasContent ? (
            <>
              <div className="space-y-1">
                <Label>Build</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant={mode === 'archetype' ? 'default' : 'outline'} onClick={() => changeMode('archetype')}>Archetype</Button>
                  <Button type="button" variant={mode === 'custom' ? 'default' : 'outline'} onClick={() => changeMode('custom')}>Custom</Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {mode === 'archetype'
                    ? 'Your archetype limits which races and backgrounds fit it.'
                    : 'Any archetype with any race and any background. The archetype you choose still gives its small benefit.'}
                </p>
              </div>

              <div className="space-y-1">
                <Label>Archetype</Label>
                <Select value={archetypeId} onValueChange={changeArchetype}>
                  <SelectTrigger><SelectValue placeholder="Choose an archetype..." /></SelectTrigger>
                  <SelectContent>
                    {eraArchetypes.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {archetype?.guideline && <p className="text-xs text-muted-foreground">{archetype.guideline}</p>}
              </div>

              {archetype?.id === 'caster' && (
                <div className="space-y-1">
                  <Label>Power option</Label>
                  <Select value={magicSource} onValueChange={v => setMagicSource(v as MagicSource)}>
                    <SelectTrigger><SelectValue placeholder="Choose how your magic works..." /></SelectTrigger>
                    <SelectContent>
                      {MAGIC_SOURCES.map(s => <SelectItem key={s} value={s}>{MAGIC_SOURCE_INFO[s].label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {magicSource && (
                    <p className="text-xs text-muted-foreground">
                      {MAGIC_SOURCE_INFO[magicSource].summary}
                      {MAGIC_SOURCE_INFO[magicSource].fabricates && ` A "${FABRICATED_NAMES[MAGIC_SOURCE_INFO[magicSource].fabricates!]}" vocation is added at level 1.`}
                    </p>
                  )}
                </div>
              )}

              {archetype && (
                <div className="space-y-1">
                  <Label>Race</Label>
                  <Select value={raceId} onValueChange={changeRace}>
                    <SelectTrigger><SelectValue placeholder="Choose a race..." /></SelectTrigger>
                    <SelectContent>
                      {races.map(r => <SelectItem key={r.id} value={r.id}>{r.name}{r.tag ? ` — ${r.tag}` : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {era?.races && mode === 'archetype' && <p className="text-xs text-muted-foreground">In {era.title} only {eraRaces.map(r => `${r.name}s`).join(' and ')} remain on Aethelphere.</p>}
                </div>
              )}

              {archetype && race && (
                <div className="space-y-1">
                  <Label>Background</Label>
                  <Select value={backgroundId} onValueChange={setBackgroundId}>
                    <SelectTrigger><SelectValue placeholder="Choose a background..." /></SelectTrigger>
                    <SelectContent>
                      {backgrounds.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {backgrounds.length === 0 && (
                    <p className="text-xs text-muted-foreground">No backgrounds fit this archetype and race yet.</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {world.name} has no races or backgrounds yet. You can still create a character here and fill in the details by hand.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleCreate} disabled={!complete}>Create Character</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
