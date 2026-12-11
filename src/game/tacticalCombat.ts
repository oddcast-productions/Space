import { COMMODITIES, TALENTS } from './constants';
import { computeSkillPools } from './generator';
import { SeededRNG } from './rng';
import type {
  BoardingTileKind,
  CombatState,
  CombatantShip,
  GameState,
  ShipModelVariant,
  SpaceTileKind,
  TacticalFacing,
  TacticalGridCell,
  TacticalUnit,
} from './types';

export const SPACE_GRID_W = 9;
export const SPACE_GRID_H = 7;
export const BOARDING_GRID_W = 7;
export const BOARDING_GRID_H = 7;

export function manhattan(ax: number, az: number, bx: number, bz: number): number {
  return Math.abs(ax - bx) + Math.abs(az - bz);
}

export function facingFromDelta(dx: number, dz: number): TacticalFacing {
  if (Math.abs(dx) >= Math.abs(dz)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dz >= 0 ? 'S' : 'N';
}

export function getFlankInfo(
  attacker: { x: number; z: number },
  defender: { x: number; z: number; facing: TacticalFacing }
): { label: 'Front' | 'Flank' | 'Rear'; mult: number; accBonus: number } {
  const vx = attacker.x - defender.x;
  const vz = attacker.z - defender.z;

  // Defender forward vector: N=(0,-1), S=(0,1), E=(1,0), W=(-1,0)
  let fx = 0;
  let fz = 0;
  if (defender.facing === 'N') fz = -1;
  else if (defender.facing === 'S') fz = 1;
  else if (defender.facing === 'E') fx = 1;
  else fx = -1;

  const dot = vx * fx + vz * fz;
  const len = Math.hypot(vx, vz) || 1;
  const cos = dot / len;

  if (cos <= -0.45) {
    return { label: 'Rear', mult: 1.5, accBonus: 18 };
  }
  if (cos < 0.45) {
    return { label: 'Flank', mult: 1.25, accBonus: 10 };
  }
  return { label: 'Front', mult: 1.0, accBonus: 0 };
}

function buildSpaceGrid(rng: SeededRNG): TacticalGridCell[] {
  const cells: TacticalGridCell[] = [];
  for (let z = 0; z < SPACE_GRID_H; z++) {
    for (let x = 0; x < SPACE_GRID_W; x++) {
      let kind: SpaceTileKind = 'open';
      // Keep starting columns clear
      if (x >= 2 && x <= SPACE_GRID_W - 3) {
        if (rng.chance(0.14)) kind = 'asteroid';
        else if (rng.chance(0.18)) kind = 'nebula';
      }
      cells.push({ x, z, kind, elevation: kind === 'asteroid' ? 1 : 0 });
    }
  }
  return cells;
}

function buildBoardingGrid(): TacticalGridCell[] {
  const cells: TacticalGridCell[] = [];
  const walls = new Set(['2,1', '4,1', '3,3', '2,5', '4,5']);
  const reactors = new Set(['3,1', '3,5']);
  const consoles = new Set(['1,3', '5,3']);

  for (let z = 0; z < BOARDING_GRID_H; z++) {
    for (let x = 0; x < BOARDING_GRID_W; x++) {
      const k = `${x},${z}`;
      let kind: BoardingTileKind = 'deck';
      if (walls.has(k)) kind = 'bulkhead';
      else if (reactors.has(k)) kind = 'reactor';
      else if (consoles.has(k)) kind = 'console';
      cells.push({ x, z, kind, elevation: kind === 'bulkhead' ? 1 : 0 });
    }
  }
  return cells;
}

function isTilePassable(
  cell: TacticalGridCell | undefined,
  units: TacticalUnit[],
  ignoreUnitId?: string
): boolean {
  if (!cell) return false;
  if (cell.kind === 'asteroid' || cell.kind === 'bulkhead') return false;
  return !units.some((u) => u.hp > 0 && u.id !== ignoreUnitId && u.x === cell.x && u.z === cell.z);
}

export function getActiveGrid(combat: CombatState): {
  w: number;
  h: number;
  cells: TacticalGridCell[];
  units: TacticalUnit[];
} {
  if (combat.mode === 'space') {
    return {
      w: SPACE_GRID_W,
      h: SPACE_GRID_H,
      cells: combat.spaceGrid,
      units: combat.spaceUnits,
    };
  }
  return {
    w: BOARDING_GRID_W,
    h: BOARDING_GRID_H,
    cells: combat.boardingGrid,
    units: combat.boardingUnits,
  };
}

export function getReachableTiles(combat: CombatState, unit: TacticalUnit): Set<string> {
  const { w, h, cells, units } = getActiveGrid(combat);
  const visited = new Map<string, number>();
  const queue: { x: number; z: number; dist: number }[] = [{ x: unit.x, z: unit.z, dist: 0 }];
  visited.set(`${unit.x},${unit.z}`, 0);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.dist >= unit.moveRange) continue;

    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const key = `${nx},${nz}`;
      const cell = cells.find((c) => c.x === nx && c.z === nz);
      if (!isTilePassable(cell, units, unit.id)) continue;

      const nextDist = cur.dist + 1;
      const prev = visited.get(key);
      if (prev === undefined || nextDist < prev) {
        visited.set(key, nextDist);
        queue.push({ x: nx, z: nz, dist: nextDist });
      }
    }
  }

  visited.delete(`${unit.x},${unit.z}`);
  return new Set(visited.keys());
}

