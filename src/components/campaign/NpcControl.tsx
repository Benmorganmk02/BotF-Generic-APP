import { useEffect, useRef, useState } from 'react';
import { CharacterProvider } from '../../context/CharacterContext';
import { DiceRollProvider } from '../../context/DiceRollContext';
import { CombatProvider, useCombat } from '../../context/CombatContext';
import { saveCampaignCharacter, syncCampaignCharacterToOriginal } from '../../lib/api/social';
import type { GetCampaignCharactersOutputType } from '../../lib/api/social';
import { getLocalCharacter, saveLocalCharacter } from '../../utils/storage';
import { getHPMax, getStaminaMax, getManaMax } from '../../utils/mechanics';
import { changeSig } from '../../utils/charSig';
import { INJURY_LOCATIONS, type Character } from '../../types/character';
import NpcAttacks from './NpcAttacks';
import NpcAttack from './NpcAttack';
import SquadFollower from './SquadFollower';
import { useBattleCombat } from '../../context/BattleCombatContext';
import { applyHit } from '../../utils/combat';
import OpponentCounter from '../sheet/OpponentCounter';
import TurnTracker from '../sheet/TurnTracker';
import DiceResultModal from '../dice/DiceResultModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronDown, ChevronRight, Copy, ExternalLink, HeartPulse, Minus, Plus, Swords } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { usePersistedState } from '../../utils/usePersistedState';
import { NpcMagic, NpcAbilities, NpcArmor, NpcSkills, ReactionsPanel } from './NpcTabs';
import { toast } from 'sonner';
import { useHoldReload } from '@/utils/appUpdate';

type CampaignChar = GetCampaignCharactersOutputType['characters'][0];

const SAVE_DELAY_MS = 1200;

function parseCharacter(npc: CampaignChar): Character | null {
  try {
    const p = JSON.parse(npc.data) as Character;
    return {
      ...p,
      weapons: p.weapons ?? [], bows: p.bows ?? [], crossbows: p.crossbows ?? [], firearms: p.firearms ?? [],
      berzerkActive: p.berzerkActive ?? false, berzerkRound: p.berzerkRound ?? 0,
      cloudId: npc.id, // same convention as the campaign sheet: the campaign row id
    };
  } catch { return null; }
}

/** The "Also update" ticks the GM chose on this NPC's own sheet are honoured here too. */
function untickedSheets(campaignCharacterId: string): string[] {
  try { return JSON.parse(localStorage.getItem(`botv_sync_off_copy:${campaignCharacterId}`) ?? '[]'); } catch { return []; }
}

function Vital({ label, value, max, onChange, onAdjust, barClass }: {
  label: string; value: number; max: number; onChange: (n: number) => void; onAdjust: (delta: number) => void; barClass: string;
}) {
  const set = (n: number) => onChange(Math.max(0, Math.min(max, Math.floor(n) || 0)));
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{label}</span>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => onAdjust(-1)} disabled={value <= 0} aria-label={`${label} down`}><Minus className="h-3 w-3" /></Button>
          <Input type="number" value={value} onChange={e => set(parseInt(e.target.value))} onFocus={e => e.target.select()}
            className="h-6 w-14 text-xs text-center px-1" aria-label={`${label} current`} />
          <span className="text-xs text-muted-foreground w-10">/ {max}</span>
          <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => onAdjust(1)} disabled={value >= max} aria-label={`${label} up`}><Plus className="h-3 w-3" /></Button>
        </div>
      </div>
      <div className="h-1.5 rounded bg-muted overflow-hidden"><div className={`h-full ${barClass} transition-all`} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** A GM/NPC character controlled from the campaign page: its health, stamina and mana, and its attacks and
 * damage (the real weapon cards), without opening its sheet. Changes save by themselves to the campaign copy
 * (and the main character, like any save of that sheet). */
