import { useState } from 'react';
import { CheckCircle2, Cpu, Rocket } from 'lucide-react';
import { SHIP_HULLS, SHIP_UPGRADES } from '../game/constants';
import type { GameState } from '../game/types';
import { ArtImage } from './ArtImage';
import { ShipDrydockCanvas } from './three/ShipDrydockCanvas';

interface ShipyardViewProps {
  state: GameState;
  onBuyHull: (hullId: string) => void;
  onInstallUpgrade: (upgradeId: string) => void;
}

export function ShipyardView({ state, onBuyHull, onInstallUpgrade }: ShipyardViewProps) {
  const [previewHullId, setPreviewHullId] = useState(state.ship.hullId);
  const [tab, setTab] = useState<'hulls' | 'modules'>('hulls');
  const sys = state.systems[state.currentSystemId];

  const previewHull =
    SHIP_HULLS.find((h) => h.id === previewHullId) ?? SHIP_HULLS[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Live 3D Drydock Turntable */}
      <div className="lg:col-span-6 relative min-h-[420px] lg:min-h-[560px] rounded-2xl overflow-hidden border border-[#223035] bg-[#050809]">
        <div className="absolute inset-0">
          <ShipDrydockCanvas hullId={previewHullId} />
        </div>

        <div className="relative z-10 pointer-events-none p-4 flex items-start justify-between">
          <div className="pointer-events-auto bg-[#070C0E]/92 border border-[#223035] rounded-xl p-3.5 max-w-xs">
            <div className="text-[11px] text-amber-300 font-medium">
              {sys.name} Drydock · Tier {sys.starportTier}
            </div>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              {previewHull.name}
            </h2>
            <p className="text-[11px] text-slate-400 mt-1">{previewHull.className}</p>
          </div>
        </div>

        {/* Bottom Spec Overlay */}
        <div className="absolute bottom-3 left-3 right-3 z-10 bg-[#091012]/95 border border-[#223035] rounded-xl p-3.5 space-y-2.5">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center font-mono text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">Hull</div>
              <div className="text-emerald-400 font-bold">{previewHull.maxHull}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">Armor</div>
              <div className="text-white font-bold">{previewHull.armor}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">Shields</div>
              <div className="text-emerald-300 font-bold">{previewHull.maxShields}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">Cargo</div>
              <div className="text-amber-300 font-bold">{previewHull.maxCargo}t</div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">Crew</div>
              <div className="text-fuchsia-300 font-bold">{previewHull.maxCrew}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">AP</div>
              <div className="text-white font-bold">{previewHull.baseAp}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {state.ship.weapons.map((w, i) => (
              <span key={`${w.id}_${i}`} className="text-[11px] font-mono text-slate-300">
                {w.name} (R{w.rangeMin}–{w.rangeMax}){i < state.ship.weapons.length - 1 ? ' ·' : ''}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Hulls & Modular Refit Drawer */}
      <div className="lg:col-span-6 bg-[#091012] border border-[#223035] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              Credits: <span className="text-amber-300 font-semibold">{state.credits.toLocaleString()} cr</span>
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-0.5">
              Shipyard Catalog
            </h3>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setTab('hulls')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'hulls'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-[#10191C] text-slate-300 hover:bg-[#19262A]'
              }`}
            >
              Starship Hulls
            </button>
            <button
              type="button"
              onClick={() => setTab('modules')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'modules'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-[#10191C] text-slate-300 hover:bg-[#19262A]'
              }`}
            >
              Modules ({state.ship.installedUpgrades.length}/{SHIP_UPGRADES.length})
            </button>
          </div>
        </div>

        {tab === 'hulls' ? (
          <div className="space-y-3 overflow-y-auto max-h-[460px] pr-1">
            {SHIP_HULLS.map((hull) => {
              const isCurrent = state.ship.hullId === hull.id;
              const isPreview = previewHullId === hull.id;
              const canBuy = !isCurrent && hull.cost > 0 && state.credits >= hull.cost;
              const isBiomech = hull.id === 'void_leviathan';

              return (
                <div
                  key={hull.id}
                  onClick={() => setPreviewHullId(hull.id)}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-center gap-3.5 cursor-pointer transition-colors ${
                    isPreview
                      ? 'bg-emerald-950/40 border-emerald-400'
                      : isBiomech
                        ? 'bg-[#0D1518] border-fuchsia-700/50 hover:border-fuchsia-400/70'
                        : 'bg-[#0D1518] border-[#223035] hover:border-[#344A52]'
                  }`}
                >
                  <ArtImage
                    src={hull.imageUrl}
                    alt={hull.name}
                    className="w-full sm:w-28 h-24 sm:h-20 rounded-lg border border-[#2A3B40] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{hull.name}</span>
                      {isBiomech && (
                        <span className="text-[10px] font-mono text-fuchsia-300">Biomech</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{hull.description}</div>
                    <div className="text-[11px] font-mono text-emerald-300 mt-1 tabular-nums">
                      Hull {hull.maxHull} · Shld {hull.maxShields} · Hold {hull.maxCargo}t
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={(e) => {
                      e.stopPropagation();
                      onBuyHull(hull.id);
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-[#152024] disabled:text-slate-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    <span>
                      {isCurrent
                        ? 'Active'
                        : hull.cost === 0
                          ? 'Starter'
                          : `${hull.cost.toLocaleString()} cr`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5 overflow-y-auto max-h-[460px] pr-1">
            {SHIP_UPGRADES.map((u) => {
              const installed = state.ship.installedUpgrades.includes(u.id);
              const canBuy = !installed && state.credits >= u.cost;
              return (
                <div
                  key={u.id}
                  className="p-3.5 rounded-xl bg-[#0D1518] border border-[#223035] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {u.name} <span className="text-slate-400 font-normal">· {u.slot} T{u.tier}</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{u.description}</div>
                  </div>
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onInstallUpgrade(u.id)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#10191C] hover:bg-emerald-400 hover:text-slate-950 border border-[#223035] disabled:opacity-45 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {installed ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Fitted</span>
                      </>
                    ) : (
                      <>
                        <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{u.cost.toLocaleString()} cr</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