export function getAttackableTargets(
  combat: CombatState,
  attacker: TacticalUnit,
  rangeMin: number,
  rangeMax: number
): TacticalUnit[] {
  const { units } = getActiveGrid(combat);
  return units.filter((u) => {
    if (u.hp <= 0 || u.team === attacker.team) return false;
    const d = manhattan(attacker.x, attacker.z, u.x, u.z);
    return d >= rangeMin && d <= rangeMax;
  });
}

export function createTacticalCombatState(
  state: GameState,
  enemy: CombatantShip,
  reason: string,
  contractId?: string
): CombatState {
  const rng = new SeededRNG(`${state.seed}_fft_${state.week}_${Math.random()}`);
  const spaceGrid = buildSpaceGrid(rng);
  const boardingGrid = buildBoardingGrid();
  const pools = computeSkillPools(state);

  const playerVariant: ShipModelVariant =
    state.ship.hullId === 'void_leviathan'
      ? 'void_leviathan'
      : state.ship.hullId === 'sovereign_cruiser'
        ? 'sovereign_cruiser'
        : state.ship.hullId === 'aegis_frigate'
          ? 'aegis_frigate'
          : 'valkyrie_corvette';

  const flagship: TacticalUnit = {
    id: 'p_flagship',
    name: state.ship.name,
    team: 'player',
    domain: 'space',
    isFlagship: true,
    role: 'Captain',
    shipVariant: playerVariant,
    x: 1,
    z: 3,
    facing: 'E',
    hp: state.ship.hull,
    maxHp: state.ship.maxHull,
    shields: state.ship.shields,
    maxShields: state.ship.maxShields,
    armor: state.ship.armor,
    moveRange: 3 + (pools.piloting >= 12 ? 1 : 0),
    attackMin: state.ship.weapons[0]?.damageMin ?? 18,
    attackMax: state.ship.weapons[0]?.damageMax ?? 28,
    rangeMin: 1,
    rangeMax: 5,
    ap: state.ship.baseAp,
    maxAp: state.ship.baseAp,
    hasMoved: false,
    hasActed: false,
    evasionBuff: 0,
    accuracyBuff: 0,
    talents: Array.from(
      new Set(state.crew.filter((m) => m.hp > 0).flatMap((m) => m.talents))
    ).filter((id) => TALENTS[id]?.type === 'Combat'),
    usedTalents: [],
  };

  const escortDrone: TacticalUnit = {
    id: 'p_escort',
    name: 'Valkyrie Wing-Drone',
    team: 'player',
    domain: 'space',
    role: 'Pilot',
    shipVariant: 'escort_drone',
    x: 1,
    z: 1,
    facing: 'E',
    hp: 65,
    maxHp: 65,
    shields: 30,
    maxShields: 30,
    armor: 4,
    moveRange: 4,
    attackMin: 12,
    attackMax: 18,
    rangeMin: 1,
    rangeMax: 3,
    ap: 2,
    maxAp: 2,
    hasMoved: false,
    hasActed: false,
    evasionBuff: 8,
    accuracyBuff: 0,
    talents: [],
    usedTalents: [],
  };

  const enemyFlagship: TacticalUnit = {
    id: 'e_flagship',
    name: enemy.name,
    team: 'enemy',
    domain: 'space',
    isFlagship: true,
    role: 'Marine',
    shipVariant:
      enemy.shipVariant ?? (enemy.factionId === 'pirate' ? 'pirate_raider' : 'patrol_cutter'),
    x: SPACE_GRID_W - 2,
    z: 3,
    facing: 'W',
    hp: enemy.hull,
    maxHp: enemy.maxHull,
    shields: enemy.shields,
    maxShields: enemy.maxShields,
    armor: enemy.armor,
    moveRange: 3,
    attackMin: enemy.weapons[0]?.damageMin ?? 14,
    attackMax: enemy.weapons[0]?.damageMax ?? 22,
    rangeMin: 1,
    rangeMax: 4,
    ap: enemy.maxAp,
    maxAp: enemy.maxAp,
    hasMoved: false,
    hasActed: false,
    evasionBuff: 0,
    accuracyBuff: 0,
    talents: [],
    usedTalents: [],
  };

  const enemyEscort: TacticalUnit = {
    id: 'e_escort',
    name: 'Raider Interceptor',
    team: 'enemy',
    domain: 'space',
    role: 'Gunner',
    shipVariant: 'escort_drone',
    x: SPACE_GRID_W - 2,
    z: 5,
    facing: 'W',
    hp: Math.round(enemy.maxHull * 0.42),
    maxHp: Math.round(enemy.maxHull * 0.42),
    shields: Math.round(enemy.maxShields * 0.4),
    maxShields: Math.round(enemy.maxShields * 0.4),
    armor: 3,
    moveRange: 4,
    attackMin: 10,
    attackMax: 16,
    rangeMin: 1,
    rangeMax: 3,
    ap: 2,
    maxAp: 2,
    hasMoved: false,
    hasActed: false,
    evasionBuff: 5,
    accuracyBuff: 0,
    talents: [],
    usedTalents: [],
  };

  // Build Boarding Squad (up to 4 healthy crew members)
  const squadPool = state.crew
    .filter((m) => m.hp > 0)
    .sort((a, b) => (a.role === 'Captain' ? -1 : b.role === 'Captain' ? 1 : b.level - a.level))
    .slice(0, 4);

  const boardingUnits: TacticalUnit[] = squadPool.map((m, idx) => ({
    id: `b_p_${m.id}`,
    name: m.name,
    team: 'player',
    domain: 'boarding',
    crewId: m.id,
    role: m.role,
    x: 1,
    z: 1 + idx,
    facing: 'E',
    hp: m.hp,
    maxHp: m.maxHp,
    shields: 20,
    maxShields: 20,
    armor: m.role === 'Marine' ? 6 : 3,
    moveRange: 3 + (m.role === 'Spy' || m.role === 'Pilot' ? 1 : 0),
    attackMin: 16 + m.stats.gunnery * 2,
    attackMax: 25 + m.stats.gunnery * 2,
    rangeMin: 1,
    rangeMax: m.role === 'Marine' || m.role === 'Gunner' || m.role === 'Captain' ? 3 : 2,
    ap: 2,
    maxAp: 2,
    hasMoved: false,
    hasActed: false,
    evasionBuff: 0,
    accuracyBuff: 0,
    talents: m.talents,
    usedTalents: [],
  }));

  const enemyBoardRoles = ['Marine', 'Gunner', 'Spy', 'Engineer'] as const;
  const enemyBoardCount = enemy.maxHull > 150 ? 4 : 3;
  for (let i = 0; i < enemyBoardCount; i++) {
    const r = enemyBoardRoles[i % enemyBoardRoles.length];
    const hp = 68 + i * 8;
    boardingUnits.push({
      id: `b_e_${i}`,
      name: `Raider ${r}`,
      team: 'enemy',
      domain: 'boarding',
      role: r,
      x: BOARDING_GRID_W - 2,
      z: 1 + i,
      facing: 'W',
      hp,
      maxHp: hp,
      shields: 15,
      maxShields: 15,
      armor: r === 'Marine' ? 5 : 2,
      moveRange: 3,
      attackMin: 13,
      attackMax: 21,
      rangeMin: 1,
      rangeMax: r === 'Gunner' ? 3 : 2,
      ap: 2,
      maxAp: 2,
      hasMoved: false,
      hasActed: false,
      evasionBuff: 0,
      accuracyBuff: 0,
      talents: [],
      usedTalents: [],
    });
  }

  const spaceUnits = [flagship, escortDrone, enemyFlagship, enemyEscort];
  const turnQueue = spaceUnits.map((u) => u.id);

  return {
    turn: 1,
    mode: 'space',
    gridWidth: SPACE_GRID_W,
    gridHeight: SPACE_GRID_H,
    spaceGrid,
    boardingGrid,
    spaceUnits,
    boardingUnits,
    turnQueue,
    activeUnitId: turnQueue[0],
    selectedAction: 'move',
    selectedWeaponIndex: 0,
    selectedTalentId: null,
    enemy: { ...enemy },
    logs: [
      {
        id: 't_init',
        turn: 1,
        actor: 'system',
        text: `Tactical Grid Engaged: ${state.ship.name} vs ${enemy.name}. Flank enemies or board at close range!`,
      },
    ],
    lastFx: null,
    outcome: 'ongoing',
    encounterReason: reason,
    contractId,
  };
}

