import type {
  CommodityDef,
  CrewRole,
  EconomyType,
  FactionState,
  ShipHullTemplate,
  ShipUpgradeDef,
  WeaponDef,
} from './types';

export const GAME_ASSETS = {
  playerCorvette: '/src/assets/images/player_corvette_3d_1796947121142.jpg',
  aegisFrigate: '/src/assets/images/aegis_frigate_3d_1796949520975.jpg',
  sovereignCruiser: '/src/assets/images/sovereign_cruiser_3d_1796949521749.jpg',
  voidLeviathan: '/assets/aistudio/Gemini_Generated_Image_hfux8uhfux8uhfux_8f349888.jpeg',
  enemyRaider: '/src/assets/images/enemy_raider_3d_1796947121459.jpg',
  galaxyBackdrop: '/src/assets/images/galaxy_backdrop_cyberpunk_1796947121429.jpg',
  stationHub: '/src/assets/images/station_hub_3d_1796947122483.jpg',
  starportCitadel: '/src/assets/images/starport_citadel_3d_1796949521801.jpg',
  starportRefinery: '/src/assets/images/starport_refinery_3d_1796949522164.jpg',
  captainPortrait: '/src/assets/images/captain_portrait_3d_1796947122450.jpg',
  captainPortraitCyber: '/src/assets/images/captain_portrait_cyber_2_1796949522387.jpg',
  captainPortraitCorsair: '/src/assets/images/captain_portrait_corsair_3_1796949523027.jpg',
  factionEnvoy: '/src/assets/images/faction_envoy_3d_1796947123404.jpg',
} as const;

export interface CaptainPortraitOption {
  id: string;
  label: string;
  archetype: string;
  imageUrl: string;
}

export const CAPTAIN_PORTRAITS: CaptainPortraitOption[] = [
  {
    id: 'veteran',
    label: 'Vanguard Commander',
    archetype: 'Ex-Naval Tactician',
    imageUrl: GAME_ASSETS.captainPortrait,
  },
  {
    id: 'cyber_nav',
    label: 'Cyber-Navigator',
    archetype: 'Quantum Route Broker',
    imageUrl: GAME_ASSETS.captainPortraitCyber,
  },
  {
    id: 'corsair',
    label: 'Rim Corsair',
    archetype: 'Freeport Privateer',
    imageUrl: GAME_ASSETS.captainPortraitCorsair,
  },
];

export function getCaptainPortraitUrl(portraitId?: string): string {
  return (
    CAPTAIN_PORTRAITS.find((p) => p.id === portraitId)?.imageUrl ??
    GAME_ASSETS.captainPortrait
  );
}

export function getStarportArtForEconomy(economy: EconomyType): string {
  if (economy === 'High-Tech' || economy === 'Industrial') {
    return GAME_ASSETS.starportCitadel;
  }
  if (economy === 'Mining' || economy === 'Refinery' || economy === 'Smuggler Haven') {
    return GAME_ASSETS.starportRefinery;
  }
  return GAME_ASSETS.stationHub;
}

export function getShipArtForHull(hullId: string): string {
  if (hullId === 'void_leviathan') return GAME_ASSETS.voidLeviathan;
  if (hullId === 'aegis_frigate') return GAME_ASSETS.aegisFrigate;
  if (hullId === 'sovereign_cruiser') return GAME_ASSETS.sovereignCruiser;
  return GAME_ASSETS.playerCorvette;
}

