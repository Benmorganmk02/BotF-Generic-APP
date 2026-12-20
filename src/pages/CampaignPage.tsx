import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useAuth } from '../hooks/useAuth';
import {
  getCampaignCharacters, getFriendRequests, addCharacterToCampaign,
  removeCampaignCharacter, getFriendCharacters, createAndAssignCharacter,
  assignCampaignCharacter, invitePlayerToCampaign, addMyCharacterToCampaign,
  setCampaignCharacterVisibility, getVisibleCampaignCharacters, setCampaignCharacterNpc, duplicateCampaignCharacter, MAX_COPIES,
  getBattle, saveBattle, subscribeToCampaign, moveMyBattleToken, resetMyBattleMovement, openPingChannel,
  setCampaignAeontide,
} from '../lib/api/social';
import type { MapPing, DeclareMessage, PingChannel, ReadyMessage, OpportunityMessage } from '../lib/api/social';
import type { GetCampaignCharactersOutputType, GetFriendRequestsOutputType, VisibleCampaignCharacter } from '../lib/api/social';
import { VISIBILITY_LEVELS, visibilityLabel } from '../utils/visibility';
import type { CharacterVisibility } from '../utils/visibility';
import { getCharacters, saveCharacter } from '../lib/api/characters';
import { saveLocalCharacter } from '../utils/storage';
import CreateCharacterDialog from '../components/CreateCharacterDialog';
import { getWorld, getEra, eraLabel } from '../data/worlds';
import NpcControl from '../components/campaign/NpcControl';
import BattlePanel from '../components/campaign/BattlePanel';
import CardSlot from '../components/campaign/CardSlot';
import ReadyBar from '../components/campaign/ReadyBar';
import TurnOrder, { TurnPanel, turnStepOf } from '../components/campaign/TurnOrder';
import { actSignal, roundSignal, declare, meleeAttackersOf, nextStep, newRound, setDown } from '../utils/turnOrder';
import { roundReadyKey, playersToReady, notReady, setReady, readyIds } from '../utils/roundReady';
import type { Declaration, Initiative } from '../utils/turnOrder';
import { getSkillTotalDice } from '../utils/mechanics';
import { newBattle, addToken, moveToken, limitMove, resetMovement, mergeRemotePositions, upsertStroke, upsertEffect, tokenName, WALK_SPEED, movementLeft, setShield, addShield, clearShields, TOKEN_SIZE } from '../utils/battle';
import type { Drawing, MapEffect } from '../utils/battle';
import type { BattleState } from '../utils/battle';
import { usePersistedState } from '../utils/usePersistedState';
import { BattleSpellProvider } from '../context/BattleSpellContext';
import type { BattleSpellLink } from '../context/BattleSpellContext';
import { battleSpellArea, shieldRecipients, spellTokens, startingAim, tokenAt } from '../utils/battleSpell';
import type { SpellCast } from '../utils/battleSpell';
import { chainEligible, spellColor } from '../utils/spellGeometry';
import type { Point, SpellShape } from '../utils/spellGeometry';
import { CAST_SHOW_MS } from '../components/campaign/SpellOverlay';
import type { SpellDraw } from '../components/campaign/SpellOverlay';
import CombatLog from '../components/campaign/CombatLog';
import type { AttackLine } from '../components/campaign/BattleMap';
import { BattleCombatProvider } from '../context/BattleCombatContext';
import type { BattleCombatLink, CombatSheet, CombatTargeting, SquadOrder } from '../context/BattleCombatContext';
import { slotOf, squadOf, planForSlot, moveGroup, standingMembers, squadFront, movesWith } from '../utils/squads';
import SquadBar from '../components/campaign/SquadBar';
import { attackOptions, armorAt, defenseOptions, DEFAULT_LOCATION, DODGE_ENABLED, RESIST_ENABLED, mergeExchange, newExchangeId, parseExchange, resolveDefense, rollExchangeDamage, rollPool, spellPoints, targetsInReach, tokenGap } from '../utils/combat';
import type { CombatExchange, DefenseOption, RollRecord } from '../utils/combat';
import { equippedLength, opportunitiesForMove, opportunityOptions, pairKey, parseOffer, parseStance, releasedPairs, stanceKey, REPOSE_STEP } from '../utils/opportunity';
import type { OpportunityOffer, OpportunityTrigger, Stance, StanceKind } from '../utils/opportunity';
import type { WeaponLength } from '../utils/engagement';
import OpportunityPrompts from '../components/campaign/OpportunityPrompts';
import type { Advantage } from '../context/DiceRollContext';
import type { Character } from '../types/character';
import type { GetCharactersOutputType } from '../lib/api/characters';
import { createDefaultCharacter } from '../utils/defaults';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Swords, Copy, ArrowLeft, Crown, UserPlus, Sword, Trash2, Edit, Eye, Plus, UserCheck, Mail, Map as MapIcon, Users as UsersIcon, Rocket, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { useHoldReload } from '@/utils/appUpdate';
import CampaignShips from '../components/campaign/CampaignShips';
import ShipDefensePrompts from '../components/campaign/ShipDefensePrompts';
import { useCampaignShips } from '../hooks/useCampaignShips';

type CampaignTab = 'combat' | 'characters' | 'ships';
type CampaignChar = GetCampaignCharactersOutputType['characters'][0];
type Friend = GetFriendRequestsOutputType['friends'][0];
type MyChar = GetCharactersOutputType['characters'][0];

const TYPE_COLORS: Record<string, string> = {
  normal: 'bg-primary/20 text-primary border-primary/40',
  gm: 'bg-amber-500/20 text-amber-400 border-amber-500/40',
};
const TYPE_LABELS: Record<string, string> = { normal: 'Normal', gm: 'GM/NPC' };

