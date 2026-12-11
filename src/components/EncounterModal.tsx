import {
  Swords,
  Wind,
  Coins,
  Handshake,
  ShieldCheck,
  Search,
  Wrench,
  Sparkles,
  Compass,
  PackagePlus,
  Radio,
  ArrowRight,
} from 'lucide-react';
import { COMMODITIES, GAME_ASSETS } from '../game/constants';
import { getUsedCargo } from '../game/engine';
import { computeSkillPools } from '../game/generator';
import type { GameState } from '../game/types';
import { ArtImage } from './ArtImage';

interface EncounterModalProps {
  state: GameState;
  onFight: () => void;
  onEvade: () => void;
  onBribe: () => void;
  onParley: () => void;
  onSubmitInspection: () => void;
  onResolveSalvage: (choice: 'scan' | 'eva' | 'ignore') => void;
  onResolveAnomaly: (choice: 'navigate' | 'harvest' | 'bypass') => void;
  onResolveTrader: (action: 'buy' | 'fence' | 'leave') => void;
  onResolveDistress: (choice: 'jam' | 'ignore') => void;
}

export function EncounterModal({
  state,
  onFight,
  onEvade,
  onBribe,
  onParley,
  onSubmitInspection,
  onResolveSalvage,
  onResolveAnomaly,
  onResolveTrader,
  onResolveDistress,
}: EncounterModalProps) {
  const enc = state.pendingEncounter;
  if (!enc) return null;

  const pools = computeSkillPools(state);
  const evadeOdds = Math.min(88, 35 + pools.piloting + pools.navigation);
  const parleyOdds = Math.min(85, 25 + pools.negotiate * 2);
  const scanOdds = Math.min(92, 48 + pools.electronics * 2);
  const evaOdds = Math.min(90, 38 + pools.engineering * 2 + pools.gunnery);
  const navOdds = Math.min(92, 40 + pools.piloting + pools.navigation * 2);
  const harvestOdds = Math.min(90, 36 + pools.electronics * 2 + pools.engineering);
  const jamOdds = Math.min(88, 34 + pools.electronics + pools.command * 2);

  const freeCargo = state.ship.maxCargo - getUsedCargo(state);

  const heroImg =
    enc.type === 'Faction Inspection'
      ? GAME_ASSETS.factionEnvoy
      : enc.type === 'Cosmic Anomaly'
        ? GAME_ASSETS.galaxyBackdrop
        : enc.type === 'Void Salvage'
          ? GAME_ASSETS.starportRefinery
          : enc.type === 'Rogue Trader'
            ? GAME_ASSETS.stationHub
            : enc.enemyShip.imageUrl;

  const headerAccent =
    enc.type === 'Void Salvage' || enc.type === 'Rogue Trader'
      ? 'text-emerald-300'
      : enc.type === 'Cosmic Anomaly'
        ? 'text-fuchsia-300'
        : 'text-amber-300';

  const isLeviathan = enc.enemyShip.shipVariant === 'void_leviathan';

  // Contraband or cargo available to fence
  const contrabandItem = state.cargo.find((c) => {
    const def = COMMODITIES.find((x) => x.id === c.commodityId);
    return def?.legality === 'Contraband' && c.quantity > 0;
  });
  const fenceTarget = contrabandItem ?? state.cargo[0];
  const fenceDef = fenceTarget
    ? COMMODITIES.find((c) => c.id === fenceTarget.commodityId)
    : undefined;
  const fenceValue =
    fenceTarget && fenceDef
      ? fenceTarget.quantity * Math.round(fenceDef.basePrice * 1.25)
      : 0;

  const buyQty = enc.traderOffer
    ? Math.min(
        enc.traderOffer.maxQty,
        freeCargo,
        Math.floor(state.credits / enc.traderOffer.unitPrice)
      )
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#040708]/88 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#091012] border border-[#2A3B40] rounded-2xl overflow-hidden shadow-2xl">
        <div className="relative h-44 sm:h-52">
          <ArtImage src={heroImg} alt={enc.title} className="w-full h-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#091012] via-[#091012]/40 to-transparent" />
          <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between gap-3">
            <div>
              <div className={`text-xs font-medium ${headerAccent}`}>{enc.type}</div>
              <h2 className="font-display text-2xl font-bold text-white">{enc.title}</h2>
            </div>
            {isLeviathan && (
              <span className="px-2.5 py-1 rounded-lg bg-fuchsia-950/90 border border-fuchsia-500/60 text-[11px] font-mono font-semibold text-fuchsia-200 shrink-0">
                Biomech Dreadnought
              </span>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <p className="text-sm text-slate-300 leading-relaxed">{enc.description}</p>

          {/* Contextual Telemetry Strip */}
          {enc.type === 'Void Salvage' ? (
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#0D1518] border border-[#223035] text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-400">Est. Reactor Value</div>
                <div className="text-amber-300 font-semibold mt-0.5">
                  ~{(enc.salvageCredEstimate ?? 500).toLocaleString()} cr
                </div>
              </div>
              <div>
                <div className="text-slate-400">Hold Space</div>
                <div className="text-emerald-300 font-semibold mt-0.5">{freeCargo}t Free</div>
              </div>
              <div>
                <div className="text-slate-400">Ship Hull</div>
                <div className="text-emerald-400 font-semibold mt-0.5">
                  {state.ship.hull}/{state.ship.maxHull}
                </div>
              </div>
            </div>
          ) : enc.type === 'Cosmic Anomaly' ? (
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#0D1518] border border-[#223035] text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-400">Phenomenon</div>
                <div className="text-fuchsia-300 font-semibold mt-0.5">
                  {enc.anomalyType ?? 'Warp Shear'}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Fuel Reserve</div>
                <div className="text-amber-300 font-semibold mt-0.5">
                  {state.ship.fuel}/{state.ship.maxFuel}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Shields</div>
                <div className="text-emerald-300 font-semibold mt-0.5">
                  {state.ship.shields}/{state.ship.maxShields}
                </div>
              </div>
            </div>
          ) : enc.type === 'Rogue Trader' && enc.traderOffer ? (
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#0D1518] border border-[#223035] text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-400">Surplus Offer</div>
                <div className="text-emerald-300 font-semibold mt-0.5">
                  {enc.traderOffer.maxQty}t {enc.traderOffer.commodityName}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Cut-Rate Price</div>
                <div className="text-emerald-400 font-semibold mt-0.5">
                  {enc.traderOffer.unitPrice} cr/t (-{enc.traderOffer.discountPct}%)
                </div>
              </div>
              <div>
                <div className="text-slate-400">Credits / Free Hold</div>
                <div className="text-amber-300 font-semibold mt-0.5">
                  {state.credits.toLocaleString()} cr · {freeCargo}t
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#0D1518] border border-[#223035] text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-400">Target Ship</div>
                <div className="text-white font-semibold mt-0.5">{enc.enemyShip.name}</div>
              </div>
              <div>
                <div className="text-slate-400">Hull / Shields</div>
                <div className="text-fuchsia-300 font-semibold mt-0.5">
                  {enc.enemyShip.maxHull} / {enc.enemyShip.maxShields}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Your Credits</div>
                <div className="text-amber-300 font-semibold mt-0.5">
                  {state.credits.toLocaleString()} cr
                </div>
              </div>
            </div>
          )}

          {/* Event-Specific Actions */}
          {enc.type === 'Void Salvage' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onResolveSalvage('scan')}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Sensor Tractor Sweep ({scanOdds}% Odds)</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveSalvage('eva')}
                className="min-h-[48px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>Deep EVA Breach ({evaOdds}% Odds)</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveSalvage('ignore')}
                className="sm:col-span-2 min-h-[44px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-slate-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Leave Wreck Field</span>
              </button>
            </div>
          )}

          {enc.type === 'Cosmic Anomaly' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onResolveAnomaly('navigate')}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Surf Warp Shear ({navOdds}% Odds)</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveAnomaly('harvest')}
                className="min-h-[48px] px-4 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Harvest Exotic Data ({harvestOdds}% Odds)</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveAnomaly('bypass')}
                className="sm:col-span-2 min-h-[44px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-slate-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Wind className="w-4 h-4" />
                <span>Plot Safe Detour (-2 Fuel)</span>
              </button>
            </div>
          )}

          {enc.type === 'Rogue Trader' && enc.traderOffer && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={buyQty <= 0}
                onClick={() => onResolveTrader('buy')}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <PackagePlus className="w-4 h-4" />
                <span>
                  Buy {buyQty}t ({(buyQty * enc.traderOffer.unitPrice).toLocaleString()} cr)
                </span>
              </button>
              <button
                type="button"
                disabled={!fenceTarget}
                onClick={() => onResolveTrader('fence')}
                className="min-h-[48px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Coins className="w-4 h-4" />
                <span>
                  {fenceTarget && fenceDef
                    ? `Fence ${fenceTarget.quantity}t ${fenceDef.name} (+${fenceValue.toLocaleString()} cr)`
                    : 'No Cargo to Fence'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onResolveTrader('leave')}
                className="sm:col-span-2 min-h-[44px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-slate-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Break Cloak & Resume Course</span>
              </button>
            </div>
          )}

          {enc.type === 'Merchant Distress' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onFight}
                className="min-h-[48px] px-4 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>Defend Convoy (Battle + Bounty)</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveDistress('jam')}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4" />
                <span>ECM Jam Raiders ({jamOdds}% Odds)</span>
              </button>
              <button
                type="button"
                onClick={() => onResolveDistress('ignore')}
                className="sm:col-span-2 min-h-[44px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-slate-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Wind className="w-4 h-4" />
                <span>Silence Transponder (-2 Rep)</span>
              </button>
            </div>
          )}

          {(enc.type === 'Pirate Ambush' ||
            enc.type === 'Faction Inspection' ||
            enc.type === 'Rival Privateer') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onFight}
                className="min-h-[48px] px-4 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>Battle Stations</span>
              </button>

              {enc.canEvade && (
                <button
                  type="button"
                  onClick={onEvade}
                  className="min-h-[48px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-emerald-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Wind className="w-4 h-4" />
                  <span>Evade Burn ({evadeOdds}% Odds)</span>
                </button>
              )}

              {state.credits >= enc.bribeCost && enc.bribeCost > 0 && (
                <button
                  type="button"
                  onClick={onBribe}
                  className="min-h-[48px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-amber-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Coins className="w-4 h-4" />
                  <span>Bribe ({enc.bribeCost.toLocaleString()} cr)</span>
                </button>
              )}

              {enc.type === 'Faction Inspection' ? (
                <button
                  type="button"
                  onClick={onSubmitInspection}
                  className="min-h-[48px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-emerald-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Submit to Cargo Scan</span>
                </button>
              ) : (
                enc.canParley && (
                  <button
                    type="button"
                    onClick={onParley}
                    className="min-h-[48px] px-4 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] text-emerald-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Handshake className="w-4 h-4" />
                    <span>Parley ({parleyOdds}% Odds)</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
