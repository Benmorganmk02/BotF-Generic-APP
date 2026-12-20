import { useState } from 'react';
import { InjuryPenaltyNote, useInjuryPenalty } from '../sheet/InjuryPenalty';
import { useChar } from '../../context/CharacterContext';
import EquipButton from '../sheet/EquipButton';
import type { Weapon, Bow, Crossbow, Firearm } from '../../types/character';
import WeaponBuilder from './WeaponBuilder';
import SwordBuilder from './SwordBuilder';
import SwordAttackRow from '../sheet/SwordAttackRow';
import OpponentCounter from '../sheet/OpponentCounter';
import DescriptionSection from '../sheet/DescriptionSection';
import BowBuilder from './BowBuilder';
import CrossbowBuilder from './CrossbowBuilder';
import BowCard from './BowCard';
import CrossbowCard from './CrossbowCard';
import GunBuilder from './GunBuilder';
import GunCard from './GunCard';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Copy, Trash2, Edit2, Plus, Link, Unlink, ArrowUp, ArrowDown } from 'lucide-react';
import { genId } from '../../utils/defaults';
import { nextCopyNames } from '../../utils/duplicateCharacter';
import {
  getTotalMultiplierForHandedness, getMultiplierDisplay, getDamageDie,
  getWeaponModifier,
  handednessLabel, getHandleTypeLabel, getHandleSizes, HEAD_CATEGORIES, parseDieSides,
} from '../../utils/weaponData';
import { getProfDice } from '../../utils/mechanics';
import {
  getSwordProfDef, getSwordThickness, getHeadStyleLabel, thicknessSummary, getWeaponProficiency,
} from '../../utils/swordData';
import RollButton from '../dice/RollButton';
import DamageRollButton from '../dice/DamageRollButton';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useMultiTargetPenalty } from '../../context/CombatContext';
import { weaponFreeTargets } from '../../utils/multiTarget';
import { weaponLength } from '../../utils/engagement';
import EngagementPicker, { useEngagementRange } from '../sheet/EngagementPicker';

// ── Helpers ───────────────────────────────────────────────────────────────────
function weaponSummaryLine(w: Weapon): string {
  const ht = getHandleTypeLabel(w.handleType);
  const sizes = getHandleSizes(w.handleType as Parameters<typeof getHandleSizes>[0]);
  const sizeLabel = sizes.find(s => s.id === w.handleSize)?.label ?? w.handleSize;
  const sizeRange = sizes.find(s => s.id === w.handleSize)?.range ?? '';
  if (w.swordProfKey) {
    const blade = HEAD_CATEGORIES.find(c => c.id === 'swords')?.subTypes.find(s => s.id === w.heads[0]?.subType)?.label ?? '';
    const thick = getSwordThickness(w.bladeThickness)?.label ?? '';
    const style = getHeadStyleLabel(w.headStyle);
    return `${getSwordProfDef(w.swordProfKey)?.name ?? 'Sword'} — ${sizeLabel} handle (${sizeRange}) · ${[blade, thick, style].filter(Boolean).join(' ')} blade`;
  }
  const headParts = w.heads.map(h => {
    const catLabel = HEAD_CATEGORIES.find(c => c.id === h.category)?.label ?? h.category;
    const subLabel = HEAD_CATEGORIES.find(c => c.id === h.category)?.subTypes.find(s => s.id === h.subType)?.label ?? h.subType;
    return `${catLabel} (${subLabel})`;
  }).join(' + ');
  return `${ht} Handle — ${sizeLabel} (${sizeRange})${headParts ? ` · ${headParts}` : ''}`;
}

