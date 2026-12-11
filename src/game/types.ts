export type FactionId =
  | 'aether'
  | 'kurogane'
  | 'crimson'
  | 'helios'
  | 'vespera'
  | 'ironclad';

export type FactionRelationState =
  | 'Allied'
  | 'Trade Pact'
  | 'Neutral'
  | 'Rival'
  | 'Cold War'
  | 'Solar War';

export type EconomyType =
  | 'High-Tech'
  | 'Refinery'
  | 'Industrial'
  | 'Agricultural'
  | 'Mining'
  | 'Trade Hub'
  | 'Smuggler Haven'
  | 'Frontier';

export type SystemRumor =
  | 'Stable'
  | 'Trade Boom'
  | 'Orbital Blockade'
  | 'Pirate Surge'
  | 'Solar Storm'
  | 'Diplomatic Summit';

export type CommodityLegality = 'Legal' | 'Restricted' | 'Contraband';

export interface CommodityDef {
  id: string;
  name: string;
  basePrice: number;
  legality: CommodityLegality;
  minPermitTier: number;
  producedBy: EconomyType[];
  consumedBy: EconomyType[];
  description: string;
}

export interface MarketListing {
  commodityId: string;
  price: number;
  stock: number;
  demandLevel: 'Surplus' | 'Balanced' | 'High Demand' | 'Shortage';
}

export type CrewRole =
  | 'Captain'
  | 'Pilot'
  | 'Navigator'
  | 'Gunner'
  | 'Engineer'
  | 'Quartermaster'
  | 'Spy'
  | 'Medic'
  | 'Diplomat'
  | 'Marine';

export interface CrewStats {
  pilot: number;
  gunnery: number;
  tech: number;
  command: number;
}

export interface CrewMember {
  id: string;
  name: string;
  role: CrewRole;
  isOfficer: boolean;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  morale: number;
  salary: number;
  trait: string;
  traitDesc: string;
  stats: CrewStats;
  talents: string[];
  injuredWeeks: number;
}

export type ShipSkillKey =
  | 'piloting'
  | 'electronics'
  | 'gunnery'
  | 'navigation'
  | 'engineering'
  | 'command'
  | 'negotiate'
  | 'intimidate';

export type ShipSkillPools = Record<ShipSkillKey, number>;

export interface WeaponDef {
  id: string;
  name: string;
  rangeMin: number;
  rangeMax: number;
  damageMin: number;
  damageMax: number;
  shieldPierce: number;
  accuracy: number;
  apCost: number;
  type: 'Autocannon' | 'Plasma' | 'Torpedo' | 'Railgun';
}

export interface ShipUpgradeDef {
  id: string;
  name: string;
  slot: 'Engine' | 'Shield' | 'Armor' | 'Cargo' | 'Quarters' | 'Sensors' | 'Weapon';
  tier: number;
  cost: number;
  description: string;
  hullBonus?: number;
  armorBonus?: number;
  shieldBonus?: number;
  cargoBonus?: number;
  crewCapBonus?: number;
  fuelBonus?: number;
  pilotBonus?: number;
  weapon?: WeaponDef;
}

export interface ShipHullTemplate {
  id: string;
  name: string;
  className: string;
  cost: number;
  maxHull: number;
  armor: number;
  maxShields: number;
  maxFuel: number;
  maxCargo: number;
  maxCrew: number;
  maxOfficers: number;
  baseAp: number;
  description: string;
  imageUrl: string;
}

export interface PlayerShip {
  name: string;
  hullId: string;
  className: string;
  hull: number;
  maxHull: number;
  armor: number;
  shields: number;
  maxShields: number;
  fuel: number;
  maxFuel: number;
  maxCargo: number;
  maxCrew: number;
  maxOfficers: number;
  baseAp: number;
  installedUpgrades: string[];
  weapons: WeaponDef[];
}

export interface CargoHoldItem {
  commodityId: string;
  quantity: number;
  avgCost: number;
}

export interface StarSystem {
  id: string;
  name: string;
  x: number;
  y: number;
  factionId: FactionId;
  economy: EconomyType;
  danger: number;
  starportTier: number;
  population: string;
  rumor: SystemRumor;
  rumorTurnsLeft: number;
  neighbors: string[];
  discovered: boolean;
  fuelPrice: number;
  repairCostPerHp: number;
  market: Record<string, MarketListing>;
  recruitPool: CrewMember[];
  contracts: Contract[];
  lastVisitedWeek: number;
}

export interface FactionState {
  id: FactionId;
  name: string;
  shortName: string;
  color: string;
  accentClass: string;
  ethos: string;
  description: string;
  playerRep: number;
  permitTier: number;
  bounty: number;
}

export type ContractType =
  | 'Cargo Haul'
  | 'Bounty Hunt'
  | 'Diplomatic Envoy'
  | 'Blockade Run'
  | 'Recon Intel';

export interface Contract {
  id: string;
  title: string;
  type: ContractType;
  issuerFactionId: FactionId;
  targetFactionId?: FactionId;
  originSystemId: string;
  targetSystemId: string;
  targetSystemName: string;
  commodityId?: string;
  quantity?: number;
  rewardCredits: number;
  rewardRep: number;
  penaltyRep: number;
  expiresWeek: number;
  description: string;
  status: 'Available' | 'Active' | 'Completed';
  progressStep: number;
}

