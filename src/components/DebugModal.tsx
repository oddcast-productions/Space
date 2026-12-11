import { useMemo, useState } from 'react';
import { X, Copy, Check, RotateCw, RefreshCcw, Box } from 'lucide-react';
import { CREW_ROLES, FACTION_TEMPLATES, SHIP_HULLS } from '../game/constants';
import type { FactionId, FactionRelationState, GameState, PendingEncounterType, SystemRumor } from '../game/types';
import { EXTERNAL_GLB_URLS } from '../three/externalAssets';
import {
  DebugModelViewerCanvas,
  type DebugModelCategory,
  type DebugModelSpec,
  type DebugModelStats,
} from './three/DebugModelViewerCanvas';

export type DebugAction =
  | { type: 'addCredits'; amount: number }
  | { type: 'refillFuel' }
  | { type: 'fullRepair' }
  | { type: 'unlockAllPermits' }
  | { type: 'setHull'; hullId: string }
  | { type: 'healAllCrew' }
  | { type: 'maxMorale' }
  | { type: 'grantCrewXp'; amount: number }
  | { type: 'spawnOfficer' }
  | { type: 'revealAllSystems' }
  | { type: 'advanceWeeks'; weeks: number }
  | { type: 'teleportSystem'; systemId: string }
  | { type: 'forceEncounter'; encounterType: PendingEncounterType }
  | { type: 'adjustRep'; factionId: FactionId; delta: number }
  | { type: 'clearAllBounties' }
  | { type: 'setDiplomacy'; a: FactionId; b: FactionId; relation: FactionRelationState }
  | { type: 'setRumor'; rumor: SystemRumor }
  | { type: 'combatWin' }
  | { type: 'combatDamageEnemy'; amount: number }
  | { type: 'combatRefillSelf' }
  | { type: 'combatToggleMode' }
  | { type: 'resetCampaign' };

interface DebugModalProps {
  state: GameState;
  onClose: () => void;
  onAction: (action: DebugAction) => void;
}

type DebugSection = 'models' | 'resources' | 'crew' | 'galaxy' | 'politics' | 'combat';

