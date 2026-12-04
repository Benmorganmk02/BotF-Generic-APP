import { createContext, useContext } from 'react';
import type { BattleState } from '../utils/battle';
import type { Character } from '../types/character';
import type { CombatExchange, RollRecord } from '../utils/combat';
import type { Declaration } from '../utils/turnOrder';

/** A character card that is open on this screen: the campaign page reads its live sheet (for a defense roll) and hands
 * it a finished attack to take. */
export interface CombatSheet {
  getChar: () => Character | null;
  /** Takes the hit on the sheet (health, armor, injuries); returns what changed, in words. */
  takeHit: (ex: CombatExchange) => string;
  /** Uses the character's action for the turn (its defense roll was also its attack). */
  spendAction?: () => boolean;
}

/** What a character is aiming an attack at on this screen: shown on the map as its reach and the targets in it. */
/** Several targets mean one attack roll against all of them (the multi-target rule takes dice off it). */
export interface CombatTargeting { attackerId: string; range: number; targetIds: string[]; /** The attack's name. */ label?: string }

/** The link between the campaign page's battle map and the Attack tabs on its character cards. */
export interface BattleCombatLink {
  battle: BattleState | null;
  /** The name this viewer sees for a token. */
  nameOf: (id: string) => string;
  targeting: CombatTargeting | null;
  setTargeting: (t: CombatTargeting | null) => void;
  /** Stops showing this character's reach (its Attack tab closed). */
  clearTargeting: (attackerId: string) => void;
  /** Makes the attack: shown here at once and sent to everyone; the target's screen is asked for a defense. */
  attack: (ex: CombatExchange) => void;
  /** What this character declared this round in the turn order (if anything). */
  declared: (charId: string) => Declaration | undefined;
  /** Who declared a melee attack on this character this round (they count as its targets for the multi-target rule). */
  meleeAttackers: (charId: string) => string[];
  /** The one melee roll this character has made this round (attack or defense), reused for every melee roll after. */
  meleeRoll: (charId: string) => RollRecord | undefined;
  /** Who this character already fought this round with its defense roll (its melee attack on them is done). */
  foughtThisRound: (charId: string) => string[];
  /** True while it is this character's turn to act in the turn order. */
  actingNow: (charId: string) => boolean;
  /** The shield points on this character (Shield spell), used up by attacks. */
  shieldOf: (charId: string) => number;
  /** A card says what its health is now: at 0 the character is down (out of active play), back above 0 it returns. */
  reportHp: (charId: string, hp: number) => void;
  /** Who is coming at this character right now: the acting character that declared it as a target, and anyone whose
   * attack on it waits for its defense. */
  threatsTo: (charId: string) => string[];
  /** Attacks on this character waiting for a defense roll from this screen. */
  pendingDefenses: (charId: string) => number;
  /** A card registers its sheet while it is open; returns the call that unregisters it. */
  register: (charId: string, sheet: CombatSheet) => () => void;
}

const Ctx = createContext<BattleCombatLink | null>(null);
export const BattleCombatProvider = Ctx.Provider;
/** Null outside the campaign page. */
export const useBattleCombat = () => useContext(Ctx);
