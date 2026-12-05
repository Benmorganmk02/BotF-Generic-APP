/** Worlds and the archetypes, races and backgrounds a hero can be built from in each.
 * Mirrors the website's "Hunters of the North" module files (content/modules/...) --
 * when who-can-take-what changes there, update the lists here to match.
 *
 * Crossover rule (same as the website's picker):
 *  - a race is open to an archetype only if BOTH the archetype's `races` and the race's `archetypes` allow it
 *  - a background is open only if BOTH its `archetypes` and `races` match the chosen archetype and race
 *  - 'all' means no restriction
 * A custom hero skips these crossover rules: any archetype with any race and any
 * background (the archetype still gives its small benefit). */

export type Allow = 'all' | string[];

export interface Archetype {
  id: string;
  name: string;
  /** Short description of what this kind of hero is like. Shown when the archetype is picked. */
  guideline?: string;
  races: Allow;
}

export interface Race {
  id: string;
  name: string;
  tag?: string;
  archetypes: Allow;
}

export interface Background {
  id: string;
  name: string;
  archetypes: Allow;
  races: Allow;
}

/** How much magic an Aeontide has: 'full' = as normal, 'rare' = low fantasy (magic still works but is rare),
 * 'faded' = extremely rare, and closer to psionics than spellcraft. */
export type MagicLevel = 'full' | 'rare' | 'faded';

/** An era of a world's history (Aetherastra calls them Aeontides). Picked when a character is created and stored on
 * the character as `aeontide` (the era number). Limits are first guesses -- see each era's notes. */
export interface Era {
  /** The era number, 1 = the first. Stored on the character. */
  num: number;
  /** "The First Aeontide" */
  title: string;
  /** "The Age of Myth" */
  name: string;
  /** Full name on the pickers, when "title: name" reads badly (sub-ages). */
  label?: string;
  /** A campaign-only sub-age: the GM picks it for a campaign, characters never do. Holds the era number characters use
   * instead (e.g. the Veil's Edge -> the Third Ages). */
  campaignOf?: number;
  /** A line about the era (optional: some eras have no lore written yet). */
  summary?: string;
  magic: MagicLevel;
  /** Races that can be picked in this era (ids); missing = every race of the world. A custom build can still pick any race. */
  races?: string[];
  /** Archetypes NOT offered in this era (ids). */
  hiddenArchetypes?: string[];
}

export interface World {
  id: string;
  name: string;
  archetypes: Archetype[];
  races: Race[];
  backgrounds: Background[];
  /** The world's eras, oldest first (none = the world has no era picker). */
  eras?: Era[];
  /** What the world calls one era, shown on the pickers: "Aeontide" (Aetherastra), "Age" (Malconia). Default "Age". */
  eraWord?: string;
  /** Era number used when a character from this world has none saved (older characters). */
  defaultEra?: number;
}

const allows = (list: Allow, id: string) => list === 'all' || list.includes(id);

export const raceAllowed = (a: Archetype, r: Race) => allows(a.races, r.id) && allows(r.archetypes, a.id);
export const backgroundAllowed = (b: Background, a: Archetype, r: Race) => allows(b.archetypes, a.id) && allows(b.races, r.id);