export function getActiveTacticalUnit(combat: CombatState): TacticalUnit | undefined {
  const { units } = getActiveGrid(combat);
  return units.find((u) => u.id === combat.activeUnitId);
}

function advanceTurnQueue(combat: CombatState): CombatState {
  const { units } = getActiveGrid(combat);
  const aliveIds = units.filter((u) => u.hp > 0).map((u) => u.id);
  if (aliveIds.length === 0) return combat;

  const currentIdx = combat.turnQueue.indexOf(combat.activeUnitId);
  let nextTurn = combat.turn;
  let nextId = aliveIds[0];

  // Find next alive unit after currentIdx
  let found = false;
  for (let i = currentIdx + 1; i < combat.turnQueue.length; i++) {
    if (aliveIds.includes(combat.turnQueue[i])) {
      nextId = combat.turnQueue[i];
      found = true;
      break;
    }
  }

  if (!found) {
    nextTurn += 1;
    nextId = aliveIds[0];
  }

  // Refresh AP & turn flags for the newly active unit
  const refreshUnit = (u: TacticalUnit): TacticalUnit =>
    u.id === nextId
      ? {
          ...u,
          ap: u.maxAp,
          hasMoved: false,
          hasActed: false,
          evasionBuff: 0,
        }
      : u;

  return {
    ...combat,
    turn: nextTurn,
    turnQueue: aliveIds,
    activeUnitId: nextId,
    selectedAction: 'move',
    spaceUnits: combat.mode === 'space' ? combat.spaceUnits.map(refreshUnit) : combat.spaceUnits,
    boardingUnits:
      combat.mode === 'boarding' ? combat.boardingUnits.map(refreshUnit) : combat.boardingUnits,
  };
}

