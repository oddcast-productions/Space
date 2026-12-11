import { Award, FileCheck2, Crosshair, Trash2, ShieldAlert } from 'lucide-react';
import { FACTION_TEMPLATES, GAME_ASSETS } from '../game/constants';
import { getRepRankTitle } from '../game/engine';
import type { FactionId, FactionRelationState, GameState } from '../game/types';
import { ArtImage } from './ArtImage';

interface PoliticsViewProps {
  state: GameState;
  onBuyPermit: (factionId: FactionId) => void;
  onPayBounty: (factionId: FactionId) => void;
  onExecuteContractStep: (contractId: string) => void;
  onAbandonContract: (contractId: string) => void;
}

const REL_STYLE: Record<FactionRelationState, string> = {
  Allied: 'text-emerald-300 bg-emerald-950/50 border-emerald-800/70',
  'Trade Pact': 'text-teal-300 bg-teal-950/50 border-teal-800/70',
  Neutral: 'text-slate-300 bg-[#0D1518] border-[#223035]',
  Rival: 'text-amber-300 bg-amber-950/50 border-amber-800/70',
  'Cold War': 'text-orange-300 bg-orange-950/50 border-orange-800/70',
  'Solar War': 'text-fuchsia-300 bg-fuchsia-950/60 border-fuchsia-700/70',
};

export function PoliticsView({
  state,
  onBuyPermit,
  onPayBounty,
  onExecuteContractStep,
  onAbandonContract,
}: PoliticsViewProps) {
  const factionIds = FACTION_TEMPLATES.map((f) => f.id);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#091012] border border-[#223035] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <ArtImage
            src={GAME_ASSETS.factionEnvoy}
            alt="Syndicate Envoy"
            className="w-16 h-16 rounded-xl border border-[#2A3B40] shrink-0"
          />
          <div>
            <div className="text-xs text-slate-400">
              Galactic Council · Week {state.week}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
              Faction Politics & Charters
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Purchase higher Trade Permits as your reputation grows. Solar Wars alter patrols and market shortages.
            </p>
          </div>
        </div>
      </div>

      {/* 6 Factions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {factionIds.map((fid) => {
          const f = state.factions[fid];
          const nextTier = f.permitTier + 1;
          const reqRep = nextTier === 1 ? 5 : nextTier === 2 ? 25 : 50;
          const permitCost = nextTier === 1 ? 650 : nextTier === 2 ? 1800 : 4200;
          const canBuyPermit =
            f.permitTier < 3 && f.playerRep >= reqRep && state.credits >= permitCost;

          return (
            <div
              key={fid}
              className="bg-[#091012] border border-[#223035] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold" style={{ color: f.color }}>
                    {f.name}
                  </h3>
                  <span className="font-mono text-xs text-slate-300 tabular-nums">
                    {f.playerRep >= 0 ? `+${f.playerRep}` : f.playerRep} Rep
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {getRepRankTitle(f.playerRep)} · Permit Tier {f.permitTier}/3
                </div>
                <p className="text-xs text-slate-300 mt-2.5 leading-relaxed">{f.description}</p>

                {/* Rep Bar */}
                <div className="mt-3.5 h-2 rounded-full bg-[#10191C] overflow-hidden">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.max(4, Math.min(100, ((f.playerRep + 100) / 200) * 100))}%`,
                      backgroundColor: f.color,
                    }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#1D2A2E] flex flex-wrap items-center justify-between gap-2">
                {f.permitTier < 3 ? (
                  <button
                    type="button"
                    disabled={!canBuyPermit}
                    onClick={() => onBuyPermit(fid)}
                    className="min-h-[40px] flex-1 px-3 rounded-lg bg-[#10191C] hover:bg-emerald-400 hover:text-slate-950 border border-[#223035] disabled:opacity-45 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>
                      Tier {nextTier} Permit ({permitCost.toLocaleString()} cr · Need {reqRep} Rep)
                    </span>
                  </button>
                ) : (
                  <div className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4" />
                    <span>Max Trade Clearance Unlocked</span>
                  </div>
                )}

                {f.bounty > 0 && (
                  <button
                    type="button"
                    disabled={state.credits < f.bounty}
                    onClick={() => onPayBounty(fid)}
                    className="min-h-[40px] px-3 rounded-lg bg-fuchsia-950/60 hover:bg-fuchsia-900 border border-fuchsia-700/70 text-xs font-semibold text-fuchsia-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Clear Bounty ({f.bounty.toLocaleString()} cr)</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Diplomacy Matrix */}
      <div className="bg-[#091012] border border-[#223035] rounded-2xl p-5">
        <h3 className="font-display text-lg font-semibold text-white mb-1">
          Inter-Faction Diplomacy Matrix
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Relations evolve dynamically across weeks as factions sign trade pacts or declare solar wars.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs border-collapse">
            <thead>
              <tr>
                <th className="text-left py-2 px-3 text-slate-400 font-medium">Faction</th>
                {factionIds.map((fid) => (
                  <th
                    key={fid}
                    className="py-2 px-2 text-center font-semibold"
                    style={{ color: state.factions[fid].color }}
                  >
                    {state.factions[fid].shortName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2A2E]">
              {factionIds.map((rowId) => (
                <tr key={rowId}>
                  <td
                    className="py-2.5 px-3 font-semibold whitespace-nowrap"
                    style={{ color: state.factions[rowId].color }}
                  >
                    {state.factions[rowId].shortName}
                  </td>
                  {factionIds.map((colId) => {
                    if (rowId === colId) {
                      return (
                        <td key={colId} className="py-2 px-2 text-center text-slate-600 font-mono">
                          —
                        </td>
                      );
                    }
                    const rel = state.diplomacy[rowId][colId];
                    return (
                      <td key={colId} className="py-2 px-1.5 text-center">
                        <span
                          className={`inline-block w-full py-1 px-1.5 rounded border text-[11px] font-medium whitespace-nowrap ${REL_STYLE[rel]}`}
                        >
                          {rel}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Contracts */}
      <div className="bg-[#091012] border border-[#223035] rounded-2xl p-5">
        <h3 className="font-display text-lg font-semibold text-white mb-4">
          Active Contracts ({state.activeContracts.length}/5)
        </h3>

        {state.activeContracts.length === 0 ? (
          <p className="text-sm text-slate-400">
            No active contracts. Accept charters from any Starport Bridge.
          </p>
        ) : (
          <div className="space-y-3">
            {state.activeContracts.map((c) => {
              const f = state.factions[c.issuerFactionId];
              const atTarget = state.currentSystemId === c.targetSystemId;
              const canEngageAction =
                atTarget && (c.type === 'Bounty Hunt' || c.type === 'Recon Intel');

              return (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-[#0D1518] border border-[#223035] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs text-slate-400">
                      <span style={{ color: f.color }}>{f.shortName}</span> · {c.type} · Target:{' '}
                      <span className="text-white font-medium">{c.targetSystemName}</span> · Due Week{' '}
                      <span className="font-mono tabular-nums">{c.expiresWeek}</span>
                    </div>
                    <div className="text-sm font-semibold text-white mt-0.5">{c.title}</div>
                    <p className="text-xs text-slate-400 mt-1">{c.description}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canEngageAction && (
                      <button
                        type="button"
                        onClick={() => onExecuteContractStep(c.id)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>{c.type === 'Bounty Hunt' ? 'Intercept Target' : 'Run Recon Sweep'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAbandonContract(c.id)}
                      className="min-h-[40px] px-3 rounded-lg bg-[#10191C] hover:bg-fuchsia-950/60 border border-[#223035] text-xs font-medium text-fuchsia-400 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Abandon</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