export const WORLDS: World[] = [
  {
    id: 'aetherastra',
    name: 'Aetherastra',
    archetypes: [
      { id: 'ranger', name: 'Ranger', races: ['aeltheran', 'canideran', 'halfelurai', 'felineran'] },
      { id: 'rogue', name: 'Rogue', races: ['aeltheran', 'canideran', 'halfelurai', 'felineran', 'durhennar'] },
      { id: 'soldier', name: 'Soldier', races: 'all' },
      { id: 'inquisitor', name: 'Inquisitor', races: ['aeltheran', 'durhennar', 'halfelurai'] },
      { id: 'caster', name: 'Caster', races: 'all' },
      { id: 'druid', name: 'Druid', races: ['aeltheran', 'canideran', 'halfelurai', 'felineran'] },
    ],
    races: [
      { id: 'aeltheran', name: 'Aeltheran', tag: 'Human', archetypes: 'all' },
      { id: 'canideran', name: 'Canideran', tag: 'Dog / Wolf-folk', archetypes: ['ranger', 'rogue', 'soldier', 'caster', 'druid'] },
      { id: 'durhennar', name: 'Dúrhennar', tag: 'Dwarf', archetypes: ['soldier', 'inquisitor', 'caster', 'rogue'] },
      { id: 'halfelurai', name: 'Half-Elurai', tag: 'Half-Elf', archetypes: ['ranger', 'soldier', 'inquisitor', 'caster', 'druid'] },
      { id: 'felineran', name: 'Felineran', tag: 'Cat-folk', archetypes: ['ranger', 'rogue', 'soldier', 'caster', 'druid'] },
    ],
    // The six Aeontides, named as on the website's Aetherastra lore page. 1-3 are the full fantasy the app already has.
    eras: [
      { num: 1, title: 'The First Aeontide', name: 'The Age of Myth', magic: 'full',
        summary: 'The creation of the world by Aestrael, and the fall of the Forsaken.' },
      { num: 2, title: 'The Second Aeontide', name: 'The Age of Dispersion', magic: 'full',
        summary: 'The races spread across Aethelphere: tribes, city-states and the first empires.' },
      { num: 3, title: 'The Third Aeontide', name: 'The Age of Sovereignty', magic: 'full',
        summary: 'The great age of fantasy, some ten thousand years of kingdoms and empires.' },
      // Lore: the fantasy races have left Aethelphere and only the Aeltherans remain. Low fantasy, late medieval.
      { num: 4, title: 'The Fourth Aeontide', name: 'The Age of Separation', magic: 'rare', races: ['aeltheran'],
        summary: 'The fantasy races leave Aethelphere and fade into legend. Low fantasy, leading into the late medieval era. Magic is rare.' },
      // Late medieval to semi-future. Casters still exist but are extremely rare, more like psionics (Amdrick, 2026-12-05).
      // Druid is not offered (first guess).
      { num: 5, title: 'The Fifth Aeontide', name: 'The Age of Aeltherans', magic: 'faded', races: ['aeltheran'], hiddenArchetypes: ['druid'],
        summary: 'The Aeltherans rise from the late medieval era to a semi-futuristic world, ending with the first colony ship leaving the solar system. Casters are extremely rare, closer to psionics.' },
      // Science fantasy among the stars: the departed races return as alien peoples, magic is back.
      { num: 6, title: 'The Sixth Aeontide', name: 'The Age of Stars', magic: 'full',
        summary: 'The galactic stage: the old races return as alien peoples among colonies and galactic civilizations. Science fantasy.' },
    ],
    defaultEra: 3,
    eraWord: 'Aeontide',
    backgrounds: [
      { id: 'noble', name: 'Noble', archetypes: ['ranger', 'soldier', 'inquisitor', 'caster'], races: ['aeltheran', 'durhennar', 'halfelurai'] },
      { id: 'criminal', name: 'Criminal', archetypes: ['ranger', 'caster', 'rogue', 'soldier'], races: ['aeltheran', 'canideran', 'felineran'] },
      { id: 'religious-acolyte', name: 'Religious Acolyte', archetypes: ['caster', 'inquisitor'], races: ['aeltheran', 'halfelurai', 'durhennar'] },
      { id: 'village', name: 'Village', archetypes: ['ranger', 'soldier', 'caster'], races: ['aeltheran', 'canideran', 'felineran'] },
      { id: 'merchant', name: 'Merchant', archetypes: ['soldier', 'caster', 'rogue'], races: ['aeltheran', 'canideran', 'felineran', 'durhennar'] },
      { id: 'city', name: 'City', archetypes: ['rogue', 'caster', 'soldier', 'inquisitor'], races: 'all' },
      { id: 'hermit', name: 'Hermit', archetypes: ['ranger', 'druid', 'soldier', 'caster'], races: 'all' },
      { id: 'military', name: 'Military', archetypes: ['soldier', 'ranger', 'inquisitor', 'caster'], races: ['felineran', 'durhennar', 'canideran', 'aeltheran'] },
      { id: 'mercenary', name: 'Mercenary', archetypes: ['caster', 'soldier', 'rogue'], races: 'all' },
      { id: 'guard', name: 'Guard', archetypes: ['soldier', 'caster'], races: ['aeltheran', 'canideran', 'felineran'] },
      { id: 'scholar', name: 'Scholar', archetypes: ['caster', 'inquisitor'], races: 'all' },
      { id: 'wanderer', name: 'Wanderer', archetypes: ['caster', 'druid', 'ranger', 'rogue'], races: 'all' },
    ],
  },
  {
    id: 'malconia', name: 'Malconia', archetypes: [], races: [], backgrounds: [],
    // The Ages of Malconia (Amdrick, 2026-12-05): each age's number, its name, and other names it is called by. The Second Ages are split into four Ages of Glory, each pickable on its
    // own. Era numbers are ids, not positions: 10, 21-24, 30, 40, 50, so sub-ages can be added later (e.g. to the Veil
    // Ages) without changing what older saves point to. Magic is 'full' in every age until told otherwise.
    eras: [
      { num: 10, title: 'The First Age', name: 'The First of the Great Chronicle', magic: 'full',
        summary: 'Also called the First Book of the Great Chronicle.' },
      ...[1, 2, 3, 4].map(n => ({
        num: 20 + n, title: `The Second Ages (Glory ${['I', 'II', 'III', 'IV'][n - 1]})`,
        name: `The Age of Glory ${['I', 'II', 'III', 'IV'][n - 1]}`, magic: 'full' as const,
        label: `The Second Ages: The Age of Glory ${['I', 'II', 'III', 'IV'][n - 1]}`,
      })),
      { num: 30, title: 'The Third Ages', name: 'The Veil Chapter', magic: 'full', summary: 'Also called the Veil Ages.' },
      // The Third Ages' four sub-ages (Amdrick, 2026-12-05): picked by the GM for a campaign only. Each one starts the
      // year count again at 0.
      ...([
        ["The Veil's Edge", 'Years 0-700. Begins after the initial weaving of the Veil is completed; ends when the Veil is finished.'],
        ['The Sealed Veil', 'Years 0-400. Begins when the Veil is finished; ends when the Veil is rent.'],
        ['First Rends', 'Years 0-1400. Begins with the first rending; ends when the nations come together to repair the Veil.'],
        ['The Great Repairing', 'Years 0-200. Begins with the repairing of the Veil; ends when the Veil disintegrates.'],
      ] as const).map(([name, summary], i) => ({
        num: 31 + i, title: `The Third Ages (${name})`, name, label: `The Third Ages: ${name}`, magic: 'full' as const,
        summary: `${summary} The year count starts again at 0 in this age.`, campaignOf: 30,
      })),
      // "Fourth Book of the Great Chronicle" is a placeholder name (Amdrick).
      { num: 40, title: 'The Fourth Age', name: 'The Fourth Book of the Great Chronicle', magic: 'full' },
      { num: 50, title: 'The Fifth Age', name: 'The Age of Recovery', magic: 'full' },
    ],
    // Guess: Malconia characters saved before ages existed count as the First Age.
    defaultEra: 10,
    eraWord: 'Age',
  },
  { id: 'world-three', name: 'Uncharted World 3', archetypes: [], races: [], backgrounds: [] },
  { id: 'world-four', name: 'Uncharted World 4', archetypes: [], races: [], backgrounds: [] },
];

