import { COMMODITIES, SHIP_HULLS, SHIP_UPGRADES } from './constants';
import {
  computeSkillPools,
  createCrewMember,
  generateContractsForSystem,
  generateEnemyShip,
  generateMarketForSystem,
} from './generator';
import { SeededRNG } from './rng';
import { createTacticalCombatState } from './tacticalCombat';
import type {
  AnomalyVariant,
  CombatState,
  CombatantShip,
  Contract,
  FactionId,
  FactionRelationState,
  GameState,
  LogEntry,
  PendingEncounter,
  SystemRumor,
} from './types';

export function getUsedCargo(state: GameState): number {
  return state.cargo.reduce((acc, c) => acc + c.quantity, 0);
}

export function getWeeklyCrewUpkeep(state: GameState): number {
  return state.crew.reduce((acc, m) => acc + m.salary, 0);
}

export function getRepRankTitle(rep: number): string {
  if (rep <= -40) return 'Kill-on-Sight';
  if (rep <= -10) return 'Hostile';
  if (rep < 10) return 'Outsider';
  if (rep < 30) return 'Contact';
  if (rep < 55) return 'Chartered Agent';
  if (rep < 80) return 'Trusted Envoy';
  return 'High Councilor';
}

export function hasTalent(state: GameState, talentId: string): boolean {
  return state.crew.some((m) => m.hp > 0 && m.talents.includes(talentId));
}

export function addLog(
  state: GameState,
  category: LogEntry['category'],
  message: string
): LogEntry[] {
  const entry: LogEntry = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    week: state.week,
    category,
    message,
  };
  return [entry, ...state.logs].slice(0, 80);
}

export function getTradeMarginFactor(state: GameState, factionId: FactionId): {
  buyMult: number;
  sellMult: number;
} {
  const pools = computeSkillPools(state);
  const rep = state.factions[factionId].playerRep;
  const haggleBonus = hasTalent(state, 'haggle_protocol') ? 0.04 : 0;
  const negBonus = Math.min(0.12, pools.negotiate * 0.004);
  const repBonus = Math.max(-0.1, Math.min(0.1, rep * 0.0012));

  return {
    buyMult: Math.max(0.75, 1 - haggleBonus - negBonus - repBonus),
    sellMult: Math.min(1.25, 1 + haggleBonus + negBonus + repBonus),
  };
}

export function getJumpFuelCost(state: GameState): number {
  const hasVoidSkim = hasTalent(state, 'void_skim');
  return hasVoidSkim ? 7 : 8;
}

export function awardCrewXp(state: GameState, amount: number): GameState {
  const updatedCrew = state.crew.map((member) => {
    let xp = member.xp + amount;
    let level = member.level;
    let maxHp = member.maxHp;
    let hp = member.hp;
    const stats = { ...member.stats };

    while (xp >= level * 100) {
      xp -= level * 100;
      level += 1;
      maxHp += 10;
      hp = Math.min(maxHp, hp + 10);
      if (member.role === 'Pilot' || member.role === 'Navigator') stats.pilot += 1;
      else if (member.role === 'Gunner' || member.role === 'Marine') stats.gunnery += 1;
      else if (member.role === 'Engineer' || member.role === 'Spy' || member.role === 'Medic') stats.tech += 1;
      else stats.command += 1;
    }

    return { ...member, xp, level, maxHp, hp, stats };
  });

  return { ...state, crew: updatedCrew };
}

export function buyCommodity(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  const sys = state.systems[state.currentSystemId];
  const listing = sys.market[commodityId];
  const comDef = COMMODITIES.find((c) => c.id === commodityId);
  if (!listing || !comDef || qty <= 0) return state;

  const faction = state.factions[sys.factionId];
  if (comDef.minPermitTier > faction.permitTier && sys.economy !== 'Smuggler Haven') {
    return state;
  }

  const { buyMult } = getTradeMarginFactor(state, sys.factionId);
  const unitPrice = Math.max(10, Math.round(listing.price * buyMult));
  const freeSpace = state.ship.maxCargo - getUsedCargo(state);
  const actualQty = Math.min(qty, listing.stock, freeSpace);
  const totalCost = actualQty * unitPrice;

  if (actualQty <= 0 || state.credits < totalCost) return state;

  const existing = state.cargo.find((c) => c.commodityId === commodityId);
  const nextCargo = existing
    ? state.cargo.map((c) =>
        c.commodityId === commodityId
          ? {
              commodityId,
              quantity: c.quantity + actualQty,
              avgCost: Math.round(
                (c.avgCost * c.quantity + totalCost) / (c.quantity + actualQty)
              ),
            }
          : c
      )
    : [...state.cargo, { commodityId, quantity: actualQty, avgCost: unitPrice }];

  const nextSys = {
    ...sys,
    market: {
      ...sys.market,
      [commodityId]: {
        ...listing,
        stock: listing.stock - actualQty,
      },
    },
  };

  return {
    ...state,
    credits: state.credits - totalCost,
    cargo: nextCargo,
    systems: { ...state.systems, [sys.id]: nextSys },
    logs: addLog(state, 'Trade', `Bought ${actualQty}t ${comDef.name} at ${unitPrice} cr/t.`),
  };
}

export function sellCommodity(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  const sys = state.systems[state.currentSystemId];
  const listing = sys.market[commodityId];
  const comDef = COMMODITIES.find((c) => c.id === commodityId);
  const held = state.cargo.find((c) => c.commodityId === commodityId);
  if (!listing || !comDef || !held || qty <= 0) return state;

  const { sellMult } = getTradeMarginFactor(state, sys.factionId);
  const unitPrice = Math.max(10, Math.round(listing.price * sellMult));
  const actualQty = Math.min(qty, held.quantity);
  const revenue = actualQty * unitPrice;

  const nextCargo = state.cargo
    .map((c) =>
      c.commodityId === commodityId ? { ...c, quantity: c.quantity - actualQty } : c
    )
    .filter((c) => c.quantity > 0);

  const nextSys = {
    ...sys,
    market: {
      ...sys.market,
      [commodityId]: {
        ...listing,
        stock: listing.stock + actualQty,
      },
    },
  };

  return {
    ...state,
    credits: state.credits + revenue,
    cargo: nextCargo,
    systems: { ...state.systems, [sys.id]: nextSys },
    stats: {
      ...state.stats,
      tradesCompleted: state.stats.tradesCompleted + 1,
      creditsEarned: state.stats.creditsEarned + revenue,
    },
    logs: addLog(state, 'Trade', `Sold ${actualQty}t ${comDef.name} for ${revenue.toLocaleString()} cr.`),
  };
}