export const FACTION_TEMPLATES: Omit<FactionState, 'playerRep' | 'permitTier' | 'bounty'>[] = [
  {
    id: 'aether',
    name: 'Aether Directorate',
    shortName: 'Aether',
    color: '#06B6D4',
    accentClass: 'text-cyan-400',
    ethos: 'Technocratic Trade & Orbital Law',
    description: 'High-tech corporate navy governing core hyper-lanes and precision cybernetics.',
  },
  {
    id: 'kurogane',
    name: 'Kurogane Syndicate',
    shortName: 'Kurogane',
    color: '#F59E0B',
    accentClass: 'text-amber-400',
    ethos: 'Zaibatsu Industry & Honor',
    description: 'Armored manufacturing houses controlling heavy refineries and warship foundries.',
  },
  {
    id: 'crimson',
    name: 'Crimson Vance',
    shortName: 'Crimson',
    color: '#F43F5E',
    accentClass: 'text-rose-400',
    ethos: 'Freeport Corsairs & Mercenaries',
    description: 'Militarized privateer fleets offering lethal escorts and ruthless bounty charters.',
  },
  {
    id: 'helios',
    name: 'Helios Covenant',
    shortName: 'Helios',
    color: '#10B981',
    accentClass: 'text-emerald-400',
    ethos: 'Agrarian Guilds & Bio-Domed Worlds',
    description: 'Lifeline suppliers of synth-food, medical stims, and terraforming nutrients.',
  },
  {
    id: 'vespera',
    name: 'Vespera Cartel',
    shortName: 'Vespera',
    color: '#A855F7',
    accentClass: 'text-purple-400',
    ethos: 'Shadow Brokers & Black Markets',
    description: 'Decentralized smuggler networks dealing in neuro-spices and unindexed relics.',
  },
  {
    id: 'ironclad',
    name: 'Ironclad Reach',
    shortName: 'Ironclad',
    color: '#FB923C',
    accentClass: 'text-orange-400',
    ethos: 'Frontier Miners & Salvage Unions',
    description: 'Stubborn rimward pioneers harvesting raw ore and plasma fuel from asteroid belts.',
  },
];

export const COMMODITIES: CommodityDef[] = [
  {
    id: 'synth_food',
    name: 'Synth-Rations',
    basePrice: 85,
    legality: 'Legal',
    minPermitTier: 0,
    producedBy: ['Agricultural'],
    consumedBy: ['Mining', 'Industrial', 'Frontier', 'High-Tech'],
    description: 'Dense nutrient packs essential for deep-space stations.',
  },
  {
    id: 'raw_ore',
    name: 'Titanium Ore',
    basePrice: 120,
    legality: 'Legal',
    minPermitTier: 0,
    producedBy: ['Mining', 'Frontier'],
    consumedBy: ['Refinery', 'Industrial'],
    description: 'Unprocessed asteroid minerals ready for smelting.',
  },
  {
    id: 'refined_alloys',
    name: 'Hull Alloys',
    basePrice: 230,
    legality: 'Legal',
    minPermitTier: 0,
    producedBy: ['Refinery', 'Industrial'],
    consumedBy: ['High-Tech', 'Trade Hub', 'Frontier'],
    description: 'Zero-G tempered plating for starships and habitats.',
  },
  {
    id: 'plasma_cells',
    name: 'Plasma Fuel Cells',
    basePrice: 175,
    legality: 'Legal',
    minPermitTier: 0,
    producedBy: ['Refinery', 'Mining'],
    consumedBy: ['Trade Hub', 'Agricultural', 'High-Tech'],
    description: 'Stabilized fusion canisters powering warp drives.',
  },
  {
    id: 'med_stims',
    name: 'Bio-Med Stims',
    basePrice: 310,
    legality: 'Legal',
    minPermitTier: 0,
    producedBy: ['Agricultural', 'High-Tech'],
    consumedBy: ['Mining', 'Frontier', 'Smuggler Haven'],
    description: 'Trauma injectors and radiation-scrubbing pharmaceuticals.',
  },
  {
    id: 'cyber_implants',
    name: 'Neural Implants',
    basePrice: 540,
    legality: 'Restricted',
    minPermitTier: 1,
    producedBy: ['High-Tech'],
    consumedBy: ['Trade Hub', 'Industrial', 'Smuggler Haven'],
    description: 'Precision optical and reflex augments for pilots and gunners.',
  },
  {
    id: 'heavy_munitions',
    name: 'Railgun Munitions',
    basePrice: 620,
    legality: 'Restricted',
    minPermitTier: 1,
    producedBy: ['Industrial'],
    consumedBy: ['Frontier', 'Smuggler Haven', 'Trade Hub'],
    description: 'Depleted-uranium slugs and warhead casings.',
  },
  {
    id: 'quantum_cores',
    name: 'Quantum Cores',
    basePrice: 980,
    legality: 'Restricted',
    minPermitTier: 2,
    producedBy: ['High-Tech'],
    consumedBy: ['Industrial', 'Refinery', 'Trade Hub'],
    description: 'Entangled compute matrices prized by shipyards.',
  },
  {
    id: 'neuro_spice',
    name: 'Neon Dust',
    basePrice: 820,
    legality: 'Contraband',
    minPermitTier: 3,
    producedBy: ['Smuggler Haven', 'Agricultural'],
    consumedBy: ['High-Tech', 'Mining', 'Trade Hub'],
    description: 'Illicit psycho-stimulant heavily taxed or banned in core space.',
  },
  {
    id: 'xeno_relics',
    name: 'Precursor Relics',
    basePrice: 1450,
    legality: 'Contraband',
    minPermitTier: 3,
    producedBy: ['Frontier', 'Smuggler Haven'],
    consumedBy: ['High-Tech', 'Trade Hub'],
    description: 'Unregistered alien artifacts sought by shadow collectors.',
  },
];

