/** Ship sheets. A ship has six attributes, each with two skills (the same attribute + skill shape as a character sheet).
 * A "passive" stat is a rating that sets what the ship can do; an "active" skill is rolled: 3 + attribute + skill d6,
 * like a character's skill roll. */

export type ShipAttrKey = 'hul' | 'strc' | 'rctr' | 'prop' | 'snsr' | 'comm';
export type ShipSkillKey =
  | 'hullReinforcement' | 'hullRepair'
  | 'stressTolerance' | 'scannerDisruption'
  | 'weaponsSystems' | 'shieldSystems'
  | 'sublightManeuvering' | 'hyperdriveNavComp'
  | 'sensorIdentification' | 'targetingComputers'
  | 'ecm' | 'signalEncryption';

export const SHIP_ATTR_KEYS: ShipAttrKey[] = ['strc', 'hul', 'rctr', 'prop', 'snsr', 'comm'];

export interface ShipAttrInfo { abbr: string; full: string; summary: string; skills: ShipSkillKey[] }
export const SHIP_ATTRIBUTE_INFO: Record<ShipAttrKey, ShipAttrInfo> = {
  hul: {
    abbr: 'HUL', full: 'Hull', skills: ['hullRepair', 'hullReinforcement'],
    summary: 'Hull-based stats. Gives your ship more hit points.',
  },
  strc: {
    abbr: 'STRC', full: 'Structure', skills: ['stressTolerance', 'scannerDisruption'],
    summary: 'Structure-based stats. Handling mass distribution for cargo, passengers and systems: how many systems, weapons and other equipment the ship can carry without structural damage.',
  },
  rctr: {
    abbr: 'RCTR', full: 'Reactor', skills: ['weaponsSystems', 'shieldSystems'],
    summary: 'Reactor-based stats. How much power (reactor points) the ship generates each turn.',
  },
  prop: {
    abbr: 'PROP', full: 'Propulsion', skills: ['sublightManeuvering', 'hyperdriveNavComp'],
    summary: 'Propulsion-based stats. How much power (reactor points) can go to the propulsion systems each turn.',
  },
  snsr: {
    abbr: 'SNSR', full: 'Sensors', skills: ['sensorIdentification', 'targetingComputers'],
    summary: 'Sensor-based stats. Range and accuracy of the passive sensors.',
  },
  comm: {
    abbr: 'COMM', full: 'Comms', skills: ['signalEncryption', 'ecm'],
    summary: 'Comms-based stats. Range and level of the comm equipment: intrasystem comms, displays, intersystem comms, the long-range transmitter.',
  },
};

export type ShipSkillKind = 'passive' | 'active';
export interface ShipSkillDef { key: ShipSkillKey; label: string; attr: ShipAttrKey; kind: ShipSkillKind; summary: string }

export const SHIP_SKILLS: Record<ShipSkillKey, ShipSkillDef> = {
  stressTolerance: { key: 'stressTolerance', label: 'Stress Tolerance', attr: 'strc', kind: 'passive', summary: 'Structural integrity: resistance to hull strain, the ability to withstand collisions, and general stress.' },
  scannerDisruption: { key: 'scannerDisruption', label: 'Structural Scanner Disruption', attr: 'strc', kind: 'passive', summary: "How well the ship's structure disrupts scanners (stealth)." },
  hullRepair: { key: 'hullRepair', label: 'Hull Repair', attr: 'hul', kind: 'active', summary: 'Accessibility and ease of repair, such as built-in repair systems or a self-healing hull.' },
  hullReinforcement: { key: 'hullReinforcement', label: 'Hull Reinforcement', attr: 'hul', kind: 'passive', summary: 'How effective the hull is against damage.' },
  weaponsSystems: { key: 'weaponsSystems', label: 'Weapons Systems', attr: 'rctr', kind: 'passive', summary: 'How much power (reactor points) can be given to the weapons systems each turn.' },
  shieldSystems: { key: 'shieldSystems', label: 'Shield Systems', attr: 'rctr', kind: 'passive', summary: 'How much power (reactor points) can be given to the shield systems each turn.' },
  sublightManeuvering: { key: 'sublightManeuvering', label: 'Sublight Maneuvering', attr: 'prop', kind: 'active', summary: 'Dodge rolls, evasive actions and close-in navigation: minefields, asteroid fields, fleet combat.' },
  hyperdriveNavComp: { key: 'hyperdriveNavComp', label: 'Hyperdrive NavComp', attr: 'prop', kind: 'active', summary: 'Precision of jumps: how close to something you can jump. Coming out of hyperspace between two other ships takes a very skilled navigator and a powerful NavComp.' },
  sensorIdentification: { key: 'sensorIdentification', label: 'Sensor Identification', attr: 'snsr', kind: 'active', summary: 'How well the sensors identify an object: ship, ship class, manufacturer, friend-or-foe identifiers.' },
  targetingComputers: { key: 'targetingComputers', label: 'Targeting Computers', attr: 'snsr', kind: 'active', summary: 'Precision weapon targeting: hitting specific systems, accuracy and so on.' },
  signalEncryption: { key: 'signalEncryption', label: 'Signal Encryption', attr: 'comm', kind: 'active', summary: 'Ability to send encrypted transmissions.' },
  ecm: { key: 'ecm', label: 'ECM', attr: 'comm', kind: 'active', summary: "Electronic countermeasures: jamming enemy sensors and comms." },
};
export const SHIP_SKILL_KEYS = Object.keys(SHIP_SKILLS) as ShipSkillKey[];