export function advanceWeekAndSimulateGalaxy(state: GameState, weeks = 1): GameState {
  const rng = new SeededRNG(`${state.seed}_w_${state.week + weeks}`);
  let nextState = { ...state, week: state.week + weeks };

  // Crew salary upkeep & triage recovery
  const upkeep = getWeeklyCrewUpkeep(nextState) * weeks;
  const hasMedic = hasTalent(nextState, 'triage_stim');
  let paidUpkeep = upkeep;
  let moraleDelta = 0;

  if (nextState.credits >= upkeep) {
    nextState.credits -= upkeep;
  } else {
    paidUpkeep = nextState.credits;
    nextState.credits = 0;
    moraleDelta = -8;
  }

  nextState.crew = nextState.crew.map((m) => ({
    ...m,
    hp: Math.min(m.maxHp, m.hp + (hasMedic ? 10 : 4) * weeks),
    injuredWeeks: Math.max(0, m.injuredWeeks - weeks),
    morale: Math.max(15, Math.min(100, m.morale + moraleDelta + (paidUpkeep > 0 ? 1 : 0))),
  }));

  // Expire overdue contracts
  const keptContracts: Contract[] = [];
  let nextFactions = { ...nextState.factions };
  let logs = nextState.logs;

  for (const c of nextState.activeContracts) {
    if (nextState.week > c.expiresWeek) {
      const f = nextFactions[c.issuerFactionId];
      nextFactions = {
        ...nextFactions,
        [c.issuerFactionId]: {
          ...f,
          playerRep: Math.max(-100, f.playerRep - 6),
        },
      };
      logs = addLog(
        { ...nextState, logs },
        'Politics',
        `Contract "${c.title}" expired (-6 ${f.shortName} Rep).`
      );
    } else {
      keptContracts.push(c);
    }
  }

  // Dynamic Faction Politics shift every 6 weeks
  let nextDiplomacy = { ...nextState.diplomacy };
  if (nextState.week % 6 === 0) {
    const fids = Object.keys(nextFactions) as FactionId[];
    const a = rng.pick(fids);
    const b = rng.pick(fids.filter((x) => x !== a));
    const currentRel = nextDiplomacy[a][b];
    const relOrder: FactionRelationState[] = [
      'Allied',
      'Trade Pact',
      'Neutral',
      'Rival',
      'Cold War',
      'Solar War',
    ];
    const idx = relOrder.indexOf(currentRel);
    const shift = rng.chance(0.55) ? 1 : -1;
    const newRel = relOrder[Math.max(0, Math.min(relOrder.length - 1, idx + shift))];
    if (newRel !== currentRel) {
      nextDiplomacy = {
        ...nextDiplomacy,
        [a]: { ...nextDiplomacy[a], [b]: newRel },
        [b]: { ...nextDiplomacy[b], [a]: newRel },
      };
      logs = addLog(
        { ...nextState, logs },
        'Politics',
        `${nextFactions[a].shortName} and ${nextFactions[b].shortName} shifted relations to ${newRel}.`
      );
    }
  }

  // Update system rumors occasionally
  const nextSystems = { ...nextState.systems };
  for (const sid of nextState.systemOrder) {
    const sys = nextSystems[sid];
    if (sys.rumorTurnsLeft > 0) {
      const rem = sys.rumorTurnsLeft - weeks;
      if (rem <= 0) {
        nextSystems[sid] = {
          ...sys,
          rumor: 'Stable',
          rumorTurnsLeft: 0,
          market: generateMarketForSystem(rng, sys.economy, sys.starportTier, 'Stable'),
        };
      } else {
        nextSystems[sid] = { ...sys, rumorTurnsLeft: rem };
      }
    } else if (rng.chance(0.06)) {
      const newRumor: SystemRumor = rng.pick([
        'Trade Boom',
        'Orbital Blockade',
        'Pirate Surge',
        'Solar Storm',
        'Diplomatic Summit',
      ]);
      nextSystems[sid] = {
        ...sys,
        rumor: newRumor,
        rumorTurnsLeft: rng.int(4, 9),
        market: generateMarketForSystem(rng, sys.economy, sys.starportTier, newRumor),
      };
    }
  }

  // Recharge shields to max on week tick outside combat
  nextState = {
    ...nextState,
    factions: nextFactions,
    diplomacy: nextDiplomacy,
    activeContracts: keptContracts,
    systems: nextSystems,
    ship: {
      ...nextState.ship,
      shields: nextState.ship.maxShields,
    },
    logs,
  };

  if (moraleDelta < 0) {
    nextState.logs = addLog(
      nextState,
      'Crew',
      `Short on payroll (${upkeep} cr due). Crew morale dropped.`
    );
  }

  return nextState;
}

