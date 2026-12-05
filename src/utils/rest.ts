import { Character, InjuryLevel, INJURY_LOCATIONS, InjuryLocation } from '../types/character';
import { armorWornDown, refillArmor, getInjuries, INJURY_LEVELS } from './armorInjury';
import { getStaminaMax, getManaMax, getHPMax } from './mechanics';

/** The levels of rest, shortest first. Breather happens by itself when combat ends; the rest are buttons. */
export type RestLevel = 'breather' | 'short' | 'long' | 'full' | 'restore';

export interface RestInfo {
  id: RestLevel;
  label: string;
  /** How long it takes, in words */
  time: string;
  /** What has to be true for it to count */
  needs: string;
  /** What it gives back, in words (kept in step with REST_RULES below) */
  gives: string;
  /** Full rest and Full Restore are not really tracked at the table; they are here as quick resets */
  untracked?: boolean;
}

/** What each rest gives back. First guesses: the rest rules are not fully set yet, so change the numbers here and
 * every place that rests (End Combat on the sheet, NPC cards, the battle map, the Rest buttons) follows. */
const REST_RULES: Record<RestLevel, {
  /** Share of the max given back (1 = refill to full, 0 = nothing) */
  hp: number; stamina: number; mana: number;
  /** Injury levels that are healed (removed) */
  heals: Exclude<InjuryLevel, 'none'>[];
}> = {
  breather: { hp: 0, stamina: 0.5, mana: 0, heals: [] },
  short: { hp: 0.25, stamina: 1, mana: 0.5, heals: [] },
  long: { hp: 1, stamina: 1, mana: 1, heals: ['fleshWound'] },
  full: { hp: 1, stamina: 1, mana: 1, heals: ['fleshWound', 'minor', 'maiming'] },
  restore: { hp: 1, stamina: 1, mana: 1, heals: ['fleshWound', 'minor', 'maiming', 'dismembered'] },
};

export const REST_LEVELS: RestInfo[] = [
  { id: 'breather', label: 'Breather', time: 'when combat ends', needs: 'Happens by itself at End Combat',
    gives: 'Armor refilled, half your stamina back' },
  { id: 'short', label: 'Short rest', time: '1 hour', needs: 'Uninterrupted, no immediate danger',
    gives: 'Armor, full stamina, half your mana, a quarter of your health' },
  { id: 'long', label: 'Long rest', time: '8 hours', needs: 'Uninterrupted',
    gives: 'Armor, full health, stamina and mana; Flesh Wounds heal' },
  { id: 'full', label: 'Full rest', time: 'a week', needs: 'Uninterrupted; no heavy labor or combat',
    gives: 'As a long rest, and Minor Injuries and Maimings heal too', untracked: true },
  { id: 'restore', label: 'Full Restore', time: 'a month or more', needs: 'Long recovery',
    gives: 'As a full rest, and Dismemberments heal too (heavy injuries)', untracked: true },
];

export const restInfo = (level: RestLevel) => REST_LEVELS.find(r => r.id === level)!;

/** Rests the character: one shared rule for every place a rest happens. Returns the rested character and a line for
 * each thing it gave back (empty when nothing changed). Values are "what is left" (BotV stores remaining stamina/mana). */
export function applyRest(c: Character, level: RestLevel): { character: Character; summary: string[] } {
  const rule = REST_RULES[level];
  const summary: string[] = [];
  let next: Character = c;

  // armor is a resource: what hits wore down comes back on any rest
  const worn = armorWornDown(c);
  if (worn) { next = { ...next, armor: refillArmor(next) }; summary.push(`Armor refilled (+${worn})`); }

  const give = (key: 'hitPoints' | 'stamina' | 'mana', label: string, max: number, share: number) => {
    if (share <= 0 || max <= 0) return;
    const now = Math.max(0, Math.min(max, next[key]?.current ?? 0));
    const after = Math.min(max, now + Math.ceil(max * share));
    if (after > now) summary.push(`${label} +${after - now} (${after}/${max})`);
    next = { ...next, [key]: { current: after, max } };
  };
  give('hitPoints', 'Health', getHPMax(c.level), rule.hp);
  give('stamina', 'Stamina', getStaminaMax(c), rule.stamina);
  give('mana', 'Mana', getManaMax(c), rule.mana);

  if (rule.heals.length) {
    const healed: Partial<Record<Exclude<InjuryLevel, 'none'>, number>> = {};
    const injuries = Object.fromEntries(INJURY_LOCATIONS.map(loc => {
      const kept = getInjuries(c.injuries, loc).filter(lvl => {
        if (!rule.heals.includes(lvl)) return true;
        healed[lvl] = (healed[lvl] ?? 0) + 1;
        return false;
      });
      return [loc, kept];
    })) as Record<InjuryLocation, Exclude<InjuryLevel, 'none'>[]>;
    const lines = Object.entries(healed).map(([lvl, n]) => `${n} ${INJURY_LEVELS[lvl as Exclude<InjuryLevel, 'none'>].label}${n! > 1 ? 's' : ''}`);
    if (lines.length) { next = { ...next, injuries }; summary.push(`Healed: ${lines.join(', ')}`); }
  }
  return { character: next, summary };
}

/** The automatic rest when combat ends (the Breather). */
export const applyEndCombatRest = (c: Character) => applyRest(c, 'breather');