export const DEFAULT_WEAPONS: Record<string, WeaponDef> = {
  pulse_autocannon: {
    id: 'pulse_autocannon',
    name: 'Twin Pulse Autocannon',
    rangeMin: 1,
    rangeMax: 3,
    damageMin: 18,
    damageMax: 28,
    shieldPierce: 0.15,
    accuracy: 88,
    apCost: 2,
    type: 'Autocannon',
  },
  arc_railgun: {
    id: 'arc_railgun',
    name: 'Mk.II Arc Railgun',
    rangeMin: 2,
    rangeMax: 5,
    damageMin: 24,
    damageMax: 36,
    shieldPierce: 0.35,
    accuracy: 82,
    apCost: 2,
    type: 'Railgun',
  },
  viper_torpedo: {
    id: 'viper_torpedo',
    name: 'Viper Torpedo Rack',
    rangeMin: 3,
    rangeMax: 6,
    damageMin: 34,
    damageMax: 50,
    shieldPierce: 0.45,
    accuracy: 76,
    apCost: 3,
    type: 'Torpedo',
  },
  heavy_plasma: {
    id: 'heavy_plasma',
    name: 'Helios Plasma Lance',
    rangeMin: 1,
    rangeMax: 4,
    damageMin: 32,
    damageMax: 46,
    shieldPierce: 0.25,
    accuracy: 84,
    apCost: 2,
    type: 'Plasma',
  },
};

export const SHIP_HULLS: ShipHullTemplate[] = [
  {
    id: 'valkyrie_corvette',
    name: 'Valkyrie Corvette',
    className: 'Corvette · Light Trader',
    cost: 0,
    maxHull: 160,
    armor: 8,
    maxShields: 70,
    maxFuel: 100,
    maxCargo: 45,
    maxCrew: 10,
    maxOfficers: 4,
    baseAp: 4,
    description: 'Agile neon-rigged blockade runner balancing speed, hold space, and nimble turrets.',
    imageUrl: GAME_ASSETS.playerCorvette,
  },
  {
    id: 'aegis_frigate',
    name: 'Aegis Strike Frigate',
    className: 'Frigate · Armed Merchant',
    cost: 18500,
    maxHull: 245,
    armor: 15,
    maxShields: 115,
    maxFuel: 135,
    maxCargo: 75,
    maxCrew: 14,
    maxOfficers: 5,
    baseAp: 4,
    description: 'Reinforced mid-hull vessel built to survive solar wars and haul high-value freight.',
    imageUrl: GAME_ASSETS.aegisFrigate,
  },
  {
    id: 'sovereign_cruiser',
    name: 'Sovereign War Cruiser',
    className: 'Cruiser · Heavy Command',
    cost: 44000,
    maxHull: 360,
    armor: 24,
    maxShields: 165,
    maxFuel: 170,
    maxCargo: 115,
    maxCrew: 18,
    maxOfficers: 6,
    baseAp: 5,
    description: 'Apex flagship featuring five tactical AP, cavernous cargo bays, and flagship armor.',
    imageUrl: GAME_ASSETS.sovereignCruiser,
  },
  {
    id: 'void_leviathan',
    name: 'Nyx-9 Void Leviathan',
    className: 'Leviathan · Biomech Dreadnought',
    cost: 64000,
    maxHull: 450,
    armor: 28,
    maxShields: 210,
    maxFuel: 195,
    maxCargo: 135,
    maxCrew: 20,
    maxOfficers: 7,
    baseAp: 5,
    description: 'Forbidden biomechanical dreadnought armored in olive-gunmetal plating with twin maw plasma cannons and cyber-tentacle grapples.',
    imageUrl: GAME_ASSETS.voidLeviathan,
  },
];

