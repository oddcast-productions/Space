import {
  COMMODITIES,
  CREW_ROLES,
  CREW_TRAITS,
  DEFAULT_WEAPONS,
  FACTION_TEMPLATES,
  FIRST_NAMES,
  GAME_ASSETS,
  LAST_NAMES,
  SHIP_HULLS,
  SHIP_UPGRADES,
  SYSTEM_NAMES,
  TALENTS,
} from './constants';
import { SeededRNG } from './rng';
import type {
  CombatantShip,
  Contract,
  ContractType,
  CrewMember,
  CrewRole,
  EconomyType,
  FactionId,
  FactionRelationState,
  FactionState,
  GameState,
  MarketListing,
  ShipSkillPools,
  StarSystem,
  SystemRumor,
} from './types';

const ECONOMIES: EconomyType[] = [
  'High-Tech',
  'Refinery',
  'Industrial',
  'Agricultural',
  'Mining',
  'Trade Hub',
  'Smuggler Haven',
  'Frontier',
];

const POPULATIONS = ['140K', '820K', '2.4M', '11.8M', '46.2M', '128M'];

export function createCrewMember(
  rng: SeededRNG,
  role: CrewRole,
  level = 1,
  isOfficer = false,
  customName?: string
): CrewMember {
  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(LAST_NAMES);
  const traitObj = rng.pick(CREW_TRAITS);

  const base = {
    pilot: 2 + rng.int(0, 3) + (role === 'Pilot' || role === 'Navigator' ? 3 : 0),
    gunnery: 2 + rng.int(0, 3) + (role === 'Gunner' || role === 'Marine' ? 3 : 0),
    tech: 2 + rng.int(0, 3) + (role === 'Engineer' || role === 'Spy' || role === 'Medic' ? 3 : 0),
    command: 2 + rng.int(0, 3) + (role === 'Captain' || role === 'Diplomat' || role === 'Quartermaster' ? 3 : 0),
  };

  if (traitObj.statMod) {
    base.pilot += traitObj.statMod.pilot ?? 0;
    base.gunnery += traitObj.statMod.gunnery ?? 0;
    base.tech += traitObj.statMod.tech ?? 0;
    base.command += traitObj.statMod.command ?? 0;
  }

  for (let l = 1; l < level; l++) {
    base.pilot += 1;
    base.gunnery += 1;
    base.tech += 1;
    base.command += 1;
  }

  const roleTalents = Object.values(TALENTS)
    .filter((t) => t.role === role)
    .map((t) => t.id);

  const talents = roleTalents.length > 0 ? [roleTalents[0]] : [];
  if (role === 'Captain') {
    talents.push('target_lock', 'evasive_burn', 'haggle_protocol');
  }

  const maxHp = 85 + level * 12 + base.command * 2;
  const salary = 45 + level * 22 + (isOfficer ? 35 : 0);

  return {
    id: `crew_${Math.floor(rng.next() * 1e9).toString(36)}`,
    name: customName ?? `${first} ${last}`,
    role,
    isOfficer: role === 'Captain' ? true : isOfficer,
    level,
    xp: 0,
    hp: maxHp,
    maxHp,
    morale: rng.int(76, 95),
    salary: role === 'Captain' ? 0 : salary,
    trait: traitObj.name,
    traitDesc: traitObj.desc,
    stats: base,
    talents,
    injuredWeeks: 0,
  };
}