export function buildPendingEncounter(
  state: GameState,
  type: PendingEncounter['type'],
  forcedFactionId?: FactionId | 'pirate',
  contractId?: string
): PendingEncounter {
  const sys = state.systems[state.currentSystemId];
  const rng = new SeededRNG(`${state.seed}_enc_${state.week}_${Math.random()}`);
  const factionId = forcedFactionId ?? (type === 'Pirate Ambush' || type === 'Merchant Distress' ? 'pirate' : sys.factionId);
  const dangerMod = Math.max(1, Math.min(10, sys.danger + Math.floor(state.stats.jumpsMade / 10)));
  const enemyShip = generateEnemyShip(rng, dangerMod, factionId);

  const contrabandHeld = state.cargo.some((c) => {
    const def = COMMODITIES.find((x) => x.id === c.commodityId);
    return def?.legality === 'Contraband' && c.quantity > 0;
  });

  if (type === 'Faction Inspection') {
    const fName = factionId === 'pirate' ? 'Corsairs' : state.factions[factionId].name;
    return {
      id: `enc_${Date.now()}`,
      type,
      title: `${fName} Customs Patrol`,
      description: contrabandHeld
        ? `A ${fName} cutter hails your bridge for a cargo scan. Your hold contains unindexed contraband!`
        : `A ${fName} patrol cruiser sweeps your transponder and demands a routine hold inspection.`,
      factionId,
      enemyShip,
      bribeCost: 420 + sys.danger * 60,
      canParley: true,
      canEvade: true,
      inspectionContrabandFound: contrabandHeld,
      contractId,
    };
  }

  if (type === 'Void Salvage') {
    const wreckPool = [
      'Shattered Bulk Freighter',
      'Cryo-Drifted Navy Corvette',
      'Orbital Relay Hulk',
      'Abandoned Smuggler Barge',
    ];
    const salvageCredEstimate = 420 + sys.danger * 115 + rng.int(80, 260);
    const lootOptions = COMMODITIES.filter((c) => c.id !== 'synth_food');
    const lootDef = rng.pick(lootOptions);
    const salvageLootQty = rng.int(3, 8);
    return {
      id: `enc_${Date.now()}`,
      type,
      title: `Derelict Signal: ${rng.pick(wreckPool)}`,
      description: `Long-range grav-sensors detect a cold, unpowered hull tumbling along the ${sys.name} warp eddy. Reactor telemetry flickers intermittently—rich salvage awaits, though unexploded ordnance or scavengers may linger inside.`,
      factionId: sys.factionId,
      enemyShip,
      bribeCost: 0,
      canParley: false,
      canEvade: false,
      salvageCredEstimate,
      salvageLootCommodityId: lootDef.id,
      salvageLootQty,
      contractId,
    };
  }

  if (type === 'Cosmic Anomaly') {
    const variants: AnomalyVariant[] = ['Tachyon Rift', 'Solar Corona', 'Precursor Beacon'];
    const anomalyType = rng.pick(variants);
    const descByVariant: Record<AnomalyVariant, string> = {
      'Tachyon Rift':
        'A shimmering purple subspace shear cuts across your navigation corridor. Skilled helm control can surf the wake for extra jump fuel, or science teams can siphon exotic particles.',
      'Solar Corona':
        'Violent plasma eddies erupt from a nearby flare star, charging the lane with superheated ions. Engineering can harvest rare plasma isotopes if shields hold.',
      'Precursor Beacon':
        'An ancient resonant obelisk broadcasts encrypted harmonic pulses along the dark lane. Electronics officers can crack its vault telemetry—or steer wide of its radiation cone.',
    };
    return {
      id: `enc_${Date.now()}`,
      type,
      title: `Warp Anomaly: ${anomalyType}`,
      description: descByVariant[anomalyType],
      factionId: sys.factionId,
      enemyShip,
      bribeCost: 0,
      canParley: false,
      canEvade: false,
      anomalyType,
      contractId,
    };
  }

  if (type === 'Rogue Trader') {
    const rareGoods = COMMODITIES.filter(
      (c) => c.legality !== 'Legal' || c.basePrice >= 230
    );
    const offerCom = rng.pick(rareGoods);
    const discountPct = rng.int(30, 45);
    const unitPrice = Math.max(40, Math.round(offerCom.basePrice * (1 - discountPct / 100)));
    const maxQty = rng.int(6, 16);
    return {
      id: `enc_${Date.now()}`,
      type,
      title: 'Shadow-Lane Merchant Rig',
      description: `An unmarked blockade-runner drops cloak beside your flight vector, flashing black-market clearance codes. The captain offers surplus ${offerCom.name} at ${discountPct}% below exchange value—and buys off-ledger cargo at a 25% premium.`,
      factionId: 'vespera',
      enemyShip,
      bribeCost: 0,
      canParley: false,
      canEvade: false,
      traderOffer: {
        commodityId: offerCom.id,
        commodityName: offerCom.name,
        unitPrice,
        maxQty,
        discountPct,
        isContraband: offerCom.legality === 'Contraband',
      },
      contractId,
    };
  }

  if (type === 'Merchant Distress') {
    const escortFaction = sys.factionId;
    const fName = state.factions[escortFaction].shortName;
    const distressRewardCredits = 520 + sys.danger * 95;
    const boostedEnemy = {
      ...enemyShip,
      lootCredits: enemyShip.lootCredits + distressRewardCredits,
    };
    return {
      id: `enc_${Date.now()}`,
      type,
      title: `${fName} Convoy Distress Call`,
      description: `An urgent SOS breaks over sub-ether—a ${boostedEnemy.name} corsair is closing fast on a crippled ${fName} freighter. Drive off the raider or jam their targeting array to earn a ${distressRewardCredits.toLocaleString()} cr escort bounty.`,
      factionId: 'pirate',
      enemyShip: boostedEnemy,
      bribeCost: 500,
      canParley: false,
      canEvade: true,
      distressRewardCredits,
      contractId,
    };
  }

  if (type === 'Rival Privateer') {
    const fName = factionId === 'pirate' ? 'Freeport Corsair' : state.factions[factionId].name;
    return {
      id: `enc_${Date.now()}`,
      type,
      title: `${fName} Hunter-Killer`,
      description: `A ${fName} privateer decloaks off your port bow with weapon ports hot, citing an active sector hostility warrant!`,
      factionId,
      enemyShip,
      bribeCost: 620 + sys.danger * 95,
      canParley: true,
      canEvade: true,
      contractId,
    };
  }

  return {
    id: `enc_${Date.now()}`,
    type,
    title: `${enemyShip.name} Intercepts Warp Exit`,
    description: `Hostile weapon locks flare across your sensor array as ${enemyShip.name} cuts across your lane!`,
    factionId,
    enemyShip,
    bribeCost: 550 + sys.danger * 90,
    canParley: factionId !== 'pirate' || state.factions.crimson.playerRep >= 10,
    canEvade: true,
    contractId,
  };
}