/** Ship sizes, smallest to largest, and the hull size multiplier each one gives (used in the integrity formulas). */
export type ShipSizeKey =
  | 'tiny' | 'tinyPlus' | 'small' | 'smallPlus' | 'medium' | 'mediumPlus' | 'large' | 'largePlus' | 'huge' | 'hugePlus'
  | 'gigantic' | 'giganticPlus' | 'titan' | 'titanPlus' | 'planetoid' | 'planetoidPlus' | 'solar' | 'solarPlus'
  | 'stellar' | 'stellarPlus' | 'sector' | 'sectorPlus' | 'galactic';
export const SHIP_SIZES: { key: ShipSizeKey; label: string; multiplier: number }[] = [
  { key: 'tiny', label: 'Tiny', multiplier: 1 }, { key: 'tinyPlus', label: 'Tiny+', multiplier: 1 },
  { key: 'small', label: 'Small', multiplier: 2 }, { key: 'smallPlus', label: 'Small+', multiplier: 2 },
  { key: 'medium', label: 'Medium', multiplier: 3 }, { key: 'mediumPlus', label: 'Medium+', multiplier: 3 },
  { key: 'large', label: 'Large', multiplier: 5 }, { key: 'largePlus', label: 'Large+', multiplier: 7 },
  { key: 'huge', label: 'Huge', multiplier: 11 }, { key: 'hugePlus', label: 'Huge+', multiplier: 13 },
  { key: 'gigantic', label: 'Gigantic', multiplier: 17 }, { key: 'giganticPlus', label: 'Gigantic+', multiplier: 19 },
  { key: 'titan', label: 'Titan', multiplier: 23 }, { key: 'titanPlus', label: 'Titan+', multiplier: 29 },
  { key: 'planetoid', label: 'Planetoid', multiplier: 31 }, { key: 'planetoidPlus', label: 'Planetoid+', multiplier: 37 },
  { key: 'solar', label: 'Solar', multiplier: 41 }, { key: 'solarPlus', label: 'Solar+', multiplier: 43 },
  { key: 'stellar', label: 'Stellar', multiplier: 47 }, { key: 'stellarPlus', label: 'Stellar+', multiplier: 53 },
  { key: 'sector', label: 'Sector', multiplier: 57 }, { key: 'sectorPlus', label: 'Sector+', multiplier: 59 },
  { key: 'galactic', label: 'Galactic', multiplier: 61 },
];
export const getShipSize = (key: string | undefined) => SHIP_SIZES.find(s => s.key === key) ?? SHIP_SIZES[4];

/** The ship levels you can pick from (a drop-down, like size). PLACEHOLDER: the real list is still to be given. Level and size
 * together decide how many modules a ship can carry and how big they are; the number is also used in the integrity formulas. */
export const SHIP_LEVELS: { value: number; label: string }[] = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `Level ${i + 1}` }));

/** A character connected to the ship (as captain, pilot, or the crew of a module). The character itself stays where it is;
 * the ship reads it when it rolls, so changes to the character show up in the ship's rolls. */
export interface CrewRef { characterId: string; name: string }
export type ShipStation = 'captain' | 'pilot';
export const SHIP_STATION_LABELS: Record<ShipStation, string> = { captain: 'Captain', pilot: 'Pilot' };
/** Which station makes each active roll (the pilot flies, the captain does the rest). */
export const SHIP_SKILL_STATION: Record<ShipSkillKey, ShipStation> = {
  hullReinforcement: 'captain', hullRepair: 'captain', stressTolerance: 'captain', scannerDisruption: 'captain',
  weaponsSystems: 'captain', shieldSystems: 'captain', sublightManeuvering: 'pilot', hyperdriveNavComp: 'pilot',
  sensorIdentification: 'captain', targetingComputers: 'captain', ecm: 'captain', signalEncryption: 'captain',
};
/** How a station's character adds to a ship roll: a character skill (attribute + skill) or one of their vocations (by name).
 * The bonus is the part above the base 3 of that character roll, added as dice. */