function syncShipVitals(state: GameState, combat: CombatState): GameState {
  const pShip = combat.spaceUnits.find((u) => u.id === 'p_flagship');
  const eShip = combat.spaceUnits.find((u) => u.id === 'e_flagship');

  let nextShip = state.ship;
  if (pShip) {
    nextShip = {
      ...nextShip,
      hull: Math.max(0, pShip.hp),
      shields: Math.max(0, pShip.shields),
    };
  }

  const nextEnemy = eShip
    ? {
        ...combat.enemy,
        hull: Math.max(0, eShip.hp),
        shields: Math.max(0, eShip.shields),
      }
    : combat.enemy;

  return {
    ...state,
    ship: nextShip,
    combat: { ...combat, enemy: nextEnemy },
  };
}

function checkCombatOutcome(state: GameState): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;

  const pFlagship = combat.spaceUnits.find((u) => u.id === 'p_flagship');
  const eFlagship = combat.spaceUnits.find((u) => u.id === 'e_flagship');

  if (!pFlagship || pFlagship.hp <= 0) {
    return {
      ...state,
      screen: 'GAME_OVER',
      combat: { ...combat, outcome: 'defeat' },
    };
  }

  const enemiesSpaceAlive = combat.spaceUnits.some((u) => u.team === 'enemy' && u.hp > 0);
  if (!eFlagship || eFlagship.hp <= 0 || !enemiesSpaceAlive) {
    const rng = new SeededRNG(`${state.seed}_win_${combat.turn}`);
    const lootCargo = rng.pick(COMMODITIES.filter((c) => c.legality !== 'Contraband'));
    return {
      ...state,
      combat: {
        ...combat,
        outcome: 'victory',
        lootSalvaged: {
          credits: combat.enemy.lootCredits,
          xp: combat.enemy.xpReward,
          cargoId: lootCargo.id,
          cargoQty: rng.int(2, 5),
        },
      },
    };
  }

  if (combat.mode === 'boarding') {
    const pBoardAlive = combat.boardingUnits.some((u) => u.team === 'player' && u.hp > 0);
    const eBoardAlive = combat.boardingUnits.some((u) => u.team === 'enemy' && u.hp > 0);

    if (!eBoardAlive) {
      const rng = new SeededRNG(`${state.seed}_cap_${combat.turn}`);
      const lootCargo = rng.pick(COMMODITIES.filter((c) => c.legality !== 'Contraband'));
      return {
        ...state,
        combat: {
          ...combat,
          outcome: 'captured',
          lootSalvaged: {
            credits: Math.round(combat.enemy.lootCredits * 1.4),
            xp: combat.enemy.xpReward + 45,
            cargoId: lootCargo.id,
            cargoQty: rng.int(4, 8),
          },
          logs: [
            {
              id: `c_cap_${Date.now()}`,
              turn: combat.turn,
              actor: 'system',
              text: `${combat.enemy.name} bridge secured! Enemy crew surrendered (+40% salvage bonus).`,
            },
            ...combat.logs,
          ],
        },
      };
    }

    if (!pBoardAlive) {
      // Boarding squad forced to extract back to Space Grid with flagship hull penalty
      const spaceQueue = combat.spaceUnits.filter((u) => u.hp > 0).map((u) => u.id);
      return {
        ...state,
        combat: {
          ...combat,
          mode: 'space',
          gridWidth: SPACE_GRID_W,
          gridHeight: SPACE_GRID_H,
          turnQueue: spaceQueue,
          activeUnitId: spaceQueue[0],
          logs: [
            {
              id: `c_repel_${Date.now()}`,
              turn: combat.turn,
              actor: 'system',
              text: 'Boarding squad repelled back to shuttle! Resuming ship-to-ship combat.',
            },
            ...combat.logs,
          ],
        },
      };
    }
  }

  return state;
}