const VAULT_CATALOG: Omit<DebugModelSpec, 'isEnemy' | 'useExternalGLB'>[] = [
  // Ships (7)
  {
    id: 'ship_void_leviathan',
    label: 'Void Leviathan',
    subtitle: 'Biomech Dreadnought · Procedural Hero',
    category: 'ship',
    shipVariant: 'void_leviathan',
  },
  {
    id: 'ship_valkyrie_corvette',
    label: 'Valkyrie Corvette',
    subtitle: 'Light Courier · Gull-Wing',
    category: 'ship',
    shipVariant: 'valkyrie_corvette',
  },
  {
    id: 'ship_aegis_frigate',
    label: 'Aegis Strike Frigate',
    subtitle: 'Escort Frigate · Twin Turrets',
    category: 'ship',
    shipVariant: 'aegis_frigate',
  },
  {
    id: 'ship_sovereign_cruiser',
    label: 'Sovereign War Cruiser',
    subtitle: 'Capital Cruiser · Prow Ram',
    category: 'ship',
    shipVariant: 'sovereign_cruiser',
  },
  {
    id: 'ship_pirate_raider',
    label: 'Corsair Pirate Raider',
    subtitle: 'Forward-Swept Scythe',
    category: 'ship',
    shipVariant: 'pirate_raider',
  },
  {
    id: 'ship_patrol_cutter',
    label: 'Faction Patrol Cutter',
    subtitle: 'System Enforcement Vessel',
    category: 'ship',
    shipVariant: 'patrol_cutter',
  },
  {
    id: 'ship_escort_drone',
    label: 'Interceptor Escort Drone',
    subtitle: 'Autonomous Wingman',
    category: 'ship',
    shipVariant: 'escort_drone',
  },

  // Crew & Enemies (10 Crew Roles + 3 Enemies + 2 Extra Synth Frames)
  ...CREW_ROLES.map((role) => ({
    id: `crew_${role.toLowerCase()}`,
    label: role,
    subtitle: `Friendly Crew Specialist`,
    category: 'crew' as const,
    crewRole: role,
  })),
  {
    id: 'enemy_heavy_mech',
    label: 'Enemy Heavy Mech',
    subtitle: 'Hostile Boarding Boss Frame',
    category: 'crew',
    crewRole: 'Marine',
    glbOverrideUrl: EXTERNAL_GLB_URLS.enemyHeavyMech,
  },
  {
    id: 'enemy_trooper',
    label: 'Enemy Raider Trooper',
    subtitle: 'Hostile Boarding Squad',
    category: 'crew',
    crewRole: 'Spy',
    glbOverrideUrl: EXTERNAL_GLB_URLS.enemyTrooper,
  },
  {
    id: 'enemy_flying_drone',
    label: 'Enemy Flying Drone',
    subtitle: 'Hovering Security Gun-Drone',
    category: 'crew',
    crewRole: 'Pilot',
    glbOverrideUrl: EXTERNAL_GLB_URLS.enemyFlyingDrone,
  },
  {
    id: 'crew_xbot',
    label: 'Android Frame (Xbot)',
    subtitle: 'Rigged Synth Operative',
    category: 'crew',
    crewRole: 'Engineer',
    glbOverrideUrl: EXTERNAL_GLB_URLS.crewXbot,
  },
  {
    id: 'crew_robot',
    label: 'Expressive Deck Bot',
    subtitle: 'Automated Utility Unit',
    category: 'crew',
    crewRole: 'Medic',
    glbOverrideUrl: EXTERNAL_GLB_URLS.crewRobot,
  },

  // Starports (2)
  {
    id: 'port_citadel',
    label: 'Orbital Citadel Spire',
    subtitle: 'High-Tech & Trade Spire',
    category: 'starport',
    economy: 'High-Tech',
    factionColor: '#4ade80',
  },
  {
    id: 'port_refinery',
    label: 'Asteroid Refinery Port',
    subtitle: 'Mining & Smuggler Dock',
    category: 'starport',
    economy: 'Mining',
    factionColor: '#f59e0b',
  },

  // Planets & Star (5)
  {
    id: 'planet_terrestrial',
    label: 'Terrestrial World',
    subtitle: 'Oceans, Cities & Cloud Shell',
    category: 'planet',
    planetArchetype: 'terrestrial',
    economy: 'Agricultural',
    factionColor: '#4ade80',
  },
  {
    id: 'planet_gas_jupiter',
    label: 'Storm Gas Giant',
    subtitle: 'Banded Jovian Vortex',
    category: 'planet',
    planetArchetype: 'gas_jupiter',
    economy: 'Refinery',
    factionColor: '#f59e0b',
  },
  {
    id: 'planet_ice_saturn',
    label: 'Ringed Ice Giant',
    subtitle: 'Cassini Rings & Cyan Bands',
    category: 'planet',
    planetArchetype: 'ice_saturn',
    economy: 'Trade Hub',
    factionColor: '#22d3ee',
  },
  {
    id: 'planet_volcanic',
    label: 'Volcanic Magma World',
    subtitle: 'Molten Fissures & Moons',
    category: 'planet',
    planetArchetype: 'volcanic',
    economy: 'Mining',
    factionColor: '#f97316',
  },
  {
    id: 'planet_solar_star',
    label: 'Convective Solar Star',
    subtitle: 'Animated GLSL Plasma & Corona',
    category: 'planet',
    planetArchetype: 'solar_star',
  },

  // Tactical Props & VFX (6)
  {
    id: 'prop_asteroid',
    label: 'Cratered Asteroid',
    subtitle: 'Space Tactical Obstacle',
    category: 'prop',
    propKind: 'asteroid',
  },
  {
    id: 'prop_nebula',
    label: 'Volumetric Nebula Cloud',
    subtitle: 'Animated Sensor-Jamming Tile',
    category: 'prop',
    propKind: 'nebula',
  },
  {
    id: 'prop_bulkhead',
    label: 'Deck Bulkhead Cover',
    subtitle: 'Boarding Barricade / Lootbox',
    category: 'prop',
    propKind: 'bulkhead',
  },
  {
    id: 'prop_reactor',
    label: 'Plasma Reactor Core',
    subtitle: 'Boarding Power Conduit',
    category: 'prop',
    propKind: 'reactor',
  },
  {
    id: 'prop_console',
    label: 'Tactical Holo-Console',
    subtitle: 'Boarding Bridge Terminal',
    category: 'prop',
    propKind: 'console',
  },
  {
    id: 'prop_turret',
    label: 'Defense Laser Turret',
    subtitle: 'Automated Deck Sentry GLB',
    category: 'prop',
    propKind: 'turret',
  },
];