export interface OperatorBonus { kind: 'skill' | 'vocation'; key: string }

/** Module sizes (PLACEHOLDER list). Each size holds a set number of the size below it: a Small holds 2 Tiny, a Medium holds 3 Small,
 * a Large holds 5 Medium, a Huge holds 5 Large, a Gigantic holds 4 Huge. A slot takes a module of its own size or smaller. */
export type ModuleSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gigantic';
/** `holds` is how many of the next size down it holds; `units` is its room counted in Tiny modules. */
export const MODULE_SIZES: { key: ModuleSize; label: string; holds: number; units: number }[] = [
  { key: 'tiny', label: 'Tiny', holds: 1, units: 1 },
  { key: 'small', label: 'Small', holds: 2, units: 2 },
  { key: 'medium', label: 'Medium', holds: 3, units: 6 },
  { key: 'large', label: 'Large', holds: 5, units: 30 },
  { key: 'huge', label: 'Huge', holds: 5, units: 150 },
  { key: 'gigantic', label: 'Gigantic', holds: 4, units: 600 },
];
export const moduleSizeIndex = (k: ModuleSize) => MODULE_SIZES.findIndex(s => s.key === k);
export const moduleSizeInfo = (k: ModuleSize) => MODULE_SIZES.find(s => s.key === k) ?? MODULE_SIZES[0];
/** A change to the ship's slots. A merge turns empty slots (that come from ship levels) into one of the next size up; a split
 * (a decrease) turns one empty slot of any kind into the slots of the next size down. */
export type SlotOp =
  | { kind: 'merge'; id: string; size: ModuleSize; consumed: string[] }
  | { kind: 'split'; id: string; source: string; size: ModuleSize; count: number };

/** A place on the ship that takes modules of its own size or smaller. */
export interface ModuleSlot { id: string; size: ModuleSize }

export type ModuleCategory =
  | 'weapon' | 'engine' | 'reactor' | 'hyperdrive' | 'navcomp' | 'copilot' | 'shield' | 'cloak' | 'sensors' | 'targeting' | 'comms' | 'armor' | 'cargo' | 'other';
export const MODULE_CATEGORIES: { key: ModuleCategory; label: string; crewRole: string }[] = [
  { key: 'weapon', label: 'Weapon', crewRole: 'Gunner' },
  { key: 'engine', label: 'Engine', crewRole: 'Engineer' },
  { key: 'reactor', label: 'Reactor', crewRole: 'Engineer' },
  { key: 'hyperdrive', label: 'Hyperdrive', crewRole: 'Navigator' },
  { key: 'navcomp', label: 'NavComp', crewRole: 'Navigator' },
  { key: 'copilot', label: 'Copilot seat', crewRole: 'Copilot' },
  { key: 'shield', label: 'Shield generator', crewRole: 'Shield operator' },
  { key: 'cloak', label: 'Cloaking device', crewRole: 'Operator' },
  { key: 'sensors', label: 'Sensors', crewRole: 'Sensor operator' },
  { key: 'targeting', label: 'Targeting computer', crewRole: 'Gunner' },
  { key: 'comms', label: 'Comms', crewRole: 'Comms officer' },
  { key: 'armor', label: 'Armor plating', crewRole: 'Operator' },
  { key: 'cargo', label: 'Cargo / passengers', crewRole: 'Loadmaster' },
  { key: 'other', label: 'Other', crewRole: 'Operator' },
];
/** A +/- to one ship attribute or skill that a module gives. */
/** A setting that only some kinds of module have (a shield generator has a shield amount). The values are numbers kept in `ShipModule.options`. */
export interface ModuleOptionDef { key: string; label: string; hint: string; decimal?: boolean; defaultValue?: number }
export const MODULE_OPTIONS: Partial<Record<ModuleCategory, ModuleOptionDef[]>> = {
  targeting: [
    { key: 'targeting', label: 'Targeting (static)', hint: "A fixed targeting value this computer always gives. If the shooter's own targeting roll is higher, the roll is used instead." },
  ],
  weapon: [
    { key: 'damage', label: 'Damage (full power)', decimal: true, hint: "The damage one attack does at full power. Each reactor point put into the weapon gives 20% of it (5 points is the full amount)." },
    { key: 'attacks', label: 'Attacks per round', defaultValue: 1, hint: "How many attacks this weapon can make in one round." },
    { key: 'range', label: 'Range (map units)', hint: "How far this weapon reaches on the campaign's space map, in map units (1 unit = 1 speed unit, like engine speed). Empty or 0 = no limit. A target further away is out of range and this weapon cannot hit it." },
    { key: 'arc', label: 'Firing arc (degrees)', defaultValue: 10, hint: "How wide the weapon fires, centred on the ship's nose: 10 = the target must be within 5° of straight ahead, 90 = within 45°, 360 = a turret that fires any way. The target has to be inside it to be hit." },
  ],
  engine: [
    { key: 'acceleration', label: 'Acceleration (units/s)', decimal: true, hint: "The most this engine accelerates. Each reactor point put into the engine gives 20% of it (5 points is the full amount)." },
    { key: 'maxSpeed', label: 'Max speed (units)', decimal: true, hint: "The most speed this engine reaches. Each reactor point put into the engine gives 20% of it (5 points is the full amount)." },
  ],
  reactor: [{ key: 'powerOutput', label: 'Power output', hint: "The power this reactor makes. The ship's power = (Reactor attribute × 0.5 + 0.5) × the power output (several reactors add together). Other modules take power from it." }],
  navcomp: [{ key: 'navMultiplier', label: 'Multiplier', decimal: true, defaultValue: 1, hint: "Multiplies the dice the navcomp operator's vocation adds to the Hyperdrive NavComp roll (the dice above the base 3)." }],
  shield: [{ key: 'shieldAmount', label: 'Shield amount', hint: "The shield component. The ship's shields = Shield Systems × the shield amount (several generators add together)." }],
};
/** The reactor points a module takes for its full output (PLACEHOLDER defaults; editable on the module as "Max reactor points").
 * Points past this are overdrive. */
