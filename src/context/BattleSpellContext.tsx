import { createContext, useContext } from 'react';
import type { SpellShape } from '../utils/spellGeometry';

/** What a spell aimed on the battle map would hit right now, with the names this viewer sees. */
export interface BattleSpellHits { enemies: string[]; allies: string[]; casterInArea: boolean }

/** The link between the campaign page's battle map and the Spell Builders on its character cards: a character on the
 * open map aims its spells on the real map instead of the practice spell map, and a cast shows for everyone. */
export interface BattleSpellLink {
  /** Is this campaign character on the open battle map? */
  onMap: (charId: string) => boolean;
  /** The character whose spell is being aimed on the map (one at a time on this device). */
  aimingId: string | null;
  /** Report the spell a character has built (null: nothing picked, so stop aiming it). */
  setAiming: (casterId: string, shape: SpellShape | null) => void;
  /** What the aimed spell hits where the crosshair is now. */
  hits: BattleSpellHits | null;
  /** The spell was cast: show it on everyone's map. `amount` is its damage (or healing) per target;
   * `attackDice` is the caster's spell attack roll, which each target hit rolls a defense against. */
  cast: (casterId: string, shape: SpellShape, info: { label: string; amount: number; mana: string; attackDice?: number }) => void;
}

const Ctx = createContext<BattleSpellLink | null>(null);
export const BattleSpellProvider = Ctx.Provider;
/** Null outside the campaign page (the sheet's own Magic tab keeps its practice map). */
export const useBattleSpell = () => useContext(Ctx);