export function warpToSystem(state: GameState, targetId: string): GameState {
  const currentSys = state.systems[state.currentSystemId];
  const targetSys = state.systems[targetId];
  if (!targetSys || !currentSys.neighbors.includes(targetId)) return state;

  const fuelCost = getJumpFuelCost(state);
  if (state.ship.fuel < fuelCost) {
    return {
      ...state,
      logs: addLog(state, 'Travel', `Insufficient fuel (${fuelCost} required) to jump to ${targetSys.name}.`),
    };
  }

  const rng = new SeededRNG(`${state.seed}_jump_${state.week}_${targetId}`);

  // Reveal target and its immediate neighbors
  const updatedSystems = { ...state.systems };
  updatedSystems[targetId] = {
    ...targetSys,
    discovered: true,
    lastVisitedWeek: state.week + 1,
    recruitPool:
      targetSys.recruitPool.length === 0
        ? [createCrewMember(rng, 'Pilot', 1, false), createCrewMember(rng, 'Gunner', 1, false)]
        : targetSys.recruitPool,
    contracts:
      targetSys.contracts.length === 0
        ? generateContractsForSystem(
            rng,
            targetSys,
            Object.values(updatedSystems),
            state.factions,
            state.week + 1
          )
        : targetSys.contracts,
  };
  for (const nid of targetSys.neighbors) {
    if (updatedSystems[nid]) {
      updatedSystems[nid] = { ...updatedSystems[nid], discovered: true };
    }
  }

  let nextState: GameState = {
    ...state,
    currentSystemId: targetId,
    systems: updatedSystems,
    ship: {
      ...state.ship,
      fuel: state.ship.fuel - fuelCost,
    },
    stats: {
      ...state.stats,
      jumpsMade: state.stats.jumpsMade + 1,
    },
    logs: addLog(state, 'Travel', `Warped to ${targetSys.name} (${targetSys.economy}).`),
  };

  nextState = advanceWeekAndSimulateGalaxy(nextState, 1);

  // Check automatic completion of Diplomatic Envoy or Blockade Run contracts at arrival
  const completedIds: string[] = [];
  let rewardCreds = 0;
  let updatedFactions = { ...nextState.factions };

  const updatedContracts = nextState.activeContracts.map((c) => {
    if (
      c.targetSystemId === targetId &&
      (c.type === 'Diplomatic Envoy' || c.type === 'Blockade Run')
    ) {
      completedIds.push(c.id);
      rewardCreds += c.rewardCredits;
      const f = updatedFactions[c.issuerFactionId];
      const bonusRep = hasTalent(nextState, 'charter_envoy')
        ? Math.ceil(c.rewardRep * 1.25)
        : c.rewardRep;
      updatedFactions = {
        ...updatedFactions,
        [c.issuerFactionId]: {
          ...f,
          playerRep: Math.min(100, f.playerRep + bonusRep),
        },
      };
      nextState.logs = addLog(
        nextState,
        'Politics',
        `Completed "${c.title}": +${c.rewardCredits.toLocaleString()} cr, +${bonusRep} ${f.shortName} Rep.`
      );
      return { ...c, status: 'Completed' as const };
    }
    return c;
  });

  if (completedIds.length > 0) {
    nextState = {
      ...nextState,
      credits: nextState.credits + rewardCreds,
      factions: updatedFactions,
      activeContracts: updatedContracts.filter((c) => c.status !== 'Completed'),
      stats: {
        ...nextState.stats,
        contractsCompleted: nextState.stats.contractsCompleted + completedIds.length,
        creditsEarned: nextState.stats.creditsEarned + rewardCreds,
      },
    };
    nextState = awardCrewXp(nextState, 60 * completedIds.length);
  }

  // Frequent (~75%) Warp-Lane Event Roll
  const destFaction = nextState.factions[targetSys.factionId];
  const hasBountyOrHostile = destFaction.playerRep <= -15 || destFaction.bounty > 0;
  const shadowDiscount = hasTalent(nextState, 'shadow_ledger') ? 0.65 : 1;

  if (rng.chance(0.75)) {
    const roll = rng.int(1, 100);
    if (hasBountyOrHostile && rng.chance(0.45 * shadowDiscount)) {
      const hostileType = destFaction.playerRep <= -35 ? 'Rival Privateer' : 'Faction Inspection';
      nextState.pendingEncounter = buildPendingEncounter(nextState, hostileType, targetSys.factionId);
    } else if (roll <= 20 + (targetSys.rumor === 'Pirate Surge' ? 12 : 0)) {
      nextState.pendingEncounter = buildPendingEncounter(nextState, 'Pirate Ambush', 'pirate');
    } else if (roll <= 42) {
      nextState.pendingEncounter = buildPendingEncounter(nextState, 'Void Salvage', targetSys.factionId);
    } else if (roll <= 62) {
      nextState.pendingEncounter = buildPendingEncounter(nextState, 'Cosmic Anomaly', targetSys.factionId);
    } else if (roll <= 78) {
      nextState.pendingEncounter = buildPendingEncounter(nextState, 'Rogue Trader', 'vespera');
    } else if (roll <= 91) {
      nextState.pendingEncounter = buildPendingEncounter(nextState, 'Merchant Distress', 'pirate');
    } else {
      nextState.pendingEncounter = buildPendingEncounter(
        nextState,
        'Faction Inspection',
        targetSys.factionId
      );
    }
  }

  return nextState;
}