export const MODULE_MAX_POINTS: Partial<Record<ModuleCategory, number>> = { engine: 5, shield: 7, weapon: 5, hyperdrive: 5, sensors: 5, comms: 5, copilot: 1 };
export const MAX_POINTS_OPTION: ModuleOptionDef = {
  key: 'maxPoints', label: 'Max reactor points',
  hint: 'The points this module takes for full output. Points past it are overdrive: each extra point gives half the one before, and the overload chance rises 10% a point.',
};
/** What each kind of module connects to on the ship (PLACEHOLDER: first reading of the rules). */
export const MODULE_LINKS: Partial<Record<ModuleCategory, { stat: ShipAttrKey | ShipSkillKey; label: string }>> = {
  weapon: { stat: 'weaponsSystems', label: 'Weapons Systems' },
  shield: { stat: 'shieldSystems', label: 'Shield Systems' },
  reactor: { stat: 'rctr', label: 'Reactor' },
  engine: { stat: 'prop', label: 'Propulsion' },
  hyperdrive: { stat: 'prop', label: 'Propulsion' },
  navcomp: { stat: 'hyperdriveNavComp', label: 'Hyperdrive NavComp' },
  targeting: { stat: 'targetingComputers', label: 'Targeting Computers' },
};
/** Which system's reactor points a module takes. Each system's limit (from its attribute and skill) is the TOTAL for all the modules of
 * that system together, not per module. Modules not listed here take no reactor points. */
export type PowerSystem = 'weapons' | 'shields' | 'propulsion' | 'sensors' | 'comms' | 'copilot';
export const RP_SYSTEM: Partial<Record<ModuleCategory, PowerSystem>> = { weapon: 'weapons', shield: 'shields', engine: 'propulsion', hyperdrive: 'propulsion', sensors: 'sensors', comms: 'comms', copilot: 'copilot' };
/** A field the player makes up for a module (a label and a value), for anything the module does that has no setting of its own. */
export interface ModuleCustomField { id: string; label: string; value: string }

export interface ModuleEffect { stat: ShipAttrKey | ShipSkillKey; value: number }
export interface ShipModule {
  id: string;
  category: ModuleCategory;
  name: string;
  /** Its size (Tiny to Gigantic): it needs a slot of its own size or bigger. */
  size: ModuleSize;
  /** The slot it sits in (missing or gone: it is not placed). */
  slotId?: string;
  notes: string;
  effects: ModuleEffect[];
  /** The settings this kind of module has (see MODULE_OPTIONS), by option key. */
  options?: Record<string, number>;
  /** Fields the player added to customize the module. */
  custom?: ModuleCustomField[];
  /** Reactor points put into this module this turn (see RP_SYSTEM). */
  rp?: number;
  /** Weapon modules only: the link group (A, B...). Linked weapons fire together as one attack; every group, and every weapon that
   * is not linked, is its own attack, once a round. */
  link?: string;
  /** NavComp module only: the vocation of the operator that it multiplies (default Navcomp). */
  vocation?: string;
  /** The character who crews this module, and what they are called here (Gunner, Engineer...). */
  crew?: CrewRef;
  crewRole: string;
}

