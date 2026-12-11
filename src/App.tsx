import { useEffect, useState } from 'react';
import {
  Compass,
  Map,
  ArrowLeftRight,
  Users,
  Landmark,
  Wrench,
  Bug,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react';
import { BridgeView } from './components/BridgeView';
import { CombatView } from './components/CombatView';
import { CrewView } from './components/CrewView';
import { DebugModal, type DebugAction } from './components/DebugModal';
import { EncounterModal } from './components/EncounterModal';
import { GalaxyMapView } from './components/GalaxyMapView';
import { MarketView } from './components/MarketView';
import { PoliticsView } from './components/PoliticsView';
import { ShipyardView } from './components/ShipyardView';
import { TitleScreen } from './components/TitleScreen';
import { CREW_ROLES, SHIP_HULLS } from './game/constants';
import {
  addLog,
  advanceWeekAndSimulateGalaxy,
  awardCrewXp,
  buildPendingEncounter,
  buyCommodity,
  finalizeCombatOutcome,
  getUsedCargo,
  hasTalent,
  installUpgrade,
  performOrbitalOperation,
  resolveAnomalyEncounter,
  resolveDistressEncounter,
  resolveSalvageEncounter,
  resolveTraderEncounter,
  sellCommodity,
  startCombatFromEncounter,
  upgradeHull,
  warpToSystem,
} from './game/engine';
import {
  computeSkillPools,
  createCrewMember,
  generateEnemyShip,
  generateInitialState,
  generateMarketForSystem,
} from './game/generator';
import { SeededRNG } from './game/rng';
import { soundFX } from './game/sound';
import {
  BOARDING_GRID_H,
  BOARDING_GRID_W,
  executeEnemyTacticalTurn,
  extractToSpaceMode,
  getActiveTacticalUnit,
  launchBoardingAction,
  tacticalAttemptEscape,
  tacticalAttackTarget,
  tacticalEndPlayerUnitTurn,
  tacticalMoveUnit,
  tacticalSetFacing,
  tacticalUseTalent,
} from './game/tacticalCombat';
import type { ActiveTab, CrewRole, FactionId, GameState } from './game/types';

const SAVE_KEY = 'void_ledger_save_v1';

function loadSavedGame(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !parsed.systems || !parsed.ship) return null;
    return {
      ...parsed,
      captainPortraitId: parsed.captainPortraitId || 'veteran',
      combat: parsed.combat && 'spaceGrid' in parsed.combat ? parsed.combat : null,
    };
  } catch {
    return null;
  }
}

