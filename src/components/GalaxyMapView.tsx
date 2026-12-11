import { useState } from 'react';
import { Navigation, Fuel, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { getJumpFuelCost } from '../game/engine';
import type { GameState } from '../game/types';
import { GalaxyMap3DCanvas } from './three/GalaxyMap3DCanvas';

interface GalaxyMapViewProps {
  state: GameState;
  onJump: (systemId: string) => void;
}

export function GalaxyMapView({ state, onJump }: GalaxyMapViewProps) {
  const currentSys = state.systems[state.currentSystemId];
  const [selectedId, setSelectedId] = useState<string>(
    currentSys.neighbors[0] ?? state.currentSystemId
  );
  const [panelOpen, setPanelOpen] = useState(true);

  const selectedSys = state.systems[selectedId] ?? currentSys;
  const selectedFaction = state.factions[selectedSys.factionId];
  const isNeighbor = currentSys.neighbors.includes(selectedSys.id);
  const isHere = selectedSys.id === currentSys.id;
  const fuelCost = getJumpFuelCost(state);
  const canJump = isNeighbor && !isHere && state.ship.fuel >= fuelCost;

  return (
    <div className="relative w-full h-[calc(100vh-148px)] min-h-[540px] rounded-2xl overflow-hidden border border-[#223035] bg-[#050809]">
      {/* Live Interactive 3D Starfield Map */}
      <div className="absolute inset-0">
        <GalaxyMap3DCanvas
          state={state}
          selectedId={selectedSys.id}
          onSelectSystem={(sid) => {
            setSelectedId(sid);
            setPanelOpen(true);
          }}
        />
      </div>

      {/* Top-Left Minimal Map Legend */}
      <div className="relative z-10 pointer-events-none p-4 flex items-start justify-between">
        <div className="pointer-events-auto bg-[#070C0E]/92 border border-[#223035] rounded-xl px-4 py-2.5 shadow-xl">
          <div className="text-xs font-semibold text-white">3D Sector Star Chart</div>
          <div className="text-[11px] text-slate-400">
            Drag to orbit · Pinch/scroll to zoom · Tap any planet beacon
          </div>
        </div>
      </div>

      {/* Floating Bottom Inspector & Jump Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-4xl">
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            className="h-8 px-4 rounded-t-xl bg-[#091012]/95 border border-b-0 border-[#2A3B40] text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            {panelOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{panelOpen ? 'Hide Nav Computer' : `Inspect ${selectedSys.name}`}</span>
          </button>
        </div>

        {panelOpen && (
          <div className="bg-[#091012]/95 border border-[#223035] rounded-2xl p-4 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-5 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isHere ? 'Current Position' : isNeighbor ? 'Direct Warp Range' : 'Multi-Jump Sector'}
              </div>
              <div className="font-display text-lg font-bold text-white">
                {selectedSys.discovered ? selectedSys.name : 'Uncharted Sector'}
              </div>
              {selectedSys.discovered ? (
                <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
                  <span style={{ color: selectedFaction.color }}>{selectedFaction.shortName}</span>
                  <span>· {selectedSys.economy}</span>
                  <span className="text-amber-300 flex items-center gap-1 font-mono tabular-nums">
                    <AlertTriangle className="w-3 h-3" />
                    D{selectedSys.danger}
                  </span>
                  <span>· {selectedSys.rumor}</span>
                </div>
              ) : (
                <div className="text-xs text-slate-400">
                  Jump to an adjacent lane to scan sector data.
                </div>
              )}
            </div>

            {/* Adjacent Lane Chips */}
            <div className="md:col-span-4 flex flex-wrap gap-1.5">
              {currentSys.neighbors.map((nid) => {
                const ns = state.systems[nid];
                const active = selectedSys.id === nid;
                return (
                  <button
                    key={nid}
                    type="button"
                    onClick={() => setSelectedId(nid)}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-emerald-950/70 border-emerald-400 text-white'
                        : 'bg-[#10191C] border-[#223035] text-slate-300 hover:border-[#344A52]'
                    }`}
                  >
                    {ns.name}
                  </button>
                );
              })}
            </div>

            {/* Jump CTA */}
            <div className="md:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                <span className="flex items-center gap-1">
                  <Fuel className="w-3 h-3 text-amber-400" />
                  {state.ship.fuel}/{state.ship.maxFuel}
                </span>
                <span>Cost {fuelCost}</span>
              </div>
              <button
                type="button"
                disabled={!canJump}
                onClick={() => onJump(selectedSys.id)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:bg-[#152024] disabled:text-slate-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                <span>
                  {isHere
                    ? 'Docked Here'
                    : !isNeighbor
                      ? 'Not Adjacent'
                      : state.ship.fuel < fuelCost
                        ? 'Low Fuel'
                        : `Warp to ${selectedSys.name}`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