/** Reactor points given to each system this turn. */
export interface ShipPowerAllocation { weapons: number; shields: number; propulsion: number }

export interface Ship {
  id: string;
  /** The row in the cloud, once the ship has been saved there. */
  cloudId?: string;
  name: string;
  /** e.g. "Corvette", "Light freighter", "Starfighter". Chosen by hand for now (it will follow size and other things). */
  shipClass: string;
  /** The ship size: sets the hull size multiplier (and, later, the available Modules). */
  size: ShipSizeKey;
  /** Length in meters, chosen by hand: the integrity formulas are built on it. */
  length: number;
  /** Make and model, e.g. "Skylark Mk II" */
  model: string;
  owner: string;
  captain: string;
  crew: string;
  /** The ship's level, picked from a list (see SHIP_LEVELS). It modifies some stats (it is in the integrity formulas) and, with
   * the size, decides the modules a ship can carry. It gives no points. */
  level: number;
  /** Characters connected as captain and pilot: their skills and vocations can add to the ship's rolls. */
  stations: { captain?: CrewRef; pilot?: CrewRef };
  /** Per active skill: how the station's character adds to it. */
  operatorBonus: Partial<Record<ShipSkillKey, OperatorBonus>>;
  /** The components built into the ship. */
  modules: ShipModule[];
  /** Slots added by hand on top of the ones the ship's size and level give. */
  extraSlots: ModuleSlot[];
  /** What was done to the slots, in order: merged into a bigger one (2 Tiny make a Small...) or decreased into smaller ones. */
  slotOps: SlotOp[];
  /** No point limits (like a GM/NPC character): the way ships are built for now. */
  freeBuild: boolean;
  attributes: Record<ShipAttrKey, number>;
  skills: Record<ShipSkillKey, number>;
  modifiers: { attributes: Record<ShipAttrKey, number>; skills: Record<ShipSkillKey, number> };
  bonusPoints: { attribute: number; skill: number };
  /** Hull Integrity now (missing = full); the maximum is worked out from the formula. */
  hull: { current?: number };
  /** Structural Integrity now (missing = full). */
  structure: { current?: number };
  /** Shield points now (missing = full). */
  shields: { current?: number };
  /** Reactor points given to each system this turn. */
  power: ShipPowerAllocation;
  /** Campaign copies only: where the ship sits on the campaign's space map, and which way it points (degrees, 0 = up, clockwise). */
  map?: ShipMapPos;
  /** Campaign copies only: the last hit another ship landed on this one (see applyShipDamage). */
  lastHit?: ShipHit;
  /** Campaign copies only: changes with every New round, so a sheet that is open takes in the new shields. */
  roundId?: string;
  notes: string;
  createdAt?: string;
}

export interface ShipMapPos {
  x: number; y: number;
  /** Degrees, 0 = up, clockwise. */
  facing: number;
  /** This round: distance flown, degrees turned, and the Sublight Maneuvering successes that allow the turning. */
  moved?: number; turned?: number; maneuver?: number;
  /** This round's Sublight Maneuvering roll has been made (`maneuver` holds its successes). Each ship rolls once a round: the
   * same roll lets it turn, attack and defend, so an attack reads both sides' rolls from here. */
  rolled?: boolean;
  /** Round phases (Amdrick 2026-12-20): its first move is done (or it has flown its whole distance)... */
  firstMove?: boolean;
  /** ...and it has made its attack this round (or passed), so it may finish its move. */
  attacked?: boolean;
  /** The weapon groups (see getWeaponGroups) that have fired this round. */
  fired?: string[];
  /** The campaign ship this one is attacking this round (its side is asked to roll its maneuvering until it has). */
  target?: string;
  /** Where it was before its last move this round, so the GM can return it (cancel a move or an override). */
  prev?: { x: number; y: number; facing: number; moved?: number; turned?: number };
}

/** A hit from another ship in a campaign: how much damage, and where it went. The id lets a sheet that is open notice it. */
export interface ShipHit {
  id: string;
  at: string;
  attacker: string;
  damage: number;
  toShields: number;
  toHull: number;
  toStructure: number;
}