export const getWorld = (id: string | undefined) => WORLDS.find(w => w.id === id);

/** The era a character is in: its saved `aeontide`, else the world's default era (older saves have none). */
export const getEra = (worldId: string | undefined, eraNum?: number): Era | undefined => {
  const w = getWorld(worldId);
  if (!w?.eras?.length) return undefined;
  return w.eras.find(e => e.num === eraNum) ?? w.eras.find(e => e.num === w.defaultEra) ?? w.eras[0];
};

/** What a world calls one era ("Aeontide", "Age"). */
export const eraWordOf = (worldId: string | undefined) => getWorld(worldId)?.eraWord ?? 'Age';

/** "The Third Aeontide: The Age of Sovereignty" */
export const eraLabel = (e: Era) => e.label ?? `${e.title}: ${e.name}`;

/** The eras a character can be in (campaign-only sub-ages left out). */
export const characterEras = (w: World | undefined) => (w?.eras ?? []).filter(e => !e.campaignOf);
/** The era number a character uses for a campaign era (a campaign-only sub-age becomes its main age). */
export const characterEraNum = (worldId: string | undefined, eraNum?: number) => {
  const e = eraNum === undefined ? undefined : getWorld(worldId)?.eras?.find(x => x.num === eraNum);
  return e?.campaignOf ?? eraNum;
};

export const raceInEra = (r: Race, e: Era | undefined) => !e?.races || e.races.includes(r.id);
export const archetypeInEra = (a: Archetype, e: Era | undefined) => !e?.hiddenArchetypes?.includes(a.id);