export function generateMarketForSystem(
  rng: SeededRNG,
  economy: EconomyType,
  starportTier: number,
  rumor: SystemRumor
): Record<string, MarketListing> {
  const market: Record<string, MarketListing> = {};

  for (const c of COMMODITIES) {
    const isProduced = c.producedBy.includes(economy);
    const isConsumed = c.consumedBy.includes(economy);

    let mult = 0.94 + rng.next() * 0.14;
    let stock = rng.int(8, 28) + starportTier * 4;
    let demandLevel: MarketListing['demandLevel'] = 'Balanced';

    if (isProduced) {
      mult *= 0.62 + rng.next() * 0.14;
      stock += rng.int(22, 48);
      demandLevel = 'Surplus';
    } else if (isConsumed) {
      mult *= 1.32 + rng.next() * 0.24;
      stock = Math.max(2, Math.floor(stock * 0.45));
      demandLevel = 'High Demand';
    }

    if (economy === 'Trade Hub') {
      stock += 18;
      mult *= 0.96 + rng.next() * 0.1;
    }

    if (economy === 'Smuggler Haven' && c.legality === 'Contraband') {
      stock += 14;
      mult *= 0.78;
    }

    if (rumor === 'Trade Boom') {
      mult *= 1.18;
      stock += 10;
    } else if (rumor === 'Orbital Blockade') {
      mult *= 1.38;
      stock = Math.max(1, Math.floor(stock * 0.35));
      if (isConsumed) demandLevel = 'Shortage';
    } else if (rumor === 'Solar Storm') {
      mult *= 1.14;
      stock = Math.max(2, Math.floor(stock * 0.6));
    }

    market[c.id] = {
      commodityId: c.id,
      price: Math.max(18, Math.round(c.basePrice * mult)),
      stock,
      demandLevel,
    };
  }

  return market;
}

export function generateContractsForSystem(
  rng: SeededRNG,
  system: { id: string; name: string; factionId: FactionId },
  allSystems: StarSystem[],
  factions: Record<FactionId, FactionState>,
  week: number
): Contract[] {
  const others = allSystems.filter((s) => s.id !== system.id);
  if (others.length === 0) return [];

  const count = rng.int(2, 4);
  const contracts: Contract[] = [];
  const types: ContractType[] = [
    'Cargo Haul',
    'Bounty Hunt',
    'Diplomatic Envoy',
    'Blockade Run',
    'Recon Intel',
  ];

  for (let i = 0; i < count; i++) {
    const type = rng.pick(types);
    const targetSys = rng.pick(others);
    const issuerFaction = factions[system.factionId];
    const rivalIds = (Object.keys(factions) as FactionId[]).filter(
      (fid) => fid !== system.factionId
    );
    const targetFactionId = rng.pick(rivalIds);

    let title = '';
    let description = '';
    let rewardCredits = rng.int(1100, 2600);
    let rewardRep = rng.int(6, 14);
    let penaltyRep = 0;
    let commodityId: string | undefined;
    let quantity: number | undefined;

    if (type === 'Cargo Haul') {
      const c = rng.pick(COMMODITIES.filter((x) => x.legality !== 'Contraband'));
      commodityId = c.id;
      quantity = rng.int(5, 12);
      rewardCredits = Math.round(quantity * c.basePrice * 0.85 + 950);
      title = `Freight Charter: ${quantity}t ${c.name}`;
      description = `Deliver ${quantity} units of ${c.name} to ${targetSys.name} for ${issuerFaction.shortName} orbital logistics.`;
    } else if (type === 'Bounty Hunt') {
      rewardCredits = rng.int(2200, 3900);
      rewardRep = rng.int(10, 16);
      penaltyRep = 6;
      title = `Hunter Warrant near ${targetSys.name}`;
      description = `Intercept and destroy a hostile privateer operating in ${targetSys.name} orbit.`;
    } else if (type === 'Diplomatic Envoy') {
      rewardCredits = rng.int(1400, 2500);
      rewardRep = rng.int(10, 15);
      title = `Sealed Envoy to ${targetSys.name}`;
      description = `Transport ${issuerFaction.shortName} diplomatic encryption keys safely to ${targetSys.name}.`;
    } else if (type === 'Blockade Run') {
      rewardCredits = rng.int(2600, 4400);
      rewardRep = rng.int(12, 18);
      penaltyRep = 8;
      title = `Shadow Run: ${targetSys.name}`;
      description = `Slip past orbital customs and deliver unregistered hardware to ${targetSys.name}.`;
    } else {
      rewardCredits = rng.int(1750, 3100);
      rewardRep = rng.int(9, 14);
      penaltyRep = 5;
      title = `Deep Recon: ${targetSys.name}`;
      description = `Run orbital sensor sweeps in ${targetSys.name} against ${factions[targetFactionId].shortName} installations.`;
    }

    contracts.push({
      id: `ctr_${Math.floor(rng.next() * 1e9).toString(36)}`,
      title,
      type,
      issuerFactionId: system.factionId,
      targetFactionId: type === 'Recon Intel' || type === 'Bounty Hunt' ? targetFactionId : undefined,
      originSystemId: system.id,
      targetSystemId: targetSys.id,
      targetSystemName: targetSys.name,
      commodityId,
      quantity,
      rewardCredits,
      rewardRep,
      penaltyRep,
      expiresWeek: week + rng.int(8, 18),
      description,
      status: 'Available',
      progressStep: 0,
    });
  }

  return contracts;
}