export function startCombatFromEncounter(
  state: GameState,
  enemy: CombatantShip,
  reason: string,
  contractId?: string
): CombatState {
  return createTacticalCombatState(state, enemy, reason, contractId);
}

export function finalizeCombatOutcome(state: GameState): GameState {
  const combat = state.combat;
  if (!combat) return state;

  let nextState: GameState = { ...state, combat: null };

  if (
    (combat.outcome === 'victory' || combat.outcome === 'captured') &&
    combat.lootSalvaged
  ) {
    const loot = combat.lootSalvaged;
    nextState.credits += loot.credits;
    nextState.stats = {
      ...nextState.stats,
      battlesWon: nextState.stats.battlesWon + 1,
      creditsEarned: nextState.stats.creditsEarned + loot.credits,
    };

    if (loot.cargoId && loot.cargoQty) {
      const free = nextState.ship.maxCargo - getUsedCargo(nextState);
      const take = Math.min(free, loot.cargoQty);
      if (take > 0) {
        const existing = nextState.cargo.find((c) => c.commodityId === loot.cargoId);
        nextState.cargo = existing
          ? nextState.cargo.map((c) =>
              c.commodityId === loot.cargoId ? { ...c, quantity: c.quantity + take } : c
            )
          : [...nextState.cargo, { commodityId: loot.cargoId, quantity: take, avgCost: 0 }];
      }
    }

    if (combat.enemy.factionId !== 'pirate' && combat.enemy.factionId !== 'xeno') {
      const f = nextState.factions[combat.enemy.factionId];
      nextState.factions = {
        ...nextState.factions,
        [combat.enemy.factionId]: {
          ...f,
          playerRep: Math.max(-100, f.playerRep + combat.enemy.repDeltaOnKill),
        },
      };
    } else {
      const sysFaction = nextState.systems[nextState.currentSystemId].factionId;
      const f = nextState.factions[sysFaction];
      nextState.factions = {
        ...nextState.factions,
        [sysFaction]: {
          ...f,
          playerRep: Math.min(100, f.playerRep + (combat.outcome === 'captured' ? 6 : 4)),
        },
      };
    }

    if (combat.contractId) {
      const ctr = nextState.activeContracts.find((c) => c.id === combat.contractId);
      if (ctr) {
        const f = nextState.factions[ctr.issuerFactionId];
        nextState.credits += ctr.rewardCredits;
        nextState.factions = {
          ...nextState.factions,
          [ctr.issuerFactionId]: {
            ...f,
            playerRep: Math.min(100, f.playerRep + ctr.rewardRep),
          },
        };
        nextState.activeContracts = nextState.activeContracts.filter((c) => c.id !== ctr.id);
        nextState.stats.contractsCompleted += 1;
        nextState.logs = addLog(
          nextState,
          'Politics',
          `Bounty "${ctr.title}" fulfilled! +${ctr.rewardCredits.toLocaleString()} cr.`
        );
      }
    }

    nextState = awardCrewXp(nextState, loot.xp);
    nextState.logs = addLog(
      nextState,
      'Combat',
      `${combat.outcome === 'captured' ? 'Captured' : 'Destroyed'} ${combat.enemy.name}. Salvaged ${loot.credits.toLocaleString()} cr and gained ${loot.xp} XP.`
    );
  } else if (combat.outcome === 'escaped') {
    nextState.logs = addLog(nextState, 'Combat', `Disengaged from ${combat.enemy.name}.`);
  }

  return nextState;
}

export function performOrbitalOperation(
  state: GameState,
  op: 'patrol' | 'spy' | 'salvage'
): { state: GameState; summary: string } {
  const sys = state.systems[state.currentSystemId];
  const rng = new SeededRNG(`${state.seed}_op_${op}_${state.week}_${Math.random()}`);
  const pools = computeSkillPools(state);
  const f = state.factions[sys.factionId];

  if (op === 'patrol') {
    const score = pools.gunnery + pools.command + rng.int(1, 20);
    if (rng.chance(0.42)) {
      const enemy = generateEnemyShip(rng, sys.danger, 'pirate');
      const combat = startCombatFromEncounter(
        state,
        enemy,
        `Orbital Patrol intercepted ${enemy.name}`
      );
      return {
        state: { ...state, combat, week: state.week + 1 },
        summary: `Patrol intercepted hostile raider ${enemy.name}!`,
      };
    }
    const repGain = score > 22 ? 4 : 2;
    const credGain = 220 + sys.danger * 45;
    let next = advanceWeekAndSimulateGalaxy(state, 1);
    next = {
      ...next,
      credits: next.credits + credGain,
      factions: {
        ...next.factions,
        [sys.factionId]: { ...f, playerRep: Math.min(100, f.playerRep + repGain) },
      },
      logs: addLog(next, 'Politics', `Patrolled ${sys.name}: +${credGain} cr, +${repGain} ${f.shortName} Rep.`),
    };
    next = awardCrewXp(next, 35);
    return { state: next, summary: `Patrol sweep clear: +${credGain} cr & +${repGain} ${f.shortName} Rep.` };
  }

  if (op === 'spy') {
    const score = pools.electronics + pools.navigation + rng.int(1, 20);
    let next = advanceWeekAndSimulateGalaxy(state, 1);
    if (score >= 18) {
      const credGain = 480 + sys.starportTier * 110;
      next.credits += credGain;
      next = awardCrewXp(next, 45);
      next.logs = addLog(next, 'Crew', `Intel sweep at ${sys.name} netted ${credGain} cr data bounty.`);
      return { state: next, summary: `Extracted encrypted trade ledgers worth ${credGain} cr.` };
    }
    next.factions = {
      ...next.factions,
      [sys.factionId]: { ...f, playerRep: Math.max(-100, f.playerRep - 4) },
    };
    next.logs = addLog(next, 'Politics', `Probe detected in ${sys.name}: -4 ${f.shortName} Rep.`);
    return { state: next, summary: `Counter-sensors tripped! -4 ${f.shortName} Rep.` };
  }

  // salvage
  let next = advanceWeekAndSimulateGalaxy(state, 1);
  if (rng.chance(0.25)) {
    const dmg = rng.int(10, 24);
    next.ship = { ...next.ship, hull: Math.max(1, next.ship.hull - dmg) };
    next.logs = addLog(next, 'Travel', `Debris collision during salvage: -${dmg} Hull.`);
    return { state: next, summary: `Micro-mine detonated in wreck field (-${dmg} Hull).` };
  }
  const salvageCreds = 380 + sys.danger * 95;
  next.credits += salvageCreds;
  next = awardCrewXp(next, 40);
  next.logs = addLog(next, 'Travel', `Salvaged derelict hulks near ${sys.name}: +${salvageCreds} cr.`);
  return { state: next, summary: `Recovered reactor components worth ${salvageCreds} cr.` };
}