export const SHIP_UPGRADES: ShipUpgradeDef[] = [
  {
    id: 'ion_thrusters_2',
    name: 'Vector Ion Thrusters II',
    slot: 'Engine',
    tier: 2,
    cost: 3200,
    description: '+25 Max Fuel and +4 Ship Piloting pool.',
    fuelBonus: 25,
    pilotBonus: 4,
  },
  {
    id: 'aegis_capacitor',
    name: 'Aegis Deflector Matrix',
    slot: 'Shield',
    tier: 2,
    cost: 4100,
    description: '+45 Max Shields for surviving opening salvos.',
    shieldBonus: 45,
  },
  {
    id: 'reactive_plating',
    name: 'Carbon-Carbide Armor',
    slot: 'Armor',
    tier: 2,
    cost: 3800,
    description: '+40 Max Hull and +7 Armor mitigation.',
    hullBonus: 40,
    armorBonus: 7,
  },
  {
    id: 'expanded_bay',
    name: 'Modular Cargo Pod',
    slot: 'Cargo',
    tier: 2,
    cost: 2900,
    description: '+25 Cargo Hold capacity for bulk trade routes.',
    cargoBonus: 25,
  },
  {
    id: 'officer_suite',
    name: 'Cyber-Berth Quarters',
    slot: 'Quarters',
    tier: 2,
    cost: 3400,
    description: '+4 Max Crew berths for specialized specialists.',
    crewCapBonus: 4,
  },
  {
    id: 'plasma_lance_upgrade',
    name: 'Helios Plasma Lance',
    slot: 'Weapon',
    tier: 3,
    cost: 5600,
    description: 'Equips a high-impact Range 1–4 Plasma Lance (32–46 DMG).',
    weapon: DEFAULT_WEAPONS.heavy_plasma,
  },
  {
    id: 'viper_torpedo_upgrade',
    name: 'Viper Torpedo Rack',
    slot: 'Weapon',
    tier: 3,
    cost: 6100,
    description: 'Equips long-range Range 3–6 Hunter Torpedoes (34–50 DMG).',
    weapon: DEFAULT_WEAPONS.viper_torpedo,
  },
];

export const CREW_ROLES: CrewRole[] = [
  'Pilot',
  'Navigator',
  'Gunner',
  'Engineer',
  'Quartermaster',
  'Spy',
  'Medic',
  'Diplomat',
  'Marine',
];

export const ROLE_DESCRIPTIONS: Record<CrewRole, string> = {
  Captain: 'Commands the bridge, boosts all skill pools and leads boarding squads.',
  Pilot: 'Increases Ship Piloting & combat defense evasion.',
  Navigator: 'Reduces warp fuel burn and boosts Navigation.',
  Gunner: 'Improves weapon accuracy, crit chance, and Gunnery pool.',
  Engineer: 'Maintains hull integrity, shields, and Engineering.',
  Quartermaster: 'Lowers market fees and improves crew morale stability.',
  Spy: 'Gathers orbital intel, reduces inspection risk, boosts Electronics.',
  Medic: 'Heals injured crew faster between jumps and during boarding actions.',
  Diplomat: 'Boosts faction reputation gains and parley/negotiation odds.',
  Marine: 'Dominates close-range boarding skirmishes and boosts Intimidate.',
};

export interface TalentDef {
  id: string;
  name: string;
  role: CrewRole | 'Any';
  type: 'Passive' | 'Combat';
  apCost?: number;
  description: string;
}