export type ShipModelVariant =
  | 'valkyrie_corvette'
  | 'aegis_frigate'
  | 'sovereign_cruiser'
  | 'void_leviathan'
  | 'pirate_raider'
  | 'escort_drone'
  | 'patrol_cutter';

export interface CombatantShip {
  name: string;
  className: string;
  factionId: FactionId | 'pirate' | 'xeno';
  shipVariant?: ShipModelVariant;
  hull: number;
  maxHull: number;
  armor: number;
  shields: number;
  maxShields: number;
  crewMorale: number;
  ap: number;
  maxAp: number;
  evasionMod: number;
  accuracyMod: number;
  weapons: WeaponDef[];
  imageUrl: string;
  isEnemy: boolean;
  lootCredits: number;
  xpReward: number;
  repDeltaOnKill: number;
}

export type TacticalFacing = 'N' | 'E' | 'S' | 'W';

export type SpaceTileKind = 'open' | 'asteroid' | 'nebula';
export type BoardingTileKind = 'deck' | 'bulkhead' | 'reactor' | 'console';

export interface TacticalGridCell {
  x: number;
  z: number;
  kind: SpaceTileKind | BoardingTileKind;
  elevation: number;
}

export interface TacticalUnit {
  id: string;
  name: string;
  team: 'player' | 'enemy';
  domain: 'space' | 'boarding';
  isFlagship?: boolean;
  crewId?: string;
  role: CrewRole;
  shipVariant?: ShipModelVariant;
  x: number;
  z: number;
  facing: TacticalFacing;
  hp: number;
  maxHp: number;
  shields: number;
  maxShields: number;
  armor: number;
  moveRange: number;
  attackMin: number;
  attackMax: number;
  rangeMin: number;
  rangeMax: number;
  ap: number;
  maxAp: number;
  hasMoved: boolean;
  hasActed: boolean;
  evasionBuff: number;
  accuracyBuff: number;
  talents: string[];
  usedTalents: string[];
}

export interface TacticalFxEvent {
  id: string;
  kind: 'laser' | 'torpedo' | 'boarding' | 'heal';
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  color: string;
}

export interface CombatLogEntry {
  id: string;
  turn: number;
  actor: 'player' | 'enemy' | 'system';
  text: string;
}

export interface CombatState {
  turn: number;
  mode: 'space' | 'boarding';
  gridWidth: number;
  gridHeight: number;
  spaceGrid: TacticalGridCell[];
  boardingGrid: TacticalGridCell[];
  spaceUnits: TacticalUnit[];
  boardingUnits: TacticalUnit[];
  turnQueue: string[];
  activeUnitId: string;
  selectedAction: 'move' | 'attack' | 'weapon' | 'talent' | 'face';
  selectedWeaponIndex: number;
  selectedTalentId: string | null;
  enemy: CombatantShip;
  logs: CombatLogEntry[];
  lastFx: TacticalFxEvent | null;
  outcome: 'ongoing' | 'victory' | 'defeat' | 'escaped' | 'captured';
  lootSalvaged?: {
    credits: number;
    xp: number;
    cargoId?: string;
    cargoQty?: number;
  };
  encounterReason: string;
  contractId?: string;
}

export type PendingEncounterType =
  | 'Pirate Ambush'
  | 'Faction Inspection'
  | 'Merchant Distress'
  | 'Rival Privateer'
  | 'Void Salvage'
  | 'Cosmic Anomaly'
  | 'Rogue Trader';

export interface RogueTraderOffer {
  commodityId: string;
  commodityName: string;
  unitPrice: number;
  maxQty: number;
  discountPct: number;
  isContraband: boolean;
}

export type AnomalyVariant = 'Tachyon Rift' | 'Solar Corona' | 'Precursor Beacon';

export interface PendingEncounter {
  id: string;
  type: PendingEncounterType;
  title: string;
  description: string;
  factionId: FactionId | 'pirate';
  enemyShip: CombatantShip;
  bribeCost: number;
  canParley: boolean;
  canEvade: boolean;
  inspectionContrabandFound?: boolean;
  contractId?: string;
  traderOffer?: RogueTraderOffer;
  anomalyType?: AnomalyVariant;
  salvageCredEstimate?: number;
  salvageLootCommodityId?: string;
  salvageLootQty?: number;
  distressRewardCredits?: number;
}

export interface LogEntry {
  id: string;
  week: number;
  category: 'Travel' | 'Trade' | 'Combat' | 'Politics' | 'Crew' | 'System';
  message: string;
}

export type GameScreen = 'TITLE' | 'PLAYING' | 'GAME_OVER';

export type ActiveTab =
  | 'bridge'
  | 'map'
  | 'market'
  | 'crew'
  | 'politics'
  | 'shipyard';

export interface GameState {
  screen: GameScreen;
  seed: string;
  week: number;
  credits: number;
  captainName: string;
  captainPortraitId: string;
  ship: PlayerShip;
  crew: CrewMember[];
  cargo: CargoHoldItem[];
  currentSystemId: string;
  systems: Record<string, StarSystem>;
  systemOrder: string[];
  factions: Record<FactionId, FactionState>;
  diplomacy: Record<FactionId, Record<FactionId, FactionRelationState>>;
  activeContracts: Contract[];
  logs: LogEntry[];
  pendingEncounter: PendingEncounter | null;
  combat: CombatState | null;
  stats: {
    jumpsMade: number;
    tradesCompleted: number;
    battlesWon: number;
    contractsCompleted: number;
    creditsEarned: number;
  };
}