export function upgradeHull(state: GameState, hullId: string): GameState {
  const tpl = SHIP_HULLS.find((h) => h.id === hullId);
  if (!tpl || tpl.id === state.ship.hullId || state.credits < tpl.cost) return state;

  return {
    ...state,
    credits: state.credits - tpl.cost,
    ship: {
      ...state.ship,
      hullId: tpl.id,
      className: tpl.className,
      hull: tpl.maxHull,
      maxHull: tpl.maxHull,
      armor: tpl.armor,
      shields: tpl.maxShields,
      maxShields: tpl.maxShields,
      fuel: tpl.maxFuel,
      maxFuel: tpl.maxFuel,
      maxCargo: tpl.maxCargo,
      maxCrew: tpl.maxCrew,
      maxOfficers: tpl.maxOfficers,
      baseAp: tpl.baseAp,
      installedUpgrades: [],
    },
    logs: addLog(state, 'System', `Commissioned new ${tpl.name} hull for ${tpl.cost.toLocaleString()} cr.`),
  };
}

export function installUpgrade(state: GameState, upgradeId: string): GameState {
  const upg = SHIP_UPGRADES.find((u) => u.id === upgradeId);
  if (!upg || state.ship.installedUpgrades.includes(upgradeId) || state.credits < upg.cost) {
    return state;
  }

  const nextShip = {
    ...state.ship,
    installedUpgrades: [...state.ship.installedUpgrades, upgradeId],
    maxHull: state.ship.maxHull + (upg.hullBonus ?? 0),
    hull: state.ship.hull + (upg.hullBonus ?? 0),
    armor: state.ship.armor + (upg.armorBonus ?? 0),
    maxShields: state.ship.maxShields + (upg.shieldBonus ?? 0),
    shields: state.ship.shields + (upg.shieldBonus ?? 0),
    maxCargo: state.ship.maxCargo + (upg.cargoBonus ?? 0),
    maxCrew: state.ship.maxCrew + (upg.crewCapBonus ?? 0),
    maxFuel: state.ship.maxFuel + (upg.fuelBonus ?? 0),
    weapons: upg.weapon ? [...state.ship.weapons, upg.weapon] : state.ship.weapons,
  };

  return {
    ...state,
    credits: state.credits - upg.cost,
    ship: nextShip,
    logs: addLog(state, 'System', `Installed ${upg.name} on ${state.ship.name}.`),
  };
}

export function resolveSalvageEncounter(
  state: GameState,
  choice: 'scan' | 'eva' | 'ignore'
): { state: GameState; feedback: string } {
  const enc = state.pendingEncounter;
  if (!enc) return { state, feedback: '' };

  if (choice === 'ignore') {
    return {
      state: {
        ...state,
        pendingEncounter: null,
        logs: addLog(state, 'Travel', `Left derelict "${enc.title}" undisturbed.`),
      },
      feedback: 'Bypassed the wreck field cleanly.',
    };
  }

  const pools = computeSkillPools(state);
  const rng = new SeededRNG(`${state.seed}_salv_${state.week}_${Math.random()}`);
  const baseCreds = enc.salvageCredEstimate ?? 520;

  if (choice === 'scan') {
    const odds = Math.min(92, 48 + pools.electronics * 2);
    const ok = rng.int(1, 100) <= odds;
    if (ok) {
      const gained = Math.round(baseCreds * 0.72);
      let next: GameState = {
        ...state,
        credits: state.credits + gained,
        pendingEncounter: null,
        stats: { ...state.stats, creditsEarned: state.stats.creditsEarned + gained },
        logs: addLog(state, 'Travel', `Tractor-salvaged ${gained.toLocaleString()} cr from ${enc.title}.`),
      };
      next = awardCrewXp(next, 35);
      return {
        state: next,
        feedback: `Sensor sweep pinpointed intact reactor coils! Recovered +${gained.toLocaleString()} cr and +35 XP.`,
      };
    }
    const fuelGain = Math.min(state.ship.maxFuel - state.ship.fuel, 4);
    const next: GameState = {
      ...state,
      ship: { ...state.ship, fuel: state.ship.fuel + fuelGain },
      pendingEncounter: null,
      logs: addLog(state, 'Travel', `Wreck core was picked clean; siphoned +${fuelGain} plasma fuel.`),
    };
    return {
      state: next,
      feedback: `Cargo vault was already stripped, but drones siphoned +${fuelGain} fuel from auxiliary tanks.`,
    };
  }

  // Deep EVA Breach: higher reward + cargo cache, risk of hull blast
  const odds = Math.min(90, 38 + pools.engineering * 2 + pools.gunnery);
  const ok = rng.int(1, 100) <= odds;
  if (ok) {
    let nextCargo = state.cargo;
    let cargoNote = '';
    if (enc.salvageLootCommodityId && enc.salvageLootQty) {
      const free = state.ship.maxCargo - getUsedCargo(state);
      const take = Math.min(free, enc.salvageLootQty);
      if (take > 0) {
        const comDef = COMMODITIES.find((c) => c.id === enc.salvageLootCommodityId);
        const existing = state.cargo.find((c) => c.commodityId === enc.salvageLootCommodityId);
        nextCargo = existing
          ? state.cargo.map((c) =>
              c.commodityId === enc.salvageLootCommodityId ? { ...c, quantity: c.quantity + take } : c
            )
          : [...state.cargo, { commodityId: enc.salvageLootCommodityId, quantity: take, avgCost: 0 }];
        cargoNote = ` + ${take}t ${comDef?.name ?? 'Cargo'}`;
      }
    }
    let next: GameState = {
      ...state,
      credits: state.credits + baseCreds,
      cargo: nextCargo,
      pendingEncounter: null,
      stats: { ...state.stats, creditsEarned: state.stats.creditsEarned + baseCreds },
      logs: addLog(state, 'Travel', `EVA breach recovered +${baseCreds.toLocaleString()} cr${cargoNote} from ${enc.title}.`),
    };
    next = awardCrewXp(next, 55);
    return {
      state: next,
      feedback: `EVA team cracked the sealed vault! Recovered +${baseCreds.toLocaleString()} cr${cargoNote} and +55 XP.`,
    };
  }

  const dmg = rng.int(10, 22);
  const partial = Math.round(baseCreds * 0.35);
  const next: GameState = {
    ...state,
    credits: state.credits + partial,
    ship: { ...state.ship, hull: Math.max(1, state.ship.hull - dmg) },
    pendingEncounter: null,
    logs: addLog(state, 'Travel', `Wreck breach triggered a magnetic mine (-${dmg} Hull, +${partial} cr).`),
  };
  return {
    state: next,
    feedback: `A rusted limpet mine detonated near the airlock! Took -${dmg} Hull damage, salvaged +${partial} cr.`,
  };
}