export function generateInitialState(
  seedInput: string,
  captainNameInput = 'Captain Kaelen Voss',
  shipNameInput = 'Valkyrie-09',
  captainPortraitId = 'veteran'
): GameState {
  const seed = seedInput.trim() || 'NEON-77';
  const rng = new SeededRNG(seed);

  // 1. Initialize Factions
  const factions = {} as Record<FactionId, FactionState>;
  for (const tpl of FACTION_TEMPLATES) {
    factions[tpl.id] = {
      ...tpl,
      playerRep: tpl.id === 'aether' ? 12 : tpl.id === 'crimson' ? -4 : 4,
      permitTier: tpl.id === 'aether' ? 1 : 0,
      bounty: 0,
    };
  }

  // 2. Initialize Diplomacy Matrix
  const factionIds = FACTION_TEMPLATES.map((f) => f.id);
  const diplomacy = {} as Record<FactionId, Record<FactionId, FactionRelationState>>;
  for (const a of factionIds) {
    diplomacy[a] = {} as Record<FactionId, FactionRelationState>;
  }
  const relChoices: FactionRelationState[] = [
    'Trade Pact',
    'Neutral',
    'Neutral',
    'Rival',
    'Cold War',
    'Allied',
  ];
  for (let i = 0; i < factionIds.length; i++) {
    for (let j = i; j < factionIds.length; j++) {
      const a = factionIds[i];
      const b = factionIds[j];
      if (a === b) {
        diplomacy[a][b] = 'Allied';
      } else {
        let rel = rng.pick(relChoices);
        if ((a === 'aether' && b === 'crimson') || (a === 'crimson' && b === 'aether')) {
          rel = 'Cold War';
        }
        if ((a === 'aether' && b === 'helios') || (a === 'helios' && b === 'aether')) {
          rel = 'Trade Pact';
        }
        diplomacy[a][b] = rel;
        diplomacy[b][a] = rel;
      }
    }
  }

  // 3. Place 18 Systems with minimum spacing on a 1000x600 galactic canvas
  const names = rng.shuffle(SYSTEM_NAMES).slice(0, 18);
  const coords: { x: number; y: number }[] = [];
  for (let i = 0; i < names.length; i++) {
    let bestX = 500;
    let bestY = 300;
    for (let attempt = 0; attempt < 60; attempt++) {
      const cx = rng.int(85, 915);
      const cy = rng.int(75, 525);
      const tooClose = coords.some((c) => Math.hypot(c.x - cx, c.y - cy) < 128);
      if (!tooClose) {
        bestX = cx;
        bestY = cy;
        break;
      }
      bestX = cx;
      bestY = cy;
    }
    coords.push({ x: bestX, y: bestY });
  }

  const rawSystems: StarSystem[] = names.map((name, idx) => {
    const factionId = idx === 0 ? 'aether' : rng.pick(factionIds);
    const economy = idx === 0 ? 'Trade Hub' : rng.pick(ECONOMIES);
    const starportTier = idx === 0 ? 4 : rng.int(1, 5);
    const danger = idx === 0 ? 2 : rng.int(1, 9);
    const rumor: SystemRumor =
      idx === 0
        ? 'Stable'
        : rng.chance(0.4)
          ? rng.pick(['Trade Boom', 'Orbital Blockade', 'Pirate Surge', 'Solar Storm', 'Diplomatic Summit'])
          : 'Stable';

    const recruitPool: CrewMember[] = Array.from({ length: rng.int(2, 4) }, () =>
      createCrewMember(rng, rng.pick(CREW_ROLES), rng.int(1, 2), rng.chance(0.35))
    );

    return {
      id: `sys_${idx}`,
      name,
      x: coords[idx].x,
      y: coords[idx].y,
      factionId,
      economy,
      danger,
      starportTier,
      population: rng.pick(POPULATIONS),
      rumor,
      rumorTurnsLeft: rumor === 'Stable' ? 0 : rng.int(4, 10),
      neighbors: [],
      discovered: idx === 0,
      fuelPrice: Math.max(14, 24 - (economy === 'Refinery' ? 7 : 0) + rng.int(-3, 5)),
      repairCostPerHp: Math.max(12, 22 - starportTier * 2),
      market: generateMarketForSystem(rng, economy, starportTier, rumor),
      recruitPool,
      contracts: [],
      lastVisitedWeek: idx === 0 ? 1 : 0,
    };
  });

  // 4. Connect Warp Lanes via Prim's MST + extra nearby edges
  const connected = new Set<number>([0]);
  while (connected.size < rawSystems.length) {
    let bestA = -1;
    let bestB = -1;
    let bestDist = Infinity;
    for (const a of connected) {
      for (let b = 0; b < rawSystems.length; b++) {
        if (connected.has(b)) continue;
        const d = Math.hypot(rawSystems[a].x - rawSystems[b].x, rawSystems[a].y - rawSystems[b].y);
        if (d < bestDist) {
          bestDist = d;
          bestA = a;
          bestB = b;
        }
      }
    }
    if (bestA >= 0 && bestB >= 0) {
      rawSystems[bestA].neighbors.push(rawSystems[bestB].id);
      rawSystems[bestB].neighbors.push(rawSystems[bestA].id);
      connected.add(bestB);
    }
  }

  // Add shortcut lanes so there are trade loops
  for (let i = 0; i < rawSystems.length; i++) {
    const sorted = rawSystems
      .map((s, j) => ({
        j,
        d: Math.hypot(s.x - rawSystems[i].x, s.y - rawSystems[i].y),
      }))
      .filter((item) => item.j !== i)
      .sort((a, b) => a.d - b.d);

    for (let k = 0; k < Math.min(3, sorted.length); k++) {
      const target = rawSystems[sorted[k].j];
      if (
        sorted[k].d < 250 &&
        rawSystems[i].neighbors.length < 4 &&
        target.neighbors.length < 4 &&
        !rawSystems[i].neighbors.includes(target.id)
      ) {
        rawSystems[i].neighbors.push(target.id);
        target.neighbors.push(rawSystems[i].id);
      }
    }
  }

  // Reveal neighbors of starting system
  for (const nid of rawSystems[0].neighbors) {
    const ns = rawSystems.find((s) => s.id === nid);
    if (ns) ns.discovered = true;
  }

  // Generate initial contracts
  for (const sys of rawSystems) {
    sys.contracts = generateContractsForSystem(rng, sys, rawSystems, factions, 1);
  }

  const systems: Record<string, StarSystem> = {};
  const systemOrder: string[] = [];
  for (const sys of rawSystems) {
    systems[sys.id] = sys;
    systemOrder.push(sys.id);
  }

  // 5. Starter Ship & Crew
  const starterHull = SHIP_HULLS[0];
  const startingCrew: CrewMember[] = [
    createCrewMember(rng, 'Captain', 2, true, captainNameInput.trim() || 'Captain Kaelen Voss'),
    createCrewMember(rng, 'Pilot', 1, true),
    createCrewMember(rng, 'Gunner', 1, true),
    createCrewMember(rng, 'Engineer', 1, true),
    createCrewMember(rng, 'Navigator', 1, false),
    createCrewMember(rng, 'Quartermaster', 1, false),
  ];

  return {
    screen: 'TITLE',
    seed,
    week: 1,
    credits: 4800,
    captainName: captainNameInput.trim() || 'Captain Kaelen Voss',
    captainPortraitId,
    ship: {
      name: shipNameInput.trim() || 'Valkyrie-09',
      hullId: starterHull.id,
      className: starterHull.className,
      hull: starterHull.maxHull,
      maxHull: starterHull.maxHull,
      armor: starterHull.armor,
      shields: starterHull.maxShields,
      maxShields: starterHull.maxShields,
      fuel: starterHull.maxFuel,
      maxFuel: starterHull.maxFuel,
      maxCargo: starterHull.maxCargo,
      maxCrew: starterHull.maxCrew,
      maxOfficers: starterHull.maxOfficers,
      baseAp: starterHull.baseAp,
      installedUpgrades: [],
      weapons: [
        DEFAULT_WEAPONS.pulse_autocannon,
        DEFAULT_WEAPONS.arc_railgun,
      ],
    },
    crew: startingCrew,
    cargo: [
      { commodityId: 'synth_food', quantity: 6, avgCost: 78 },
      { commodityId: 'refined_alloys', quantity: 4, avgCost: 215 },
    ],
    currentSystemId: rawSystems[0].id,
    systems,
    systemOrder,
    factions,
    diplomacy,
    activeContracts: [],
    logs: [
      {
        id: 'log_init',
        week: 1,
        category: 'System',
        message: `Commissioned ${shipNameInput.trim() || 'Valkyrie-09'} at ${rawSystems[0].name}. Void Ledger synced.`,
      },
    ],
    pendingEncounter: null,
    combat: null,
    stats: {
      jumpsMade: 0,
      tradesCompleted: 0,
      battlesWon: 0,
      contractsCompleted: 0,
      creditsEarned: 0,
    },
  };
}