export function tacticalMoveUnit(state: GameState, targetX: number, targetZ: number): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;
  const unit = getActiveTacticalUnit(combat);
  if (!unit || unit.team !== 'player' || unit.hasMoved) return state;

  const reachable = getReachableTiles(combat, unit);
  if (!reachable.has(`${targetX},${targetZ}`)) return state;

  const nextFacing = facingFromDelta(targetX - unit.x, targetZ - unit.z);
  const updateFn = (u: TacticalUnit): TacticalUnit =>
    u.id === unit.id
      ? { ...u, x: targetX, z: targetZ, facing: nextFacing, hasMoved: true }
      : u;

  return {
    ...state,
    combat: {
      ...combat,
      selectedAction: 'attack',
      spaceUnits: combat.mode === 'space' ? combat.spaceUnits.map(updateFn) : combat.spaceUnits,
      boardingUnits:
        combat.mode === 'boarding' ? combat.boardingUnits.map(updateFn) : combat.boardingUnits,
      logs: [
        {
          id: `t_mv_${Date.now()}`,
          turn: combat.turn,
          actor: 'player',
          text: `${unit.name} repositioned to (${targetX}, ${targetZ}) facing ${nextFacing}.`,
        },
        ...combat.logs,
      ],
    },
  };
}

export function tacticalSetFacing(state: GameState, facing: TacticalFacing): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;
  const unit = getActiveTacticalUnit(combat);
  if (!unit || unit.team !== 'player') return state;

  const updateFn = (u: TacticalUnit): TacticalUnit =>
    u.id === unit.id ? { ...u, facing } : u;

  return {
    ...state,
    combat: {
      ...combat,
      spaceUnits: combat.mode === 'space' ? combat.spaceUnits.map(updateFn) : combat.spaceUnits,
      boardingUnits:
        combat.mode === 'boarding' ? combat.boardingUnits.map(updateFn) : combat.boardingUnits,
    },
  };
}