export function resolveAnomalyEncounter(
  state: GameState,
  choice: 'navigate' | 'harvest' | 'bypass'
): { state: GameState; feedback: string } {
  const enc = state.pendingEncounter;
  if (!enc) return { state, feedback: '' };

  if (choice === 'bypass') {
    const detCost = Math.min(state.ship.fuel, 2);
    return {
      state: {
        ...state,
        ship: { ...state.ship, fuel: state.ship.fuel - detCost },
        pendingEncounter: null,
        logs: addLog(state, 'Travel', `Plotted safe detour around ${enc.anomalyType ?? 'anomaly'} (-${detCost} fuel).`),
      },
      feedback: `Steered wide of the hazard zone (-${detCost} fuel).`,
    };
  }

  const pools = computeSkillPools(state);
  const rng = new SeededRNG(`${state.seed}_anom_${state.week}_${Math.random()}`);

  if (choice === 'navigate') {
    const odds = Math.min(92, 40 + pools.piloting + pools.navigation * 2);
    if (rng.int(1, 100) <= odds) {
      const fuelBoost = Math.min(state.ship.maxFuel - state.ship.fuel, 9);
      let next: GameState = {
        ...state,
        ship: { ...state.ship, fuel: state.ship.fuel + fuelBoost },
        pendingEncounter: null,
        logs: addLog(state, 'Travel', `Rode ${enc.anomalyType ?? 'warp'} shear (+${fuelBoost} fuel, +45 XP).`),
      };
      next = awardCrewXp(next, 45);
      return {
        state: next,
        feedback: `Brilliant helm work! Surfed the gravimetric wake for +${fuelBoost} fuel and +45 XP.`,
      };
    }
    const hullHit = rng.int(9, 18);
    return {
      state: {
        ...state,
        ship: { ...state.ship, hull: Math.max(1, state.ship.hull - hullHit), shields: 0 },
        pendingEncounter: null,
        logs: addLog(state, 'Travel', `Gravity shear battered shields during ${enc.anomalyType} (-${hullHit} Hull).`),
      },
      feedback: `Turbulent shear overwhelmed shields and buckled outer plates (-${hullHit} Hull).`,
    };
  }

  // Harvest exotic particles / Precursor data
  const odds = Math.min(90, 36 + pools.electronics * 2 + pools.engineering);
  if (rng.int(1, 100) <= odds) {
    const credGain = 580 + rng.int(120, 420);
    const free = state.ship.maxCargo - getUsedCargo(state);
    const relicQty = free >= 2 ? 2 : free;
    let nextCargo = state.cargo;
    if (relicQty > 0) {
      const existing = state.cargo.find((c) => c.commodityId === 'xeno_relics');
      nextCargo = existing
        ? state.cargo.map((c) =>
            c.commodityId === 'xeno_relics' ? { ...c, quantity: c.quantity + relicQty } : c
          )
        : [...state.cargo, { commodityId: 'xeno_relics', quantity: relicQty, avgCost: 0 }];
    }
    let next: GameState = {
      ...state,
      credits: state.credits + credGain,
      cargo: nextCargo,
      pendingEncounter: null,
      stats: { ...state.stats, creditsEarned: state.stats.creditsEarned + credGain },
      logs: addLog(
        state,
        'Travel',
        `Harvested ${enc.anomalyType ?? 'anomaly'} telemetry (+${credGain} cr${relicQty > 0 ? `, +${relicQty}t Precursor Relics` : ''}).`
      ),
    };
    next = awardCrewXp(next, 60);
    return {
      state: next,
      feedback: `Science array captured pristine resonance data (+${credGain.toLocaleString()} cr${relicQty > 0 ? ` + ${relicQty}t Precursor Relics` : ''}) and +60 XP!`,
    };
  }

  const dmg = rng.int(12, 24);
  return {
    state: {
      ...state,
      ship: { ...state.ship, hull: Math.max(1, state.ship.hull - dmg) },
      pendingEncounter: null,
      logs: addLog(state, 'Travel', `Collector overload inside ${enc.anomalyType} (-${dmg} Hull).`),
    },
    feedback: `Radiation surge shorted the sensor collectors (-${dmg} Hull).`,
  };
}