export const TALENTS: Record<string, TalentDef> = {
  evasive_burn: {
    id: 'evasive_burn',
    name: 'Evasive Burn',
    role: 'Pilot',
    type: 'Combat',
    apCost: 1,
    description: '+24% Evasion for 1 turn in space or boarding.',
  },
  target_lock: {
    id: 'target_lock',
    name: 'Target Lock',
    role: 'Gunner',
    type: 'Combat',
    apCost: 1,
    description: '+24% Accuracy and +22% Crit on next salvo.',
  },
  shield_surge: {
    id: 'shield_surge',
    name: 'Capacitor Surge',
    role: 'Engineer',
    type: 'Combat',
    apCost: 2,
    description: 'Restore 38 Shield / Armor energy immediately.',
  },
  damage_control: {
    id: 'damage_control',
    name: 'Damage Control',
    role: 'Engineer',
    type: 'Combat',
    apCost: 2,
    description: 'Emergency repair restoring 30 Hull / Unit HP.',
  },
  boarding_blitz: {
    id: 'boarding_blitz',
    name: 'Boarding Blitz',
    role: 'Marine',
    type: 'Combat',
    apCost: 2,
    description: 'Close-range breach strike dealing heavy bonus damage.',
  },
  haggle_protocol: {
    id: 'haggle_protocol',
    name: 'Haggle Protocol',
    role: 'Quartermaster',
    type: 'Passive',
    description: 'Improves buy/sell market margins by +4%.',
  },
  void_skim: {
    id: 'void_skim',
    name: 'Void Skim',
    role: 'Navigator',
    type: 'Passive',
    description: 'Reduces jump fuel consumption by 1 unit.',
  },
  shadow_ledger: {
    id: 'shadow_ledger',
    name: 'Shadow Ledger',
    role: 'Spy',
    type: 'Passive',
    description: 'Lowers contraband inspection detection chance.',
  },
  triage_stim: {
    id: 'triage_stim',
    name: 'Field Triage',
    role: 'Medic',
    type: 'Passive',
    description: 'Passively heals +8 Crew HP each warp week.',
  },
  charter_envoy: {
    id: 'charter_envoy',
    name: 'Charter Envoy',
    role: 'Diplomat',
    type: 'Passive',
    description: '+25% Faction Reputation earned from contracts and patrols.',
  },
};

export const CREW_TRAITS: {
  name: string;
  desc: string;
  statMod?: Partial<Record<'pilot' | 'gunnery' | 'tech' | 'command', number>>;
}[] = [
  { name: 'Void-Born', desc: '+2 Pilot, steady under hard burns', statMod: { pilot: 2 } },
  { name: 'Trigger Happy', desc: '+2 Gunnery, loves close salvos', statMod: { gunnery: 2 } },
  { name: 'Chrome-Wired', desc: '+2 Tech, neural deck specialist', statMod: { tech: 2 } },
  { name: 'Iron Will', desc: '+2 Command, resists morale shocks', statMod: { command: 2 } },
  { name: 'Smuggler Eye', desc: '+1 Tech & +1 Command in gray markets', statMod: { tech: 1, command: 1 } },
  { name: 'Ace Reflexes', desc: '+1 Pilot & +1 Gunnery under fire', statMod: { pilot: 1, gunnery: 1 } },
  { name: 'Veteran', desc: '+1 to all four primary attributes', statMod: { pilot: 1, gunnery: 1, tech: 1, command: 1 } },
];

export const FIRST_NAMES = [
  'Kaelen', 'Sora', 'Vex', 'Mirella', 'Dax', 'Nyx', 'Taro', 'Elena',
  'Zane', 'Rhea', 'Orin', 'Cassia', 'Juno', 'Kuro', 'Lyra', 'Soren',
  'Akira', 'Valen', 'Iona', 'Draven', 'Kira', 'Bram', 'Yuki', 'Corvus',
];

export const LAST_NAMES = [
  'Voss', 'Kurosawa', 'Mercer', 'Thorne', 'Vance', 'Sato', 'Kovacs',
  'Halcyon', 'Draco', 'Nakai', 'Reyes', 'Sterling', 'Zhukov', 'Solis',
  'Blackwood', 'Takahashi', 'Kestrel', 'Moreau', 'Ashford', 'Ren',
];

export const SYSTEM_NAMES = [
  'Neo-Veridia', 'Kurogane Prime', 'Helios Gate', 'Vespera IX',
  'Cinder Reach', 'Aether Spire', 'Cryo-Basin', 'Shatterbelt',
  'Nyx Drift', 'Tachyon Dock', 'Onyx Foundry', 'Solstice Hub',
  'Goliath Belt', 'Arcadia Rim', 'Pulse Harbor', 'Zephyr Core',
  'Obsidian Well', 'Kestrel Crossing', 'Mirage Station', 'Cobalt Array',
];