export function computeSkillPools(state: GameState): ShipSkillPools {
  const pools: ShipSkillPools = {
    piloting: 0,
    electronics: 0,
    gunnery: 0,
    navigation: 0,
    engineering: 0,
    command: 0,
    negotiate: 0,
    intimidate: 0,
  };

  for (const member of state.crew) {
    const moraleFactor = member.morale < 35 ? 0.6 : member.morale >= 80 ? 1.15 : 1.0;
    const injuryFactor = member.injuredWeeks > 0 ? 0.5 : 1.0;
    const mult = moraleFactor * injuryFactor;

    if (member.role === 'Captain') {
      pools.piloting += Math.round(member.stats.pilot * 0.8 * mult);
      pools.gunnery += Math.round(member.stats.gunnery * 0.8 * mult);
      pools.electronics += Math.round(member.stats.tech * 0.8 * mult);
      pools.command += Math.round(member.stats.command * 1.4 * mult);
      pools.negotiate += Math.round(member.stats.command * 1.1 * mult);
      pools.intimidate += Math.round(member.stats.gunnery * 0.7 * mult);
    } else if (member.role === 'Pilot') {
      pools.piloting += Math.round(member.stats.pilot * 1.5 * mult);
    } else if (member.role === 'Navigator') {
      pools.navigation += Math.round((member.stats.pilot + member.stats.tech * 0.6) * mult);
    } else if (member.role === 'Gunner') {
      pools.gunnery += Math.round(member.stats.gunnery * 1.5 * mult);
    } else if (member.role === 'Engineer') {
      pools.engineering += Math.round(member.stats.tech * 1.5 * mult);
    } else if (member.role === 'Quartermaster') {
      pools.negotiate += Math.round(member.stats.command * 1.2 * mult);
      pools.command += Math.round(member.stats.command * 0.6 * mult);
    } else if (member.role === 'Spy') {
      pools.electronics += Math.round(member.stats.tech * 1.4 * mult);
    } else if (member.role === 'Diplomat') {
      pools.negotiate += Math.round(member.stats.command * 1.5 * mult);
    } else if (member.role === 'Marine') {
      pools.intimidate += Math.round(member.stats.gunnery * 1.3 * mult);
    } else if (member.role === 'Medic') {
      pools.engineering += Math.round(member.stats.tech * 0.7 * mult);
      pools.command += Math.round(member.stats.command * 0.6 * mult);
    }
  }

  for (const upgId of state.ship.installedUpgrades) {
    const u = SHIP_UPGRADES.find((x) => x.id === upgId);
    if (u?.pilotBonus) pools.piloting += u.pilotBonus;
  }

  return pools;
}