export function resolveTraderEncounter(
  state: GameState,
  action: 'buy' | 'fence' | 'leave',
  requestedQty?: number
): { state: GameState; feedback: string } {
  const enc = state.pendingEncounter;
  if (!enc) return { state, feedback: '' };

  if (action === 'leave') {
    return {
      state: {
        ...state,
        pendingEncounter: null,
        logs: addLog(state, 'Trade', 'Declined shadow-lane trader frequencies.'),
      },
      feedback: 'Closed hails and resumed warp cruise.',
    };
  }

  if (action === 'buy' && enc.traderOffer) {
    const offer = enc.traderOffer;
    const freeSpace = state.ship.maxCargo - getUsedCargo(state);
    const maxAffordable = Math.floor(state.credits / offer.unitPrice);
    const qty = Math.min(requestedQty ?? offer.maxQty, offer.maxQty, freeSpace, maxAffordable);
    if (qty <= 0) {
      return { state, feedback: 'Insufficient credits or cargo space for this lot.' };
    }
    const cost = qty * offer.unitPrice;
    const existing = state.cargo.find((c) => c.commodityId === offer.commodityId);
    const nextCargo = existing
      ? state.cargo.map((c) =>
          c.commodityId === offer.commodityId
            ? {
                ...c,
                quantity: c.quantity + qty,
                avgCost: Math.round((c.avgCost * c.quantity + cost) / (c.quantity + qty)),
              }
            : c
        )
      : [...state.cargo, { commodityId: offer.commodityId, quantity: qty, avgCost: offer.unitPrice }];

    return {
      state: {
        ...state,
        credits: state.credits - cost,
        cargo: nextCargo,
        pendingEncounter: null,
        logs: addLog(state, 'Trade', `Bought ${qty}t ${offer.commodityName} from rogue trader for ${cost.toLocaleString()} cr.`),
      },
      feedback: `Loaded ${qty}t ${offer.commodityName} for ${cost.toLocaleString()} cr (${offer.discountPct}% off).`,
    };
  }

  // Fence contraband or top-value cargo at +25% black-market premium
  const contrabandItem = state.cargo.find((c) => {
    const def = COMMODITIES.find((x) => x.id === c.commodityId);
    return def?.legality === 'Contraband' && c.quantity > 0;
  });
  const sellTarget = contrabandItem ?? state.cargo[0];
  if (!sellTarget) {
    return { state, feedback: 'Hold is empty—no cargo available to fence.' };
  }
  const comDef = COMMODITIES.find((c) => c.id === sellTarget.commodityId)!;
  const unitPrice = Math.round(comDef.basePrice * 1.25);
  const revenue = sellTarget.quantity * unitPrice;

  return {
    state: {
      ...state,
      credits: state.credits + revenue,
      cargo: state.cargo.filter((c) => c.commodityId !== sellTarget.commodityId),
      pendingEncounter: null,
      stats: {
        ...state.stats,
        tradesCompleted: state.stats.tradesCompleted + 1,
        creditsEarned: state.stats.creditsEarned + revenue,
      },
      logs: addLog(
        state,
        'Trade',
        `Fenced ${sellTarget.quantity}t ${comDef.name} to rogue trader for ${revenue.toLocaleString()} cr (+25%).`
      ),
    },
    feedback: `Offloaded ${sellTarget.quantity}t ${comDef.name} for ${revenue.toLocaleString()} cr at black-market premium.`,
  };
}

export function resolveDistressEncounter(
  state: GameState,
  choice: 'jam' | 'ignore'
): { state: GameState; feedback: string; triggeredCombat?: boolean } {
  const enc = state.pendingEncounter;
  if (!enc) return { state, feedback: '' };
  const sys = state.systems[state.currentSystemId];
  const f = state.factions[sys.factionId];

  if (choice === 'ignore') {
    return {
      state: {
        ...state,
        factions: {
          ...state.factions,
          [sys.factionId]: { ...f, playerRep: Math.max(-100, f.playerRep - 2) },
        },
        pendingEncounter: null,
        logs: addLog(state, 'Politics', `Ignored ${f.shortName} convoy distress call (-2 Rep).`),
      },
      feedback: `Left the frequency dark (-2 ${f.shortName} Rep).`,
    };
  }

  const pools = computeSkillPools(state);
  const odds = Math.min(88, 34 + pools.electronics + pools.command * 2);
  const rng = new SeededRNG(`${state.seed}_dist_${state.week}_${Math.random()}`);
  if (rng.int(1, 100) <= odds) {
    const reward = Math.round((enc.distressRewardCredits ?? 600) * 0.75);
    let next: GameState = {
      ...state,
      credits: state.credits + reward,
      factions: {
        ...state.factions,
        [sys.factionId]: { ...f, playerRep: Math.min(100, f.playerRep + 5) },
      },
      pendingEncounter: null,
      stats: { ...state.stats, creditsEarned: state.stats.creditsEarned + reward },
      logs: addLog(
        state,
        'Politics',
        `Jammed raider targeting locks, saving ${f.shortName} convoy (+${reward} cr, +5 Rep).`
      ),
    };
    next = awardCrewXp(next, 50);
    return {
      state: next,
      feedback: `ECM burst blinded the corsair! Freighter escaped safely: +${reward.toLocaleString()} cr & +5 ${f.shortName} Rep.`,
    };
  }

  // Failed ECM jam -> raider locks onto player!
  return {
    state: {
      ...state,
      pendingEncounter: null,
      combat: startCombatFromEncounter(
        state,
        enc.enemyShip,
        `ECM jam failed — ${enc.enemyShip.name} turned on your ship!`,
        enc.contractId
      ),
    },
    feedback: 'Jamming failed! The raider broke off the freighter and charged your ship!',
    triggeredCombat: true,
  };
}