const CATEGORY_LABELS: { id: DebugModelCategory; label: string }[] = [
  { id: 'ship', label: 'Ships (7)' },
  { id: 'crew', label: 'Crew & Enemies (15)' },
  { id: 'starport', label: 'Starports (2)' },
  { id: 'planet', label: 'Planets & Star (5)' },
  { id: 'prop', label: 'Props & VFX (6)' },
];

export function DebugModal({ state, onClose, onAction }: DebugModalProps) {
  const [section, setSection] = useState<DebugSection>('models');
  const [vaultCategory, setVaultCategory] = useState<DebugModelCategory>('ship');
  const [selectedModelId, setSelectedModelId] = useState<string>('ship_void_leviathan');
  const [enemyLivery, setEnemyLivery] = useState(false);
  const [useExternalGLB, setUseExternalGLB] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [modelStats, setModelStats] = useState<DebugModelStats>({
    meshes: 0,
    triangles: 0,
    sourceLabel: 'Procedural',
  });

  const [teleportId, setTeleportId] = useState(state.currentSystemId);
  const [facA, setFacA] = useState<FactionId>('aether');
  const [facB, setFacB] = useState<FactionId>('crimson');
  const [relValue, setRelValue] = useState<FactionRelationState>('Solar War');
  const [copied, setCopied] = useState(false);

  const filteredModels = useMemo(
    () => VAULT_CATALOG.filter((m) => m.category === vaultCategory),
    [vaultCategory]
  );

  const activeEntry = useMemo(
    () => VAULT_CATALOG.find((m) => m.id === selectedModelId) ?? VAULT_CATALOG[0],
    [selectedModelId]
  );

  const activeSpec: DebugModelSpec = useMemo(() => {
    const forceEnemy =
      activeEntry.id.startsWith('enemy_') || enemyLivery;
    return {
      ...activeEntry,
      isEnemy: forceEnemy,
      useExternalGLB,
    };
  }, [activeEntry, enemyLivery, useExternalGLB]);

  const supportsExternalToggle =
    (activeEntry.category === 'ship' && activeEntry.shipVariant !== 'void_leviathan') ||
    (activeEntry.category === 'crew' && !activeEntry.glbOverrideUrl) ||
    activeEntry.propKind === 'bulkhead' ||
    activeEntry.propKind === 'console';

  const supportsEnemyToggle =
    activeEntry.category === 'ship' ||
    (activeEntry.category === 'crew' && !activeEntry.id.startsWith('enemy_'));

  const copyJson = () => {
    navigator.clipboard?.writeText(JSON.stringify(state, null, 2)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#040708]/88 flex items-center justify-center p-2 sm:p-5">
      <div
        className={`w-full ${
          section === 'models' ? 'max-w-5xl' : 'max-w-3xl'
        } max-h-[92vh] bg-[#091012] border border-[#2A3B40] rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#223035] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Developer Debug Console</h2>
            <p className="text-xs text-slate-400">
              Seed <span className="font-mono text-emerald-300">{state.seed}</span> · Week{' '}
              <span className="font-mono tabular-nums">{state.week}</span> · System{' '}
              {state.systems[state.currentSystemId]?.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Debug Menu"
            className="w-10 h-10 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="px-5 py-2.5 border-b border-[#223035] flex items-center gap-1.5 overflow-x-auto bg-[#050809]">
          {(
            [
              { id: 'models', label: '3D Models (35)' },
              { id: 'resources', label: 'Ship & Credits' },
              { id: 'crew', label: 'Crew' },
              { id: 'galaxy', label: 'Galaxy & Events' },
              { id: 'politics', label: 'Politics & Market' },
              { id: 'combat', label: 'Combat & Save' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                section === t.id
                  ? 'bg-emerald-400 text-slate-950'
                  : 'text-slate-400 hover:text-white hover:bg-[#10191C]'
              }`}
            >
              {t.id === 'models' && <Box className="w-3.5 h-3.5" />}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          {section === 'models' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Left Column: Category Tabs + Full Model Roster */}
              <div className="lg:col-span-5 flex flex-col gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_LABELS.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setVaultCategory(cat.id);
                        const first = VAULT_CATALOG.find((m) => m.category === cat.id);
                        if (first) setSelectedModelId(first.id);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        vaultCategory === cat.id
                          ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                          : 'bg-[#0D1518] border-[#223035] text-slate-400 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5 overflow-y-auto max-h-[320px] lg:max-h-[410px] pr-1">
                  {filteredModels.map((item) => {
                    const selected = item.id === activeEntry.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedModelId(item.id)}
                        className={`w-full px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-emerald-950/45 border-emerald-400 text-white'
                            : 'bg-[#0D1518] border-[#223035] text-slate-300 hover:border-[#344A52]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        </div>
                        {item.shipVariant === 'void_leviathan' && (
                          <span className="text-[10px] font-mono text-fuchsia-300 shrink-0">
                            Hero
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Interactive Live 3D Orbit Viewport + Controls */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div className="relative h-[320px] sm:h-[395px] rounded-2xl overflow-hidden border border-[#223035] bg-[#050809]">
                  <DebugModelViewerCanvas
                    spec={activeSpec}
                    autoRotate={autoRotate}
                    resetSignal={resetSignal}
                    onStatsChange={setModelStats}
                  />

                  <div className="absolute top-3 left-3 z-10 pointer-events-none bg-[#070C0E]/92 border border-[#223035] rounded-xl px-3 py-2 max-w-xs">
                    <div className="text-xs font-bold text-white">{activeEntry.label}</div>
                    <div className="text-[11px] text-emerald-300 font-mono tabular-nums">
                      {modelStats.sourceLabel} · {modelStats.meshes} meshes ·{' '}
                      {modelStats.triangles.toLocaleString()} tris
                    </div>
                  </div>

                  <div className="absolute bottom-3 left-3 right-3 z-10 pointer-events-none flex items-center justify-between text-[11px] text-slate-400">
                    <span className="bg-[#070C0E]/90 border border-[#223035] rounded-lg px-2.5 py-1">
                      Drag to orbit · Scroll to zoom · Right-drag to pan
                    </span>
                  </div>
                </div>

                {/* Live Inspector Toggles */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoRotate((v) => !v)}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      autoRotate
                        ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                        : 'bg-[#10191C] border-[#223035] text-slate-300'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Auto-Rotate: {autoRotate ? 'On' : 'Off'}</span>
                  </button>

                  {supportsEnemyToggle && (
                    <button
                      type="button"
                      onClick={() => setEnemyLivery((v) => !v)}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        enemyLivery
                          ? 'bg-fuchsia-950/70 border-fuchsia-500/70 text-fuchsia-200'
                          : 'bg-[#10191C] border-[#223035] text-slate-300'
                      }`}
                    >
                      Hostile Livery: {enemyLivery ? 'On' : 'Off'}
                    </button>
                  )}

                  {supportsExternalToggle && (
                    <button
                      type="button"
                      onClick={() => setUseExternalGLB((v) => !v)}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        useExternalGLB
                          ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                          : 'bg-[#10191C] border-[#223035] text-slate-300'
                      }`}
                    >
                      Mesh Source: {useExternalGLB ? 'CC0 GLB' : 'Procedural'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setResetSignal((n) => n + 1)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-slate-200 flex items-center gap-1.5 ml-auto cursor-pointer"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" />
                    <span>Reset View</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === 'resources' && (
            <div className="space-y-5">
              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Credits Injection</div>
                <div className="flex flex-wrap gap-2">
                  {[1000, 10000, 100000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => onAction({ type: 'addCredits', amount: amt })}
                      className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-mono font-semibold text-amber-300 cursor-pointer"
                    >
                      +{amt.toLocaleString()} cr
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Vessel Maintenance & Clearance</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'refillFuel' })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-white cursor-pointer"
                  >
                    Refill Fuel
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'fullRepair' })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-emerald-300 cursor-pointer"
                  >
                    Full Hull & Shields
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'unlockAllPermits' })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-emerald-300 cursor-pointer"
                  >
                    Unlock Tier 3 Permits (All Factions)
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Instant Hull Swap</div>
                <div className="flex flex-wrap gap-2">
                  {SHIP_HULLS.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onAction({ type: 'setHull', hullId: h.id })}
                      className={`min-h-[40px] px-4 rounded-xl border text-xs font-semibold cursor-pointer ${
                        state.ship.hullId === h.id
                          ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200'
                          : 'bg-[#10191C] border-[#223035] text-white hover:bg-[#19262A]'
                      }`}
                    >
                      {h.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'crew' && (
            <div className="space-y-4">
              <div className="text-xs font-medium text-slate-400">Roster Adjustments</div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onAction({ type: 'healAllCrew' })}
                  className="min-h-[42px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-emerald-300 cursor-pointer"
                >
                  Heal All Crew & Clear Injuries
                </button>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'maxMorale' })}
                  className="min-h-[42px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-emerald-300 cursor-pointer"
                >
                  Set 100% Morale
                </button>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'grantCrewXp', amount: 250 })}
                  className="min-h-[42px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-amber-300 cursor-pointer"
                >
                  Grant +250 XP to All Crew
                </button>
                <button
                  type="button"
                  onClick={() => onAction({ type: 'spawnOfficer' })}
                  className="min-h-[42px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-fuchsia-300 cursor-pointer"
                >
                  Add Level 3 Specialist Officer
                </button>
              </div>
            </div>
          )}

          {section === 'galaxy' && (
            <div className="space-y-5">
              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Exploration & Time</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'revealAllSystems' })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-emerald-300 cursor-pointer"
                  >
                    Reveal Entire Galaxy
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'advanceWeeks', weeks: 1 })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-white cursor-pointer"
                  >
                    Advance +1 Week
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'advanceWeeks', weeks: 4 })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-white cursor-pointer"
                  >
                    Advance +4 Weeks
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Teleport to Sector</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={teleportId}
                    onChange={(e) => setTeleportId(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl bg-[#050809] border border-[#2A3B40] text-xs text-white"
                  >
                    {state.systemOrder.map((sid) => (
                      <option key={sid} value={sid}>
                        {state.systems[sid].name} ({state.systems[sid].economy})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'teleportSystem', systemId: teleportId })}
                    className="min-h-[40px] px-5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    Teleport
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Trigger Encounter</div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      'Pirate Ambush',
                      'Faction Inspection',
                      'Merchant Distress',
                      'Rival Privateer',
                      'Void Salvage',
                      'Cosmic Anomaly',
                      'Rogue Trader',
                    ] as const
                  ).map((etype) => (
                    <button
                      key={etype}
                      type="button"
                      onClick={() => onAction({ type: 'forceEncounter', encounterType: etype })}
                      className="min-h-[40px] px-3.5 rounded-xl bg-fuchsia-950/60 hover:bg-fuchsia-900 border border-fuchsia-700/70 text-xs font-semibold text-fuchsia-200 cursor-pointer"
                    >
                      {etype}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'politics' && (
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-400">Faction Reputation</span>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'clearAllBounties' })}
                    className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    Clear All Bounties
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {FACTION_TEMPLATES.map((ft) => {
                    const f = state.factions[ft.id];
                    return (
                      <div
                        key={ft.id}
                        className="p-2.5 rounded-xl bg-[#050809] border border-[#223035] flex items-center justify-between"
                      >
                        <span className="text-xs font-semibold" style={{ color: f.color }}>
                          {f.shortName}{' '}
                          <span className="font-mono text-slate-300">
                            ({f.playerRep >= 0 ? `+${f.playerRep}` : f.playerRep})
                          </span>
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAction({ type: 'adjustRep', factionId: ft.id, delta: -25 })}
                            className="h-8 px-2.5 rounded-lg bg-[#10191C] hover:bg-fuchsia-950 text-xs font-mono text-fuchsia-300 cursor-pointer"
                          >
                            -25
                          </button>
                          <button
                            type="button"
                            onClick={() => onAction({ type: 'adjustRep', factionId: ft.id, delta: 25 })}
                            className="h-8 px-2.5 rounded-lg bg-[#10191C] hover:bg-emerald-950 text-xs font-mono text-emerald-300 cursor-pointer"
                          >
                            +25
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Set Inter-Faction Diplomacy</div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={facA}
                    onChange={(e) => setFacA(e.target.value as FactionId)}
                    className="h-10 px-3 rounded-xl bg-[#050809] border border-[#2A3B40] text-xs text-white"
                  >
                    {FACTION_TEMPLATES.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.shortName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={facB}
                    onChange={(e) => setFacB(e.target.value as FactionId)}
                    className="h-10 px-3 rounded-xl bg-[#050809] border border-[#2A3B40] text-xs text-white"
                  >
                    {FACTION_TEMPLATES.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.shortName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={relValue}
                    onChange={(e) => setRelValue(e.target.value as FactionRelationState)}
                    className="h-10 px-3 rounded-xl bg-[#050809] border border-[#2A3B40] text-xs text-white"
                  >
                    {(['Allied', 'Trade Pact', 'Neutral', 'Rival', 'Cold War', 'Solar War'] as const).map(
                      (r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      )
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={facA === facB}
                    onClick={() =>
                      onAction({ type: 'setDiplomacy', a: facA, b: facB, relation: relValue })
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    Apply Treaty
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Current System Rumor / Market Shift
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['Stable', 'Trade Boom', 'Orbital Blockade', 'Pirate Surge', 'Solar Storm'] as const).map(
                    (rum) => (
                      <button
                        key={rum}
                        type="button"
                        onClick={() => onAction({ type: 'setRumor', rumor: rum })}
                        className="min-h-[38px] px-3 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-medium text-amber-200 cursor-pointer"
                      >
                        {rum}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {section === 'combat' && (
            <div className="space-y-5">
              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Active Combat Overrides {state.combat ? '(Combat Active)' : '(Enter Combat to Use)'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!state.combat}
                    onClick={() => onAction({ type: 'combatWin' })}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-xs font-semibold text-slate-950 cursor-pointer"
                  >
                    Instant Victory
                  </button>
                  <button
                    type="button"
                    disabled={!state.combat}
                    onClick={() => onAction({ type: 'combatDamageEnemy', amount: 50 })}
                    className="min-h-[40px] px-4 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                  >
                    -50 Enemy HP
                  </button>
                  <button
                    type="button"
                    disabled={!state.combat}
                    onClick={() => onAction({ type: 'combatRefillSelf' })}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-semibold text-emerald-300 cursor-pointer"
                  >
                    Refill Player AP & Shields
                  </button>
                </div>

                {state.combat && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">
                      Current Arena:{' '}
                      <strong className="text-emerald-300">
                        {state.combat.mode === 'space' ? '3D Space Grid' : 'Deck Boarding Skirmish'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'combatToggleMode' })}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-xs font-semibold text-amber-200 cursor-pointer"
                    >
                      Switch to {state.combat.mode === 'space' ? 'Boarding Deck' : 'Space Grid'}
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#223035]">
                <div className="text-xs font-medium text-slate-400 mb-2">Save State & Campaign</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={copyJson}
                    className="min-h-[40px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Copied Save JSON' : 'Copy Save JSON'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'resetCampaign' })}
                    className="min-h-[40px] px-4 rounded-xl bg-fuchsia-950/70 hover:bg-fuchsia-900 border border-fuchsia-700 text-xs font-semibold text-fuchsia-200 cursor-pointer"
                  >
                    Return to Title / Reset Save
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