export function tacticalAttackTarget(
  state: GameState,
  targetUnitId: string,
  weaponIndex = 0
): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;
  const attacker = getActiveTacticalUnit(combat);
  if (!attacker || attacker.team !== 'player' || attacker.hasActed) return state;

  const { units, cells } = getActiveGrid(combat);
  const target = units.find((u) => u.id === targetUnitId && u.hp > 0 && u.team === 'enemy');
  if (!target) return state;

  const weapon =
    combat.mode === 'space' && attacker.isFlagship
      ? state.ship.weapons[weaponIndex] ?? state.ship.weapons[0]
      : null;

  const rMin = weapon ? weapon.rangeMin : attacker.rangeMin;
  const rMax = weapon ? weapon.rangeMax : attacker.rangeMax;
  const dist = manhattan(attacker.x, attacker.z, target.x, target.z);
  if (dist < rMin || dist > rMax) return state;

  const rng = new SeededRNG(`${state.seed}_atk_${combat.turn}_${Math.random()}`);
  const flank = getFlankInfo(attacker, target);
  const targetCell = cells.find((c) => c.x === target.x && c.z === target.z);
  const coverMod =
    targetCell?.kind === 'nebula' ? 14 : targetCell?.kind === 'console' ? 12 : 0;

  const baseAcc = weapon ? weapon.accuracy : 85;
  const hitChance = Math.max(
    30,
    Math.min(98, baseAcc + attacker.accuracyBuff + flank.accBonus - target.evasionBuff - coverMod)
  );
  const hit = rng.int(1, 100) <= hitChance;

  const nextFacing = facingFromDelta(target.x - attacker.x, target.z - attacker.z);
  let nextTarget = { ...target };
  let logMsg = '';

  if (!hit) {
    logMsg = `${attacker.name} fired at ${target.name} (${flank.label}) — missed!`;
  } else {
    const minD = weapon ? weapon.damageMin : attacker.attackMin;
    const maxD = weapon ? weapon.damageMax : attacker.attackMax;
    const critChance = flank.label === 'Rear' ? 32 : attacker.accuracyBuff > 0 ? 28 : 12;
    const isCrit = rng.int(1, 100) <= critChance;
    const raw = Math.round(rng.int(minD, maxD) * flank.mult * (isCrit ? 1.45 : 1));
    const pierce = weapon ? weapon.shieldPierce : 0.25;

    const shieldDmg = Math.min(nextTarget.shields, Math.round(raw * (1 - pierce)));
    const rem = raw - shieldDmg;
    const hpDmg = Math.max(3, rem - Math.floor(nextTarget.armor * 0.45));

    nextTarget = {
      ...nextTarget,
      shields: nextTarget.shields - shieldDmg,
      hp: Math.max(0, nextTarget.hp - hpDmg),
    };

    logMsg = `${isCrit ? 'CRITICAL ' : ''}${flank.label} strike! ${attacker.name} hit ${target.name} for ${shieldDmg} shield / ${hpDmg} HP.`;
  }

  const updateUnits = (list: TacticalUnit[]) =>
    list.map((u) => {
      if (u.id === attacker.id) {
        return { ...u, facing: nextFacing, hasActed: true, accuracyBuff: 0 };
      }
      if (u.id === nextTarget.id) return nextTarget;
      return u;
    });

  const nextCombat: CombatState = {
    ...combat,
    spaceUnits: combat.mode === 'space' ? updateUnits(combat.spaceUnits) : combat.spaceUnits,
    boardingUnits:
      combat.mode === 'boarding' ? updateUnits(combat.boardingUnits) : combat.boardingUnits,
    lastFx: {
      id: `fx_${Date.now()}`,
      kind: weapon?.type === 'Torpedo' ? 'torpedo' : 'laser',
      fromX: attacker.x,
      fromZ: attacker.z,
      toX: target.x,
      toZ: target.z,
      color: '#06b6d4',
    },
    logs: [
      {
        id: `t_atk_${Date.now()}`,
        turn: combat.turn,
        actor: 'player',
        text: logMsg,
      },
      ...combat.logs,
    ],
  };

  let nextState = syncShipVitals(state, nextCombat);
  nextState = checkCombatOutcome(nextState);
  return nextState;
}

export function tacticalUseTalent(state: GameState, talentId: string): GameState {
  const combat = state.combat;
  const talent = TALENTS[talentId];
  if (!combat || !talent || combat.outcome !== 'ongoing') return state;
  const unit = getActiveTacticalUnit(combat);
  if (!unit || unit.team !== 'player' || unit.hasActed || unit.usedTalents.includes(talentId)) {
    return state;
  }

  let nextUnit = { ...unit, usedTalents: [...unit.usedTalents, talentId], hasActed: true };
  let msg = `${unit.name} activated ${talent.name}.`;

  if (talentId === 'evasive_burn') {
    nextUnit.evasionBuff += 26;
    nextUnit.hasActed = false;
    msg = `${unit.name} triggered Evasive Burn (+26% Evasion).`;
  } else if (talentId === 'target_lock') {
    nextUnit.accuracyBuff += 24;
    nextUnit.hasActed = false;
    msg = `${unit.name} engaged Target Lock (+24% Accuracy).`;
  } else if (talentId === 'shield_surge') {
    const gain = Math.min(nextUnit.maxShields - nextUnit.shields, 38);
    nextUnit.shields += gain;
    msg = `${unit.name} surged +${gain} Shields.`;
  } else if (talentId === 'damage_control') {
    const gain = Math.min(nextUnit.maxHp - nextUnit.hp, 32);
    nextUnit.hp += gain;
    msg = `${unit.name} repaired +${gain} HP.`;
  } else if (talentId === 'boarding_blitz') {
    // Boost next attack or deal AoE adjacent strike
    nextUnit.accuracyBuff += 20;
    nextUnit.hasActed = false;
    msg = `${unit.name} primed Boarding Blitz (+20% Strike Accuracy).`;
  }

  const updateList = (list: TacticalUnit[]) =>
    list.map((u) => (u.id === nextUnit.id ? nextUnit : u));

  const nextCombat: CombatState = {
    ...combat,
    spaceUnits: combat.mode === 'space' ? updateList(combat.spaceUnits) : combat.spaceUnits,
    boardingUnits:
      combat.mode === 'boarding' ? updateList(combat.boardingUnits) : combat.boardingUnits,
    lastFx: {
      id: `fx_${Date.now()}`,
      kind: 'heal',
      fromX: unit.x,
      fromZ: unit.z,
      toX: unit.x,
      toZ: unit.z,
      color: '#10b981',
    },
    logs: [
      { id: `t_tal_${Date.now()}`, turn: combat.turn, actor: 'player', text: msg },
      ...combat.logs,
    ],
  };

  return syncShipVitals(state, nextCombat);
}

