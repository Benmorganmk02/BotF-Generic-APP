import { useState } from 'react';
import { useShip } from '../../context/ShipContext';
import {
  MODULE_CATEGORIES, MODULE_OPTIONS, MAX_POINTS_OPTION, RP_SYSTEM, MODULE_SIZES, moduleSizeIndex, SHIP_ATTR_KEYS, SHIP_SKILL_KEYS, SHIP_ATTRIBUTE_INFO, SHIP_SKILLS, getShipSize, moduleSizeInfo,
} from '../../types/ship';
import type { ModuleCategory, ModuleCustomField, ModuleEffect, ModuleSize, ShipModule } from '../../types/ship';
import {
  genShipId, getShipSlots, getShipSlotsDetailed, slotUsedUnits, moduleUnits, canPlaceModule, autoSlotFor, getUnplacedModules, moduleSlotSizeForShip,
  mergeSlots, canMergeSlots, describeModuleLink, getPowerGenerated, getReactorMultiplier, getStarChartBonus, getModuleOption, getModuleMaxPoints, getEngineOutput, getWeaponOutput, getManeuverDivisor, allowedModuleSizes, maxModuleSizeForShip, decreaseSlot, canDecreaseSlot, undoSlotOp, dropSlots, SHIP_BASE_SLOTS,
} from '../../utils/shipData';
import CrewPicker from './CrewPicker';
import ModuleRp from './ModuleRp';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { AlertTriangle, ChevronDown, ChevronRight, Minus, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

const statLabel = (stat: string) => (SHIP_ATTR_KEYS as string[]).includes(stat)
  ? `${SHIP_ATTRIBUTE_INFO[stat as keyof typeof SHIP_ATTRIBUTE_INFO].abbr} (system)`
  : SHIP_SKILLS[stat as keyof typeof SHIP_SKILLS]?.label ?? stat;

/** A notes box that can be shown or hidden (a dot shows when it has text). */
function ModuleNotes({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground">
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}Notes{value.trim() && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
      </button>
      {open && <Textarea value={value} onChange={e => onChange(e.target.value)} rows={3} aria-label="Module notes" placeholder="What it does, its stats, how it works..." className="mt-1 text-xs min-h-0" />}
    </div>
  );
}

/** The settings this kind of module has (a shield generator's shield amount) and the fields the player adds to customize it. */
function ModuleSettings({ module: m, update }: { module: ShipModule; update: (patch: Partial<ShipModule>) => void }) {
  const { ship } = useShip();
  const defs = [...(MODULE_OPTIONS[m.category] ?? []), ...(RP_SYSTEM[m.category] ? [MAX_POINTS_OPTION] : [])];
  const link = describeModuleLink(ship, m);
  const nb = m.category === 'starchart' ? getStarChartBonus(ship) : null;
  const custom = m.custom ?? [];
  const setField = (id: string, patch: Partial<ModuleCustomField>) => update({ custom: custom.map(f => (f.id === id ? { ...f, ...patch } : f)) });
  return (
    <div className="space-y-1.5">
      <ModuleRp module={m} />
      {link && <p className="text-[11px] text-muted-foreground">Connects to: <span className="text-foreground font-medium">{link}</span></p>}
      {defs.map(d => (
        <div key={d.key} className="flex items-center gap-2 flex-wrap" title={d.hint}>
          <span className="text-xs font-medium text-foreground w-28 shrink-0">{d.label}</span>
          <Input type="number" min={0} step={d.decimal ? 0.1 : 1} value={d.key === 'maxPoints' ? getModuleMaxPoints(m) : (m.options?.[d.key] ?? d.defaultValue ?? 0)} aria-label={`${m.name} ${d.label}`} className="h-7 w-32 text-xs"
            onChange={e => { const n = Math.max(0, Number(e.target.value) || 0); update({ options: { ...(m.options ?? {}), [d.key]: d.decimal ? n : Math.round(n) } }); }} />
          <span className="text-[11px] text-muted-foreground flex-1 min-w-[10rem]">{d.hint}</span>
        </div>
      ))}
      {m.category === 'reactor' && (
        <p className="text-[11px] text-muted-foreground">Makes {Math.round(Math.max(0, getModuleOption(m, 'powerOutput')) * getReactorMultiplier(ship))} power with this ship's Reactor attribute (all reactors together: {getPowerGenerated(ship)}).</p>
      )}
      {m.category === 'starchart' && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-foreground w-28 shrink-0">Operator vocation</span>
          <Input value={m.vocation ?? ''} placeholder="Navigation" aria-label={`${m.name} operator vocation`} className="h-7 w-32 text-xs" onChange={e => update({ vocation: e.target.value })} />
          <span className="text-[11px] text-muted-foreground flex-1 min-w-[10rem]">
            {nb ? (nb.missing ? `${nb.who} (${nb.source}) has no "${nb.vocation}" vocation.` : `+${nb.bonus} dice from ${nb.who} (${nb.source})`) : "Operated by this module's crew, else the copilot, else the pilot."}
          </span>
        </div>
      )}
      {m.category === 'weapon' && (() => {
        const w = getWeaponOutput(m);
        const f = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
        return <p className="text-[11px] text-muted-foreground">Each attack does <span className="font-semibold text-foreground">{f(w.damageNow)}</span> damage now (of {f(w.damageFull)} at full power), {w.attacks} attack{w.attacks === 1 ? '' : 's'} a round: <span className="font-semibold text-foreground">{f(w.perRoundNow)}</span> a round now, {f(w.perRoundFull)} at full power.</p>;
      })()}
      {m.category === 'engine' && (() => {
        const o = getEngineOutput(ship);
        const d = getManeuverDivisor(ship);
        const f = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
        return <p className="text-[11px] text-muted-foreground">All engines now give {f(o.acceleration)} of {f(o.maxAcceleration)} units/s acceleration and {f(o.speed)} of {f(o.maxSpeed)} units speed. Maneuvering rolls are divided by {f(d)}.</p>;
      })()}
      {m.category === 'copilot' && <p className="text-[11px] text-muted-foreground">Pick the copilot as this module's crew: a copilot is just a character sheet (high Intelligence, a Navigation vocation). It runs the Star chart when the Star chart module has no crew of its own.</p>}
      {custom.map(f => (
        <div key={f.id} className="flex items-center gap-2">
          <Input value={f.label} onChange={e => setField(f.id, { label: e.target.value })} aria-label="Field name" placeholder="Field name" className="h-7 w-32 text-xs" />
          <Input value={f.value} onChange={e => setField(f.id, { value: e.target.value })} aria-label={`${f.label || 'Field'} value`} placeholder="Value" className="h-7 flex-1 min-w-[6rem] text-xs" />
          <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" onClick={() => update({ custom: custom.filter(x => x.id !== f.id) })} aria-label={`Remove field ${f.label}`}><Trash2 className="h-3 w-3" /></Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => update({ custom: [...custom, { id: genShipId(), label: '', value: '' }] })}><Plus className="h-3 w-3 mr-1" />Add a field</Button>
    </div>
  );
}

/** One module: its size, the slot it sits in, what it adds to the ship, and who crews it. */
function ModuleCard({ module: m }: { module: ShipModule }) {
  const { ship, setShip } = useShip();
  const cat = MODULE_CATEGORIES.find(c => c.key === m.category)!;
  const slots = getShipSlots(ship);
  const slotLabel = (id: string) => { const i = slots.findIndex(s => s.id === id); return i < 0 ? '' : `Slot ${i + 1}: ${moduleSizeInfo(slots[i].size).label}`; };
  const update = (patch: Partial<ShipModule>) => setShip(p => ({ ...p, modules: p.modules.map(x => (x.id === m.id ? { ...x, ...patch } : x)) }));
  const setEffect = (i: number, patch: Partial<ModuleEffect>) => update({ effects: m.effects.map((e, k) => (k === i ? { ...e, ...patch } : e)) });
  const placed = !!m.slotId && slots.some(s => s.id === m.slotId);
  // changing the size keeps the slot if it still fits, otherwise finds a new one
  const resize = (size: ModuleSize) => {
    const trial = { ...m, size };
    const cur = slots.find(s => s.id === m.slotId);
    const stays = cur && canPlaceModule(ship, trial, cur);
    update({ size, slotId: stays ? m.slotId : autoSlotFor(ship, trial) });
  };
  const fitting = slots.filter(s => canPlaceModule(ship, m, s));
  return (
    <div className={`rounded-lg border bg-card p-3 space-y-2.5 ${placed ? 'border-border' : 'border-amber-500/60'}`}>
      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="outline" className="text-[10px] shrink-0">{cat.label}</Badge>
        <Input value={m.name} onChange={e => update({ name: e.target.value })} aria-label="Module name" className="h-8 flex-1 min-w-[8rem] text-sm font-medium" />
        <Select value={m.size} onValueChange={v => resize(v as ModuleSize)}>
          <SelectTrigger className="h-8 w-28 text-xs" aria-label={`${m.name} size`}><SelectValue /></SelectTrigger>
          <SelectContent>{allowedModuleSizes(ship.size).map(z => <SelectItem key={z.key} value={z.key}>{z.label}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => setShip(p => ({ ...p, modules: p.modules.filter(x => x.id !== m.id) }))} aria-label={`Remove ${m.name}`}><Trash2 className="h-3.5 w-3.5" /></Button>
      </div>

      {/* which slot it sits in */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-muted-foreground">In</span>
        <Select value={placed ? m.slotId! : '__none__'} onValueChange={v => update({ slotId: v === '__none__' ? undefined : v })}>
          <SelectTrigger className="h-7 text-xs w-52" aria-label={`${m.name} slot`}>
            <SelectValue>{placed ? slotLabel(m.slotId!) : 'Not placed in a slot'}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Not placed in a slot</SelectItem>
            {fitting.map(s => <SelectItem key={s.id} value={s.id}>{slotLabel(s.id)}</SelectItem>)}
          </SelectContent>
        </Select>
        {!placed && <span className="text-[11px] text-amber-400 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />{fitting.length === 0 ? 'No slot has room for it' : 'Pick a slot'}</span>}
      </div>

      {/* what it adds to the ship */}
      <div className="space-y-1">
        {m.effects.map((e, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <Select value={e.stat} onValueChange={v => setEffect(i, { stat: v as ModuleEffect['stat'] })}>
              <SelectTrigger className="h-7 text-xs flex-1" aria-label="Stat this module changes"><SelectValue>{statLabel(e.stat)}</SelectValue></SelectTrigger>
              <SelectContent>
                {SHIP_ATTR_KEYS.map(k => <SelectItem key={k} value={k}>{statLabel(k)}</SelectItem>)}
                {SHIP_SKILL_KEYS.map(k => <SelectItem key={k} value={k}>{statLabel(k)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => setEffect(i, { value: e.value - 1 })} aria-label="Less"><Minus className="h-3 w-3" /></Button>
            <span className="text-sm font-mono w-8 text-center">{e.value >= 0 ? `+${e.value}` : e.value}</span>
            <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => setEffect(i, { value: e.value + 1 })} aria-label="More"><Plus className="h-3 w-3" /></Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => update({ effects: m.effects.filter((_, k) => k !== i) })} aria-label="Remove this effect"><Trash2 className="h-3 w-3" /></Button>
          </div>
        ))}
        <Button size="sm" variant="ghost" className="h-6 text-xs px-2 gap-1" onClick={() => update({ effects: [...m.effects, { stat: 'rctr', value: 1 }] })}><Plus className="h-3 w-3" />Add an effect on the ship's stats</Button>
      </div>

      {/* who crews it */}
      <div className="flex items-center gap-2 flex-wrap">
        <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <Input value={m.crewRole} onChange={e => update({ crewRole: e.target.value })} aria-label="Crew role" className="h-7 w-32 text-xs" title="What the crew member is called at this module" />
        <CrewPicker value={m.crew} onChange={crew => update({ crew })} label={`${m.name} crew`} className="h-7 text-xs flex-1 min-w-[9rem]" />
      </div>
      <ModuleSettings module={m} update={update} />
      <ModuleNotes value={m.notes} onChange={notes => update({ notes })} />
    </div>
  );
}

/** The ship's modules: weapons, engines, reactors, the aether drive, star chart, copilot seat, shield generator, cloaking device and the
 * rest. A ship has module slots (from its size and level); a slot takes modules of its own size or smaller. */
export function ShipModulesTab() {
  const { ship, setShip } = useShip();
  const [category, setCategory] = useState<ModuleCategory>('weapon');
  const [pickedSize, setSize] = useState<ModuleSize>('tiny');
  const [pickedSlotSize, setSlotSize] = useState<ModuleSize>('tiny');
  // keep the pickers inside what this ship can have (the ship size may have changed)
  const maxIdx = moduleSizeIndex(maxModuleSizeForShip(ship.size));
  const size = moduleSizeIndex(pickedSize) > maxIdx ? maxModuleSizeForShip(ship.size) : pickedSize;
  const slotSize = moduleSizeIndex(pickedSlotSize) > maxIdx ? maxModuleSizeForShip(ship.size) : pickedSlotSize;
  const slots = getShipSlots(ship);
  const unplaced = getUnplacedModules(ship);
  const baseSlot = moduleSlotSizeForShip(ship.size);

  const add = () => {
    const cat = MODULE_CATEGORIES.find(c => c.key === category)!;
    const same = ship.modules.filter(m => m.category === category).length;
    const m: ShipModule = { id: genShipId(), category, name: same ? `${cat.label} ${same + 1}` : cat.label, size, notes: '', effects: [], crewRole: cat.crewRole };
    m.slotId = autoSlotFor(ship, m);
    if (!m.slotId) toast.warning('No slot has room for that module. It is added, but not placed: make a slot or free some room.');
    setShip(p => ({ ...p, modules: [...p.modules, m] }));
  };
  const addSlot = () => setShip(p => ({ ...p, extraSlots: [...p.extraSlots, { id: `x${genShipId()}`, size: slotSize }] }));
  const removeSlot = (id: string) => setShip(p => dropSlots(p, [id]));
  const merge = (from: ModuleSize) => setShip(p => mergeSlots(p, from) ?? p);
  const decrease = (slotId: string) => setShip(p => decreaseSlot(p, slotId) ?? p);
  const undo = (opId: string) => setShip(p => undoSlotOp(p, opId));
  const detailed = getShipSlotsDetailed(ship);
  const baseLayout = SHIP_BASE_SLOTS[ship.size];

  return (
    <div className="p-4 space-y-4 max-w-3xl">
      <div className="rounded-xl border border-border bg-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-bold text-foreground">Module slots</h3>
          <span className="text-xs text-muted-foreground">{detailed.length} slot{detailed.length === 1 ? '' : 's'}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {detailed.map(({ slot: s, source, opId }, i) => {
            const info = moduleSizeInfo(s.size);
            const used = slotUsedUnits(ship, s.id);
            const pct = Math.min(100, Math.round((used / info.units) * 100));
            const inside = ship.modules.filter(m => m.slotId === s.id);
            return (
              <div key={s.id} className="rounded-md border border-border/60 bg-muted/20 p-2 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-foreground">Slot {i + 1}: {info.label}</span>
                  {source !== 'base' && <Badge variant="outline" className="text-[9px] px-1 py-0">{source}</Badge>}
                  <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">{used} / {info.units}</span>
                  {source === 'added' && <Button size="icon" variant="ghost" className="h-5 w-5" onClick={() => removeSlot(s.id)} aria-label={`Remove slot ${i + 1}`}><Trash2 className="h-3 w-3" /></Button>}
                  {s.size !== 'tiny' && <Button size="sm" variant="ghost" className="h-5 px-1.5 text-[10px]" disabled={!canDecreaseSlot(ship, s.id)} onClick={() => decrease(s.id)} aria-label={`Decrease slot ${i + 1}`} title="Turn this empty slot into the slots of the next size down">Decrease</Button>}
                  {(source === 'merged' || source === 'split') && opId && <Button size="sm" variant="ghost" className="h-5 px-1.5 text-[10px]" onClick={() => undo(opId)} aria-label={`Undo slot ${i + 1}`} title={source === 'merged' ? 'Undo the merge' : 'Undo the decrease'}>Undo</Button>}
                </div>
                <div className="h-1.5 rounded bg-muted overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
                <p className="text-[10px] text-muted-foreground truncate">{inside.length ? inside.map(m => `${m.name} (${moduleSizeInfo(m.size).label})`).join(', ') : 'empty'}</p>
              </div>
            );
          })}
          {detailed.length === 0 && <p className="text-xs text-muted-foreground italic">No slots yet.</p>}
        </div>

        {/* merge empty slots into a bigger one */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-muted-foreground" title="Only the slots that come from the ship's levels can be merged">Merge empty level slots:</span>
          {allowedModuleSizes(ship.size).slice(0, -1).map((z, i) => {
            const up = MODULE_SIZES[i + 1];
            return <Button key={z.key} size="sm" variant="outline" className="h-7 text-xs px-2" disabled={!canMergeSlots(ship, z.key)} onClick={() => merge(z.key)}>{up.holds} {z.label} → {up.label}</Button>;
          })}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={slotSize} onValueChange={v => setSlotSize(v as ModuleSize)}>
            <SelectTrigger className="h-8 w-32 text-xs" aria-label="Size of the slot to add"><SelectValue /></SelectTrigger>
            <SelectContent>{allowedModuleSizes(ship.size).map(z => <SelectItem key={z.key} value={z.key}>{z.label}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="h-8" onClick={addSlot}><Plus className="h-3.5 w-3.5 mr-1" />Add a slot</Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {baseLayout
            ? `A ${getShipSize(ship.size).label} ship starts with ${MODULE_SIZES.slice().reverse().map(z => ({ z, n: baseLayout.filter(x => x === z.key).length })).filter(x => x.n > 0).map(x => `${x.n} ${x.z.label}`).join(', ')} slots.`
            : `The starting slots for a ${getShipSize(ship.size).label} ship are not set yet: add slots by hand for now.`}
          {' '}Each ship level adds a slot of the ship's own module size ({moduleSizeInfo(moduleSlotSizeForShip(ship.size)).label}), and empty slots that come from levels can be merged into a bigger one (the starting slots and slots added by hand cannot):
          {' '}{MODULE_SIZES.slice(1).map((z, i) => `${z.holds} ${MODULE_SIZES[i].label} make a ${z.label}`).join(', ')}. Any larger empty slot can be decreased into the next size down. A slot takes modules of its own size or smaller. A {getShipSize(ship.size).label} ship can have slots and modules up to {moduleSizeInfo(maxModuleSizeForShip(ship.size)).label} (2 sizes larger than its own).
        </p>
      </div>

      {unplaced.length > 0 && (
        <p className="text-xs text-amber-400 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{unplaced.length} module{unplaced.length === 1 ? ' is' : 's are'} not in a slot: {unplaced.map(m => m.name).join(', ')}.</p>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <Select value={category} onValueChange={v => setCategory(v as ModuleCategory)}>
          <SelectTrigger className="w-48 h-9" aria-label="Module type"><SelectValue /></SelectTrigger>
          <SelectContent>{MODULE_CATEGORIES.map(c => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={size} onValueChange={v => setSize(v as ModuleSize)}>
          <SelectTrigger className="w-32 h-9" aria-label="Module size"><SelectValue /></SelectTrigger>
          <SelectContent>{allowedModuleSizes(ship.size).map(z => <SelectItem key={z.key} value={z.key}>{z.label}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" onClick={add}><Plus className="h-4 w-4 mr-1" />Add module</Button>
        <span className="text-[11px] text-muted-foreground">takes {moduleUnits(size)} Tiny of room</span>
      </div>

      {ship.modules.length === 0
        ? <p className="text-sm text-muted-foreground italic text-center py-6">No modules yet. Add the ship's weapons, engines, reactor, aether drive and the rest above.</p>
        : <div className="space-y-3">{ship.modules.map(m => <ModuleCard key={m.id} module={m} />)}</div>}
    </div>
  );
}