export function generateEnemyShip(
  rng: SeededRNG,
  danger: number,
  factionId: FactionId | 'pirate',
  titleOverride?: string
): CombatantShip {
  const isLeviathan =
    !titleOverride &&
    ((factionId === 'pirate' && danger >= 6) || (danger >= 5 && rng.chance(0.28)));

  const tierScale = (1 + danger * 0.12) * (isLeviathan ? 1.24 : 1);
  const maxHull = Math.round(105 * tierScale);
  const maxShields = Math.round(45 * tierScale);
  const armor = Math.round((5 + danger * 1.2) + (isLeviathan ? 6 : 0));

  const shipTitles =
    factionId === 'pirate'
      ? ['Void Reaver', 'Neon Fang', 'Crimson Jackal', 'Rust Viper', 'Ash Corsair']
      : ['Sector Cutter', 'Vanguard Corvette', 'Enforcer Gunship', 'Orbital Interceptor'];

  const leviathanTitles = ['Nyx-9 Void Leviathan', 'Blighted Maw', 'Gorgon-IX Dreadnought'];

  const weapons = [
    {
      ...DEFAULT_WEAPONS.pulse_autocannon,
      damageMin: Math.round(12 * tierScale),
      damageMax: Math.round(19 * tierScale),
    },
    {
      ...DEFAULT_WEAPONS.arc_railgun,
      damageMin: Math.round(16 * tierScale),
      damageMax: Math.round(25 * tierScale),
    },
  ];
  if (danger >= 5 || isLeviathan) {
    weapons.push({
      ...(isLeviathan ? DEFAULT_WEAPONS.heavy_plasma : DEFAULT_WEAPONS.viper_torpedo),
      damageMin: Math.round(22 * tierScale),
      damageMax: Math.round(33 * tierScale),
    });
  }

  return {
    name: titleOverride ?? (isLeviathan ? rng.pick(leviathanTitles) : rng.pick(shipTitles)),
    className: isLeviathan
      ? 'Biomech Dreadnought'
      : danger >= 7
        ? 'Heavy Raider Frigate'
        : danger >= 4
          ? 'Strike Corvette'
          : 'Light Scout',
    factionId,
    shipVariant: isLeviathan
      ? 'void_leviathan'
      : factionId === 'pirate'
        ? 'pirate_raider'
        : 'patrol_cutter',
    hull: maxHull,
    maxHull,
    armor,
    shields: maxShields,
    maxShields,
    crewMorale: 82,
    ap: danger >= 7 || isLeviathan ? 4 : 3,
    maxAp: danger >= 7 || isLeviathan ? 4 : 3,
    evasionMod: 0,
    accuracyMod: 0,
    weapons,
    imageUrl: isLeviathan ? GAME_ASSETS.voidLeviathan : GAME_ASSETS.enemyRaider,
    isEnemy: true,
    lootCredits: Math.round((480 + danger * 220 + rng.int(80, 320)) * (isLeviathan ? 1.55 : 1)),
    xpReward: Math.round((70 + danger * 25) * (isLeviathan ? 1.5 : 1)),
    repDeltaOnKill: factionId === 'pirate' ? (isLeviathan ? 10 : 5) : -12,
  };
}
