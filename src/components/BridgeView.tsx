import { useState } from 'react';
import {
  Fuel,
  Wrench,
  ShieldAlert,
  Eye,
  Pickaxe,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileText,
  Activity,
  CheckCircle2,
} from 'lucide-react';
import { getCaptainPortraitUrl, getStarportArtForEconomy } from '../game/constants';
import { computeSkillPools } from '../game/generator';
import { getRepRankTitle, getWeeklyCrewUpkeep } from '../game/engine';
import type { ActiveTab, GameState } from '../game/types';
import { ArtImage } from './ArtImage';
import { OrbitalBridgeCanvas } from './three/OrbitalBridgeCanvas';

interface BridgeViewProps {
  state: GameState;
  onRefuel: () => void;
  onRepair: () => void;
  onOrbitalOp: (op: 'patrol' | 'spy' | 'salvage') => string;
  onNavigate: (tab: ActiveTab) => void;
  onAcceptContract: (contractId: string) => void;
}

type BridgeDrawer = 'ops' | 'contracts' | 'skills' | 'log';

export function BridgeView({
  state,
  onRefuel,
  onRepair,
  onOrbitalOp,
  onNavigate,
  onAcceptContract,
}: BridgeViewProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<BridgeDrawer>('ops');
  const [opFeedback, setOpFeedback] = useState<string | null>(null);
  const [showStarportBrief, setShowStarportBrief] = useState(false);

  const sys = state.systems[state.currentSystemId];
  const faction = state.factions[sys.factionId];
  const pools = computeSkillPools(state);

  const missingFuel = state.ship.maxFuel - state.ship.fuel;
  const refuelCost = missingFuel * sys.fuelPrice;
  const missingHull = state.ship.maxHull - state.ship.hull;
  const repairCost = missingHull * sys.repairCostPerHp;
  const upkeep = getWeeklyCrewUpkeep(state);
  const starportArt = getStarportArtForEconomy(sys.economy);

  const handleOp = (op: 'patrol' | 'spy' | 'salvage') => {
    const msg = onOrbitalOp(op);
    setOpFeedback(msg);
  };

  return (
    <div className="relative w-full h-[calc(100vh-148px)] min-h-[540px] rounded-2xl overflow-hidden border border-[#223035] bg-[#050809]">
      {/* Live 3D Orbital Starport & Ship Diorama */}
      <div className="absolute inset-0">
        <OrbitalBridgeCanvas
          hullId={state.ship.hullId}
          economy={sys.economy}
          factionColor={faction.color}
          fallbackImg={starportArt}
          planetSeed={`${state.seed}_${sys.id}`}
        />
      </div>

      {/* Top-Left Sleek Floating Sector Telemetry Overlay */}
      <div className="relative z-10 pointer-events-none p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="pointer-events-auto bg-[#070C0E]/92 border border-[#223035] rounded-xl p-3.5 max-w-md flex items-center gap-3.5 shadow-xl">
          <ArtImage
            src={getCaptainPortraitUrl(state.captainPortraitId)}
            alt={state.captainName}
            className="w-12 h-12 rounded-lg border border-emerald-500/45 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] font-medium" style={{ color: faction.color }}>
              {faction.name} · {sys.economy} · Danger {sys.danger}/10
            </div>
            <h2 className="font-display text-lg font-bold text-white truncate">
              {sys.name} Orbital Dock
            </h2>
            <div className="text-[11px] text-slate-400 truncate">
              {getRepRankTitle(faction.playerRep)} ({faction.playerRep >= 0 ? `+${faction.playerRep}` : faction.playerRep}) · {sys.rumor}
            </div>
          </div>
        </div>

        {/* Top-Right Quick Actions */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowStarportBrief((v) => !v)}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#091012]/94 hover:bg-[#142024] border border-[#2A3B40] text-xs font-semibold text-slate-200 cursor-pointer"
          >
            {showStarportBrief ? '3D Orbit View' : 'Starport Visor'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <span>Galaxy Map</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional High-Res Hand-Drawn Starport Art Visor */}
      {showStarportBrief && (
        <div className="absolute top-24 right-4 z-10 w-72 sm:w-80 rounded-xl overflow-hidden border border-[#2A3B40] bg-[#091012]/95 shadow-2xl">
          <div className="h-36">
            <ArtImage src={starportArt} alt={`${sys.name} biome art`} className="w-full h-full" />
          </div>
          <div className="p-3 text-xs text-slate-300">
            <div className="font-semibold text-white">{sys.name} · Tier {sys.starportTier}</div>
            <div className="text-slate-400 mt-0.5">
              Pop {sys.population} · Fuel {sys.fuelPrice} cr/u · Repair {sys.repairCostPerHp} cr/HP
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Command Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-4xl">
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            className="h-8 px-4 rounded-t-xl bg-[#091012]/95 border border-b-0 border-[#2A3B40] text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            {drawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{drawerOpen ? 'Hide Bridge Dock' : 'Show Bridge Dock'}</span>
          </button>
        </div>

        {drawerOpen && (
          <div className="bg-[#091012]/95 border border-[#223035] rounded-2xl p-3.5 sm:p-4 shadow-2xl space-y-3">
            {/* Dock Tabs + Quick Dock Refuel/Repair */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#223035]">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'ops', label: 'Orbital Ops' },
                    { id: 'contracts', label: `Contracts (${sys.contracts.length})` },
                    { id: 'skills', label: 'Skill Pools' },
                    { id: 'log', label: "Captain's Log" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawerTab(t.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      drawerTab === t.id
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-[#10191C] text-slate-300 hover:bg-[#19262A]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefuel}
                  disabled={missingFuel === 0 || state.credits < sys.fuelPrice}
                  className="min-h-[36px] px-3 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-semibold text-amber-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Fuel className="w-3.5 h-3.5" />
                  <span>{missingFuel === 0 ? 'Fuel Full' : `Refuel (${refuelCost} cr)`}</span>
                </button>
                <button
                  type="button"
                  onClick={onRepair}
                  disabled={missingHull === 0 || state.credits < sys.repairCostPerHp}
                  className="min-h-[36px] px-3 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{missingHull === 0 ? 'Hull Intact' : `Repair (${repairCost} cr)`}</span>
                </button>
              </div>
            </div>

            {drawerTab === 'ops' && (
              <div className="space-y-2.5">
                {opFeedback && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-200">
                    {opFeedback}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleOp('patrol')}
                    className="min-h-[52px] px-3.5 py-2 rounded-xl bg-[#10191C] hover:bg-[#172327] border border-[#223035] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <ShieldAlert className="w-4 h-4 text-emerald-400" />
                      <span>Patrol Space (+1 wk)</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Hunt raiders · Upkeep {upkeep} cr
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOp('spy')}
                    className="min-h-[52px] px-3.5 py-2 rounded-xl bg-[#10191C] hover:bg-[#172327] border border-[#223035] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Eye className="w-4 h-4 text-fuchsia-400" />
                      <span>Spy Sector (+1 wk)</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Extract market intel & bounties
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOp('salvage')}
                    className="min-h-[52px] px-3.5 py-2 rounded-xl bg-[#10191C] hover:bg-[#172327] border border-[#223035] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Pickaxe className="w-4 h-4 text-amber-400" />
                      <span>Salvage Wrecks (+1 wk)</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Scavenge credits & spare parts
                    </div>
                  </button>
                </div>
              </div>
            )}

            {drawerTab === 'contracts' && (
              <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                {sys.contracts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">No contracts posted at this dock.</p>
                ) : (
                  sys.contracts.map((c) => {
                    const f = state.factions[c.issuerFactionId];
                    const accepted = state.activeContracts.some((ac) => ac.id === c.id);
                    return (
                      <div
                        key={c.id}
                        className="p-2.5 rounded-xl bg-[#10191C] border border-[#223035] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-400">
                            <span style={{ color: f.color }}>{f.shortName}</span> · {c.type} · Due Wk {c.expiresWeek}
                          </div>
                          <div className="text-xs font-semibold text-white truncate">{c.title}</div>
                        </div>
                        <button
                          type="button"
                          disabled={accepted || state.activeContracts.length >= 5}
                          onClick={() => onAcceptContract(c.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:bg-[#152024] disabled:text-slate-500 text-slate-950 font-semibold text-xs shrink-0 flex items-center gap-1 cursor-pointer"
                        >
                          {accepted ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
                          <span>{accepted ? 'Active' : `+${c.rewardCredits} cr`}</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {drawerTab === 'skills' && (
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-center font-mono tabular-nums">
                {[
                  { label: 'PLT', val: pools.piloting },
                  { label: 'GUN', val: pools.gunnery },
                  { label: 'ELC', val: pools.electronics },
                  { label: 'NAV', val: pools.navigation },
                  { label: 'ENG', val: pools.engineering },
                  { label: 'CMD', val: pools.command },
                  { label: 'NEG', val: pools.negotiate },
                  { label: 'INT', val: pools.intimidate },
                ].map((s) => (
                  <div key={s.label} className="p-2 rounded-lg bg-[#10191C] border border-[#223035]">
                    <div className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
                      <Activity className="w-2.5 h-2.5 text-emerald-400" />
                      {s.label}
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5">{s.val}</div>
                  </div>
                ))}
              </div>
            )}

            {drawerTab === 'log' && (
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {state.logs.slice(0, 8).map((l) => (
                  <div key={l.id} className="text-xs text-slate-300 flex items-start gap-2">
                    <FileText className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                    <span>
                      <strong className="font-mono text-slate-400">W{l.week}</strong> {l.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