// ── Weapon Card ───────────────────────────────────────────────────────────────
function WeaponCard({ weapon, onEdit, onDelete, onCopy, onMoveUp, onMoveDown }: {
  weapon: Weapon;
  onEdit: () => void;
  onDelete: () => void;
  onCopy?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const { character: c, setCharacter } = useChar();
  const weaponProfs = c.proficiencies.filter(p => p.profType === 'weapon' && !p.isForceSchool);
  const linkedProf = getWeaponProficiency(c, weapon);
  const swordDef = getSwordProfDef(weapon.swordProfKey);
  const thickness = getSwordThickness(weapon.bladeThickness);
  const profDice = linkedProf ? getProfDice(c, linkedProf) : 0;
  const grip = weapon.handedness === '1h2h' ? (weapon.currentGrip ?? '1h') : weapon.handedness;
  const weaponMod = weapon.attackModOverride != null
    ? weapon.attackModOverride
    : getWeaponModifier(weapon.swordProfKey ? 'martial' : weapon.classification, grip, weapon.weight);
  // the multi-target rule (Opponents counter)
  const multiPenalty = useMultiTargetPenalty(weaponFreeTargets(c, weapon));
  const injuryPenalty = useInjuryPenalty();
  const totalAttackDice = Math.max(0, profDice + weaponMod - multiPenalty - injuryPenalty);
  // engagement ranges (utils/engagement): outside the weapon's ranges the attack has disadvantage
  const wLen = weaponLength(weapon);
  const range = useEngagementRange(wLen);
  const validHeads = weapon.heads.filter(h => h.category && h.subType);

  const toggleGrip = (g: '1h' | '2h') => {
    setCharacter(p => ({
      ...p,
      weapons: p.weapons.map(w => w.id === weapon.id ? { ...w, currentGrip: g } : w),
    }));
  };

  const linkProf = (profId: string) => {
    const newId = profId === '__none__' ? undefined : profId;
    setCharacter(p => ({
      ...p,
      weapons: p.weapons.map(w => w.id === weapon.id ? { ...w, linkedProficiencyId: newId } : w),
    }));
  };

  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-sm text-foreground">{weapon.name}</span>
            <Badge variant={weapon.swordProfKey || weapon.classification === 'martial' ? 'default' : 'outline'} className="text-xs">
              {weapon.swordProfKey || weapon.classification === 'martial' ? 'Martial' : 'Simple'}
            </Badge>
            <Badge variant="secondary" className="text-xs">{handednessLabel(weapon.handedness)}</Badge>
            {weapon.weight === 'heavy' && <Badge variant="destructive" className="text-xs">Heavy</Badge>}
            {thickness && <Badge variant="outline" className="text-xs">{thicknessSummary(thickness)}</Badge>}
            {weapon.handedness === '1h2h' && (
              <div className="inline-flex rounded-md border border-border overflow-hidden ml-1">
                <button onClick={() => toggleGrip('1h')} className={`px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${grip === '1h' ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted'}`}>1H</button>
                <button onClick={() => toggleGrip('2h')} className={`px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${grip === '2h' ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted'}`}>2H</button>
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{weaponSummaryLine(weapon)}</p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {(onMoveUp !== undefined || onMoveDown !== undefined) && (
            <>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onMoveUp} disabled={!onMoveUp}><ArrowUp className="h-3 w-3" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onMoveDown} disabled={!onMoveDown}><ArrowDown className="h-3 w-3" /></Button>
            </>
          )}
          {onCopy && <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onCopy} title="Copy this weapon" aria-label="Copy this weapon"><Copy className="h-3 w-3" /></Button>}
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onEdit}><Edit2 className="h-3 w-3" /></Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"><Trash2 className="h-3 w-3" /></Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {weapon.name}?</AlertDialogTitle>
                <AlertDialogDescription>This will permanently remove the weapon from your character.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div className="rounded bg-muted/30 border border-border/50 px-2.5 py-2 space-y-1.5">
        {swordDef && linkedProf && (
          <SwordAttackRow weapon={weapon} prof={linkedProf} profDice={profDice} weaponMod={weaponMod} grip={grip} />
        )}
        {!(swordDef && linkedProf) && <div className="flex items-center justify-between gap-2">
          <div className="text-xs">
            <span className="text-muted-foreground">Weapon Mod: </span>
            <span className="font-semibold text-foreground">+{weaponMod}d6</span>
            {linkedProf && (
              <span className="text-muted-foreground ml-1.5">
                → Atk: <span className="font-bold text-foreground">{totalAttackDice}d6</span> <InjuryPenaltyNote />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {linkedProf ? (
              <RollButton label={`${weapon.name} Attack (${linkedProf.name})`} diceCount={totalAttackDice} size="sm" inherentDisadvLvl={range.dis} />
            ) : (
              <span className="text-[10px] text-muted-foreground italic">
                {swordDef ? `Take ${swordDef.name} to attack` : 'Link prof for attack'}
              </span>
            )}
          </div>
        </div>}

        {!(swordDef && linkedProf) && <OpponentCounter />}
        <div className="flex items-center gap-2 flex-wrap">{!(swordDef && linkedProf) && <EngagementPicker len={wLen} at={range.at} onChange={range.setAt} />}<EquipButton id={weapon.id} /></div>

        {validHeads.map((h, i) => {
          const mult = getTotalMultiplierForHandedness(h.category, h.subType, grip);
          const multDisplay = getMultiplierDisplay(h.category, h.subType, grip);
          const die = getDamageDie(h.category, h.subType);
          const catLabel = HEAD_CATEGORIES.find(cat => cat.id === h.category)?.label ?? h.category;
          const subLabel = HEAD_CATEGORIES.find(cat => cat.id === h.category)?.subTypes.find(s => s.id === h.subType)?.label ?? h.subType;
          return (
            <div key={i} className="flex items-center justify-between gap-2">
              <div className="text-xs">
                <span className="text-muted-foreground">Dmg{validHeads.length > 1 ? ` H${i + 1}` : ''}: </span>
                <span className="font-semibold text-foreground">{die} × {multDisplay}</span>
                <span className="text-muted-foreground text-[10px] ml-1">({catLabel} — {subLabel})</span>
              </div>
              <DamageRollButton
                label={`${weapon.name} — ${catLabel} (${subLabel})`}
                multiplier={mult}
                dieSides={parseDieSides(die)}
                size="sm"
              />
            </div>
          );
        })}
        {validHeads.length === 0 && (
          <p className="text-[11px] text-muted-foreground italic">No heads configured — edit to add damage.</p>
        )}
      </div>

      <div className="flex items-center gap-2">
        {linkedProf ? <Link className="h-3 w-3 text-primary shrink-0" /> : <Unlink className="h-3 w-3 text-muted-foreground shrink-0" />}
        <span className="text-xs text-muted-foreground shrink-0">Proficiency:</span>
        {swordDef ? (
          <span className="text-xs font-medium text-foreground">
            {swordDef.name}
            {!linkedProf && <span className="text-muted-foreground font-normal"> (not taken yet)</span>}
          </span>
        ) : (
          <Select value={weapon.linkedProficiencyId ?? '__none__'} onValueChange={linkProf}>
            <SelectTrigger className="h-7 text-xs flex-1">
              <SelectValue placeholder="Unlinked" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Unlinked</SelectItem>
              {weaponProfs.map(p => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}

// ── Main Panel ────────────────────────────────────────────────────────────────
type BuilderMode = 'sword' | 'weapon' | 'bow' | 'crossbow' | 'gun' | null;

export default function WeaponsPanel() {
  const { character: c, setCharacter } = useChar();
  const weapons = c.weapons ?? [];
  const bows = c.bows ?? [];
  const crossbows = c.crossbows ?? [];
  const firearms = c.firearms ?? [];
  const [builderMode, setBuilderMode] = useState<BuilderMode>(null);
  const [editingWeapon, setEditingWeapon] = useState<Weapon | undefined>(undefined);
  const [editingBow, setEditingBow] = useState<Bow | undefined>(undefined);
  const [editingCrossbow, setEditingCrossbow] = useState<Crossbow | undefined>(undefined);
  const [editingGun, setEditingGun] = useState<Firearm | undefined>(undefined);

  const saveWeapon = (w: Weapon) => {
    setCharacter(p => { const ws = p.weapons ?? []; const idx = ws.findIndex(x => x.id === w.id); return { ...p, weapons: idx >= 0 ? ws.map((x, i) => i === idx ? { ...w, description: x.description } : x) : [...ws, w] }; });
    setBuilderMode(null); setEditingWeapon(undefined);
  };
  const saveBow = (b: Bow) => {
    setCharacter(p => { const bs = p.bows ?? []; const idx = bs.findIndex(x => x.id === b.id); return { ...p, bows: idx >= 0 ? bs.map((x, i) => i === idx ? { ...b, description: x.description } : x) : [...bs, b] }; });
    setBuilderMode(null); setEditingBow(undefined);
  };
  const saveCrossbow = (x: Crossbow) => {
    setCharacter(p => { const xs = p.crossbows ?? []; const idx = xs.findIndex(c => c.id === x.id); return { ...p, crossbows: idx >= 0 ? xs.map((c, i) => i === idx ? { ...x, description: c.description } : c) : [...xs, x] }; });
    setBuilderMode(null); setEditingCrossbow(undefined);
  };

  const saveGun = (g: Firearm) => {
    setCharacter(p => { const gs = p.firearms ?? []; const idx = gs.findIndex(x => x.id === g.id); return { ...p, firearms: idx >= 0 ? gs.map((x, i) => i === idx ? { ...g, description: x.description } : x) : [...gs, g] }; });
    setBuilderMode(null); setEditingGun(undefined);
  };

  const deleteWeapon = (id: string) => setCharacter(p => ({ ...p, weapons: (p.weapons ?? []).filter(w => w.id !== id) }));
  const deleteBow = (id: string) => setCharacter(p => ({ ...p, bows: (p.bows ?? []).filter(b => b.id !== id) }));
  const deleteCrossbow = (id: string) => setCharacter(p => ({ ...p, crossbows: (p.crossbows ?? []).filter(x => x.id !== id) }));
  const deleteGun = (id: string) => setCharacter(p => ({ ...p, firearms: (p.firearms ?? []).filter(g => g.id !== id) }));

  // Copy a weapon: the same build, a new id and the next free name ("Longsword" gives "Longsword 2"), placed right after it
  const allNames = [...weapons, ...bows, ...crossbows, ...firearms].map(w => w.name);
  const withCopy = <T extends { id: string; name: string }>(list: T[], item: T): T[] => {
    const i = list.findIndex(x => x.id === item.id);
    const copy: T = { ...(JSON.parse(JSON.stringify(item)) as T), id: genId(), name: nextCopyNames(item.name, allNames, 1)[0] };
    return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
  };
  const copyWeapon = (w: Weapon) => setCharacter(p => ({ ...p, weapons: withCopy(p.weapons ?? [], w) }));
  const copyBow = (b: Bow) => setCharacter(p => ({ ...p, bows: withCopy(p.bows ?? [], b) }));
  const copyCrossbow = (x: Crossbow) => setCharacter(p => ({ ...p, crossbows: withCopy(p.crossbows ?? [], x) }));
  // a copied gun comes with a full magazine of its own
  const copyGun = (g: Firearm) => setCharacter(p => ({ ...p, firearms: withCopy(p.firearms ?? [], { ...g, rounds: undefined }) }));

  // The description under each weapon: shown or hidden here, and shown in the Inventory too
  const setDescription = (list: 'weapons' | 'bows' | 'crossbows' | 'firearms', id: string, description: string) =>
    setCharacter(p => ({ ...p, [list]: ((p[list] ?? []) as { id: string }[]).map(w => (w.id === id ? { ...w, description } : w)) }));

  const swapAt = <T,>(arr: T[], i: number, j: number): T[] => {
    const next = [...arr]; [next[i], next[j]] = [next[j], next[i]]; return next;
  };
  const moveWeapon = (idx: number, dir: -1 | 1) => {
    const t = idx + dir; if (t < 0 || t >= weapons.length) return;
    setCharacter(p => ({ ...p, weapons: swapAt(p.weapons ?? [], idx, t) }));
  };
  const moveBow = (idx: number, dir: -1 | 1) => {
    const t = idx + dir; if (t < 0 || t >= bows.length) return;
    setCharacter(p => ({ ...p, bows: swapAt(p.bows ?? [], idx, t) }));
  };
  const moveCrossbow = (idx: number, dir: -1 | 1) => {
    const t = idx + dir; if (t < 0 || t >= crossbows.length) return;
    setCharacter(p => ({ ...p, crossbows: swapAt(p.crossbows ?? [], idx, t) }));
  };

  const moveGun = (idx: number, dir: -1 | 1) => {
    const t = idx + dir; if (t < 0 || t >= firearms.length) return;
    setCharacter(p => ({ ...p, firearms: swapAt(p.firearms ?? [], idx, t) }));
  };

  const cancelBuilder = () => { setBuilderMode(null); setEditingWeapon(undefined); setEditingBow(undefined); setEditingCrossbow(undefined); setEditingGun(undefined); };

  const hasNothing = weapons.length === 0 && bows.length === 0 && crossbows.length === 0 && firearms.length === 0;

  return (
    <div className="p-4 space-y-4">
      {builderMode === 'sword' && <SwordBuilder onSave={saveWeapon} onCancel={cancelBuilder} initialWeapon={editingWeapon} />}
      {builderMode === 'weapon' && <WeaponBuilder onSave={saveWeapon} onCancel={cancelBuilder} initialWeapon={editingWeapon} />}
      {builderMode === 'bow' && <BowBuilder onSave={saveBow} onCancel={cancelBuilder} initialBow={editingBow} />}
      {builderMode === 'crossbow' && <CrossbowBuilder onSave={saveCrossbow} onCancel={cancelBuilder} initialCrossbow={editingCrossbow} />}
      {builderMode === 'gun' && <GunBuilder onSave={saveGun} onCancel={cancelBuilder} initialGun={editingGun} />}

      {!builderMode && (
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant="outline" className="gap-1.5 h-9 flex-1 min-w-[100px]" onClick={() => setBuilderMode('sword')}>
            <Plus className="h-4 w-4" /> Add Sword
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 h-9 flex-1 min-w-[120px]" onClick={() => setBuilderMode('weapon')}>
            <Plus className="h-4 w-4" /> Add Other Weapon
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 h-9 flex-1 min-w-[100px]" onClick={() => setBuilderMode('bow')}>
            <Plus className="h-4 w-4" /> Add Bow
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 h-9 flex-1 min-w-[120px]" onClick={() => setBuilderMode('crossbow')}>
            <Plus className="h-4 w-4" /> Add Crossbow
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 h-9 flex-1 min-w-[100px]" onClick={() => setBuilderMode('gun')}>
            <Plus className="h-4 w-4" /> Add Firearm
          </Button>
        </div>
      )}

      {!builderMode && weapons.length > 0 && (
        <div className="space-y-3">
          {weapons.map((w, idx) => (
            <div key={w.id} className="space-y-1">
            <WeaponCard weapon={w}
              onEdit={() => { setEditingWeapon(w); setBuilderMode(w.swordProfKey ? 'sword' : 'weapon'); }}
              onDelete={() => deleteWeapon(w.id)}
              onCopy={() => copyWeapon(w)}
              onMoveUp={idx > 0 ? () => moveWeapon(idx, -1) : undefined}
              onMoveDown={idx < weapons.length - 1 ? () => moveWeapon(idx, 1) : undefined}
            />
            <DescriptionSection value={w.description ?? ''} onChange={d => setDescription('weapons', w.id, d)} className="px-1" />
            </div>
          ))}
        </div>
      )}

      {!builderMode && bows.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Bows</span>
            <div className="flex-1 h-px bg-border" />
          </div>
          {bows.map((b, idx) => (
            <div key={b.id} className="space-y-1">
            <BowCard bow={b}
              onEdit={() => { setEditingBow(b); setBuilderMode('bow'); }}
              onDelete={() => deleteBow(b.id)}
              onCopy={() => copyBow(b)}
              onMoveUp={idx > 0 ? () => moveBow(idx, -1) : undefined}
              onMoveDown={idx < bows.length - 1 ? () => moveBow(idx, 1) : undefined}
            />
            <DescriptionSection value={b.description ?? ''} onChange={d => setDescription('bows', b.id, d)} className="px-1" />
            </div>
          ))}
        </div>
      )}

      {!builderMode && crossbows.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Crossbows</span>
            <div className="flex-1 h-px bg-border" />
          </div>
          {crossbows.map((x, idx) => (
            <div key={x.id} className="space-y-1">
            <CrossbowCard crossbow={x}
              onEdit={() => { setEditingCrossbow(x); setBuilderMode('crossbow'); }}
              onDelete={() => deleteCrossbow(x.id)}
              onCopy={() => copyCrossbow(x)}
              onMoveUp={idx > 0 ? () => moveCrossbow(idx, -1) : undefined}
              onMoveDown={idx < crossbows.length - 1 ? () => moveCrossbow(idx, 1) : undefined}
            />
            <DescriptionSection value={x.description ?? ''} onChange={d => setDescription('crossbows', x.id, d)} className="px-1" />
            </div>
          ))}
        </div>
      )}

      {!builderMode && firearms.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Firearms</span>
            <div className="flex-1 h-px bg-border" />
          </div>
          {firearms.map((g, idx) => (
            <div key={g.id} className="space-y-1">
            <GunCard gun={g}
              onEdit={() => { setEditingGun(g); setBuilderMode('gun'); }}
              onDelete={() => deleteGun(g.id)}
              onCopy={() => copyGun(g)}
              onMoveUp={idx > 0 ? () => moveGun(idx, -1) : undefined}
              onMoveDown={idx < firearms.length - 1 ? () => moveGun(idx, 1) : undefined}
            />
            <DescriptionSection value={g.description ?? ''} onChange={d => setDescription('firearms', g.id, d)} className="px-1" />
            </div>
          ))}
        </div>
      )}

      {!builderMode && hasNothing && (
        <p className="text-sm text-muted-foreground italic text-center py-6">No weapons yet. Build one above.</p>
      )}
    </div>
  );
}
