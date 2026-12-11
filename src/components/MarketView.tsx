import { Package, Lock, CheckCircle2 } from 'lucide-react';
import { COMMODITIES } from '../game/constants';
import { getTradeMarginFactor, getUsedCargo } from '../game/engine';
import type { GameState } from '../game/types';

interface MarketViewProps {
  state: GameState;
  onBuy: (commodityId: string, qty: number) => void;
  onSell: (commodityId: string, qty: number) => void;
  onDeliverCargoContract: (contractId: string) => void;
}

export function MarketView({
  state,
  onBuy,
  onSell,
  onDeliverCargoContract,
}: MarketViewProps) {
  const sys = state.systems[state.currentSystemId];
  const faction = state.factions[sys.factionId];
  const usedCargo = getUsedCargo(state);
  const freeCargo = state.ship.maxCargo - usedCargo;
  const { buyMult, sellMult } = getTradeMarginFactor(state, sys.factionId);

  const matchingHaulContracts = state.activeContracts.filter(
    (c) => c.type === 'Cargo Haul' && c.targetSystemId === sys.id && c.commodityId && c.quantity
  );

  return (
    <div className="space-y-6">
      {/* Cargo Summary & Active Deliveries */}
      <div className="bg-[#091012] border border-[#223035] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400">
            {sys.name} Exchange · {sys.economy} · {faction.name} Permit Tier {faction.permitTier}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
            Orbital Commodity Market
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Trade Margin Modifier: Buy {(buyMult * 100).toFixed(0)}% / Sell {(sellMult * 100).toFixed(0)}% of local index
          </p>
        </div>

        <div className="flex items-center gap-6 shrink-0">
          <div>
            <div className="text-xs text-slate-400">Cargo Hold</div>
            <div className="font-mono text-lg font-bold text-emerald-300 tabular-nums flex items-center gap-1.5">
              <Package className="w-4 h-4" />
              <span>
                {usedCargo} / {state.ship.maxCargo}t
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Available Credits</div>
            <div className="font-mono text-lg font-bold text-amber-300 tabular-nums">
              {state.credits.toLocaleString()} cr
            </div>
          </div>
        </div>
      </div>

      {/* Deliverable Cargo Contracts Banner */}
      {matchingHaulContracts.length > 0 && (
        <div className="bg-emerald-950/35 border border-emerald-700/60 rounded-2xl p-4 space-y-3">
          {matchingHaulContracts.map((ctr) => {
            const heldQty = state.cargo.find((x) => x.commodityId === ctr.commodityId)?.quantity ?? 0;
            const reqQty = ctr.quantity ?? 0;
            const ready = heldQty >= reqQty;
            return (
              <div
                key={ctr.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-emerald-200">{ctr.title}</div>
                  <div className="text-xs text-emerald-300/80 font-mono tabular-nums">
                    Hold Progress: {heldQty}/{reqQty}t · Reward +{ctr.rewardCredits.toLocaleString()} cr
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => onDeliverCargoContract(ctr.id)}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:bg-[#152024] disabled:text-slate-500 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{ready ? 'Deliver Freight' : 'Need More Cargo'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Commodity Table / Responsive Cards */}
      <div className="bg-[#091012] border border-[#223035] rounded-2xl overflow-hidden">
        <div className="divide-y divide-[#1D2A2E]">
          {COMMODITIES.map((com) => {
            const listing = sys.market[com.id];
            if (!listing) return null;

            const buyPrice = Math.max(10, Math.round(listing.price * buyMult));
            const sellPrice = Math.max(10, Math.round(listing.price * sellMult));
            const held = state.cargo.find((c) => c.commodityId === com.id);
            const heldQty = held?.quantity ?? 0;
            const permitLocked =
              com.minPermitTier > faction.permitTier && sys.economy !== 'Smuggler Haven';
            const maxAffordable = Math.floor(state.credits / buyPrice);
            const maxBuy = Math.min(freeCargo, listing.stock, maxAffordable);

            const profitDiff = held && held.avgCost > 0 ? sellPrice - held.avgCost : null;

            return (
              <div
                key={com.id}
                className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#0D1619] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{com.name}</span>
                    <span className="text-xs text-slate-400">
                      · {com.legality} ·{' '}
                      <span
                        className={
                          listing.demandLevel === 'Surplus'
                            ? 'text-emerald-400'
                            : listing.demandLevel === 'Shortage' ||
                                listing.demandLevel === 'High Demand'
                              ? 'text-amber-300'
                              : 'text-slate-300'
                        }
                      >
                        {listing.demandLevel}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{com.description}</p>
                  {heldQty > 0 && (
                    <div className="text-xs font-mono text-emerald-300 mt-1 tabular-nums">
                      In Hold: {heldQty}t (Avg {held?.avgCost} cr
                      {profitDiff !== null && (
                        <span className={profitDiff >= 0 ? 'text-emerald-400' : 'text-fuchsia-400'}>
                          {' '}
                          · {profitDiff >= 0 ? `+${profitDiff}` : profitDiff} cr/t est.
                        </span>
                      )}
                      )
                    </div>
                  )}
                </div>

                {/* Prices & Actions */}
                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4">
                  <div className="text-left lg:text-right font-mono tabular-nums text-xs">
                    <div className="text-slate-200">
                      Buy <span className="text-white font-semibold">{buyPrice} cr</span> · Stock{' '}
                      {listing.stock}
                    </div>
                    <div className="text-slate-400">
                      Sell <span className="text-amber-300 font-semibold">{sellPrice} cr</span>
                    </div>
                  </div>

                  {permitLocked ? (
                    <div className="min-h-[40px] px-3 rounded-lg bg-[#0D1518] border border-[#223035] text-xs text-slate-400 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-fuchsia-400" />
                      <span>Requires Permit Tier {com.minPermitTier}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={maxBuy < 1}
                        onClick={() => onBuy(com.id, 1)}
                        className="min-h-[40px] px-3 rounded-lg bg-[#10191C] hover:bg-emerald-400 hover:text-slate-950 border border-[#223035] disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        disabled={maxBuy < 5}
                        onClick={() => onBuy(com.id, 5)}
                        className="min-h-[40px] px-3 rounded-lg bg-[#10191C] hover:bg-emerald-400 hover:text-slate-950 border border-[#223035] disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        +5
                      </button>
                      <button
                        type="button"
                        disabled={maxBuy < 1}
                        onClick={() => onBuy(com.id, maxBuy)}
                        className="min-h-[40px] px-3 rounded-lg bg-[#10191C] hover:bg-emerald-400 hover:text-slate-950 border border-[#223035] disabled:opacity-40 text-xs font-semibold text-emerald-300 transition-colors cursor-pointer"
                      >
                        Max
                      </button>

                      <div className="w-px h-6 bg-[#223035] mx-1" />

                      <button
                        type="button"
                        disabled={heldQty < 1}
                        onClick={() => onSell(com.id, 1)}
                        className="min-h-[40px] px-3 rounded-lg bg-[#10191C] hover:bg-amber-400 hover:text-slate-950 border border-[#223035] disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        disabled={heldQty < 1}
                        onClick={() => onSell(com.id, heldQty)}
                        className="min-h-[40px] px-3 rounded-lg bg-[#10191C] hover:bg-amber-400 hover:text-slate-950 border border-[#223035] disabled:opacity-40 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
                      >
                        Sell All
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