export function canLaunchBoarding(combat: CombatState): boolean {
  if (combat.mode !== 'space') return false;
  const pFlag = combat.spaceUnits.find((u) => u.id === 'p_flagship');
  const eFlag = combat.spaceUnits.find((u) => u.id === 'e_flagship');
  if (!pFlag || !eFlag || eFlag.hp <= 0) return false;
  const dist = manhattan(pFlag.x, pFlag.z, eFlag.x, eFlag.z);
  return dist <= 2 || eFlag.shields <= Math.round(eFlag.maxShields * 0.35);
}

export function launchBoardingAction(state: GameState): GameState {
  const combat = state.combat;
  if (!combat || !canLaunchBoarding(combat)) return state;
  const aliveBoard = combat.boardingUnits.filter((u) => u.hp > 0);
  const queue = aliveBoard.map((u) => u.id);
  const pFlag = combat.spaceUnits.find((u) => u.id === 'p_flagship');
  const eFlag = combat.spaceUnits.find((u) => u.id === 'e_flagship');

  return {
    ...state,
    combat: {
      ...combat,
      mode: 'boarding',
      gridWidth: BOARDING_GRID_W,
      gridHeight: BOARDING_GRID_H,
      turnQueue: queue,
      activeUnitId: queue[0],
      selectedAction: 'move',
      lastFx: pFlag && eFlag
        ? {
            id: `fx_brd_${Date.now()}`,
            kind: 'boarding',
            fromX: pFlag.x,
            fromZ: pFlag.z,
            toX: eFlag.x,
            toZ: eFlag.z,
            color: '#f59e0b',
          }
        : null,
      logs: [
        {
          id: `t_brd_${Date.now()}`,
          turn: combat.turn,
          actor: 'system',
          text: `Breach pods docked with ${combat.enemy.name}! Crew squad deployed to Deck Grid.`,
        },
        ...combat.logs,
      ],
    },
  };
}

export function extractToSpaceMode(state: GameState): GameState {
  const combat = state.combat;
  if (!combat || combat.mode !== 'boarding') return state;
  const queue = combat.spaceUnits.filter((u) => u.hp > 0).map((u) => u.id);

  return {
    ...state,
    combat: {
      ...combat,
      mode: 'space',
      gridWidth: SPACE_GRID_W,
      gridHeight: SPACE_GRID_H,
      turnQueue: queue,
      activeUnitId: queue[0],
      selectedAction: 'move',
      logs: [
        {
          id: `t_ext_${Date.now()}`,
          turn: combat.turn,
          actor: 'player',
          text: 'Boarding squad extracted back to ship! Resuming 3D Space Grid.',
        },
        ...combat.logs,
      ],
    },
  };
}

export function tacticalAttemptEscape(state: GameState): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;
  const pools = computeSkillPools(state);
  const chance = Math.min(90, 42 + pools.piloting + pools.navigation);
  const rng = new SeededRNG(`${state.seed}_esc_${combat.turn}_${Math.random()}`);
  if (rng.int(1, 100) <= chance) {
    return {
      ...state,
      combat: {
        ...combat,
        outcome: 'escaped',
        logs: [
          {
            id: `t_esc_${Date.now()}`,
            turn: combat.turn,
            actor: 'player',
            text: `Warp slip successful (${chance}% roll). Escaped combat!`,
          },
          ...combat.logs,
        ],
      },
    };
  }

  return {
    ...state,
    combat: advanceTurnQueue({
      ...combat,
      logs: [
        {
          id: `t_escf_${Date.now()}`,
          turn: combat.turn,
          actor: 'player',
          text: `Escape burn jammed (${chance}% roll failed). Turn passed.`,
        },
        ...combat.logs,
      ],
    }),
  };
}

export function tacticalEndPlayerUnitTurn(state: GameState): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;
  return {
    ...state,
    combat: advanceTurnQueue(combat),
  };
}