// ── Invite Player Dialog (GM only) ────────────────────────────────────────────
function InvitePlayerDialog({ open, onClose, campaignId, invitedMemberIds, onInvited }: {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  invitedMemberIds: string[];
  onInvited: () => void;
}) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviting, setInviting] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getFriendRequests()
      .then(r => setFriends(r.friends))
      .catch(() => toast.error('Failed to load friends'))
      .finally(() => setLoading(false));
  }, [open]);

  const handleInvite = async (friendId: string, friendEmail: string) => {
    setInviting(friendId);
    try {
      await invitePlayerToCampaign({ campaignId, friendUserId: friendId });
      toast.success(`${friendEmail} invited to campaign!`);
      onInvited();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to invite player');
    } finally {
      setInviting(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Invite Player</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 py-1">
          <p className="text-sm text-muted-foreground">Select a friend to invite to this campaign.</p>
          {loading ? (
            <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
          ) : friends.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No friends yet. Add friends first!</p>
          ) : (
            friends.map(f => {
              const alreadyInvited = invitedMemberIds.includes(f.friend.id);
              return (
                <div key={f.requestId} className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5 gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-foreground truncate">{f.friend.email}</p>
                  </div>
                  {alreadyInvited ? (
                    <Badge variant="secondary" className="shrink-0 text-xs">Invited</Badge>
                  ) : (
                    <Button
                      size="sm"
                      disabled={inviting === f.friend.id}
                      onClick={() => handleInvite(f.friend.id, f.friend.email)}
                    >
                      {inviting === f.friend.id ? '...' : <><UserPlus className="h-3.5 w-3.5 mr-1" />Invite</>}
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Add My Character Dialog (invited player) ──────────────────────────────────
function AddMyCharacterDialog({ open, onClose, campaignId, onAdded }: {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  onAdded: () => void;
}) {
  const [myChars, setMyChars] = useState<MyChar[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getCharacters()
      .then(r => setMyChars(r.characters))
      .catch(() => toast.error('Failed to load characters'))
      .finally(() => setLoading(false));
  }, [open]);

  const handleAdd = async (char: MyChar) => {
    setAdding(char.cloudId);
    try {
      await addMyCharacterToCampaign({ campaignId, characterId: char.cloudId });
      toast.success(`"${char.name}" added to campaign!`);
      onAdded();
      onClose();
    } catch (e: any) {
      if (e.message?.includes('already in the campaign')) {
        toast.error(`"${char.name}" is already in this campaign.`);
      } else {
        toast.error(e.message ?? 'Failed to add character');
      }
    } finally {
      setAdding(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Add My Character</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 py-1">
          <p className="text-sm text-muted-foreground">Choose one of your characters to add to this campaign.</p>
          {loading ? (
            <div className="space-y-2">{[1, 2].map(i => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
          ) : myChars.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">You have no characters yet. Create one first!</p>
          ) : (
            myChars.map(c => (
              <div key={c.cloudId} className="rounded-lg border border-border bg-card p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-sm text-foreground truncate">{c.name}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge className={`text-xs border ${TYPE_COLORS[c.characterType] ?? ''}`}>
                      {TYPE_LABELS[c.characterType] ?? c.characterType}
                    </Badge>
                    <span className="text-xs text-muted-foreground">Level {c.level}</span>
                  </div>
                </div>
                <Button size="sm" disabled={adding === c.cloudId} onClick={() => handleAdd(c)}>
                  {adding === c.cloudId ? '...' : <><Plus className="h-3.5 w-3.5 mr-1" />Add</>}
                </Button>
              </div>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Assign Character Dialog ───────────────────────────────────────────────────
function AssignDialog({ char, friends, currentUser, open, onClose, onAssigned }: {
  char: CampaignChar | null;
  friends: Friend[];
  currentUser: { id: string; email: string };
  open: boolean;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const [assigneeId, setAssigneeId] = useState(currentUser.id);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setAssigneeId(currentUser.id); }, [open, currentUser.id]);

  const options = [
    { id: currentUser.id, label: `Me (${currentUser.email})` },
    ...friends.map(f => ({ id: f.friend.id, label: f.friend.email })),
  ];

  const handleAssign = async () => {
    if (!char) return;
    setSaving(true);
    try {
      await assignCampaignCharacter({ campaignCharacterId: char.id, assigneeId });
      toast.success('Character assigned!');
      onAssigned();
      onClose();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to assign character');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Assign "{char?.name}"</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <p className="text-sm text-muted-foreground">
            This character will be saved to the selected player's account, and they'll gain edit access.
          </p>
          <div className="space-y-1.5">
            <Label>Assign to</Label>
            <Select value={assigneeId} onValueChange={setAssigneeId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {options.map(o => (
                  <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleAssign} disabled={saving}>
            {saving ? 'Assigning...' : <><UserCheck className="h-4 w-4 mr-1" />Assign</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Create & Assign sub-form ──────────────────────────────────────────────────
function CreateCharacterForm({ campaignId, friends, currentUser, onCreated, onCancel }: {
  campaignId: string;
  friends: Friend[];
  currentUser: { id: string; email: string };
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [charType, setCharType] = useState<'normal' | 'gm'>('normal');
  const [assigneeId, setAssigneeId] = useState('unassigned');
  const [asNpc, setAsNpc] = useState(false);
  const [saving, setSaving] = useState(false);

  const options = [
    { id: currentUser.id, label: `Me (${currentUser.email})` },
    ...friends.map(f => ({ id: f.friend.id, label: f.friend.email })),
  ];

  const handleCreate = async () => {
    if (!name.trim()) { toast.error('Character name is required.'); return; }
    setSaving(true);
    try {
      const char = createDefaultCharacter(charType, name.trim(), playerName.trim());
      const created = await createAndAssignCharacter({
        campaignId,
        assigneeId: assigneeId === 'unassigned' ? undefined : assigneeId,
        name: name.trim(),
        playerName: playerName.trim(),
        characterType: charType,
        data: JSON.stringify(char),
      });
      // A normal character can be an NPC in this campaign without using the GM/NPC type
      if (asNpc && charType === 'normal') {
        try { await setCampaignCharacterNpc({ campaignCharacterId: created.campaignCharacterId, isNpc: true }); }
        catch (e: any) { toast.error(e.message ?? 'Created, but could not mark it as an NPC.'); }
      }
      const assigned = assigneeId === 'unassigned' ? 'unassigned' : options.find(o => o.id === assigneeId)?.label;
      toast.success(`"${name}" created${assigned && assigned !== 'unassigned' ? ` and assigned to ${assigned}` : ' (unassigned)'}!`);
      onCreated();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to create character');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="-ml-1" onClick={onCancel}>
        <ArrowLeft className="h-3.5 w-3.5 mr-1" />Back
      </Button>
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Character Name <span className="text-destructive">*</span></Label>
          <Input placeholder="e.g. Aragorn" value={name} onChange={e => setName(e.target.value)} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label>Player Name <span className="text-muted-foreground text-xs">(optional)</span></Label>
          <Input placeholder="e.g. John" value={playerName} onChange={e => setPlayerName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Character Type</Label>
          <Select value={charType} onValueChange={v => setCharType(v as 'normal' | 'gm')}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="gm">GM/NPC</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {charType === 'normal' && (
          <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={asNpc} onChange={e => setAsNpc(e.target.checked)} />
            <span>Make this an NPC in this campaign <span className="text-xs text-muted-foreground">(shows in NPC control)</span></span>
          </label>
        )}
        <div className="space-y-1.5">
          <Label>Assign to Player</Label>
          <Select value={assigneeId} onValueChange={setAssigneeId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="unassigned">Unassigned (assign later)</SelectItem>
              {options.map(o => (
                <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {assigneeId === 'unassigned' && (
            <p className="text-xs text-muted-foreground">Only you (GM) can edit until assigned to a player.</p>
          )}
        </div>
      </div>
      <Button className="w-full" onClick={handleCreate} disabled={saving || !name.trim()}>
        {saving ? 'Creating...' : <><Plus className="h-4 w-4 mr-1" />Create & Add to Campaign</>}
      </Button>
    </div>
  );
}

// ── Add Character Dialog (GM) ─────────────────────────────────────────────────
function AddCharacterDialog({ open, onClose, campaignId, onAdded }: {
  open: boolean; onClose: () => void; campaignId: string; onAdded: () => void;
}) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<Friend | null>(null);
  const [friendChars, setFriendChars] = useState<{ cloudId: string; name: string; characterType: string; level: number }[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [loadingChars, setLoadingChars] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    if (!open) { setShowCreate(false); setSelectedFriend(null); return; }
    setLoadingFriends(true);
    getFriendRequests()
      .then(r => setFriends(r.friends))
      .catch(() => toast.error('Failed to load friends'))
      .finally(() => setLoadingFriends(false));
  }, [open]);

  const loadFriendChars = async (friend: Friend) => {
    setSelectedFriend(friend);
    setLoadingChars(true);
    try {
      const r = await getFriendCharacters({ friendId: friend.friend.id });
      setFriendChars(r.characters);
    } catch { toast.error('Failed to load characters'); }
    finally { setLoadingChars(false); }
  };

  const handleAdd = async (charId: string) => {
    setAdding(charId);
    try {
      await addCharacterToCampaign({ campaignId, characterId: charId });
      toast.success('Character added to campaign!');
      onAdded();
      onClose();
    } catch (e: any) { toast.error(e.message ?? 'Failed to add character'); }
    finally { setAdding(null); }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add Character to Campaign</DialogTitle>
        </DialogHeader>
        {showCreate ? (
          <CreateCharacterForm
            campaignId={campaignId}
            friends={friends}
            currentUser={{ id: user?.id ?? '', email: user?.email ?? '' }}
            onCreated={() => { onAdded(); onClose(); }}
            onCancel={() => setShowCreate(false)}
          />
        ) : (
          <Tabs defaultValue="existing">
            <TabsList className="w-full mb-3">
              <TabsTrigger value="existing" className="flex-1">From Friends</TabsTrigger>
              <TabsTrigger value="create" className="flex-1" onClick={() => setShowCreate(true)}>
                <Plus className="h-3.5 w-3.5 mr-1" />Create New
              </TabsTrigger>
            </TabsList>
            <TabsContent value="existing">
              {!selectedFriend ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Select a friend to add their character:</p>
                  {loadingFriends ? (
                    <div className="space-y-2">{[1, 2].map(i => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
                  ) : friends.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No friends yet. Add friends first!</p>
                  ) : (
                    friends.map(f => (
                      <button key={f.requestId}
                        className="w-full text-left rounded-lg border border-border bg-card p-3 hover:border-primary/50 transition-colors"
                        onClick={() => loadFriendChars(f)}>
                        <p className="font-medium text-foreground">{f.friend.email}</p>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Button variant="ghost" size="sm" className="mb-1 -ml-1"
                    onClick={() => { setSelectedFriend(null); setFriendChars([]); }}>
                    <ArrowLeft className="h-3.5 w-3.5 mr-1" />{selectedFriend.friend.email}
                  </Button>
                  {loadingChars ? (
                    <div className="space-y-2">{[1, 2].map(i => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
                  ) : friendChars.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">This friend has no characters.</p>
                  ) : (
                    friendChars.map(c => (
                      <div key={c.cloudId} className="rounded-lg border border-border bg-card p-3 flex items-center justify-between">
                        <div>
                          <p className="font-medium text-foreground">{c.name}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <Badge className={`text-xs border ${TYPE_COLORS[c.characterType] ?? ''}`}>
                              {TYPE_LABELS[c.characterType] ?? c.characterType}
                            </Badge>
                            <span className="text-xs text-muted-foreground">Level {c.level}</span>
                          </div>
                        </div>
                        <Button size="sm" disabled={adding === c.cloudId} onClick={() => handleAdd(c.cloudId)}>
                          {adding === c.cloudId ? '...' : <><UserPlus className="h-3.5 w-3.5 mr-1" />Add</>}
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── Make copies of a character (GM) ──────────────────────────────────────────
function DuplicateDialog({ char, onClose, onDone }: { char: CampaignChar | null; onClose: () => void; onDone: () => void }) {
  const [count, setCount] = useState(3);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (char) setCount(3); }, [char]);

  const make = async () => {
    if (!char) return;
    setSaving(true);
    try {
      const r = await duplicateCampaignCharacter({ campaignCharacterId: char.id, copies: count });
      toast.success(`Made ${r.names.length} cop${r.names.length === 1 ? 'y' : 'ies'}: ${r.names.join(', ')}.`);
      onDone();
      onClose();
    } catch (e: any) { toast.error(e.message ?? 'Failed to make copies'); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={!!char} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Make copies of "{char?.name}"</DialogTitle></DialogHeader>
        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label>How many copies?</Label>
            <div className="flex items-center gap-2">
              <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => setCount(c => Math.max(1, c - 1))} disabled={count <= 1}>-</Button>
              <Input type="number" min={1} max={MAX_COPIES} value={count} onChange={e => setCount(Math.max(1, Math.min(MAX_COPIES, parseInt(e.target.value) || 1)))} className="h-8 w-20 text-center" aria-label="Number of copies" />
              <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => setCount(c => Math.min(MAX_COPIES, c + 1))} disabled={count >= MAX_COPIES}>+</Button>
              <span className="text-xs text-muted-foreground">up to {MAX_COPIES}</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Each copy is its own NPC in this campaign with the same stats and weapons, full health, stamina and mana, and its own name ("{char?.name.replace(/\s+\d+$/, '')} 2", "... 3"). Copies are not linked to the original, so changing one never changes the others.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={make} disabled={saving}>{saving ? 'Making...' : <><Copy className="h-4 w-4 mr-1" />Make {count} cop{count === 1 ? 'y' : 'ies'}</>}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Campaign Page ─────────────────────────────────────────────────────────────
export default function CampaignPage() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const shipsApi = useCampaignShips(campaignId);
  const [addShipOpen, setAddShipOpen] = useState(false);
  const [data, setData] = useState<GetCampaignCharactersOutputType | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [addMyCharOpen, setAddMyCharOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [dupTarget, setDupTarget] = useState<CampaignChar | null>(null);
  // The shared battle map. The GM writes it, a player moves only their own token, and everyone gets changes live.
  const [battle, setBattleState] = useState<BattleState | null>(null);
  // The page's tabs: Combat (the map, turn order and controls), Characters, Ships (kept on this device)
  const [tab, setTab] = usePersistedState<CampaignTab>(`botv_campaign_tab:${campaignId}`, 'characters', 365 * 24 * 60 * 60 * 1000);
  // when the map opens (or the page opens while it is open) everyone is taken to the Combat tab, once
  const mapWasOpen = useRef(false);
  useEffect(() => {
    const open = !!battle?.active;
    if (open && !mapWasOpen.current) setTab('combat');
    mapWasOpen.current = open;
  }, [battle?.active]); // eslint-disable-line react-hooks/exhaustive-deps
  // ... and when the GM opens the space map, to the Ships tab
  const spaceWasOpen = useRef(false);
  useEffect(() => {
    const open = !!battle?.space;
    if (open && !spaceWasOpen.current) setTab('ships');
    spaceWasOpen.current = open;
  }, [battle?.space]); // eslint-disable-line react-hooks/exhaustive-deps
  // the character cards sit in the Combat tab while the battle map is open, in Characters otherwise
  const cardsTab: CampaignTab = battle?.active ? 'combat' : 'characters';
  // Map combat is running: never reload by itself to update (the update banner shows instead)
  useHoldReload(!!battle?.active && battle.combat !== false, 'map combat');
  const battleSave = useRef<{ timer?: number; latest?: BattleState | null }>({});
  const playerMove = useRef<{ pending?: { id: string; x: number; y: number; cost: number }; busy?: boolean; timer?: number }>({});
  const battleRef = useRef<BattleState | null>(null); // always the newest map (a drag started earlier must not write an old copy)
  const applyBattle = (f: (prev: BattleState | null) => BattleState | null) => { const next = f(battleRef.current); battleRef.current = next; setBattleState(next); };
  const lastWrite = useRef(0);
  // Pings on the map: shown for a few seconds, never saved
  const [pings, setPings] = useState<MapPing[]>([]);
  const pingChannel = useRef<PingChannel | null>(null);
  // Combat on the map: the attacks going on (shared live, never saved), the character cards open on this screen (their
  // sheets defend and take hits), and the attack being aimed here
  const [exchanges, setExchanges] = useState<CombatExchange[]>([]);
  const exRef = useRef<CombatExchange[]>([]);
  const hiddenEx = useRef<Set<string>>(new Set());
  const appliedHere = useRef<Set<string>>(new Set());
  const sheets = useRef<Map<string, CombatSheet>>(new Map());
  const actionUsed = useRef<Set<string>>(new Set());
  // Opportunity attacks (utils/opportunity): this round's Disengage / Repose of each character, and the opportunity
  // attacks waiting (shown on the screen that runs the attacker)
  const stances = useRef<Map<string, Stance>>(new Map());
  const [offers, setOffers] = useState<OpportunityOffer[]>([]);
  const [, setStanceTick] = useState(0);
  const [targeting, setTargeting] = useState<CombatTargeting | null>(null);
  // a squad attack: the leader made it, the other members make it with their own sheets (each reports back once)
  const [squadOrder, setSquadOrder] = useState<SquadOrder | null>(null);
  const squadResults = useRef<{ id: string; wanted: number; made: string[]; skipped: string[] } | null>(null);
  // a card's health changed: the squad bar (which reads the cards) draws again
  const [, setHpTick] = useState(0);
  const registerSheet = useCallback((charId: string, sheet: CombatSheet) => {
    sheets.current.set(charId, sheet);
    return () => { if (sheets.current.get(charId) === sheet) sheets.current.delete(charId); };
  }, []);
  // Magic on the map: the spell a character on this device is aiming (where its crosshair is, and any Chain jumps aimed
  // by hand), and the spells just cast by anyone, shown for a few seconds
  const [aiming, setAimingState] = useState<{ casterId: string; shape: SpellShape } | null>(null);
  const [aim, setAim] = useState<Point>({ x: 0, y: 0 });
  const [hops, setHops] = useState<Array<string | undefined>>([]);
  const [casts, setCasts] = useState<SpellCast[]>([]);
  const lastPing = useRef(0);
  const movedHere = useRef<Set<string>>(new Set()); // tokens this device moved since the map last matched the server
  const refreshSeq = useRef(0);
  // Which NPC cards are collapsed to just a name (a layout preference, kept on this device)
  // A player's active character: the one run from the controls on this page (kept on this device)
  const [activeCharId, setActiveCharId] = usePersistedState<string>(`botv_active_char:${campaignId}`, '', 365 * 24 * 60 * 60 * 1000);
  const activePanel = useRef<HTMLDivElement>(null);
  // moves planned on this screen in the Declare phase (by token id), not yet declared; cleared each new round
  const [planned, setPlanned] = useState<Record<string, { x: number; y: number }>>({});
  const [collapsedNpcs, setCollapsedNpcs] = usePersistedState<Record<string, boolean>>(`botv_npc_collapsed:${campaignId}`, {}, 365 * 24 * 60 * 60 * 1000);
  const [removeTarget, setRemoveTarget] = useState<CampaignChar | null>(null);
  const [assignTarget, setAssignTarget] = useState<CampaignChar | null>(null);
  const [party, setParty] = useState<VisibleCampaignCharacter[]>([]);
  const [partyError, setPartyError] = useState('');

  // GM: change the campaign's Aeontide
  const changeAeontide = async (n: number) => {
    if (!campaignId) return;
    try {
      await setCampaignAeontide({ campaignId, aeontide: n });
      setData(d => d ? { ...d, campaign: { ...d.campaign, aeontide: n } } : d);
    } catch (e: any) { toast.error(e.message ?? 'Could not change the Aeontide'); }
  };

  const load = useCallback(async () => {
    if (!campaignId) return;
    setLoading(true);
    try {
      const [r, fr] = await Promise.all([
        getCampaignCharacters({ campaignId }),
        getFriendRequests(),
      ]);
      setData(r);
      setFriends(fr.friends);
      try { const b = await getBattle({ campaignId }); applyBattle(() => b); } catch { /* no battle yet */ }
      // Characters other people made visible to me (the GM already sees everyone)
      if (!r.campaign.isGM) {
        try { setParty(await getVisibleCampaignCharacters({ campaignId })); setPartyError(''); }
        catch (e: any) { setParty([]); setPartyError(e.message ?? 'Could not load the party.'); }
      } else { setParty([]); setPartyError(''); }
    } catch (e: any) { toast.error(e.message ?? 'Failed to load campaign'); navigate('/'); }
    finally { setLoading(false); }
  }, [campaignId, navigate]);

  useEffect(() => { load(); }, [load]);

  const handleRemove = async () => {
    if (!removeTarget) return;
    try {
      await removeCampaignCharacter({ campaignCharacterId: removeTarget.id });
      toast.success('Character removed from campaign.');
      setRemoveTarget(null);
      load();
    } catch { toast.error('Failed to remove character'); }
  };

  // Create a brand-new character for yourself right here: it is saved to your account like any other character and
  // added to this campaign, then opened.
  const handleCreateMine = async (char: Character, opts?: { npc: boolean }) => {
    if (!campaignId) return;
    try {
      saveLocalCharacter(char);
      const saved = await saveCharacter({ name: char.name, characterType: char.characterType, level: char.level, data: JSON.stringify(char) });
      saveLocalCharacter({ ...char, cloudId: saved.cloudId, cloudSyncedAt: saved.updatedAt });
      const added = await addMyCharacterToCampaign({ campaignId, characterId: saved.cloudId });
      if (opts?.npc) {
        try { await setCampaignCharacterNpc({ campaignCharacterId: added.campaignCharacterId, isNpc: true }); }
        catch (e: any) { toast.error(e.message ?? 'Created, but could not mark it as an NPC.'); }
      }
      setCreateOpen(false);
      toast.success(`"${char.name}" created and added to the campaign!`);
      navigate(`/campaign/${campaignId}/character/${added.campaignCharacterId}`);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to create the character');
      load();
    }
  };

  const showPing = useCallback((p: MapPing) => {
    setPings(prev => [...prev.filter(k => k.id !== p.id), p]);
    window.setTimeout(() => setPings(prev => prev.filter(k => k.id !== p.id)), 4500);
  }, []);
  const showCast = useCallback((s: SpellCast) => {
    setCasts(prev => [...prev.filter(k => k.id !== s.id), s].slice(-6));
    window.setTimeout(() => setCasts(prev => prev.filter(k => k.id !== s.id)), CAST_SHOW_MS);
  }, []);
  // Someone else cast a spell: show it on the map, and say what it did, with the names this viewer may see
  const onRemoteSpell = useCallback((s: SpellCast) => {
    showCast(s);
    const b = battleRef.current;
    if (!b) return;
    if (s.shape.isShield) {
      gainShield.current(s);
      const nm = (id: string) => { const t = b.tokens.find(k => k.id === id); return t ? tokenName(t, user?.id ?? '', !!dataRef.current?.campaign.isGM) : null; };
      const on = s.hitIds.map(nm).filter(Boolean);
      toast(`${nm(s.casterId) ?? 'Someone'} cast ${s.label}`, { description: on.length ? `${s.amount} shield point${s.amount === 1 ? '' : 's'} on ${on.join(', ')}.` : 'It covered nobody.', duration: 8000 });
      return;
    }
    const me = user?.id ?? '';
    const gm = !!dataRef.current?.campaign.isGM;
    const nameOf = (id: string) => { const t = b.tokens.find(k => k.id === id); return t ? tokenName(t, me, gm) : null; };
    const who = nameOf(s.casterId) ?? 'Someone';
    const hit = s.hitIds.map(nameOf).filter((n): n is string => !!n);
    toast(`${who} cast ${s.label}`, {
      description: hit.length ? `${s.shape.isHealing ? `Heals ${s.amount} HP` : `${s.amount} ${s.shape.element.toLowerCase() || 'magic'} damage`} to ${hit.join(', ')}${s.shape.isHealing || !(DODGE_ENABLED || RESIST_ENABLED) ? '' : ' (each can roll to defend)'}` : 'It hit nobody.',
      duration: 8000,
    });
  }, [showCast, user?.id]);
  /** A Shield spell went off: its points go on everyone it covers (the GM's screen saves it; others show it at once). */
  const gainShield = useRef<(s: SpellCast) => void>(() => {});
  const onRemoteCombat = useRef<(x: CombatExchange) => void>(() => {});
  const onCombatMsg = useCallback((x: CombatExchange) => onRemoteCombat.current(x), []);
  const onRemoteDeclare = useRef<(m: DeclareMessage) => void>(() => {});
  const onDeclareMsg = useCallback((m: DeclareMessage) => onRemoteDeclare.current(m), []);
  const onRemoteEndTurn = useRef<(m: { charId: string; senderId: string }) => void>(() => {});
  const onRemoteReady = useRef<(m: ReadyMessage) => void>(() => {});
  const onReadyMsg = useCallback((m: ReadyMessage) => onRemoteReady.current(m), []);
  const onRemoteOpportunity = useRef<(m: OpportunityMessage) => void>(() => {});
  const onOpportunityMsg = useCallback((m: OpportunityMessage) => onRemoteOpportunity.current(m), []);
  const onEndTurnMsg = useCallback((m: { charId: string; senderId: string }) => onRemoteEndTurn.current(m), []);
  useEffect(() => {
    if (!campaignId || !data) return;
    const channel = openPingChannel(campaignId, showPing, onRemoteSpell, onCombatMsg, onDeclareMsg, onEndTurnMsg, onReadyMsg, onOpportunityMsg);
    pingChannel.current = channel;
    return () => { channel.close(); pingChannel.current = null; };
  }, [campaignId, !!data, showPing, onRemoteSpell, onCombatMsg, onDeclareMsg, onEndTurnMsg, onReadyMsg, onOpportunityMsg]);

  // Live, like the duels, for the GM and the players: the campaign row is pushed over Realtime, so combat starting and
  // every token move shows up as it happens. A slow refresh stays as a safety net if the connection drops. While this
  // device still has its own change on its way, a refresh waits, so an older copy never snaps the map back.
  const hasData = !!data;
  useEffect(() => {
    if (!campaignId || !hasData) return;
    let timer: number | undefined;
    let alive = true;
    const busy = () => !!(battleSave.current.timer || battleSave.current.latest !== undefined || playerMove.current.timer || playerMove.current.pending || playerMove.current.busy || Date.now() - lastWrite.current < 400);
    const refresh = async () => {
      timer = undefined;
      const seq = ++refreshSeq.current;
      try {
        const b = await getBattle({ campaignId });
        if (!alive || seq !== refreshSeq.current) return;
        if (busy()) {
          // our own change is still on its way: take in only what other people moved, keep ours, and look again soon
          if (b) {
            const mine = movedHere.current;
            applyBattle(prev => (prev ? mergeRemotePositions(prev, b, mine) : prev));
            if (battleSave.current.latest) battleSave.current.latest = mergeRemotePositions(battleSave.current.latest, b, mine);
          }
          timer = window.setTimeout(refresh, 450);
          return;
        }
        movedHere.current.clear();
        applyBattle(prev => (JSON.stringify(prev) === JSON.stringify(b) ? prev : b));
      } catch { /* try again on the next change */ }
    };
    const kick = () => { if (timer === undefined) void refresh(); };
    const unsubscribe = subscribeToCampaign(campaignId, kick);
    const safetyNet = window.setInterval(kick, 20000);
    const onVisible = () => { if (document.visibilityState === 'visible') kick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.clearTimeout(timer); unsubscribe(); window.clearInterval(safetyNet); document.removeEventListener('visibilitychange', onVisible); };
  }, [campaignId, hasData]);

  // GM: change the map now and save it at once, at most every 150 ms while dragging, so players watch it move
  const flushBattle = useCallback(() => {
    const s = battleSave.current;
    if (s.timer) { window.clearTimeout(s.timer); s.timer = undefined; }
    if (s.latest === undefined || !campaignId) return;
    const next = s.latest;
    s.latest = undefined;
    lastWrite.current = Date.now();
    saveBattle({ campaignId, battle: next }).then(() => { lastWrite.current = Date.now(); }).catch((e: Error) => toast.error(e.message ?? 'Could not save the battle map'));
  }, [campaignId]);
  const updateBattle = (next: BattleState | null) => {
    const cur = battleRef.current;
    if (next && cur) for (const t of next.tokens) { const o = cur.tokens.find(x => x.id === t.id); if (o && (o.x !== t.x || o.y !== t.y || (o.moved ?? 0) !== (t.moved ?? 0))) movedHere.current.add(t.id); }
    applyBattle(() => next);
    battleSave.current.latest = next;
    if (!battleSave.current.timer) battleSave.current.timer = window.setTimeout(flushBattle, 150);
  };
  useEffect(() => () => flushBattle(), [flushBattle]);

  // Player: move your own token. It moves on screen at once and is sent on at most every 150 ms while dragging.
  const flushMove = useCallback(async () => {
    const m = playerMove.current;
    if (m.timer) { window.clearTimeout(m.timer); m.timer = undefined; }
    if (m.busy || !m.pending || !campaignId) return;
    const p = m.pending;
    m.pending = undefined;
    m.busy = true;
    lastWrite.current = Date.now();
    try {
      await moveMyBattleToken({ campaignId, tokenId: p.id, x: p.x, y: p.y, cost: p.cost });
    } catch (e: any) {
      m.pending = undefined;
      toast.error(e.message ?? 'Could not move your token');
      try { const b = await getBattle({ campaignId }); applyBattle(() => b); } catch { /* keep what is shown */ }
    } finally {
      m.busy = false;
      lastWrite.current = Date.now();
      if (m.pending && !m.timer) m.timer = window.setTimeout(flushMove, 100);
    }
  }, [campaignId]);
  const moveOwnToken = (id: string, x: number, y: number): { x: number; y: number } | undefined => {
    const cur = battleRef.current;
    const t = cur?.tokens.find(k => k.id === id);
    if (!cur || !t) return undefined;
    // a player can only walk as far as the token has movement left this turn
    const a = limitMove(cur, id, x, y);
    if (a.limited) toast.info(a.cost === 0 ? 'No movement left this turn' : 'That is as far as you can walk this turn', { id: 'move-limit', description: `A character walks ${WALK_SPEED} m per turn. A New Turn gives it back.` });
    if (a.x === t.x && a.y === t.y) return { x: t.x, y: t.y };
    applyBattle(prev => (prev ? moveToken(prev, id, a.x, a.y) : prev));
    const m = playerMove.current;
    movedHere.current.add(id);
    m.pending = { id, x: a.x, y: a.y, cost: (m.pending?.id === id ? m.pending.cost : 0) + a.cost };
    lastWrite.current = Date.now();
    if (!m.timer && !m.busy) m.timer = window.setTimeout(flushMove, 150);
    return { x: a.x, y: a.y };
  };

  // Anyone can ping a spot on the map: shown here at once, sent to everyone else over Realtime
  const sendPing = (x: number, y: number) => {
    if (Date.now() - lastPing.current < 350) return;
    lastPing.current = Date.now();
    const mine = battleRef.current?.tokens.find(t => t.kind === 'pc' && t.owner === user?.id);
    const p: MapPing = { id: Math.random().toString(36).slice(2, 10), x, y, senderId: user?.id ?? '', name: isGM ? 'GM' : (mine?.name ?? 'Player'), gm: isGM };
    showPing(p);
    pingChannel.current?.send(p);
  };
  // Magic: a character card's Spell Builder reports the spell it has built; the first time a character aims, the
  // crosshair starts on the nearest enemy
  const aimingRef = useRef(aiming);
  aimingRef.current = aiming;
  const setAiming = (casterId: string, shape: SpellShape | null) => {
    const prev = aimingRef.current;
    if (!shape) { if (prev?.casterId === casterId) { aimingRef.current = null; setAimingState(null); } return; }
    if (prev?.casterId === casterId && JSON.stringify(prev.shape) === JSON.stringify(shape)) return;
    if (prev?.casterId !== casterId) {
      const b = battleRef.current;
      if (b) setAim(startingAim(b, casterId));
      setHops([]);
    }
    const next = { casterId, shape };
    aimingRef.current = next;
    setAimingState(next);
  };
  // A Chain jump marker dropped on an enemy the Chain can reach aims that jump there; anywhere else, back to automatic
  const dropHop = (index: number, p: Point | null) => {
    const b = battleRef.current, a = aimingRef.current;
    if (!b || !a) return;
    const area = battleSpellArea(b, a.casterId, a.shape, aim, hops);
    const on = p ? tokenAt(b, p) : undefined;
    const target = on ? spellTokens(b, a.casterId)?.tokens.find(t => t.id === on.id && t.kind === 'enemy') : undefined;
    const ok = !!(target && area?.primary && chainEligible(area.primary, target));
    setHops(o => { const n = [...o]; n[index] = ok ? target!.id : undefined; return n; });
  };
  // The spell is cast: it goes off on this map at once and on everyone else's over Realtime
  const castSpell = (casterId: string, shape: SpellShape, info: { label: string; amount: number; mana: string }) => {
    const b = battleRef.current;
    const me = b?.tokens.find(t => t.id === casterId);
    const area = b && me && aimingRef.current?.casterId === casterId ? battleSpellArea(b, casterId, shape, aim, hops) : null;
    if (!b || !me || !area) { toast.success(`Cast ${info.label}`, { description: info.mana }); return; }
    if (me.down) { toast.error('Down at 0 health', { description: 'A character that is down cannot cast on the map.' }); return; }
    // casting a spell on the map uses the caster's action, like an attack (when its turn tracker is in combat). A Shield
    // is a reaction instead: the Spell Builder already took the reaction when it was cast.
    if (b.combat !== false && !shape.isShield) sheets.current.get(casterId)?.spendAction?.();
    const gm = !!dataRef.current?.campaign.isGM;
    // a Shield spell: its points go on the allies it covers (not an attack)
    const hitList = shape.isShield ? shieldRecipients(b, casterId, area, aim) : [...area.hitIds];
    const s: SpellCast = {
      id: Math.random().toString(36).slice(2, 10), senderId: user?.id ?? '', casterId, from: { x: me.x, y: me.y }, aim, hops,
      shape, hitIds: hitList, amount: info.amount, label: info.label,
    };
    showCast(s);
    pingChannel.current?.sendSpell(s);
    if (shape.isShield) {
      gainShield.current(s);
      const names = hitList.map(id => { const t = b.tokens.find(k => k.id === id); return t ? tokenName(t, user?.id ?? '', gm) : null; }).filter(Boolean);
      toast.success(`Cast ${info.label}`, { description: `${names.length ? `${info.amount} shield point${info.amount === 1 ? '' : 's'} on ${names.join(', ')}` : 'It covered nobody'}. ${info.mana}.`, duration: 8000 });
      return;
    }
    const hitTokens = b.tokens.filter(t => area.hitIds.has(t.id) && t.id !== casterId);
    const names = hitTokens.map(t => tokenName(t, user?.id ?? '', gm));
    // A damaging spell is an attack on everyone it hits. It has no attack roll (the magic roll went into its mana): its
    // strength is its points, one per 10 damage. A shield, or a defense roll while Resist is switched on, cancels points.
    const points = spellPoints(info.amount);
    if (!shape.isHealing && info.amount > 0) {
      for (const t of hitTokens) {
        const ex: CombatExchange = {
          id: newExchangeId(), at: Date.now(), senderId: meId, attackerId: casterId, targetId: t.id, kind: 'magic', gap: tokenGap(me, t),
          attack: { name: info.label, dice: 0, rolls: [], successes: points, threshold: 4 },
          damage: { kind: 'fixed', sides: 6, count: 1, mult: 1, amount: info.amount, label: `${info.amount} damage` }, location: DEFAULT_LOCATION, stage: 'defend',
        };
        if (!DODGE_ENABLED && !RESIST_ENABLED) upsertExchange(resolveDefense(ex, { name: 'No defense roll (dodge and resist are off)', dice: 0, rolls: [], successes: 0, threshold: 4, by: 'none' }, 0, shieldOf(t.id)), true);
        else startAttack(ex);
      }
    }
    toast.success(`Cast ${info.label}`, {
      description: `${names.length ? `${shape.isHealing ? `Heals ${info.amount} HP` : `${info.amount} damage (${points} point${points === 1 ? '' : 's'})`} to ${names.join(', ')}` : 'It hit nobody'}${!shape.isHealing && (DODGE_ENABLED || RESIST_ENABLED) ? ', less what they defend' : ''}. ${info.mana}. Everyone on the map saw it.`,
      duration: 8000,
    });
  };

  // ── Combat ────────────────────────────────────────────────────────────────
  const meId = user?.id ?? '';
  const amGM = () => !!dataRef.current?.campaign.isGM;
  const tokenOf = (id: string) => battleRef.current?.tokens.find(t => t.id === id);
  /** The shield points on a character's token (Shield spell). */
  const shieldOf = (id: string) => tokenOf(id)?.shield ?? 0;
  /** A change to the map that is not a move: the GM's screen saves it; a player's screen shows it at once until the
   * GM's saved copy comes back (the GM's screen makes the same change). */
  const changeBattle = (f: (b: BattleState) => BattleState) => {
    const cur = battleRef.current;
    if (!cur) return;
    if (amGM()) updateBattle(f(cur));
    else { applyBattle(prev => (prev ? f(prev) : prev)); lastWrite.current = Date.now(); }
  };
  const shieldSpent = useRef(new Set<string>());
  const downSeen = useRef(new Set<string>());
  // The combat log is kept on this device (per campaign, for a day), so opening a character and coming back, or a
  // reload, does not lose it. What this screen already did with each attack comes back with it, so nothing is done twice.
  const logKey = campaignId ? `botv_combat_log:${campaignId}` : null;
  const saveLog = () => {
    if (!logKey) return;
    try { localStorage.setItem(logKey, JSON.stringify({ t: Date.now(), ex: exRef.current, hidden: [...hiddenEx.current].filter(id => exRef.current.some(e => e.id === id)), done: [...appliedHere.current], acted: [...actionUsed.current] })); } catch { /* not kept */ }
  };
  useEffect(() => {
    if (!logKey) return;
    try {
      const raw = localStorage.getItem(logKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as { t?: number; ex?: unknown[]; hidden?: string[]; done?: string[]; acted?: string[] };
      if (!saved.t || Date.now() - saved.t > 24 * 60 * 60 * 1000) return;
      const list = (saved.ex ?? []).map(parseExchange).filter((e): e is CombatExchange => !!e);
      const merged = [...list.filter(e => !exRef.current.some(x => x.id === e.id)), ...exRef.current].sort((a, b) => a.at - b.at).slice(-12);
      for (const e of list) {
        if (e.shield?.used) shieldSpent.current.add(e.id);
        if (e.down) downSeen.current.add(e.id);
        if (e.applied) appliedHere.current.add(e.id);
      }
      (saved.done ?? []).forEach(id => appliedHere.current.add(id));
      (saved.acted ?? []).forEach(id => actionUsed.current.add(id));
      (saved.hidden ?? []).forEach(id => hiddenEx.current.add(id));
      exRef.current = merged;
      setExchanges(merged);
    } catch { /* nothing kept */ }
  }, [logKey]); // eslint-disable-line react-hooks/exhaustive-deps
  gainShield.current = (sc: SpellCast) => {
    if (!sc.hitIds.length || sc.amount <= 0) return;
    // the GM's screen saves it; the caster's screen shows it at once (other screens wait for the GM's saved copy)
    if (!amGM() && sc.senderId !== meId) return;
    changeBattle(b => addShield(b, sc.hitIds, sc.amount));
  };
  /** Health as a card on this screen shows it: a change to 0 or below takes the character out of play, a change back
   * above 0 brings it back (only on a change, so a stale copy never undoes a hit). */
  const lastHp = useRef(new Map<string, number>());
  const reportHp = (id: string, hp: number, from = 'card') => {
    const key = `${from}:${id}`;
    const prev = lastHp.current.get(key);
    lastHp.current.set(key, hp);
    if (prev !== hp) setHpTick(n => n + 1);
    if (prev === undefined) { if (hp <= 0) markDown(id, true); return; }
    if (prev !== hp && (prev > 0) !== (hp > 0)) markDown(id, hp <= 0);
  };
  // The GM's screen also watches the saved copies (a player's character healed or hurt on the player's own sheet)
  useEffect(() => {
    if (!data?.campaign.isGM) return;
    for (const row of data.characters) {
      try { const hp = (JSON.parse(row.data) as Character).hitPoints?.current; if (typeof hp === 'number') reportHp(row.id, hp, 'saved'); } catch { /* not a sheet */ }
    }
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Down at 0 health (or back up): the GM's screen takes the character out of active play, or puts it back. */
  const markDown = (id: string, down: boolean) => {
    const cur = battleRef.current;
    const t = cur?.tokens.find(k => k.id === id);
    if (!cur || !t || !!t.down === down || !amGM()) return;
    updateBattle(setDown(cur, id, down));
    if (down) toast.warning(`${charName(id)} is down`, { description: 'At 0 health: greyed out on the map and out of the turn order. It stays in the campaign.' });
    else toast.success(`${charName(id)} is back in play`);
  };
  /** The screen that runs the target takes its hit and rolls its defense: the GM for an NPC, the player for their own character. */
  const runsTarget = (ex: CombatExchange) => { const t = tokenOf(ex.targetId); return !t ? amGM() : t.kind === 'npc' ? amGM() : t.owner === meId; };
  const charName = (id: string) => { const t = tokenOf(id); return t ? tokenName(t, meId, amGM()) : 'Someone'; };
  /** Takes in a new or changed attack (from here or from someone else), and sends it on when this screen changed it. */
  const upsertExchange = (incoming: CombatExchange, send: boolean) => {
    let next = mergeExchange(exRef.current.find(e => e.id === incoming.id), incoming);
    // a defense roll that was also the defender's attack uses its action, on the screen that runs it
    if (next.mutual && !next.counter && next.defense && runsTarget(next) && !actionUsed.current.has(next.id)) {
      actionUsed.current.add(next.id);
      sheets.current.get(next.targetId)?.spendAction?.();
    }
    if (next.stage === 'done' && next.dmg && !next.applied && runsTarget(next) && !appliedHere.current.has(next.id)) {
      appliedHere.current.add(next.id);
      const sheet = sheets.current.get(next.targetId);
      next = { ...next, applied: sheet
        ? { auto: true, note: sheet.takeHit(next) }
        : { auto: false, note: `${charName(next.targetId)}'s card is not open on the screen that runs it: change their health by hand.` } };
      // at 0 health it is down: out of active play (the GM's screen greys it out on the map)
      if (sheet && (sheet.getChar()?.hitPoints.current ?? 1) <= 0) next = { ...next, down: true };
      send = true;
    }
    // its shield points were used up: take them off the token (once per attack, on every screen; the GM's saves it)
    if (next.shield && next.shield.used > 0 && !shieldSpent.current.has(next.id) && (amGM() || send)) {
      shieldSpent.current.add(next.id);
      const used = next.shield.used, tid = next.targetId;
      changeBattle(b => setShield(b, tid, (b.tokens.find(t => t.id === tid)?.shield ?? 0) - used));
    }
    if (next.down && !downSeen.current.has(next.id)) { downSeen.current.add(next.id); markDown(next.targetId, true); }
    const list = [...exRef.current.filter(e => e.id !== next.id), next].sort((a, b) => a.at - b.at).slice(-12);
    exRef.current = list;
    setExchanges(list);
    saveLog();
    if (send) pingChannel.current?.sendCombat(next);
    return next;
  };
  /** One melee roll each per round: the first melee roll this character made this round (an attack, or a defense), which
   * every later melee attack or defense of its this round uses instead of rolling again. */
  const meleeRollOf = (id: string): RollRecord | undefined => {
    const k = roundKey();
    if (!k) return undefined;
    for (const e of exRef.current.filter(x => x.rk === k && x.kind === 'melee').sort((a, b) => a.at - b.at)) {
      // an opportunity attack and its defense are separate rolls
      if (e.opportunity) continue;
      if (e.attackerId === id) return e.attack;
      if (e.targetId === id && e.defense && e.defense.by !== 'none') return e.defense;
    }
    return undefined;
  };
  /** One Acrobatics (or Intuition) roll each against shots per round: the first ranged defense this character rolled (or
   * typed in) this round, which every later shot at it this round uses instead of a new roll. */
  const rangedRollOf = (id: string): CombatExchange['defense'] => {
    const k = roundKey();
    if (!k) return undefined;
    return exRef.current.filter(x => x.rk === k && x.kind === 'ranged' && x.targetId === id && x.defense && x.defense.by !== 'none')
      .sort((a, b) => a.at - b.at)[0]?.defense;
  };
  const startAttack = (ex0: CombatExchange) => {
    if (tokenOf(ex0.attackerId)?.down) { toast.error(`${charName(ex0.attackerId)} is down`, { description: 'At 0 health it is out of active play.' }); return; }
    // an attacker that already made its melee roll this round uses it again
    // (an opportunity attack is a reaction with its own roll)
    const own = ex0.kind === 'melee' && !ex0.opportunity ? meleeRollOf(ex0.attackerId) : undefined;
    const ex = own ? { ...ex0, attack: { ...ex0.attack, dice: own.dice, rolls: own.rolls, successes: own.successes, threshold: own.threshold } } : ex0;
    // one melee roll each: an attack on someone this character already fought this round (its defense roll was its
    // attack on them) is not made
    if (ex.kind === 'melee' && !ex.opportunity && foughtWith(ex.attackerId).includes(ex.targetId)) {
      toast.error(`${charName(ex.attackerId)} already fought ${charName(ex.targetId)} this round`, { description: 'Its defense roll was its attack on them (one melee roll each).' });
      return;
    }
    const sent = upsertExchange({ ...ex, senderId: meId, rk: roundKey() || undefined }, true);
    // a target that already made its melee roll this round defends with it at once (it does not roll again)
    // (an opportunity attack gets a separate defense roll)
    const theirs = sent.kind === 'melee' && !sent.opportunity ? meleeRollOf(sent.targetId) : undefined;
    if (theirs) {
      settleDefense(sent, { ...theirs, name: `${theirs.name}: this round's melee roll`, by: 'roll' }, true);
      toast.info(`${charName(sent.targetId)} defends with this round's melee roll`, { description: `${theirs.successes} successes against ${sent.attack.successes} (one melee roll each).` });
      return;
    }
    // a target that already rolled against a shot this round uses that roll for every shot (one roll covers them all)
    const dodge = sent.kind === 'ranged' ? rangedRollOf(sent.targetId) : undefined;
    if (dodge) {
      const base = dodge.name.replace(/: this round's roll$/, '');
      settleDefense(sent, { ...dodge, name: `${base}: this round's roll` }, false);
      if (!(sent.burst && sent.burst.bullet > 1)) toast.info(`${charName(sent.targetId)} defends with this round's ${base} roll`, { description: `${dodge.successes} successes (one roll covers every shot this round).` });
      return;
    }
    if (runsTarget(sent) && !(sent.burst && sent.burst.bullet > 1)) toast.warning(`${charName(sent.attackerId)} attacks ${charName(sent.targetId)}`, { description: 'Roll a defense under the map.', duration: 8000 });
  };
  onRemoteCombat.current = (x: CombatExchange) => {
    const isNew = !exRef.current.some(e => e.id === x.id);
    const next = upsertExchange(x, false);
    if (isNew && next.stage === 'defend' && runsTarget(next) && !(next.burst && next.burst.bullet > 1)) {
      toast.warning(`${charName(next.attackerId)} attacks ${charName(next.targetId)}!`, { description: `${next.attack.successes} successes with ${next.attack.name}. Roll a defense under the map.`, duration: 10000 });
    }
  };
  // ── Opportunity attacks (utils/opportunity) ──────────────────────────────
  /** This screen runs a character: the GM its NPCs, a player their own characters. */
  const runsChar = (id: string) => { const t = tokenOf(id); return !t ? amGM() : t.kind === 'npc' ? amGM() : t.owner === meId; };
  const stanceOf = (id: string): Stance | undefined => { const st = stances.current.get(id); return st && st.key === stanceKey(battleRef.current) ? st : undefined; };
  const addOffer = (o: OpportunityOffer) => setOffers(l => (l.some(k => k.id === o.id) ? l : [...l.filter(k => k.key === o.key), o].slice(-12)));
  const dropOffer = (id: string, send: boolean) => {
    setOffers(l => l.filter(k => k.id !== id));
    if (send) pingChannel.current?.sendOpportunity({ senderId: meId, dropped: id });
  };
  /** A character spent a reaction on Disengage or Repose (its card): kept here and sent to everyone. */
  const takeStance = (charId: string, kind: StanceKind) => {
    const st: Stance = { kind, key: stanceKey(battleRef.current) };
    stances.current.set(charId, st);
    setStanceTick(n => n + 1);
    pingChannel.current?.sendOpportunity({ senderId: meId, stance: { charId, ...st } });
  };
  /** The GM's screen (which knows every sheet) watches every move on the map: anyone a moving token gave an opportunity
   * attack to is offered one, on the screen that runs them. A Repose step back is used up by the move. */
  const oppSeen = useRef<Map<string, number>>(new Map());
  // closing in gives one opportunity attack: these (attacker > mover) pairs have had theirs
  const oppEngaged = useRef<Set<string>>(new Set());
  const checkOpportunities = (before: BattleState, after: BattleState) => {
    if (after.combat === false || !after.active || !amGM()) return;
    const lens = new Map<string, WeaponLength | null>();
    const lengthOf = (id: string) => { if (!lens.has(id)) lens.set(id, equippedLength(sheetOf(id))); return lens.get(id) ?? null; };
    const found: OpportunityTrigger[] = opportunitiesForMove(before, after, lengthOf, stanceOf, oppEngaged.current);
    const reposed = new Set<string>();
    for (const t of after.tokens) {
      const b = before.tokens.find(k => k.id === t.id);
      const st = stanceOf(t.id);
      if (b && st?.kind === 'repose' && (b.x !== t.x || b.y !== t.y)) {
        // the step back is used up (a longer move is not a Repose: it gives opportunity attacks as usual)
        const step = Math.max(Math.abs(b.x - t.x), Math.abs(b.y - t.y));
        if (step <= REPOSE_STEP) reposed.add(t.id);
        stances.current.delete(t.id);
        setStanceTick(n => n + 1);
        pingChannel.current?.sendOpportunity({ senderId: meId, stance: { charId: t.id, kind: 'repose', key: 'used' } });
        if (step > REPOSE_STEP) toast.info(`That was more than a Repose step (${REPOSE_STEP} m)`, { description: 'A longer move gives opportunity attacks as usual. The reaction stays spent.' });
      }
    }
    for (const k of releasedPairs(after, oppEngaged.current, lengthOf, reposed)) oppEngaged.current.delete(k);
    const key = stanceKey(after);
    for (const f of found) {
      if (f.reason === 'enter') oppEngaged.current.add(pairKey(f.attackerId, f.targetId));
      // the same move seen twice (a refresh of the map) gives one offer
      const sig = `${f.attackerId}:${f.targetId}:${f.reason}:${after.tokens.find(t => t.id === f.targetId)?.x},${after.tokens.find(t => t.id === f.targetId)?.y}`;
      if (Date.now() - (oppSeen.current.get(sig) ?? 0) < 5000) continue;
      oppSeen.current.set(sig, Date.now());
      const o: OpportunityOffer = { ...f, id: newExchangeId(), at_: Date.now(), key };
      pingChannel.current?.sendOpportunity({ senderId: meId, offer: o });
      announceOffer(o);
    }
  };
  /** An opportunity attack came up: the screen that runs the attacker gets the choice; the GM and the target's player hear of it. */
  const announceOffer = (o: OpportunityOffer) => {
    if (runsChar(o.attackerId)) addOffer(o);
    if (!runsChar(o.attackerId) && !runsChar(o.targetId) && !amGM()) return;
    toast.warning(`${charName(o.attackerId)} may make an opportunity attack on ${charName(o.targetId)}`, {
      id: `opp-${o.attackerId}-${o.targetId}`, duration: 10000,
      description: `${o.reason === 'leave' ? `${charName(o.targetId)} ran out of its reach without disengaging.` : `${charName(o.targetId)} came into the best range of a weapon that reaches further.`}${runsChar(o.attackerId) ? ' Under the map: Opportunity attack (1 reaction, with advantage) or Let it go.' : ''}`,
    });
  };
  // every change of the map (moves made here or anywhere else) is checked on the GM's screen
  const oppPrev = useRef<BattleState | null>(null);
  useEffect(() => {
    const prev = oppPrev.current;
    oppPrev.current = battle;
    if (prev && battle && prev !== battle && prev.startedAt === battle.startedAt) checkOpportunities(prev, battle);
  }, [battle]); // eslint-disable-line react-hooks/exhaustive-deps
  onRemoteOpportunity.current = (m: OpportunityMessage) => {
    if (m.dropped) { dropOffer(m.dropped, false); return; }
    const st = parseStance(m.stance);
    if (st) {
      if (st.stance.key === 'used') stances.current.delete(st.charId); else stances.current.set(st.charId, st.stance);
      setStanceTick(n => n + 1);
      return;
    }
    const o = parseOffer(m.offer);
    if (o && o.key === stanceKey(battleRef.current)) announceOffer(o);
  };
  /** The attacker takes its opportunity attack: a reaction, its own melee roll with advantage (the weapon's range can
   * take it away); the target defends as usual. */
  const takeOpportunity = (o: OpportunityOffer, key: string) => {
    const att = tokenOf(o.attackerId), tgt = tokenOf(o.targetId);
    if (!att || !tgt || att.down || tgt.down) { toast.error('That opportunity has passed'); dropOffer(o.id, true); return; }
    const opt = opportunityOptions(sheetOf(o.attackerId)).find(x => x.key === key);
    if (!opt) { toast.error('No melee weapon to make it with'); return; }
    const sheet = sheets.current.get(o.attackerId);
    if (sheet?.spendReaction && !sheet.spendReaction()) { toast.error(`${charName(o.attackerId)} has no reactions left this turn`); return; }
    // it always lands in the weapon's best range: no range disadvantage
    const r = rollPool(opt.dice, 'advantage');
    const tags = 'opportunity attack, advantage';
    startAttack({
      id: newExchangeId(), at: Date.now(), senderId: '', attackerId: o.attackerId, targetId: o.targetId, kind: 'melee', gap: o.gap,
      attack: { name: `${opt.name} (${tags})`, dice: opt.dice, rolls: r.dice, successes: r.successes, threshold: r.threshold },
      damage: opt.damage, stage: 'defend', location: DEFAULT_LOCATION, opportunity: true,
    });
    if (!sheet?.spendReaction) toast.info(`Take a reaction off ${charName(o.attackerId)} by hand`, { description: 'Its card is not open on this screen.' });
    dropOffer(o.id, true);
  };
  const shownOffers = offers.filter(o => o.key === stanceKey(battle) && runsChar(o.attackerId));
  /** The live sheet of a character (its open card), or the campaign copy. */
  const sheetOf = (id: string): Character | null => {
    const live = sheets.current.get(id)?.getChar();
    if (live) return live;
    const row = dataRef.current?.characters.find(c => c.id === id);
    try { return row ? (JSON.parse(row.data) as Character) : null; } catch { return null; }
  };
  const defenseFor = (ex: CombatExchange): DefenseOption[] | null => {
    if (!(runsTarget(ex) || amGM())) return null;
    const c = sheetOf(ex.targetId);
    return c ? defenseOptions(c, ex.kind) : null;
  };
  // One melee roll each: in the turn order, a defender that declared a melee attack on its attacker makes its defense
  // roll its attack too. If it rolls more, its extra successes hit the attacker (a counter, through the attacker's armor).
  const roundKey = () => { const b = battleRef.current; return b?.turns && b.combat !== false ? `${b.startedAt ?? ''}:${b.turns.round}` : ''; };
  /** Who this character already fought this round with its defense roll (its melee attack on them is used up). */
  const foughtWith = (id: string): string[] => {
    const k = roundKey();
    return k ? exRef.current.filter(e => e.mutual === k && !e.counter && e.targetId === id).map(e => e.attackerId) : [];
  };
  const settleDefense = (ex: CombatExchange, defense: NonNullable<CombatExchange['defense']>, melee: boolean) => {
    const shieldBefore = shieldOf(ex.targetId);
    let done = resolveDefense(ex, defense, armorAt(sheetOf(ex.targetId), ex.location), shieldBefore);
    // a squad member's declaration is its squad's
    const d = battleRef.current?.turns?.decl?.[slotOf(battleRef.current, ex.targetId)];
    const key = roundKey();
    // a defender that already made its melee attack on this attacker this round has used its roll: it just defends
    const alreadyAttacked = exRef.current.some(e => e.rk === key && e.kind === 'melee' && !e.counter && !e.opportunity && e.attackerId === ex.targetId && e.targetId === ex.attackerId);
    if (melee && key && !alreadyAttacked && ex.kind === 'melee' && !ex.counter && !ex.opportunity && defense.by !== 'none' && d?.kind === 'attack' && d.attack?.startsWith('melee:') && d.targets.includes(ex.attackerId)) {
      done = { ...done, mutual: key };
      const opt = (() => { const c = sheetOf(ex.targetId); return c ? attackOptions(c).find(o => o.key === d.attack) : undefined; })();
      if (opt && defense.successes > ex.attack.successes) {
        const counter = resolveDefense({
          id: newExchangeId(), at: Date.now(), senderId: meId, attackerId: ex.targetId, targetId: ex.attackerId, kind: 'melee', gap: ex.gap,
          attack: { name: `${opt.name} (its defense roll)`, dice: defense.dice, rolls: defense.rolls, successes: defense.successes, threshold: defense.threshold },
          damage: opt.damage, location: DEFAULT_LOCATION, stage: 'defend', counter: true, mutual: key, rk: key,
        }, { ...ex.attack, by: 'roll' }, armorAt(sheetOf(ex.attackerId), DEFAULT_LOCATION), shieldOf(ex.attackerId));
        upsertExchange(done, true);
        upsertExchange(counter, true);
        toast.success(`${charName(ex.targetId)} wins the exchange`, { description: `Its defense roll was its attack: ${defense.successes - ex.attack.successes} extra successes go against ${charName(ex.attackerId)}. Roll its damage under the map.`, duration: 8000 });
        return;
      }
    }
    upsertExchange(done, true);
    // a burst: the target's one defense roll counts against every bullet of it aimed at the target; and a shot: one
    // Acrobatics (or Intuition) roll covers every shot at the target that is waiting, not one roll per shot
    // (a Shield spell's points are used up shot by shot, counted here so no point is spent twice)
    if (ex.burst || ex.kind === 'ranged') {
      let shieldLeft = Math.max(0, shieldBefore - (done.shield?.used ?? 0));
      for (const other of exRef.current.filter(e => e.id !== ex.id && e.targetId === ex.targetId && e.stage === 'defend' && (ex.burst && e.burst?.id === ex.burst.id || ex.kind === 'ranged' && e.kind === 'ranged'))) {
        const res = upsertExchange(resolveDefense(other, defense, armorAt(sheetOf(other.targetId), other.location), shieldLeft), true);
        shieldLeft = Math.max(0, shieldLeft - (res.shield?.used ?? 0));
      }
    }
  };
  const defend = (ex: CombatExchange, o: DefenseOption, adv: Advantage) => {
    // one melee roll each: a melee defender that already rolled this round uses that roll
    const kept = ex.kind === 'melee' && !ex.opportunity && o.key.startsWith('melee:') ? meleeRollOf(ex.targetId) : undefined;
    if (kept) { settleDefense(ex, { ...kept, name: `${kept.name}: this round's melee roll`, by: 'roll' }, true); return; }
    const r = rollPool(o.dice, adv, { advDice: o.advDice, guaranteed: o.guaranteed, disLvl: o.disLvl });
    settleDefense(ex, { name: o.name, dice: o.dice, rolls: r.dice, successes: r.successes, threshold: r.threshold, by: 'roll' }, o.key.startsWith('melee:'));
  };
  const typedDefense = (ex: CombatExchange, n: number | null) =>
    settleDefense(ex, { name: n === null ? 'No defense' : 'Typed in', dice: 0, rolls: [], successes: n ?? 0, threshold: 4, by: n === null ? 'none' : 'typed' }, ex.kind === 'melee');
  const rollDamageFor = (ex: CombatExchange) => upsertExchange(rollExchangeDamage(ex), true);
  const applierName = (ex: CombatExchange) => { const t = tokenOf(ex.targetId); return !t || t.kind === 'npc' ? 'the GM' : t.owner === meId ? 'you' : 'their player'; };
  const shownExchanges = exchanges.filter(e => !hiddenEx.current.has(e.id));
  const dismissExchange = (id: string) => { hiddenEx.current.add(id); setExchanges(l => [...l]); saveLog(); };
  // Turn order declarations: the GM saves them into the battle; a player's go to the GM's screen over Realtime
  const sendDeclaration = (charId: string, d: Declaration) => {
    const cur = battleRef.current;
    if (!cur?.turns) return;
    if (amGM()) { updateBattle(declare(cur, charId, d)); return; }
    applyBattle(prev => (prev ? declare(prev, charId, d) : prev));
    lastWrite.current = Date.now();
    pingChannel.current?.sendDeclare({ charId, senderId: meId, decl: d });
  };
  onRemoteDeclare.current = (m: DeclareMessage) => {
    const cur = battleRef.current;
    if (!amGM() || !cur?.turns) return;
    // only the player who runs that character can declare for it
    const row = dataRef.current?.characters.find(c => c.id === m.charId);
    if (!row || row.playerId !== m.senderId) return;
    updateBattle(declare(cur, m.charId, m.decl));
  };
  // Ending a turn to act moves the order on; after the last one a new round starts by itself (everyone's actions,
  // reactions and walking come back). A player's end of turn goes to the GM's screen, which saves it.
  const endTurn = (charId: string) => {
    const cur = battleRef.current;
    if (!cur?.turns || cur.turns.phase !== 'act' || cur.turns.currentId !== slotOf(cur, charId)) return;
    if (amGM()) { updateBattle(nextStep(cur)); return; }
    pingChannel.current?.sendEndTurn({ charId, senderId: meId });
  };
  onRemoteEndTurn.current = m => {
    const cur = battleRef.current;
    if (!amGM() || !cur?.turns || cur.turns.phase !== 'act' || cur.turns.currentId !== m.charId) return;
    const row = dataRef.current?.characters.find(c => c.id === m.charId);
    if (!row || row.playerId !== m.senderId) return;
    updateBattle(nextStep(cur));
  };
  // Ready for the next round: each player presses Ready (their screen shows it at once, the GM's screen saves it).
  // The next round, with a new turn for everybody, only starts once every player is ready (the GM can start it anyway).
  const pressReady = (ready: boolean) => {
    const cur = battleRef.current;
    const key = roundReadyKey(cur);
    if (!cur || !key) return;
    if (amGM()) { updateBattle(setReady(cur, meId, ready)); return; }
    applyBattle(prev => (prev ? setReady(prev, meId, ready) : prev));
    lastWrite.current = Date.now();
    pingChannel.current?.sendReady({ senderId: meId, key, ready });
  };
  onRemoteReady.current = m => {
    const cur = battleRef.current;
    if (!amGM() || !cur || m.key !== roundReadyKey(cur)) return;
    // only a player with a character on the map
    if (!playersToReady(cur).some(p => p.id === m.senderId)) return;
    updateBattle(setReady(cur, m.senderId, m.ready));
  };
  /** The GM's Next round (the map's button, or the turn order's): a new round and a new turn for everybody, once every
   * player is ready. Otherwise it says who is not, with a button to start it anyway. */
  const nextRound = (force = false) => {
    const cur = battleRef.current;
    if (!cur || !amGM()) return;
    const waiting = notReady(cur, meId);
    if (waiting.length && !force) {
      toast.warning(`Not everyone is ready: ${waiting.map(p => p.names.join(' & ')).join(', ')}`, {
        id: 'not-ready', description: 'Each player presses Ready under the map when they are done with this round.', duration: 10000,
        action: { label: 'Next round anyway', onClick: () => nextRound(true) },
      });
      return;
    }
    toast.dismiss('not-ready');
    updateBattle(cur.turns?.phase === 'move' ? nextStep(cur) : newRound(cur));
  };
  // Squads: the leader's attack goes to the other members; once they have all answered, one note says how it went
  const squadAttack = (o: Omit<SquadOrder, 'id'>) => {
    const id = newExchangeId();
    squadResults.current = { id, wanted: o.members.length, made: [], skipped: [] };
    setSquadOrder({ ...o, id });
  };
  const squadDone = (orderId: string, memberId: string, skipped: string | null) => {
    const r = squadResults.current;
    if (!r || r.id !== orderId) return;
    if (skipped) r.skipped.push(`${charName(memberId)}: ${skipped}`); else r.made.push(charName(memberId));
    if (r.made.length + r.skipped.length < r.wanted) return;
    squadResults.current = null;
    const msg = `${r.made.length + 1} of ${r.wanted + 1} squad members attacked`;
    if (r.skipped.length) toast.warning(msg, { description: `Could not: ${r.skipped.join('; ')}.`, duration: 10000 });
    else toast.success(msg, { description: 'Each rolled with its own sheet. The rolls are under the map.' });
  };
  const attacksFor = (id: string) => { const c = sheetOf(id); return c ? attackOptions(c).map(o => ({ key: o.key, name: o.name, freeTargets: o.freeTargets ?? 0, kind: o.kind, automatic: o.automatic, burst: o.burst, volley: o.volley, fullAuto: o.fullAuto })) : []; };
  const clearExchanges = () => { for (const e of exRef.current) hiddenEx.current.add(e.id); setExchanges(l => [...l]); saveLog(); };

  // The GM's drawing: the stroke so far, sent on as it grows
  // The GM's magic effects (fire, ice...): placed or moved on the map, sent on as they change
  // The GM edits the map itself (erase a drawing, the right-click menu): always on the newest map
  const editMap = (fn: (b: BattleState) => BattleState) => { const cur = battleRef.current; if (cur) updateBattle(fn(cur)); };
  const placeEffect = (e: MapEffect) => { const cur = battleRef.current; if (cur) updateBattle(upsertEffect(cur, e)); };
  const drawStroke = (s: Drawing) => { const cur = battleRef.current; if (cur) updateBattle(upsertStroke(cur, s)); };

  // A character that is no longer in the campaign (removed from the roster) is taken off the map too. It only goes
  // one way: taking a token off the map never touches the character.
  useEffect(() => {
    if (!data?.campaign.isGM || loading || !battle || battle.tokens.length === 0) return;
    const here = new Set(data.characters.map(c => c.id));
    if (battle.tokens.every(t => here.has(t.id))) return;
    updateBattle({ ...battle, tokens: battle.tokens.filter(t => here.has(t.id)) });
  }, [data, loading, battle]); // eslint-disable-line react-hooks/exhaustive-deps

  // A character's New Turn (or Start Combat) gives its token the full walking speed again
  const resetTokenMovement = (id: string) => {
    const cur = battleRef.current;
    const t = cur?.tokens.find(k => k.id === id);
    if (!cur || !cur.active || !t || !(t.moved ?? 0)) return;
    if (isGM) { updateBattle(resetMovement(cur, id)); return; }
    if (!campaignId) return;
    applyBattle(prev => (prev ? resetMovement(prev, id) : prev));
    movedHere.current.add(id);
    lastWrite.current = Date.now();
    resetMyBattleMovement({ campaignId, tokenId: id }).catch(() => { /* the GM can give the movement back */ });
  };
  useEffect(() => () => { void flushMove(); }, [flushMove]);
  // A token was dragged and let go. In the Declare phase of the turn order that plans the move (it goes into the
  // character's declaration); otherwise the token moves. The GM's override (dragged past the resistance) always moves it.
  const dropToken = (id: string, x: number, y: number, override: boolean) => {
    const cur = battleRef.current;
    const t = cur?.turns;
    if (cur && cur.combat !== false && t?.phase === 'declare' && t.init[id] && !override) {
      // a squad member's planned move is its squad's: kept on the squad's place (its front member)
      const p = movesWith(cur, id).length > 1 ? planForSlot(cur, id, x, y) : { id, x, y };
      setPlanned(m => ({ ...m, [p.id]: { x: p.x, y: p.y } }));
      const d = t.decl?.[p.id];
      if (d) sendDeclaration(p.id, { ...d, move: { x: p.x, y: p.y }, at: Date.now() });
      return;
    }
    moveToken_(id, x, y);
  };
  // the GM moves any token, a player only their own
  const moveToken_ = (id: string, x: number, y: number): { x: number; y: number } | undefined => {
    if (!isGM) return moveOwnToken(id, x, y);
    // the GM is never held to the walking speed (it is only counted), so a push or a dash is the GM's call
    const cur = battleRef.current;
    if (!cur) return undefined;
    // a squad that moves together: every standing member moves the same way
    const next = moveGroup(cur, id, x, y);
    updateBattle(next);
    const t = next.tokens.find(k => k.id === id);
    return t ? { x: t.x, y: t.y } : undefined;
  };

  // The map and the combat are separate: the GM opens the map (everyone sees it and moves freely), starts a combat on it
  // (the 10 m walking speed applies), ends the combat (the map stays open), and exits the map to close it for everyone.
  const openedBattle = (combat: boolean): BattleState => {
    // keep the tokens from last time, or begin with every player's character (a battle saved only to open the space map
    // has no start time: it starts fresh, keeping the space map open)
    const fresh = !battle?.startedAt;
    let next: BattleState = fresh ? { ...newBattle(combat), space: battle?.space } : { ...battle!, active: true, combat };
    if (fresh) {
      for (const c of data?.characters ?? []) {
        if (c.characterType !== 'gm' && !c.isNpc && !c.isUnassigned) next = addToken(next, { id: c.id, name: c.name, kind: 'pc', owner: c.playerId || undefined });
      }
    }
    return next;
  };
  // The battle map opens from the Combat tab (header buttons), the space map from the Ships tab: each on its own
  const openMap = () => { updateBattle(openedBattle(false)); setTab('combat'); toast.success('Map opened. Add NPCs from the Map panel.'); };
  const startCombat = () => {
    const next = { ...openedBattle(true), turns: undefined, round: undefined, ready: undefined, startedAt: new Date().toISOString() };
    updateBattle(clearShields(resetMovement(next))); // a fresh 10 m for everyone
    setTab('combat');
    toast.success('Combat started. Add NPCs to the map, then roll initiative in Turn order.');
  };
  /** The GM opens or closes the space map (Ships tab). It is kept in the campaign's battle row, so everyone sees it. */
  const setSpaceOpen = (open: boolean) => {
    const base: BattleState = battle ?? { active: false, combat: false, cols: newBattle().cols, rows: newBattle().rows, tokens: [] };
    updateBattle({ ...base, space: open || undefined });
    if (open) setTab('ships');
    toast.info(open ? 'Space map opened for everyone.' : 'Space map closed. Ships keep their places for next time.');
  };
  const endCombat = () => {
    if (!battle) return;
    updateBattle(clearShields(resetMovement({ ...battle, combat: false, turns: undefined })));
    toast.info('Combat ended. The map stays open; use Exit map to close it.');
  };
  const exitMap = () => {
    if (!battle) return;
    updateBattle(clearShields({ ...battle, active: false, combat: false, turns: undefined }));
    toast.info('Map closed. The tokens and drawings are kept for next time.');
  };

  const handleNpc = async (char: CampaignChar, isNpc: boolean) => {
    try {
      await setCampaignCharacterNpc({ campaignCharacterId: char.id, isNpc });
      setData(d => d ? { ...d, characters: d.characters.map(c => c.id === char.id ? { ...c, isNpc } : c) } : d);
      toast.success(isNpc ? `"${char.name}" is now an NPC. Pick it under NPC controls (in the turn order during combat).` : `"${char.name}" is no longer marked as an NPC.`);
    } catch (e: any) { toast.error(e.message ?? 'Failed to change the NPC mark'); }
  };

  const handleVisibility = async (char: CampaignChar, visibility: CharacterVisibility) => {
    try {
      await setCampaignCharacterVisibility({ campaignCharacterId: char.id, visibility });
      setData(d => d ? { ...d, characters: d.characters.map(c => c.id === char.id ? { ...c, visibility } : c) } : d);
      toast.success(visibility === 'hidden' ? `"${char.name}" is hidden from the other players.` : `"${char.name}" is now visible to the other players: ${visibilityLabel(visibility)}.`);
    } catch (e: any) { toast.error(e.message ?? 'Failed to change visibility'); }
  };

  // Turn order: when the step moves to a character this screen runs, it becomes the active character (and a player is told)
  const turnRound = battle?.turns ? `${battle.startedAt ?? ''}:${battle.turns.round}` : '';
  // Last moves: once nobody in the order has walking left, the GM's screen starts the next round by itself
  useEffect(() => {
    const b = battle;
    if (!b?.turns || b.turns.phase !== 'move' || b.combat === false || !data?.campaign.isGM) return;
    const inOrder = b.tokens.filter(t => b.turns!.init[t.id] && !t.down);
    // ... and every player is ready (the Ready button under the map)
    if (inOrder.length && inOrder.every(t => movementLeft(t) === 0) && !notReady(b, user?.id).length) updateBattle(nextStep(b));
  }, [battle]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstRound = useRef(turnRound);
  useEffect(() => {
    setPlanned({});
    if (turnRound && turnRound !== firstRound.current && battle?.turns && battle.turns.round > 1) {
      toast.info(`Round ${battle.turns.round} begins`, { id: 'new-round', description: 'Actions, reactions and walking are back for everyone. Declare, lowest initiative first.' });
    }
    firstRound.current = turnRound;
  }, [turnRound]); // eslint-disable-line react-hooks/exhaustive-deps
  // the one element every character card renders into, moved between the turn order and the panel
  const [cardHost] = useState(() => document.createElement('div'));
  // a character this screen runs being targeted on someone else's turn: its controls open so it can react
  const threatFocus = useRef<() => void>(() => {});
  const threatKey = useRef('');
  useEffect(() => { threatFocus.current(); });
  const turnFocus = useRef<(id: string) => void>(() => {});
  const turnStep = battle?.turns && battle.combat !== false ? `${battle.turns.round}:${battle.turns.phase}:${battle.turns.currentId ?? ''}` : '';
  useEffect(() => { if (turnStep && battle?.turns?.currentId) turnFocus.current(battle.turns.currentId); }, [turnStep]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-4 space-y-4">
        <Skeleton className="h-12 w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
      </div>
    );
  }

  const isGM = data?.campaign.isGM ?? false;
  const isInvitedMember = data?.campaign.isInvitedMember ?? false;
  const invitedMembers = data?.campaign.invitedMembers ?? [];
  // The characters this screen runs from the Active panel: for the GM, the GM/NPC characters and any character marked
  // as an NPC; for a player, their own characters. One of them is "active" and shows its controls. (A turn order can
  // later pick the active one by calling selectActive.)
  const controllable = (data?.characters ?? []).filter(c => c.canEdit && (isGM ? (c.characterType === 'gm' || c.isNpc) : !c.isUnassigned));
  const activeChar = controllable.find(c => c.id === activeCharId) ?? controllable[0] ?? null;
  const selectActive = (id: string, scroll = false) => {
    if (id !== activeChar?.id) {
      // an attack or spell being aimed by the character put away is dropped, so the map only shows the active one's
      setTargeting(t => (t && t.attackerId !== id ? null : t));
      if (aimingRef.current && aimingRef.current.casterId !== id) { aimingRef.current = null; setAimingState(null); }
    }
    setActiveCharId(id);
    if (scroll) setTab(cardsTab);
    if (scroll) requestAnimationFrame(() => (cardHost.parentElement ?? activePanel.current)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  turnFocus.current = id => {
    const c = controllable.find(k => k.id === id);
    if (!c) return;
    selectActive(id);
    setTab('combat');
    const phase = battle?.turns?.phase;
    if (!isGM) toast.info(phase === 'declare' ? `${c.name}: declare what you will do` : `${c.name}: your turn to act`, { id: 'turn-step', duration: 8000 });
  };
  // Initiative (first guess): an Intuition roll, 3 + WIS + Intuition dice; the successes are the initiative, and a
  // random tie-breaker settles equal ones
  const rollInitiative = (ids: string[]): Record<string, Initiative> => {
    const out: Record<string, Initiative> = {};
    for (const id of ids) {
      const c = sheetOf(id);
      out[id] = { v: c ? rollPool(getSkillTotalDice(c, 'intuition')).successes : 0, tb: Math.random() };
    }
    return out;
  };
  const mineIds = new Set(controllable.map(c => c.id));
  // the GM's control buttons: a squad is one button (its front member, named after the squad); its members are picked
  // in the squad bar above the card
  const controlChips = controllable.flatMap(c => {
    const sq = squadOf(battle, c.id);
    const front = sq ? squadFront(battle, sq) : undefined;
    if (!sq || !front || !mineIds.has(front.id)) return [{ id: c.id, name: c.name }];
    return c.id === front.id ? [{ id: c.id, name: `${sq.name} (${standingMembers(battle, sq).length})` }] : [];
  });
  const shownChip = activeChar ? slotOf(battle, activeChar.id) : undefined;
  const squadBar = isGM ? <SquadBar battle={battle} shownId={activeChar?.id} onShow={id => selectActive(id)} sheetOf={sheetOf} onChange={updateBattle} /> : null;
  // a running turn order holds the controls; without one, the panel under it does
  // (from the start of combat, before initiative is rolled, so turn order and controls are one section)
  const turnsRun = !!(battle?.active && battle.combat !== false && controllable.length > 0);
  // declared before threatsTo, which runs while drawing the page (using them earlier crashed the campaign page)
  const viewer = user?.id ?? '';
  const nameOf = (id: string) => { const t = battle?.tokens.find(k => k.id === id); return t ? tokenName(t, viewer, isGM) : ''; };
  /** Who is coming at a character now: the acting character, if it declared this one as a target, and anyone whose
   * attack on it is waiting for its defense. */
  function threatsTo(id: string): string[] {
    const t = battle?.combat !== false ? battle?.turns : undefined;
    const out = new Set<string>();
    if (t?.phase === 'act' && t.currentId && t.currentId !== id && t.decl?.[t.currentId]?.targets.includes(id)) out.add(nameOf(t.currentId));
    for (const e of shownExchanges) if (e.stage === 'defend' && e.targetId === id && e.attackerId !== id) out.add(nameOf(e.attackerId));
    return [...out];
  }
  const threatened = turnsRun ? controllable.filter(c => threatsTo(c.id).length > 0 && c.id !== battle?.turns?.currentId) : [];
  threatFocus.current = () => {
    const key = threatened.map(c => `${c.id}:${threatsTo(c.id).join('|')}`).join(',');
    if (key === threatKey.current) return;
    threatKey.current = key;
    const first = threatened[0];
    // only when the shown character is not the one acting (the GM running the attacker keeps its controls)
    if (!first || activeChar?.id === battle?.turns?.currentId) return;
    selectActive(first.id);
    setTab('combat');
    toast.warning(`${first.name} is targeted by ${threatsTo(first.id).join(', ')}`, { id: `threat-${first.id}`, description: 'Its controls are open in the turn order: react now if you want to (Reactions at the top of its card).', duration: 8000 });
  };
  // planned moves on the map: this screen's own plans, and every declared move this round
  const mapPlans = battle?.turns && battle.combat !== false ? battle.tokens.flatMap(t => {
    const p = planned[t.id] ?? battle.turns!.decl?.[t.id]?.move;
    if (p) return [{ id: t.id, ...p }];
    // a squad member that moves with its squad follows the squad's plan, in formation
    const slot = slotOf(battle, t.id);
    const front = slot !== t.id && !t.down && movesWith(battle, t.id).length > 1 ? battle.tokens.find(k => k.id === slot) : undefined;
    const fp = front ? planned[front.id] ?? battle.turns!.decl?.[front.id]?.move : undefined;
    return front && fp ? [{ id: t.id, x: Math.max(0, Math.min(battle.cols - TOKEN_SIZE, t.x + fp.x - front.x)), y: Math.max(0, Math.min(battle.rows - TOKEN_SIZE, t.y + fp.y - front.y)) }] : [];
  }) : [];

  // Magic on the map: what the aimed spell covers and hits, and the spells just cast
  const mapOpen = !!battle?.active;
  const aimArea = mapOpen && aiming ? battleSpellArea(battle!, aiming.casterId, aiming.shape, aim, hops) : null;
  const spellDraws: SpellDraw[] = [];
  if (mapOpen) {
    for (const c of casts) {
      const a = battleSpellArea(battle!, c.casterId, c.shape, c.aim, c.hops, c.from);
      if (a) spellDraws.push({ key: c.id, shape: c.shape, area: { ...a, hitIds: new Set(c.hitIds) }, aim: c.aim, color: spellColor(c.shape), cast: true });
    }
    if (aiming && aimArea) spellDraws.push({ key: `aim-${aiming.casterId}`, shape: aiming.shape, area: aimArea, aim, color: spellColor(aiming.shape) });
  }
  const aimSides = aiming && battle ? spellTokens(battle, aiming.casterId) : null;
  const spellHits = aimArea && aimSides ? {
    enemies: aimSides.tokens.filter(t => t.kind === 'enemy' && aimArea.hitIds.has(t.id)).map(t => nameOf(t.id)),
    allies: aimSides.tokens.filter(t => t.kind === 'ally' && aimArea.hitIds.has(t.id)).map(t => nameOf(t.id)),
    casterInArea: aimArea.casterInArea,
  } : null;
  const spellLink: BattleSpellLink = {
    onMap: id => mapOpen && !!battle?.tokens.some(t => t.id === id),
    aimingId: aimArea ? aiming!.casterId : null,
    setAiming, hits: spellHits, cast: castSpell,
  };
  const spellNote = aiming && spellHits ? (
    <>
      <span className="font-semibold">{nameOf(aiming.casterId)}</span> is aiming {aiming.shape.boltName}: drag the crosshair{aimArea?.chainTargets.length ? ' (and the numbered Chain markers)' : ''}.{' '}
      {aiming.shape.isShield && aimArea && battle ? <>Shields: {(() => { const ids = shieldRecipients(battle, aiming.casterId, aimArea, aim); return ids.length ? ids.map(nameOf).join(', ') : 'nobody yet (aim at an ally or at yourself)'; })()}.</>
        : <>{aiming.shape.isHealing ? 'Reaches' : 'Hits'}: {spellHits.enemies.length || spellHits.allies.length ? [...spellHits.enemies, ...spellHits.allies.map(n => `${n} (ally)`)].join(', ') : 'nobody yet'}.</>}
      <span className="text-muted-foreground"> Cast it from the Magic tab of {nameOf(aiming.casterId)} below. Only you see this until it is cast.</span>
    </>
  ) : null;

  // Combat on the map: the reach of the attack aimed here, the attacks in progress, and the link to the Attack tabs
  const aimingAttack = mapOpen && targeting && battle!.tokens.some(t => t.id === targeting.attackerId) ? targeting : null;
  const reach = aimingAttack ? targetsInReach(battle!, aimingAttack.attackerId, aimingAttack.range) : [];
  const mapTargeting = aimingAttack ? { ...aimingAttack, inRange: new Set(reach.filter(r => r.inRange).map(r => r.token.id)) } : null;
  const aimedAt = aimingAttack ? aimingAttack.targetIds.map(id => reach.find(r => r.token.id === id)).filter((r): r is NonNullable<typeof r> => !!r) : [];
  const combatNote = aimingAttack ? (
    <>
      <span className="font-semibold">{nameOf(aimingAttack.attackerId)}</span> is aiming {aimingAttack.label ?? 'an attack'} (reach {aimingAttack.range} m, the yellow box).{' '}
      {aimedAt.length ? <>Target{aimedAt.length > 1 ? 's' : ''}: {aimedAt.map((r, i) => <span key={r.token.id}>{i ? ', ' : ''}<span className="font-semibold">{nameOf(r.token.id)}</span> {r.gap} m{!r.inRange && <span className="text-destructive font-semibold"> (out of reach)</span>}</span>)}. Tap more tokens to attack several at once.</> : 'Tap a token to target it.'}
      <span className="text-muted-foreground"> Roll it from the Attack tab of {nameOf(aimingAttack.attackerId)} below.</span>
    </>
  ) : null;
  const now = Date.now();
  const attackLines: AttackLine[] = shownExchanges.filter(e => e.stage === 'defend' || e.stage === 'damage' || now - e.at < 60000).slice(-6)
    .map(e => ({ key: e.id, from: e.attackerId, to: e.targetId, state: e.stage === 'defend' ? 'pending' : e.outcome?.hit ? 'hit' : 'miss' }));
  const combatLink: BattleCombatLink = {
    battle, nameOf, targeting, setTargeting, clearTargeting: id => setTargeting(t => (t?.attackerId === id ? null : t)), attack: startAttack, register: registerSheet,
    meleeAttackers: id => meleeAttackersOf(battle, id),
    shieldOf: id => battle?.tokens.find(t => t.id === id)?.shield ?? 0,
    threatsTo,
    pendingDefenses: id => shownExchanges.filter(e => e.stage === 'defend' && e.targetId === id && runsTarget(e)).length,
    reportHp,
    foughtThisRound: foughtWith,
    meleeRoll: meleeRollOf,
    // a squad member declares and acts on its squad's place
    declared: id => (battle?.combat !== false ? battle?.turns?.decl?.[slotOf(battle, id)] : undefined),
    actingNow: id => !!(battle?.active && battle.combat !== false && battle.turns?.phase === 'act' && battle.turns.currentId === slotOf(battle, id)),
    squadOrder, squadAttack, squadDone,
    stance: stanceOf, takeStance,
  };
  // a tap on a token adds it to the attack's targets, or takes it off again
  const pickTarget = (id: string) => battle?.tokens.find(k => k.id === id)?.down ? undefined : setTargeting(t => (t && t.attackerId !== id ? { ...t, targetIds: t.targetIds.includes(id) ? t.targetIds.filter(k => k !== id) : [...t.targetIds, id] } : t));

  // Without a turn order: one set of controls (health, stamina, mana, turns, attacks) for the character picked
  // here. The GM picks among the NPCs, a player among their own characters.
  const controlsPanel = controllable.length > 0 && !turnsRun ? (

          <div className="space-y-2 scroll-mt-2" ref={activePanel}>
            <div className="flex items-center gap-2">
              {isGM ? <Crown className="h-4 w-4 text-amber-400 shrink-0" /> : <UserCheck className="h-4 w-4 text-primary shrink-0" />}
              <h2 className="text-sm font-semibold text-foreground whitespace-nowrap">{isGM ? 'NPC controls' : 'Your character'}</h2>
              <span className="text-xs text-muted-foreground max-sm:hidden">Changes save by themselves</span>
              <div className="flex-1 h-px bg-border" />
            </div>
            <p className="sm:hidden text-[11px] text-muted-foreground -mt-1">Changes save by themselves</p>
            {controlChips.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label={isGM ? 'Choose the NPC to control' : 'Choose your character'}>
                {controlChips.map(c => (
                  <Button key={c.id} size="sm" variant={c.id === shownChip ? 'default' : 'outline'} aria-pressed={c.id === shownChip}
                    className={`h-7 text-xs max-w-[12rem] ${isGM && c.id === shownChip ? 'bg-amber-500 hover:bg-amber-500/90 text-black' : ''}`} onClick={() => selectActive(c.id)}>
                    <span className="truncate">{c.name}</span>
                  </Button>
                ))}
              </div>
            )}
            {squadBar}
            <CardSlot host={cardHost} />
          </div>
  ) : null;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border px-4 py-3 flex items-center justify-between gap-3 max-sm:flex-wrap max-sm:gap-2">
        <div className="flex items-center gap-3 min-w-0 max-sm:w-full">
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => navigate('/')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2 min-w-0">
            {isGM && <Crown className="h-4 w-4 text-amber-400 shrink-0" />}
            <h1 className="text-lg font-bold text-foreground truncate">{data?.campaign.name}</h1>
            {isGM && <Badge className="text-xs bg-amber-500/20 text-amber-400 border-amber-500/40 border shrink-0">GM</Badge>}
            {data?.campaign.world && <Badge variant="outline" className="text-xs shrink-0">{getWorld(data.campaign.world)?.name ?? data.campaign.world}</Badge>}
            {(() => {
              const w = getWorld(data?.campaign.world);
              const era = getEra(data?.campaign.world, data?.campaign.aeontide);
              if (!w?.eras || !era) return null;
              return isGM ? (
                <Select value={String(era.num)} onValueChange={v => changeAeontide(Number(v))}>
                  <SelectTrigger aria-label="Aeontide" className="h-6 w-auto gap-1 px-2 text-xs shrink-0" title={eraLabel(era)}>
                    <SelectValue>{era.title}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {w.eras.map(e => <SelectItem key={e.num} value={String(e.num)}>{eraLabel(e)}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : <Badge variant="outline" className="text-xs shrink-0" title={eraLabel(era)}>{era.title}</Badge>;
            })()}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 max-sm:shrink max-sm:w-full max-sm:flex-wrap">
          {isGM && (
            <>
              {!battle?.active && (
                <Button size="sm" variant="outline" onClick={openMap}><MapIcon className="h-4 w-4 mr-1" />Open Map</Button>
              )}
              {battle?.active && battle.combat !== false ? (
                <Button size="sm" variant="destructive" onClick={endCombat}><Swords className="h-4 w-4 mr-1" />End Combat</Button>
              ) : (
                <Button size="sm" onClick={startCombat}><Swords className="h-4 w-4 mr-1" />Start Combat</Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}>
                <Mail className="h-4 w-4 mr-1" />Invite Player
              </Button>
              <Button size="sm" variant="outline" onClick={() => setCreateOpen(true)}>
                <Sword className="h-4 w-4 mr-1" />Create Character
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAddMyCharOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />Add My Character
              </Button>
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <UserPlus className="h-4 w-4 mr-1" />Add Character
              </Button>
            </>
          )}
          {!isGM && isInvitedMember && (
            <>
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Sword className="h-4 w-4 mr-1" />Create Character
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAddMyCharOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />Add My Character
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Invited members strip (GM only) */}
      {isGM && invitedMembers.length > 0 && (
        <div className="border-b border-border bg-muted/20 px-4 py-2 flex items-center gap-2 flex-wrap">
          <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span className="text-xs text-muted-foreground shrink-0">Invited:</span>
          {invitedMembers.map(m => (
            <Badge key={m.id} variant="secondary" className="text-xs">{m.email}</Badge>
          ))}
        </div>
      )}

      {/* The page's tabs: Combat (the map, turn order and controls), Characters, Ships */}
      <div className="border-b border-border px-4 sticky top-0 z-20 bg-background/95 backdrop-blur">
        <div className="max-w-4xl mx-auto flex items-center gap-1" role="tablist" aria-label="Campaign sections">
          {([
            ['combat', 'Combat', Swords, battle?.active ? (battle.combat !== false ? 'Combat running' : 'Map open') : null],
            ['characters', 'Characters', UsersIcon, data?.characters.length ? String(data.characters.length) : null],
            ['ships', 'Ships', Rocket, battle?.space ? 'Map open' : shipsApi.ships.length ? String(shipsApi.ships.length) : null],
          ] as const).map(([id, label, Icon, note]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 -mb-px touch:min-h-11 max-sm:px-1.5 max-sm:gap-1 max-sm:flex-1 max-sm:justify-center ${tab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
              <Icon className="h-4 w-4 shrink-0" />{label}
              {note && <span className={`text-[10px] rounded-full px-1.5 py-0.5 leading-none ${(id === 'combat' && battle?.active) || (id === 'ships' && battle?.space) ? 'bg-red-500/20 text-red-400 max-sm:hidden' : 'bg-muted text-muted-foreground'}`}>{note}</span>}
              {(id === 'combat' ? battle?.active : id === 'ships' && battle?.space) && <span aria-hidden className="sm:hidden h-2 w-2 rounded-full bg-red-500" />}
            </button>
          ))}
        </div>
      </div>

      <BattleSpellProvider value={spellLink}>
      <BattleCombatProvider value={combatLink}>
      <div className="max-w-4xl mx-auto p-4 max-sm:pb-10 space-y-4">
        {createPortal(<>
          {controllable.map(c => (
            <NpcControl key={c.id} npc={c} hidden={c.id !== activeChar?.id} turnSignal={actSignal(battle, c.id)} roundSignal={roundSignal(battle, c.id)} endSignal={battle && battle.combat === false && battle.startedAt ? battle.startedAt : undefined} accent={isGM ? 'npc' : 'player'} onTurnStart={() => resetTokenMovement(c.id)}
              step={turnsRun ? turnStepOf(battle, c.id) : undefined}
              turnPanel={turnsRun && battle ? <TurnPanel battle={battle} charId={c.id} isGM={isGM} mine={mineIds} nameOf={nameOf} attacksFor={attacksFor} planned={planned}
                onClearPlan={id => setPlanned(m => { const n = { ...m }; delete n[id]; return n; })} onDeclare={sendDeclaration} onMoveNow={(id, x, y) => moveToken_(id, x, y)} onEndTurn={endTurn} /> : undefined}
              onOpenSheet={() => navigate(`/campaign/${campaignId}/character/${c.id}`)} onDuplicate={isGM ? () => setDupTarget(c) : undefined}
              collapsed={!!collapsedNpcs[c.id]} onToggleCollapsed={() => setCollapsedNpcs(m => ({ ...m, [c.id]: !m[c.id] }))} />
          ))}
        </>, cardHost)}

        {/* "A ship is attacking your ship": a warning at the top (the roll is in the Ship combat history) */}
        <ShipDefensePrompts api={shipsApi} note />

        {/* ── Combat tab ── (every tab stays loaded, only hidden, so cards keep saving and taking hits) */}
        <div className="space-y-4" role="tabpanel" hidden={tab !== 'combat'}>
          {!battle?.active && (
            <div className="text-center py-14 space-y-3 text-muted-foreground">
              <Swords className="h-10 w-10 mx-auto opacity-40" />
              {isGM ? (
                <>
                  <p>No map open. Open the battle map, or start combat on it. (The space map opens from the Ships tab.)</p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <Button variant="outline" onClick={openMap}><MapIcon className="h-4 w-4 mr-1" />Open Map</Button>
                    <Button onClick={startCombat}><Swords className="h-4 w-4 mr-1" />Start Combat</Button>
                  </div>
                </>
              ) : <p>No combat right now. The map opens here when the GM starts combat.</p>}
            </div>
          )}

          {battle?.active && (
            <BattlePanel battle={battle} characters={data?.characters ?? []} isGM={isGM} viewerId={user?.id ?? ''} onChange={updateBattle} onMoveToken={dropToken} plans={mapPlans} onEnd={endCombat} onExit={exitMap} pings={pings} onPing={sendPing} onDrawStroke={drawStroke} onEffect={placeEffect} onEdit={editMap}
              spells={spellDraws} onAim={setAim} onHop={dropHop} spellNote={spellNote}
              targeting={mapTargeting} onPickTarget={pickTarget} attackLines={attackLines} combatNote={combatNote}
              onNextRound={() => nextRound()}
              readyBar={<ReadyBar players={playersToReady(battle, isGM ? meId : undefined).map(p => ({ ...p, ready: readyIds(battle).includes(p.id) }))} meId={meId} isGM={isGM} onReady={pressReady} />}
              below={<><OpportunityPrompts offers={shownOffers} nameOf={nameOf} optionsFor={id => opportunityOptions(sheetOf(id))} reactionsLeft={id => sheets.current.get(id)?.reactionsLeft?.()}
                onTake={takeOpportunity} onDrop={o => dropOffer(o.id, true)} /><CombatLog exchanges={shownExchanges} nameOf={nameOf} defenseFor={defenseFor} canOverride={e => e.senderId === meId || isGM} canDamage={e => e.senderId === meId || isGM}
                applierName={applierName} onDefend={defend} onTyped={typedDefense} onDamage={rollDamageFor} onDismiss={dismissExchange} onClear={clearExchanges} /></>} />
          )}

          {/* The turn order of the running combat: declare lowest first, act highest first. While it runs, every
              character's controls live in it (on its step they open by themselves; at other times, for reactions). */}
          {battle?.active && battle.combat !== false && (
            <TurnOrder battle={battle} isGM={isGM} mine={mineIds} nameOf={nameOf} onChange={updateBattle} rollFor={rollInitiative} onDeclare={sendDeclaration} attacksFor={attacksFor}
              planned={planned} onClearPlan={id => setPlanned(m => { const n = { ...m }; delete n[id]; return n; })} onMoveNow={(id, x, y) => moveToken_(id, x, y)} onEndTurn={endTurn}
              controls={turnsRun ? controlChips : undefined} shownId={shownChip} onShow={id => selectActive(id)} onNextRound={() => nextRound()}
              card={turnsRun ? <>{squadBar}<CardSlot host={cardHost} /></> : undefined} threats={threatened.map(c => ({ id: c.id, name: c.name, by: threatsTo(c.id) }))} />
          )}

          {cardsTab === 'combat' && controlsPanel}
        </div>

        {/* ── Characters tab ── */}
        <div className="space-y-4" role="tabpanel" hidden={tab !== 'characters'}>
          {cardsTab === 'characters' && controlsPanel}
          {!data?.characters.length ? (
            <div className="text-center py-20 space-y-3 text-muted-foreground">
              <Sword className="h-12 w-12 mx-auto opacity-40" />
              {isGM && <p>No characters yet. Add your own, add a friend's, or create one!</p>}
              {!isGM && isInvitedMember && <p>You've been invited! Create a character or add one of yours to get started.</p>}
              {!isGM && !isInvitedMember && <p>No characters in this campaign yet.</p>}
              {isGM && (
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <Button variant="outline" onClick={() => setAddMyCharOpen(true)}><Plus className="h-4 w-4 mr-1" />Add My Character</Button>
                  <Button onClick={() => setAddOpen(true)}><UserPlus className="h-4 w-4 mr-1" />Add Character</Button>
                </div>
              )}
              {!isGM && isInvitedMember && (
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <Button onClick={() => setCreateOpen(true)}><Sword className="h-4 w-4 mr-1" />Create Character</Button>
                  <Button variant="outline" onClick={() => setAddMyCharOpen(true)}><Plus className="h-4 w-4 mr-1" />Add My Character</Button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {data.characters.map(char => (
                <CharacterCard
                  key={char.id}
                  char={char}
                  isGM={isGM}
                  onOpen={() => char.canEdit && navigate(`/campaign/${campaignId}/character/${char.id}`)}
                  onRemove={() => setRemoveTarget(char)}
                  onAssign={() => setAssignTarget(char)}
                  onVisibility={v => handleVisibility(char, v)}
                  onNpc={v => handleNpc(char, v)}
                  onDuplicate={() => setDupTarget(char)}
                  isActive={activeChar?.id === char.id}
                  onMakeActive={controllable.some(c => c.id === char.id) ? () => selectActive(char.id, true) : undefined}
                />
              ))}
            </div>
          )}

          {/* Characters other people made visible to you */}
          {!isGM && (party.length > 0 || partyError) && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-sm font-semibold text-foreground">Visible to you</h2>
                <div className="flex-1 h-px bg-border" />
              </div>
              {partyError ? (
                <p className="text-xs text-muted-foreground">{partyError}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {party.map(p => <PartyCard key={p.id} char={p} onOpen={() => navigate(`/campaign/${campaignId}/view/${p.id}`)} />)}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Ships tab ── */}
        <div className="space-y-4" role="tabpanel" hidden={tab !== 'ships'}>
          {campaignId && (
            <CampaignShips api={shipsApi} campaignId={campaignId} onOpen={id => navigate(`/campaign/${campaignId}/ship/${id}`)} addOpen={addShipOpen} setAddOpen={setAddShipOpen}
              showMap={!!battle?.space} onOpenMap={isGM ? () => setSpaceOpen(true) : undefined} onCloseMap={isGM ? () => setSpaceOpen(false) : undefined} onReveal={() => setTab('ships')} />
          )}
        </div>
      </div>
      </BattleCombatProvider>
      </BattleSpellProvider>

      {/* Dialogs */}
      {isGM && campaignId && (
        <>
          <AddCharacterDialog open={addOpen} onClose={() => setAddOpen(false)} campaignId={campaignId} onAdded={load} />
          <InvitePlayerDialog
            open={inviteOpen}
            onClose={() => setInviteOpen(false)}
            campaignId={campaignId}
            invitedMemberIds={invitedMembers.map(m => m.id)}
            onInvited={load}
          />
        </>
      )}

      {campaignId && (
        <AddMyCharacterDialog
          open={addMyCharOpen}
          onClose={() => setAddMyCharOpen(false)}
          campaignId={campaignId}
          onAdded={load}
        />
      )}

      {isGM && <DuplicateDialog char={dupTarget} onClose={() => setDupTarget(null)} onDone={load} />}

      {campaignId && (isGM || isInvitedMember) && (
        <CreateCharacterDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreate={handleCreateMine} allowGM={isGM} npcOption={isGM} defaultWorld={data?.campaign.world} defaultEra={data?.campaign.aeontide} />
      )}

      <AssignDialog
        char={assignTarget}
        friends={friends}
        currentUser={{ id: user?.id ?? '', email: user?.email ?? '' }}
        open={!!assignTarget}
        onClose={() => setAssignTarget(null)}
        onAssigned={load}
      />

      <AlertDialog open={!!removeTarget} onOpenChange={() => setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the campaign copy. The player's original character is unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemove} className="bg-destructive text-destructive-foreground">Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Character Card ────────────────────────────────────────────────────────────
function CharacterCard({ char, isGM, onOpen, onRemove, onAssign, onVisibility, onNpc, onDuplicate, isActive, onMakeActive }: {
  char: CampaignChar;
  isGM: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onAssign: () => void;
  onVisibility: (v: CharacterVisibility) => void;
  onNpc: (isNpc: boolean) => void;
  onDuplicate: () => void;
  /** This is the character run from the Active panel at the top (the GM's active NPC, or a player's active character). */
  isActive?: boolean; onMakeActive?: () => void;
}) {
  return (
    <div
      className={`rounded-xl border bg-card p-4 transition-colors relative group
        ${char.isUnassigned ? 'border-dashed border-border/60' : isActive ? (isGM ? 'border-amber-500/60' : 'border-primary/60') : 'border-border'}
        ${char.canEdit ? 'hover:border-primary/50 cursor-pointer' : 'opacity-80'}`}
      onClick={onOpen}
    >
      <div className="absolute top-2 right-2 flex gap-1 hover-reveal">
        {isGM && char.isUnassigned && (
          <Button size="icon" variant="ghost" className="h-7 w-7 text-primary"
            onClick={e => { e.stopPropagation(); onAssign(); }} title="Assign player">
            <UserCheck className="h-3.5 w-3.5" />
          </Button>
        )}
        {isGM && (
          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"
            onClick={e => { e.stopPropagation(); onRemove(); }}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 pr-16">
          {char.canEdit
            ? <Edit className="h-3.5 w-3.5 text-primary flex-shrink-0" />
            : <Eye className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />}
          <h3 className="font-bold text-foreground truncate">{char.name}</h3>
        </div>

        {char.isUnassigned ? (
          <div className="flex items-center gap-1.5">
            <Badge className="text-xs border border-dashed border-muted-foreground/40 text-muted-foreground bg-transparent">
              Unassigned
            </Badge>
            {isGM && (
              <button className="text-xs text-primary underline underline-offset-2"
                onClick={e => { e.stopPropagation(); onAssign(); }}>
                Assign
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground truncate">{char.playerEmail}</p>
        )}

        <div className="flex items-center gap-2">
          <Badge className={`text-xs border ${TYPE_COLORS[char.characterType] ?? ''}`}>
            {TYPE_LABELS[char.characterType] ?? char.characterType}
          </Badge>
          {(char.characterType === 'gm' || char.isNpc) && <Badge variant="outline" className="text-[10px]">NPC</Badge>}
          <span className="text-xs text-muted-foreground">Level {char.level}</span>
        </div>

        {!char.canEdit && <p className="text-xs text-muted-foreground italic">View only</p>}

        {/* GM: run this character as an NPC from the Active NPC panel (GM/NPC characters always are) */}
        {isGM && char.canEdit && (
          <div className="flex items-center gap-2 pt-1" onClick={e => e.stopPropagation()}>
            <Switch checked={char.characterType === 'gm' || char.isNpc} disabled={char.characterType === 'gm'} onCheckedChange={onNpc}
              aria-label="NPC" title={char.characterType === 'gm' ? 'GM/NPC characters are always NPCs' : 'Run this character as an NPC: the GM controls it, it shows under NPC controls, and on the map it is an NPC token'} />
            <span className="text-xs text-muted-foreground">NPC{char.characterType === 'gm' ? ' (by type)' : ''}</span>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs gap-1 ml-auto" onClick={onDuplicate} title="Make copies of this character to track several">
              <Copy className="h-3 w-3" />Copies
            </Button>
          </div>
        )}

        {/* Run this character from the Active panel at the top of the page */}
        {onMakeActive && (
          <div className="flex items-center gap-2 pt-1" onClick={e => e.stopPropagation()}>
            <Button size="sm" variant={isActive ? 'default' : 'outline'} className="h-7 text-xs gap-1 flex-1" onClick={onMakeActive} disabled={isActive}
              title="Run this character from the controls at the top of the page">
              <UserCheck className="h-3 w-3" />{isActive ? 'Controls shown' : 'Show controls'}
            </Button>
          </div>
        )}

        {/* Who else in the campaign can see this character (the GM and the player always can) */}
        {char.canEdit && (
          <div className="flex items-center gap-1.5 pt-1" onClick={e => e.stopPropagation()}>
            <Eye className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <Select value={char.visibility} onValueChange={v => onVisibility(v as CharacterVisibility)}>
              <SelectTrigger className="h-7 text-xs flex-1" title="Who else in the campaign can see this character"><SelectValue>{visibilityLabel(char.visibility)}</SelectValue></SelectTrigger>
              <SelectContent>
                {VISIBILITY_LEVELS.map(l => (
                  <SelectItem key={l.id} value={l.id}>{l.label} — {l.description}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Party Card (someone else's character made visible to you) ─────────────────
function PartyCard({ char, onOpen }: { char: VisibleCampaignCharacter; onOpen: () => void }) {
  let level = 0;
  let characterType = 'normal';
  try { const d = JSON.parse(char.data); level = d.level ?? 0; characterType = d.characterType ?? 'normal'; } catch { /* keep defaults */ }
  return (
    <div className="rounded-xl border border-border bg-card p-4 hover:border-primary/50 cursor-pointer transition-colors space-y-2" onClick={onOpen}>
      <div className="flex items-center gap-1.5">
        <Eye className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
        <h3 className="font-bold text-foreground truncate">{char.name}</h3>
      </div>
      {char.playerEmail && <p className="text-xs text-muted-foreground truncate">{char.playerEmail}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        <Badge className={`text-xs border ${TYPE_COLORS[characterType] ?? ''}`}>{TYPE_LABELS[characterType] ?? characterType}</Badge>
        <span className="text-xs text-muted-foreground">Level {level}</span>
        <Badge variant="outline" className="text-[10px]">{visibilityLabel(char.visibility)}</Badge>
      </div>
    </div>
  );
}

/** Where the character cards show: it holds the shared card element while it is on the page. */