export default function NpcControl({ npc, onOpenSheet, onDuplicate, collapsed = false, onToggleCollapsed, accent = 'npc', onTurnStart, hidden = false, turnSignal, roundSignal, endSignal, step, turnPanel }: {
  npc: CampaignChar; onOpenSheet: () => void; onDuplicate?: () => void;
  /** Not the active character: nothing is shown, but it stays loaded, so it still saves and still takes hits on the map. */
  hidden?: boolean;
  /** Changes each time this character's Act step begins in the turn order: its turn starts (combat starts if needed). */
  turnSignal?: string;
  /** Changes each time a new round starts in the turn order: actions, reactions and walking come back. */
  roundSignal?: string;
  /** Set once the map's combat ends (its start time): a card that was in that combat ends its own (armor refills). */
  endSignal?: string;
  /** NPC cards (the GM's) are amber; a player's own active character is the primary colour. */
  accent?: 'npc' | 'player';
  /** Runs when this character starts combat or a new turn (its walking speed on the map comes back). */
  onTurnStart?: () => void;
  /** Its step in the running turn order: declaring (the Declare tab opens), acting (attacks open), or waiting
   * (reactions only; attacks wait for its turn). Undefined without a turn order: everything is open. */
  step?: 'declare' | 'act' | 'wait';
  /** The turn part for its step: the declaration form, or what it declared and End turn. */
  turnPanel?: React.ReactNode;
  /** Collapsed: just the name. The card keeps saving while it is collapsed. */
  collapsed?: boolean; onToggleCollapsed?: () => void;
}) {
  const [char, setChar] = useState<Character | null>(() => parseCharacter(npc));
  const [status, setStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  useHoldReload(status !== 'saved', 'unsaved NPC changes');
  // Which tab (Weapons, Magic, Abilities, Armor) this NPC was last on, kept on this device
  const [tab, setTab] = usePersistedState(`botv_npc_tab:${npc.id}`, 'weapons', 365 * 24 * 60 * 60 * 1000);
  // a Shield picked from the Reactions list opens the Magic tab's builder with it chosen
  const [shieldPreset, setShieldPreset] = useState<{ bolt: string; n: number } | undefined>(undefined);

  // its declare step opens the Declare tab; after declaring (or once its step is over) the tab goes away
  useEffect(() => { if (step === 'declare' && turnPanel) setTab('declare'); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = useRef(char);
  latest.current = char;
  // health at 0 takes the character out of active play on the map; healed back above 0 brings it back
  const combatLink = useBattleCombat();
  const hpNow = char?.hitPoints.current;
  useEffect(() => { if (hpNow !== undefined) combatLink?.reportHp(npc.id, hpNow); }, [hpNow, npc.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const savedSig = useRef(char ? changeSig(char) : '');
  const inFlight = useRef<Promise<void> | null>(null);
  const queued = useRef(false);
  const warnedBlocked = useRef(false);

  // On the campaign battle map: this card's sheet defends against attacks and takes their damage
  const combat = useBattleCombat();
  // the card's turn tracker (actions, reactions), reachable from the campaign page while the card is open
  const tracker = useRef<{ spendAction: (n?: number) => boolean; spendReaction: (n?: number) => boolean; reactionsLeft: number } | null>(null);
  useEffect(() => {
    if (!combat) return;
    return combat.register(npc.id, {
      getChar: () => latest.current,
      spendAction: () => tracker.current?.spendAction() ?? false,
      spendReaction: () => tracker.current?.spendReaction() ?? false,
      reactionsLeft: () => tracker.current?.reactionsLeft ?? 0,
      takeHit: ex => {
        const cur = latest.current;
        if (!cur) return '';
        const { character, note } = applyHit(cur, ex);
        const prev = { hitPoints: cur.hitPoints, armor: cur.armor, injuries: cur.injuries };
        latest.current = character;
        setChar(character);
        toast.warning(`${cur.name} was hit`, {
          description: note, duration: 10000,
          action: { label: 'Undo', onClick: () => setChar(p => (p ? { ...p, ...prev } : p)) },
        });
        return note;
      },
    });
  }, [combat?.register, npc.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setCharacter = (u: Character | ((p: Character) => Character)) =>
    setChar(prev => (prev ? (typeof u === 'function' ? u(prev) : u) : prev));

  const persist = async (): Promise<void> => {
    if (inFlight.current) { queued.current = true; return inFlight.current; }
    const snapshot = latest.current;
    if (!snapshot) return;
    const sig = changeSig(snapshot);
    if (sig === savedSig.current) return;
    const run = (async () => {
      setStatus('saving');
      try {
        await saveCampaignCharacter({
          campaignCharacterId: npc.id, name: snapshot.name, characterType: snapshot.characterType, level: snapshot.level, data: JSON.stringify(snapshot),
        });
        savedSig.current = sig;
        try {
          const off = untickedSheets(npc.id);
          const sync = await syncCampaignCharacterToOriginal({
            campaignCharacterId: npc.id, name: snapshot.name, characterType: snapshot.characterType, level: snapshot.level, data: JSON.stringify(snapshot),
            updateMain: !off.includes('main'), skipCopyIds: off.filter(id => id !== 'main'),
          });
          if (sync.originalUpdated && getLocalCharacter(snapshot.id)) {
            saveLocalCharacter({ ...snapshot, cloudId: sync.originalId, cloudSyncedAt: sync.updatedAt });
          } else if (sync.linked && !sync.mainSkipped && !sync.originalUpdated && !warnedBlocked.current) {
            warnedBlocked.current = true;
            toast.warning(`${snapshot.name} saved to the campaign, but the main character was not updated.`, {
              description: 'Run supabase/campaign-sync.sql in the Supabase SQL editor to let a GM update a player\'s main character.',
              duration: 8000,
            });
          }
        } catch { /* the campaign copy saved; the main character catches up on a later save */ }
        setStatus(changeSig(latest.current as Character) === sig ? 'saved' : 'dirty');
      } catch {
        setStatus('error');
        toast.error(`Could not save ${snapshot.name}. Keep this page open; it will retry.`);
      }
    })();
    inFlight.current = run;
    try { await run; } finally {
      inFlight.current = null;
      if (queued.current) { queued.current = false; void persistRef.current(); }
    }
  };
  const persistRef = useRef(persist);
  persistRef.current = persist;

  // Save shortly after the last change; retry after a failure
  useEffect(() => {
    if (!char || changeSig(char) === savedSig.current) return;
    setStatus(s => (s === 'saving' ? s : 'dirty'));
    const t = window.setTimeout(() => { void persistRef.current(); }, SAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [char]);
  useEffect(() => {
    if (status !== 'error') return;
    const t = window.setTimeout(() => { void persistRef.current(); }, 15000);
    return () => window.clearTimeout(t);
  }, [status]);

  // Save on the way out (leaving the campaign page, hiding the tab)
  useEffect(() => {
    const flush = () => { void persistRef.current(); };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); flush(); };
  }, []);

  if (!char) {
    return <div className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">Could not read {npc.name}.</div>;
  }

  const hpMax = getHPMax(char.level);
  const staMax = getStaminaMax(char);
  const manaMax = getManaMax(char);
  const hp = Math.min(char.hitPoints.current, hpMax);
  const setHP = (n: number) => setCharacter(p => ({ ...p, hitPoints: { current: n, max: hpMax } }));
  const setSta = (n: number) => setCharacter(p => ({ ...p, stamina: { current: n, max: staMax } }));
  const setMana = (n: number) => setCharacter(p => ({ ...p, mana: { current: n, max: manaMax } }));
  // +/- adjust the latest value, so quick repeated clicks all count
  const adjust = (key: 'hitPoints' | 'stamina' | 'mana', max: number) => (delta: number) =>
    setCharacter(p => ({ ...p, [key]: { current: Math.max(0, Math.min(max, p[key].current + delta)), max } }));
  // Restore = back to full: health, stamina, mana, and every injury healed
  const restore = () => {
    setHP(hpMax); setSta(staMax); setMana(manaMax);
    setCharacter(p => ({ ...p, injuries: Object.fromEntries(INJURY_LOCATIONS.map(l => [l, []])) as unknown as Character['injuries'] }));
  };

  // Opening the sheet waits for any pending save, so the sheet loads what you just changed
  const openSheet = async () => { await persistRef.current(); if (inFlight.current) await inFlight.current; onOpenSheet(); };
  // the tabs follow the turn order: Declare only on its declare step, Attack only when it may act
  const showDeclare = step === 'declare' && !!turnPanel;
  const attackOpen = step === undefined || step === 'act';
  const shownTab = tab === 'declare' ? (showDeclare ? 'declare' : 'weapons')
    : tab === 'attack' ? (combat?.battle?.active ? 'attack' : 'weapons') : tab;
  const statusLabel = status === 'saving' ? 'Saving...' : status === 'dirty' ? 'Unsaved' : status === 'error' ? 'Save failed, retrying' : 'Saved';

  return (
    <CharacterProvider character={char} setCharacter={setCharacter}>
    <DiceRollProvider>
    <CombatProvider onTurnStart={onTurnStart}>
    <TrackerBridge to={tracker} />
    <TurnStarter id={npc.id} signal={roundSignal} endSignal={endSignal} actSignal={turnSignal} onAct={() => {
      // its declaration opens the tab it needs: Attack for an attack, Magic for a spell
      const d = combat?.declared(npc.id);
      if (d?.kind === 'attack' && combat?.battle?.active) setTab('attack'); else if (d?.kind === 'spell') setTab('magic');
    }} />
    {/* in a squad: makes the squad's attack when its leader attacks (also while the card is out of sight) */}
    <SquadFollower id={npc.id} />
    {/* Out of sight when it is not the active character: the providers above stay, so its turns and combat state carry on */}
    {!hidden && <div className={`rounded-xl border ${accent === 'player' ? 'border-primary/40' : 'border-amber-500/30'} bg-card p-3 space-y-3`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button onClick={onToggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? `Expand ${char.name}` : `Collapse ${char.name}`}
            title={collapsed ? 'Expand' : 'Collapse to just the name'} className="text-muted-foreground hover:text-foreground shrink-0">
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <div className="min-w-0 cursor-pointer" onClick={onToggleCollapsed}>
            <h3 className="font-bold text-foreground truncate">{char.name}</h3>
            {!collapsed && <p className="text-xs text-muted-foreground">Level {char.level}{char.race ? ` · ${char.race}` : ''}{char.archetype ? ` · ${char.archetype}` : ''}</p>}
          </div>
        </div>
        {!collapsed && <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-[11px] ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} aria-live="polite">{statusLabel}</span>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={restore} title="Refill health, stamina and mana to full and heal every injury">
            <HeartPulse className="h-3 w-3" />Restore
          </Button>
          {onDuplicate && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={onDuplicate} title="Make copies of this character to track several">
              <Copy className="h-3 w-3" />Copies
            </Button>
          )}
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={openSheet}>
            <ExternalLink className="h-3 w-3" />Full sheet
          </Button>
        </div>}
      </div>

      {!collapsed && <>

      {/* Turns, actions and reactions: start and end combat, the turn counter, spend and refill */}
      <div className="rounded-md border border-border bg-muted/20 px-3 pb-2">
        <TurnTracker variant="bar" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Vital label="Health" value={hp} max={hpMax} onChange={setHP} onAdjust={adjust('hitPoints', hpMax)} barClass="bg-red-500" />
        <Vital label="Stamina" value={Math.min(char.stamina.current, staMax)} max={staMax} onChange={setSta} onAdjust={adjust('stamina', staMax)} barClass="bg-emerald-500" />
        <Vital label="Mana" value={Math.min(char.mana.current, manaMax)} max={manaMax} onChange={setMana} onAdjust={adjust('mana', manaMax)} barClass="bg-blue-500" />
      </div>

      {/* Reactions: usable on anyone's turn (a Shield, reaction abilities), with a warning when it is being targeted */}
      <ReactionsPanel charId={npc.id} threats={combat?.threatsTo(npc.id) ?? []} pending={combat?.pendingDefenses(npc.id) ?? 0}
        onShield={() => { setTab('magic'); setShieldPreset(p => ({ bolt: 'shield', n: (p?.n ?? 0) + 1 })); }} />

      {/* on its turn to act: what it declared, its declared move, End turn */}
      {step === 'act' && turnPanel}

      <Tabs value={shownTab} onValueChange={setTab}>
        <TabsList className="h-8 w-full">
          {showDeclare && <TabsTrigger value="declare" className="flex-1 text-xs py-1 px-1 data-[state=active]:bg-amber-500 data-[state=active]:text-black">Declare</TabsTrigger>}
          {combat?.battle?.active && <TabsTrigger value="attack" title={attackOpen ? undefined : 'Check the attack now; it can be made on its turn to act'} className="flex-1 text-xs py-1 px-1">Attack</TabsTrigger>}
          <TabsTrigger value="weapons" className="flex-1 text-xs py-1 px-1">Weapons</TabsTrigger>
          <TabsTrigger value="magic" className="flex-1 text-xs py-1 px-1">Magic</TabsTrigger>
          <TabsTrigger value="abilities" className="flex-1 text-xs py-1 px-1">Abilities</TabsTrigger>
          <TabsTrigger value="armor" className="flex-1 text-xs py-1 px-1">Armor</TabsTrigger>
          <TabsTrigger value="skills" className="flex-1 text-xs py-1 px-1">Skills</TabsTrigger>
        </TabsList>
        <TabsContent value="weapons" className="mt-2 space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><Swords className="h-3.5 w-3.5" />Weapons</p>
            {/* One counter for every weapon: more opponents earn the multi-opponent bonuses (greatswords) */}
            <OpponentCounter />
          </div>
          <NpcAttacks />
        </TabsContent>
        {showDeclare && <TabsContent value="declare" className="mt-2">{turnPanel}</TabsContent>}
        {combat?.battle?.active && <TabsContent value="attack" className="mt-2"><NpcAttack onOpenMagic={() => setTab('magic')} locked={attackOpen ? undefined : step === 'declare' ? 'Declaring now: the attack itself is made on its turn to act' : 'Not its turn to act: check the rolls now, attack on its turn'} /></TabsContent>}
        <TabsContent value="magic" className="mt-2"><NpcMagic preset={shieldPreset} /></TabsContent>
        <TabsContent value="abilities" className="mt-2"><NpcAbilities /></TabsContent>
        <TabsContent value="armor" className="mt-2"><NpcArmor /></TabsContent>
        <TabsContent value="skills" className="mt-2"><NpcSkills /></TabsContent>
      </Tabs>
      </>}
      <DiceResultModal />
    </div>}
    </CombatProvider>
    </DiceRollProvider>
    </CharacterProvider>
  );
}

/** Starts the character's turn (or its combat) when a new round starts in the turn order: actions, reactions and
 * walking come back for everyone at once. When its Act step comes, `onAct` runs (opening the tab its declaration
 * needs). Each is handled once, even across reloads, so reopening the page does not take a second turn. */
function TurnStarter({ id, signal, endSignal, actSignal, onAct }: { id: string; signal?: string; endSignal?: string; actSignal?: string; onAct?: () => void }) {
  const { inCombat, startCombat, newTurn, endCombat } = useCombat();
  const [handled, setHandled] = usePersistedState(`botv_turn_signal:${id}`, '', 7 * 24 * 60 * 60 * 1000);
  const [acted, setActed] = usePersistedState(`botv_act_signal:${id}`, '', 7 * 24 * 60 * 60 * 1000);
  useEffect(() => {
    if (!signal || signal === handled) return;
    setHandled(signal);
    if (inCombat) newTurn(); else startCombat();
  }, [signal]); // eslint-disable-line react-hooks/exhaustive-deps
  // the map's combat ended: a card that was in it ends its own combat too (its armor refills)
  useEffect(() => {
    if (!endSignal || !handled.startsWith(`${endSignal}:`)) return;
    setHandled(`ended:${endSignal}`);
    if (inCombat) endCombat();
  }, [endSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!actSignal || actSignal === acted) return;
    setActed(actSignal);
    onAct?.();
  }, [actSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Hands the card's turn tracker to the campaign page (so a defense roll that was also an attack can use the action). */
function TrackerBridge({ to }: { to: React.MutableRefObject<{ spendAction: (n?: number) => boolean; spendReaction: (n?: number) => boolean; reactionsLeft: number } | null> }) {
  const c = useCombat();
  to.current = c;
  return null;
}