export function executeEnemyTacticalTurn(state: GameState): GameState {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return state;
  const ai = getActiveTacticalUnit(combat);
  if (!ai || ai.team !== 'enemy') {
    return { ...state, combat: advanceTurnQueue(combat) };
  }

  const rng = new SeededRNG(`${state.seed}_ai_${combat.turn}_${ai.id}_${Math.random()}`);
  const { units, cells } = getActiveGrid(combat);
  const playerUnits = units.filter((u) => u.team === 'player' && u.hp > 0);
  if (playerUnits.length === 0) return checkCombatOutcome(state);

  // Pick nearest player target
  const target = [...playerUnits].sort(
    (a, b) => manhattan(ai.x, ai.z, a.x, a.z) - manhattan(ai.x, ai.z, b.x, b.z)
  )[0];

  // Move closer or to a flanking tile if possible
  const reachable = Array.from(getReachableTiles(combat, ai)).map((key) => {
    const [x, z] = key.split(',').map(Number);
    const d = manhattan(x, z, target.x, target.z);
    const inAttackBand = d >= ai.rangeMin && d <= ai.rangeMax;
    const flank = getFlankInfo({ x, z }, target);
    const cell = cells.find((c) => c.x === x && c.z === z);
    const coverBonus = cell?.kind === 'nebula' || cell?.kind === 'console' ? 3 : 0;
    const score =
      (inAttackBand ? 20 : -d * 3) +
      (flank.label === 'Rear' ? 8 : flank.label === 'Flank' ? 4 : 0) +
      coverBonus;
    return { x, z, score };
  });

  let nextX = ai.x;
  let nextZ = ai.z;
  const currentDist = manhattan(ai.x, ai.z, target.x, target.z);
  const currentInRange = currentDist >= ai.rangeMin && currentDist <= ai.rangeMax;

  if (reachable.length > 0 && (!currentInRange || rng.chance(0.6))) {
    reachable.sort((a, b) => b.score - a.score);
    nextX = reachable[0].x;
    nextZ = reachable[0].z;
  }

  const nextFacing = facingFromDelta(target.x - nextX, target.z - nextZ);
  const afterDist = manhattan(nextX, nextZ, target.x, target.z);
  let updatedTarget = { ...target };
  let fx = combat.lastFx;
  let actionLog = `${ai.name} maneuvered to (${nextX}, ${nextZ}).`;

  if (afterDist >= ai.rangeMin && afterDist <= ai.rangeMax) {
    const flank = getFlankInfo({ x: nextX, z: nextZ }, target);
    const hitChance = Math.max(28, 76 + flank.accBonus - target.evasionBuff);
    if (rng.int(1, 100) <= hitChance) {
      const dmg = Math.round(rng.int(ai.attackMin, ai.attackMax) * flank.mult);
      const shieldDmg = Math.min(updatedTarget.shields, Math.round(dmg * 0.72));
      const hpDmg = Math.max(2, dmg - shieldDmg - Math.floor(updatedTarget.armor * 0.4));
      updatedTarget = {
        ...updatedTarget,
        shields: updatedTarget.shields - shieldDmg,
        hp: Math.max(0, updatedTarget.hp - hpDmg),
      };
      actionLog = `${ai.name} struck ${target.name} (${flank.label}): ${shieldDmg} shield / ${hpDmg} HP.`;
    } else {
      actionLog = `${ai.name} fired at ${target.name} — evaded!`;
    }

    fx = {
      id: `fx_ai_${Date.now()}`,
      kind: 'laser',
      fromX: nextX,
      fromZ: nextZ,
      toX: target.x,
      toZ: target.z,
      color: '#f43f5e',
    };
  }

  const applyList = (list: TacticalUnit[]) =>
    list.map((u) => {
      if (u.id === ai.id) {
        return { ...u, x: nextX, z: nextZ, facing: nextFacing, hasMoved: true, hasActed: true };
      }
      if (u.id === updatedTarget.id) return updatedTarget;
      return u;
    });

  let nextCombat: CombatState = {
    ...combat,
    spaceUnits: combat.mode === 'space' ? applyList(combat.spaceUnits) : combat.spaceUnits,
    boardingUnits:
      combat.mode === 'boarding' ? applyList(combat.boardingUnits) : combat.boardingUnits,
    lastFx: fx,
    logs: [
      {
        id: `t_ai_${Date.now()}`,
        turn: combat.turn,
        actor: 'enemy',
        text: actionLog,
      },
      ...combat.logs,
    ],
  };

  nextCombat = advanceTurnQueue(nextCombat);
  let nextState = syncShipVitals(state, nextCombat);
  nextState = checkCombatOutcome(nextState);
  return nextState;
}