export default function App() {
  const [savedGame, setSavedGame] = useState<GameState | null>(() => loadSavedGame());
  const [state, setState] = useState<GameState>(() =>
    savedGame ? { ...savedGame, screen: 'TITLE' } : generateInitialState('NEON-77')
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('bridge');
  const [debugOpen, setDebugOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [eventBanner, setEventBanner] = useState<string | null>(null);

  // Auto-save active campaigns
  useEffect(() => {
    if (state.screen === 'PLAYING') {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(state));
        setSavedGame(state);
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [state]);

  // Backtick shortcut for Debug Console
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '`') {
        e.preventDefault();
        setDebugOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Automated Enemy Tactical Combat Turn
  useEffect(() => {
    if (
      state.screen === 'PLAYING' &&
      state.combat &&
      state.combat.outcome === 'ongoing'
    ) {
      const activeUnit = getActiveTacticalUnit(state.combat);
      if (activeUnit?.team === 'enemy') {
        const timer = window.setTimeout(() => {
          soundFX.playImpact();
          setState((prev) => executeEnemyTacticalTurn(prev));
        }, 600);
        return () => window.clearTimeout(timer);
      }
    }
  }, [state.screen, state.combat]);

  const toggleMute = () => {
    const next = !muted;
    soundFX.muted = next;
    setMuted(next);
  };

  const handleStartNew = (
    seed: string,
    captainName: string,
    shipName: string,
    portraitId: string
  ) => {
    soundFX.playClick();
    const fresh = generateInitialState(seed, captainName, shipName, portraitId);
    setState({ ...fresh, screen: 'PLAYING' });
    setActiveTab('bridge');
  };

  const handleContinue = () => {
    if (!savedGame) return;
    soundFX.playClick();
    setState({ ...savedGame, screen: 'PLAYING' });
    setActiveTab('bridge');
  };

  const handleRefuel = () => {
    const sys = state.systems[state.currentSystemId];
    const missing = state.ship.maxFuel - state.ship.fuel;
    const units = Math.min(missing, Math.floor(state.credits / sys.fuelPrice));
    if (units <= 0) return;
    soundFX.playTrade();
    const cost = units * sys.fuelPrice;
    setState((prev) => ({
      ...prev,
      credits: prev.credits - cost,
      ship: { ...prev.ship, fuel: prev.ship.fuel + units },
      logs: addLog(prev, 'Travel', `Refueled +${units} fuel for ${cost.toLocaleString()} cr.`),
    }));
  };

  const handleRepair = () => {
    const sys = state.systems[state.currentSystemId];
    const missing = state.ship.maxHull - state.ship.hull;
    const hp = Math.min(missing, Math.floor(state.credits / sys.repairCostPerHp));
    if (hp <= 0) return;
    soundFX.playTrade();
    const cost = hp * sys.repairCostPerHp;
    setState((prev) => ({
      ...prev,
      credits: prev.credits - cost,
      ship: {
        ...prev.ship,
        hull: prev.ship.hull + hp,
        shields: prev.ship.maxShields,
      },
      logs: addLog(prev, 'System', `Repaired +${hp} Hull for ${cost.toLocaleString()} cr.`),
    }));
  };

  const handleOrbitalOp = (op: 'patrol' | 'spy' | 'salvage'): string => {
    soundFX.playClick();
    const res = performOrbitalOperation(state, op);
    setState(res.state);
    return res.summary;
  };

  const handleJump = (targetId: string) => {
    soundFX.playWarp();
    setEventBanner(null);
    setState((prev) => {
      const next = warpToSystem(prev, targetId);
      if (next.pendingEncounter) {
        soundFX.playAlert();
      }
      return next;
    });
    setActiveTab('bridge');
  };

  const handleAcceptContract = (contractId: string) => {
    soundFX.playClick();
    setState((prev) => {
      if (prev.activeContracts.length >= 5) return prev;
      const sys = prev.systems[prev.currentSystemId];
      const ctr = sys.contracts.find((c) => c.id === contractId);
      if (!ctr || prev.activeContracts.some((x) => x.id === contractId)) return prev;
      return {
        ...prev,
        activeContracts: [...prev.activeContracts, { ...ctr, status: 'Active' }],
        systems: {
          ...prev.systems,
          [sys.id]: {
            ...sys,
            contracts: sys.contracts.filter((c) => c.id !== contractId),
          },
        },
        logs: addLog(prev, 'Politics', `Accepted contract "${ctr.title}".`),
      };
    });
  };

  const handleDeliverCargoContract = (contractId: string) => {
    soundFX.playTrade();
    setState((prev) => {
      const ctr = prev.activeContracts.find((c) => c.id === contractId);
      if (!ctr || !ctr.commodityId || !ctr.quantity) return prev;
      const held = prev.cargo.find((c) => c.commodityId === ctr.commodityId);
      if (!held || held.quantity < ctr.quantity) return prev;

      const f = prev.factions[ctr.issuerFactionId];
      const bonusRep = hasTalent(prev, 'charter_envoy')
        ? Math.ceil(ctr.rewardRep * 1.25)
        : ctr.rewardRep;

      const nextCargo = prev.cargo
        .map((c) =>
          c.commodityId === ctr.commodityId
            ? { ...c, quantity: c.quantity - (ctr.quantity ?? 0) }
            : c
        )
        .filter((c) => c.quantity > 0);

      let next: GameState = {
        ...prev,
        credits: prev.credits + ctr.rewardCredits,
        cargo: nextCargo,
        factions: {
          ...prev.factions,
          [ctr.issuerFactionId]: {
            ...f,
            playerRep: Math.min(100, f.playerRep + bonusRep),
          },
        },
        activeContracts: prev.activeContracts.filter((c) => c.id !== contractId),
        stats: {
          ...prev.stats,
          contractsCompleted: prev.stats.contractsCompleted + 1,
          creditsEarned: prev.stats.creditsEarned + ctr.rewardCredits,
        },
        logs: addLog(
          prev,
          'Politics',
          `Delivered freight for "${ctr.title}": +${ctr.rewardCredits.toLocaleString()} cr, +${bonusRep} Rep.`
        ),
      };
      next = awardCrewXp(next, 65);
      return next;
    });
  };

  // Crew Actions
  const handleChangeRole = (crewId: string, role: CrewRole) => {
    soundFX.playClick();
    setState((prev) => ({
      ...prev,
      crew: prev.crew.map((m) => (m.id === crewId && m.role !== 'Captain' ? { ...m, role } : m)),
    }));
  };

  const handleToggleOfficer = (crewId: string) => {
    soundFX.playClick();
    setState((prev) => {
      const officerCount = prev.crew.filter((m) => m.isOfficer).length;
      return {
        ...prev,
        crew: prev.crew.map((m) => {
          if (m.id !== crewId || m.role === 'Captain') return m;
          if (!m.isOfficer && officerCount >= prev.ship.maxOfficers) return m;
          return { ...m, isOfficer: !m.isOfficer };
        }),
      };
    });
  };

  const handlePayBonus = (crewId: string) => {
    if (state.credits < 80) return;
    soundFX.playTrade();
    setState((prev) => ({
      ...prev,
      credits: prev.credits - 80,
      crew: prev.crew.map((m) =>
        m.id === crewId ? { ...m, morale: Math.min(100, m.morale + 18) } : m
      ),
    }));
  };

  const handleHealCrew = (crewId: string) => {
    if (state.credits < 100) return;
    soundFX.playClick();
    setState((prev) => ({
      ...prev,
      credits: prev.credits - 100,
      crew: prev.crew.map((m) =>
        m.id === crewId ? { ...m, hp: Math.min(m.maxHp, m.hp + 30), injuredWeeks: 0 } : m
      ),
    }));
  };

  const handleDismissCrew = (crewId: string) => {
    soundFX.playClick();
    setState((prev) => ({
      ...prev,
      crew: prev.crew.filter((m) => m.id !== crewId || m.role === 'Captain'),
      logs: addLog(prev, 'Crew', 'Discharged crew member at port.'),
    }));
  };

  const handleRecruit = (candId: string) => {
    const sys = state.systems[state.currentSystemId];
    const cand = sys.recruitPool.find((c) => c.id === candId);
    if (!cand) return;
    const fee = cand.salary * 5;
    if (state.credits < fee || state.crew.length >= state.ship.maxCrew) return;
    soundFX.playTrade();
    const officerCount = state.crew.filter((m) => m.isOfficer).length;
    const newMember = {
      ...cand,
      isOfficer: cand.isOfficer && officerCount < state.ship.maxOfficers,
    };
    setState((prev) => ({
      ...prev,
      credits: prev.credits - fee,
      crew: [...prev.crew, newMember],
      systems: {
        ...prev.systems,
        [sys.id]: {
          ...sys,
          recruitPool: sys.recruitPool.filter((c) => c.id !== candId),
        },
      },
      logs: addLog(prev, 'Crew', `Recruited ${cand.name} (${cand.role}) for ${fee.toLocaleString()} cr.`),
    }));
  };

  // Politics Actions
  const handleBuyPermit = (factionId: FactionId) => {
    const f = state.factions[factionId];
    const nextTier = f.permitTier + 1;
    const reqRep = nextTier === 1 ? 5 : nextTier === 2 ? 25 : 50;
    const cost = nextTier === 1 ? 650 : nextTier === 2 ? 1800 : 4200;
    if (f.permitTier >= 3 || f.playerRep < reqRep || state.credits < cost) return;
    soundFX.playTrade();
    setState((prev) => ({
      ...prev,
      credits: prev.credits - cost,
      factions: {
        ...prev.factions,
        [factionId]: { ...f, permitTier: nextTier },
      },
      logs: addLog(prev, 'Politics', `Acquired ${f.shortName} Tier ${nextTier} Trade Permit.`),
    }));
  };

  const handlePayBounty = (factionId: FactionId) => {
    const f = state.factions[factionId];
    if (f.bounty <= 0 || state.credits < f.bounty) return;
    soundFX.playTrade();
    setState((prev) => ({
      ...prev,
      credits: prev.credits - f.bounty,
      factions: {
        ...prev.factions,
        [factionId]: { ...f, bounty: 0, playerRep: Math.max(-5, f.playerRep + 8) },
      },
      logs: addLog(prev, 'Politics', `Cleared ${f.shortName} bounty for ${f.bounty.toLocaleString()} cr.`),
    }));
  };

  const handleExecuteContractStep = (contractId: string) => {
    const ctr = state.activeContracts.find((c) => c.id === contractId);
    if (!ctr || state.currentSystemId !== ctr.targetSystemId) return;
    const sys = state.systems[state.currentSystemId];
    const rng = new SeededRNG(`${state.seed}_ctr_${ctr.id}_${state.week}`);

    if (ctr.type === 'Bounty Hunt') {
      soundFX.playAlert();
      const enemy = generateEnemyShip(
        rng,
        Math.min(10, sys.danger + 2),
        ctr.targetFactionId ?? 'pirate',
        'Warrant Target'
      );
      setState((prev) => ({
        ...prev,
        combat: startCombatFromEncounter(prev, enemy, `Bounty Contract: ${ctr.title}`, ctr.id),
      }));
    } else if (ctr.type === 'Recon Intel') {
      soundFX.playVictory();
      const f = state.factions[ctr.issuerFactionId];
      setState((prev) => {
        let next: GameState = {
          ...prev,
          credits: prev.credits + ctr.rewardCredits,
          factions: {
            ...prev.factions,
            [ctr.issuerFactionId]: {
              ...f,
              playerRep: Math.min(100, f.playerRep + ctr.rewardRep),
            },
          },
          activeContracts: prev.activeContracts.filter((c) => c.id !== contractId),
          stats: {
            ...prev.stats,
            contractsCompleted: prev.stats.contractsCompleted + 1,
            creditsEarned: prev.stats.creditsEarned + ctr.rewardCredits,
          },
          logs: addLog(
            prev,
            'Politics',
            `Completed Recon "${ctr.title}": +${ctr.rewardCredits.toLocaleString()} cr.`
          ),
        };
        next = awardCrewXp(next, 55);
        return next;
      });
    }
  };

  const handleAbandonContract = (contractId: string) => {
    soundFX.playClick();
    setState((prev) => {
      const ctr = prev.activeContracts.find((c) => c.id === contractId);
      if (!ctr) return prev;
      const f = prev.factions[ctr.issuerFactionId];
      return {
        ...prev,
        activeContracts: prev.activeContracts.filter((c) => c.id !== contractId),
        factions: {
          ...prev.factions,
          [ctr.issuerFactionId]: { ...f, playerRep: Math.max(-100, f.playerRep - 4) },
        },
        logs: addLog(prev, 'Politics', `Abandoned "${ctr.title}" (-4 ${f.shortName} Rep).`),
      };
    });
  };

  // Encounter Handlers
  const handleEncounterFight = () => {
    if (!state.pendingEncounter) return;
    soundFX.playAlert();
    const enc = state.pendingEncounter;
    setState((prev) => ({
      ...prev,
      pendingEncounter: null,
      combat: startCombatFromEncounter(prev, enc.enemyShip, enc.title, enc.contractId),
    }));
  };

  const handleEncounterEvade = () => {
    if (!state.pendingEncounter) return;
    const enc = state.pendingEncounter;
    const pools = computeSkillPools(state);
    const odds = Math.min(88, 35 + pools.piloting + pools.navigation);
    const rng = new SeededRNG(`${state.seed}_ev_${state.week}_${Math.random()}`);
    if (rng.int(1, 100) <= odds) {
      soundFX.playWarp();
      setState((prev) => ({
        ...prev,
        pendingEncounter: null,
        logs: addLog(prev, 'Travel', `Outmaneuvered ${enc.enemyShip.name} (${odds}% evade).`),
      }));
    } else {
      soundFX.playAlert();
      setState((prev) => ({
        ...prev,
        pendingEncounter: null,
        combat: startCombatFromEncounter(
          prev,
          enc.enemyShip,
          `Evade failed — intercepted by ${enc.enemyShip.name}`
        ),
      }));
    }
  };

  const handleEncounterBribe = () => {
    if (!state.pendingEncounter) return;
    const enc = state.pendingEncounter;
    if (state.credits < enc.bribeCost) return;
    soundFX.playTrade();
    setState((prev) => ({
      ...prev,
      credits: prev.credits - enc.bribeCost,
      pendingEncounter: null,
      logs: addLog(
        prev,
        'Travel',
        `Paid ${enc.bribeCost.toLocaleString()} cr bribe to ${enc.title}.`
      ),
    }));
  };

  const handleEncounterParley = () => {
    if (!state.pendingEncounter) return;
    const enc = state.pendingEncounter;
    const pools = computeSkillPools(state);
    const odds = Math.min(85, 25 + pools.negotiate * 2);
    const rng = new SeededRNG(`${state.seed}_par_${state.week}_${Math.random()}`);
    if (rng.int(1, 100) <= odds) {
      soundFX.playVictory();
      setState((prev) => ({
        ...prev,
        pendingEncounter: null,
        logs: addLog(prev, 'Politics', `Parleyed peacefully with ${enc.enemyShip.name}.`),
      }));
    } else {
      soundFX.playAlert();
      setState((prev) => ({
        ...prev,
        pendingEncounter: null,
        combat: startCombatFromEncounter(prev, enc.enemyShip, `Parley collapsed against ${enc.enemyShip.name}`),
      }));
    }
  };

  const handleSubmitInspection = () => {
    if (!state.pendingEncounter) return;
    const enc = state.pendingEncounter;
    const fid = enc.factionId === 'pirate' ? state.systems[state.currentSystemId].factionId : enc.factionId;
    const f = state.factions[fid];

    if (enc.inspectionContrabandFound) {
      soundFX.playAlert();
      const fine = Math.min(state.credits, 850);
      setEventBanner(`Customs seized contraband and levied a ${fine} cr fine (-12 Rep).`);
      setState((prev) => ({
        ...prev,
        credits: prev.credits - fine,
        cargo: prev.cargo.filter(
          (c) => c.commodityId !== 'neuro_spice' && c.commodityId !== 'xeno_relics'
        ),
        factions: {
          ...prev.factions,
          [fid]: { ...f, playerRep: Math.max(-100, f.playerRep - 12), bounty: f.bounty + 600 },
        },
        pendingEncounter: null,
        logs: addLog(
          prev,
          'Politics',
          `${f.shortName} customs confiscated contraband and fined ${fine} cr (-12 Rep).`
        ),
      }));
    } else {
      soundFX.playClick();
      setEventBanner(`Cleared ${f.shortName} orbital customs scan (+2 Rep).`);
      setState((prev) => ({
        ...prev,
        factions: {
          ...prev.factions,
          [fid]: { ...f, playerRep: Math.min(100, f.playerRep + 2) },
        },
        pendingEncounter: null,
        logs: addLog(prev, 'Politics', `Cleared ${f.shortName} orbital customs scan (+2 Rep).`),
      }));
    }
  };

  const handleResolveSalvage = (choice: 'scan' | 'eva' | 'ignore') => {
    const res = resolveSalvageEncounter(state, choice);
    if (choice === 'ignore') soundFX.playClick();
    else if (res.feedback.includes('Took -')) soundFX.playAlert();
    else soundFX.playVictory();
    setState(res.state);
    setEventBanner(res.feedback);
  };

  const handleResolveAnomaly = (choice: 'navigate' | 'harvest' | 'bypass') => {
    const res = resolveAnomalyEncounter(state, choice);
    if (choice === 'bypass') soundFX.playWarp();
    else if (res.feedback.includes('Hull')) soundFX.playAlert();
    else soundFX.playVictory();
    setState(res.state);
    setEventBanner(res.feedback);
  };

  const handleResolveTrader = (action: 'buy' | 'fence' | 'leave') => {
    const res = resolveTraderEncounter(state, action);
    if (action === 'leave') soundFX.playClick();
    else soundFX.playTrade();
    setState(res.state);
    setEventBanner(res.feedback);
  };

  const handleResolveDistress = (choice: 'jam' | 'ignore') => {
    const res = resolveDistressEncounter(state, choice);
    if (res.triggeredCombat) soundFX.playAlert();
    else if (choice === 'ignore') soundFX.playClick();
    else soundFX.playVictory();
    setState(res.state);
    setEventBanner(res.feedback);
  };

  // Debug Console Dispatcher
  const handleDebugAction = (action: DebugAction) => {
    soundFX.playClick();
    setState((prev) => {
      switch (action.type) {
        case 'addCredits':
          return { ...prev, credits: prev.credits + action.amount };
        case 'refillFuel':
          return { ...prev, ship: { ...prev.ship, fuel: prev.ship.maxFuel } };
        case 'fullRepair':
          return {
            ...prev,
            ship: { ...prev.ship, hull: prev.ship.maxHull, shields: prev.ship.maxShields },
          };
        case 'unlockAllPermits': {
          const nextFactions = { ...prev.factions };
          (Object.keys(nextFactions) as FactionId[]).forEach((fid) => {
            nextFactions[fid] = { ...nextFactions[fid], permitTier: 3 };
          });
          return { ...prev, factions: nextFactions };
        }
        case 'setHull': {
          const tpl = SHIP_HULLS.find((h) => h.id === action.hullId);
          if (!tpl) return prev;
          return {
            ...prev,
            ship: {
              ...prev.ship,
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
            },
          };
        }
        case 'healAllCrew':
          return {
            ...prev,
            crew: prev.crew.map((m) => ({ ...m, hp: m.maxHp, injuredWeeks: 0 })),
          };
        case 'maxMorale':
          return {
            ...prev,
            crew: prev.crew.map((m) => ({ ...m, morale: 100 })),
          };
        case 'grantCrewXp':
          return awardCrewXp(prev, action.amount);
        case 'spawnOfficer': {
          if (prev.crew.length >= prev.ship.maxCrew) return prev;
          const rng = new SeededRNG(`dbg_${Date.now()}`);
          const officer = createCrewMember(
            rng,
            rng.pick(CREW_ROLES),
            3,
            prev.crew.filter((m) => m.isOfficer).length < prev.ship.maxOfficers
          );
          return { ...prev, crew: [...prev.crew, officer] };
        }
        case 'revealAllSystems': {
          const nextSystems = { ...prev.systems };
          for (const sid of prev.systemOrder) {
            nextSystems[sid] = { ...nextSystems[sid], discovered: true };
          }
          return { ...prev, systems: nextSystems };
        }
        case 'advanceWeeks':
          return advanceWeekAndSimulateGalaxy(prev, action.weeks);
        case 'teleportSystem': {
          const target = prev.systems[action.systemId];
          if (!target) return prev;
          return {
            ...prev,
            currentSystemId: target.id,
            systems: {
              ...prev.systems,
              [target.id]: { ...target, discovered: true },
            },
            logs: addLog(prev, 'System', `Debug teleport to ${target.name}.`),
          };
        }
        case 'forceEncounter':
          setDebugOpen(false);
          return {
            ...prev,
            pendingEncounter: buildPendingEncounter(prev, action.encounterType),
          };
        case 'adjustRep': {
          const f = prev.factions[action.factionId];
          return {
            ...prev,
            factions: {
              ...prev.factions,
              [action.factionId]: {
                ...f,
                playerRep: Math.max(-100, Math.min(100, f.playerRep + action.delta)),
              },
            },
          };
        }
        case 'clearAllBounties': {
          const nextFactions = { ...prev.factions };
          (Object.keys(nextFactions) as FactionId[]).forEach((fid) => {
            nextFactions[fid] = { ...nextFactions[fid], bounty: 0 };
          });
          return { ...prev, factions: nextFactions };
        }
        case 'setDiplomacy': {
          if (action.a === action.b) return prev;
          return {
            ...prev,
            diplomacy: {
              ...prev.diplomacy,
              [action.a]: { ...prev.diplomacy[action.a], [action.b]: action.relation },
              [action.b]: { ...prev.diplomacy[action.b], [action.a]: action.relation },
            },
          };
        }
        case 'setRumor': {
          const sys = prev.systems[prev.currentSystemId];
          const rng = new SeededRNG(`${prev.seed}_dbg_${Date.now()}`);
          return {
            ...prev,
            systems: {
              ...prev.systems,
              [sys.id]: {
                ...sys,
                rumor: action.rumor,
                rumorTurnsLeft: action.rumor === 'Stable' ? 0 : 8,
                market: generateMarketForSystem(rng, sys.economy, sys.starportTier, action.rumor),
              },
            },
          };
        }
        case 'combatWin':
          if (!prev.combat) return prev;
          return {
            ...prev,
            combat: {
              ...prev.combat,
              spaceUnits: prev.combat.spaceUnits.map((u) =>
                u.team === 'enemy' ? { ...u, hp: 0, shields: 0 } : u
              ),
              boardingUnits: prev.combat.boardingUnits.map((u) =>
                u.team === 'enemy' ? { ...u, hp: 0, shields: 0 } : u
              ),
              enemy: { ...prev.combat.enemy, hull: 0, shields: 0 },
              outcome: 'victory',
              lootSalvaged: {
                credits: prev.combat.enemy.lootCredits,
                xp: prev.combat.enemy.xpReward,
              },
            },
          };
        case 'combatDamageEnemy':
          if (!prev.combat) return prev;
          return {
            ...prev,
            combat: {
              ...prev.combat,
              spaceUnits: prev.combat.spaceUnits.map((u) =>
                u.team === 'enemy' ? { ...u, hp: Math.max(1, u.hp - action.amount) } : u
              ),
              boardingUnits: prev.combat.boardingUnits.map((u) =>
                u.team === 'enemy' ? { ...u, hp: Math.max(1, u.hp - action.amount) } : u
              ),
              enemy: {
                ...prev.combat.enemy,
                hull: Math.max(1, prev.combat.enemy.hull - action.amount),
              },
            },
          };
        case 'combatRefillSelf': {
          if (!prev.combat) return prev;
          const activeId = prev.combat.activeUnitId;
          return {
            ...prev,
            ship: { ...prev.ship, hull: prev.ship.maxHull, shields: prev.ship.maxShields },
            combat: {
              ...prev.combat,
              spaceUnits: prev.combat.spaceUnits.map((u) =>
                u.team === 'player'
                  ? {
                      ...u,
                      hp: u.maxHp,
                      shields: u.maxShields,
                      hasMoved: u.id === activeId ? false : u.hasMoved,
                      hasActed: u.id === activeId ? false : u.hasActed,
                    }
                  : u
              ),
              boardingUnits: prev.combat.boardingUnits.map((u) =>
                u.team === 'player'
                  ? {
                      ...u,
                      hp: u.maxHp,
                      shields: u.maxShields,
                      hasMoved: u.id === activeId ? false : u.hasMoved,
                      hasActed: u.id === activeId ? false : u.hasActed,
                    }
                  : u
              ),
            },
          };
        }
        case 'combatToggleMode': {
          if (!prev.combat) return prev;
          if (prev.combat.mode === 'boarding') {
            return extractToSpaceMode(prev);
          }
          const aliveBoard = prev.combat.boardingUnits.filter((u) => u.hp > 0);
          const queue = aliveBoard.map((u) => u.id);
          return {
            ...prev,
            combat: {
              ...prev.combat,
              mode: 'boarding',
              gridWidth: BOARDING_GRID_W,
              gridHeight: BOARDING_GRID_H,
              turnQueue: queue,
              activeUnitId: queue[0] ?? prev.combat.activeUnitId,
              selectedAction: 'move',
            },
          };
        }
        case 'resetCampaign':
          localStorage.removeItem(SAVE_KEY);
          setSavedGame(null);
          setDebugOpen(false);
          return { ...generateInitialState('NEON-77'), screen: 'TITLE' };
      }
    });
  };

  if (state.screen === 'TITLE') {
    return (
      <TitleScreen
        hasSavedGame={Boolean(savedGame)}
        savedSummary={
          savedGame
            ? {
                captainName: savedGame.captainName,
                shipName: savedGame.ship.name,
                week: savedGame.week,
                credits: savedGame.credits,
              }
            : undefined
        }
        onStartNew={handleStartNew}
        onContinue={handleContinue}
      />
    );
  }

  if (state.screen === 'GAME_OVER') {
    return (
      <div className="min-h-screen bg-[#050809] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-[#091012] border border-fuchsia-700/60 rounded-2xl p-8 text-center space-y-5">
          <div className="text-xs font-medium text-fuchsia-400">Hull Catastrophe</div>
          <h1 className="font-display text-3xl font-bold text-white">
            {state.ship.name} Lost in the Void
          </h1>
          <p className="text-sm text-slate-300">
            Your ledger closed on Week {state.week} after {state.stats.jumpsMade} warp jumps and{' '}
            {state.stats.battlesWon} naval victories.
          </p>
          <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-[#050809] border border-[#223035] font-mono text-xs tabular-nums">
            <div>
              <div className="text-slate-400">Weeks</div>
              <div className="text-white font-bold text-base mt-0.5">{state.week}</div>
            </div>
            <div>
              <div className="text-slate-400">Trades</div>
              <div className="text-emerald-400 font-bold text-base mt-0.5">
                {state.stats.tradesCompleted}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Contracts</div>
              <div className="text-amber-300 font-bold text-base mt-0.5">
                {state.stats.contractsCompleted}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem(SAVE_KEY);
              setSavedGame(null);
              setState({ ...generateInitialState('NEON-77'), screen: 'TITLE' });
            }}
            className="min-h-[48px] w-full rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Start New Campaign</span>
          </button>
        </div>
      </div>
    );
  }

  const currentSys = state.systems[state.currentSystemId];
  const usedCargo = getUsedCargo(state);

  const navItems: { id: ActiveTab; label: string; icon: typeof Compass }[] = [
    { id: 'bridge', label: 'Bridge', icon: Compass },
    { id: 'map', label: 'Galaxy', icon: Map },
    { id: 'market', label: 'Exchange', icon: ArrowLeftRight },
    { id: 'crew', label: 'Crew', icon: Users },
    { id: 'politics', label: 'Politics', icon: Landmark },
    { id: 'shipyard', label: 'Shipyard', icon: Wrench },
  ];

  return (
    <div className="min-h-screen bg-[#050809] text-slate-100 flex flex-col pb-20 md:pb-8">
      {/* Top Bar (3-zone contract on desktop, compact 52px on mobile) */}
      <header className="sticky top-0 z-30 h-13 md:h-16 bg-[#070C0E]/95 border-b border-[#223035] px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
        <button
          type="button"
          onClick={() => {
            if (!state.combat) setActiveTab('bridge');
          }}
          className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Void Ledger
        </button>

        {/* Desktop Nav Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={Boolean(state.combat)}
              onClick={() => {
                soundFX.playClick();
                setActiveTab(item.id);
              }}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40 ${
                activeTab === item.id && !state.combat
                  ? 'text-emerald-400 border-b-2 border-emerald-400'
                  : 'hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Right Primary Utility Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="w-9 h-9 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setDebugOpen(true)}
            className="h-9 px-3.5 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-emerald-500/40 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Bug className="w-3.5 h-3.5" />
            <span>Debug</span>
          </button>
        </div>
      </header>

      {/* Command Telemetry Strip (Non-sticky below header) */}
      <div className="bg-[#091012] border-b border-[#223035] px-4 sm:px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300">
            <span>
              Week <strong className="text-white">{state.week}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              System <strong className="text-emerald-300">{currentSys.name}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Credits <strong className="text-amber-300">{state.credits.toLocaleString()} cr</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300">
            <span>
              Hull <strong className="text-emerald-400">{state.ship.hull}/{state.ship.maxHull}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Fuel <strong className="text-amber-300">{state.ship.fuel}/{state.ship.maxFuel}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Cargo <strong className="text-fuchsia-300">{usedCargo}/{state.ship.maxCargo}t</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Crew <strong className="text-white">{state.crew.length}/{state.ship.maxCrew}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {eventBanner && !state.combat && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-[#0B1214] border border-emerald-500/40 text-xs sm:text-sm text-emerald-100 flex items-center justify-between gap-4">
            <span>{eventBanner}</span>
            <button
              type="button"
              onClick={() => setEventBanner(null)}
              className="text-xs font-semibold text-emerald-300 hover:text-white shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {state.combat ? (
          <CombatView
            state={state}
            onTileClick={(x, z) => {
              soundFX.playClick();
              setState((prev) => tacticalMoveUnit(prev, x, z));
            }}
            onUnitClick={(unitId) => {
              setState((prev) => {
                if (!prev.combat) return prev;
                const active = getActiveTacticalUnit(prev.combat);
                const units =
                  prev.combat.mode === 'space'
                    ? prev.combat.spaceUnits
                    : prev.combat.boardingUnits;
                const clicked = units.find((u) => u.id === unitId);
                if (!clicked || !active || active.team !== 'player') return prev;
                if (clicked.team === 'enemy' && !active.hasActed) {
                  soundFX.playLaser();
                  return tacticalAttackTarget(prev, unitId, prev.combat.selectedWeaponIndex);
                }
                return prev;
              });
            }}
            onSetAction={(action) => {
              soundFX.playClick();
              setState((prev) =>
                prev.combat ? { ...prev, combat: { ...prev.combat, selectedAction: action } } : prev
              );
            }}
            onSelectWeapon={(idx) => {
              soundFX.playClick();
              setState((prev) =>
                prev.combat
                  ? { ...prev, combat: { ...prev.combat, selectedWeaponIndex: idx } }
                  : prev
              );
            }}
            onSetFacing={(facing) => {
              soundFX.playClick();
              setState((prev) => tacticalSetFacing(prev, facing));
            }}
            onUseTalent={(tid) => {
              soundFX.playClick();
              setState((prev) => tacticalUseTalent(prev, tid));
            }}
            onBoardEnemy={() => {
              soundFX.playAlert();
              setState((prev) => launchBoardingAction(prev));
            }}
            onExtract={() => {
              soundFX.playWarp();
              setState((prev) => extractToSpaceMode(prev));
            }}
            onAttemptEscape={() => {
              soundFX.playWarp();
              setState((prev) => tacticalAttemptEscape(prev));
            }}
            onEndTurn={() => {
              soundFX.playClick();
              setState((prev) => tacticalEndPlayerUnitTurn(prev));
            }}
            onFinalize={() => {
              soundFX.playVictory();
              setState((prev) => finalizeCombatOutcome(prev));
            }}
          />
        ) : (
          <>
            {activeTab === 'bridge' && (
              <BridgeView
                state={state}
                onRefuel={handleRefuel}
                onRepair={handleRepair}
                onOrbitalOp={handleOrbitalOp}
                onNavigate={(tab) => setActiveTab(tab)}
                onAcceptContract={handleAcceptContract}
              />
            )}

            {activeTab === 'map' && (
              <GalaxyMapView state={state} onJump={handleJump} />
            )}

            {activeTab === 'market' && (
              <MarketView
                state={state}
                onBuy={(cid, qty) => {
                  soundFX.playTrade();
                  setState((prev) => buyCommodity(prev, cid, qty));
                }}
                onSell={(cid, qty) => {
                  soundFX.playTrade();
                  setState((prev) => sellCommodity(prev, cid, qty));
                }}
                onDeliverCargoContract={handleDeliverCargoContract}
              />
            )}

            {activeTab === 'crew' && (
              <CrewView
                state={state}
                onChangeRole={handleChangeRole}
                onToggleOfficer={handleToggleOfficer}
                onPayBonus={handlePayBonus}
                onHealCrew={handleHealCrew}
                onDismissCrew={handleDismissCrew}
                onRecruit={handleRecruit}
              />
            )}

            {activeTab === 'politics' && (
              <PoliticsView
                state={state}
                onBuyPermit={handleBuyPermit}
                onPayBounty={handlePayBounty}
                onExecuteContractStep={handleExecuteContractStep}
                onAbandonContract={handleAbandonContract}
              />
            )}

            {activeTab === 'shipyard' && (
              <ShipyardView
                state={state}
                onBuyHull={(hid) => {
                  soundFX.playTrade();
                  setState((prev) => upgradeHull(prev, hid));
                }}
                onInstallUpgrade={(uid) => {
                  soundFX.playTrade();
                  setState((prev) => installUpgrade(prev, uid));
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Thumb Navigation (Height 56px, <=15% cap with top bar) */}
      {!state.combat && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#070C0E]/96 border-t border-[#223035] grid grid-cols-6 items-center"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setActiveTab(item.id);
                }}
                className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Pre-Combat & Warp-Lane Event Dialog */}
      {state.pendingEncounter && !state.combat && (
        <EncounterModal
          state={state}
          onFight={handleEncounterFight}
          onEvade={handleEncounterEvade}
          onBribe={handleEncounterBribe}
          onParley={handleEncounterParley}
          onSubmitInspection={handleSubmitInspection}
          onResolveSalvage={handleResolveSalvage}
          onResolveAnomaly={handleResolveAnomaly}
          onResolveTrader={handleResolveTrader}
          onResolveDistress={handleResolveDistress}
        />
      )}

      {/* Uncluttered Tabbed Debug Menu */}
      {debugOpen && (
        <DebugModal
          state={state}
          onClose={() => setDebugOpen(false)}
          onAction={handleDebugAction}
        />
      )}
    </div>
  );
}
