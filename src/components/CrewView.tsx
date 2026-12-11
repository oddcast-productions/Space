import { useState } from 'react';
import { Heart, Sparkles, UserPlus, UserMinus, ShieldCheck } from 'lucide-react';
import { CREW_ROLES, ROLE_DESCRIPTIONS, TALENTS } from '../game/constants';
import { getWeeklyCrewUpkeep } from '../game/engine';
import type { CrewRole, GameState } from '../game/types';
import { CrewTurntableCanvas } from './three/CrewTurntableCanvas';

interface CrewViewProps {
  state: GameState;
  onChangeRole: (crewId: string, role: CrewRole) => void;
  onToggleOfficer: (crewId: string) => void;
  onPayBonus: (crewId: string) => void;
  onHealCrew: (crewId: string) => void;
  onDismissCrew: (crewId: string) => void;
  onRecruit: (crewId: string) => void;
}

export function CrewView({
  state,
  onChangeRole,
  onToggleOfficer,
  onPayBonus,
  onHealCrew,
  onDismissCrew,
  onRecruit,
}: CrewViewProps) {
  const [selectedCrewId, setSelectedCrewId] = useState<string>(state.crew[0]?.id ?? '');
  const [drawerTab, setDrawerTab] = useState<'roster' | 'recruit'>('roster');

  const selectedMember =
    state.crew.find((m) => m.id === selectedCrewId) ?? state.crew[0];
  const sys = state.systems[state.currentSystemId];
  const officerCount = state.crew.filter((m) => m.isOfficer).length;
  const upkeep = getWeeklyCrewUpkeep(state);

  if (!selectedMember) return null;
  const isCap = selectedMember.role === 'Captain';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Live 3D Character Model Turntable Stage */}
      <div className="lg:col-span-6 relative min-h-[420px] lg:min-h-[560px] rounded-2xl overflow-hidden border border-[#223035] bg-[#050809]">
        <div className="absolute inset-0">
          <CrewTurntableCanvas role={selectedMember.role} name={selectedMember.name} />
        </div>

        {/* Floating Top-Left Character Readout */}
        <div className="relative z-10 pointer-events-none p-4 flex items-start justify-between gap-2">
          <div className="pointer-events-auto bg-[#070C0E]/92 border border-[#223035] rounded-xl p-3.5 max-w-xs">
            <div className="text-[11px] font-medium text-emerald-400">
              {selectedMember.isOfficer ? 'Officer' : 'Crew'} · Level {selectedMember.level} · {selectedMember.trait}
            </div>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              {selectedMember.name}
            </h2>
            <p className="text-[11px] text-slate-400 mt-1">
              {ROLE_DESCRIPTIONS[selectedMember.role]}
            </p>
          </div>
        </div>

        {/* Floating Bottom Character Controls */}
        <div className="absolute bottom-3 left-3 right-3 z-10 bg-[#091012]/95 border border-[#223035] rounded-xl p-3.5 space-y-3">
          <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">HP</div>
              <div className="text-emerald-400 font-bold">
                {selectedMember.hp}/{selectedMember.maxHp}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">Morale</div>
              <div className="text-fuchsia-300 font-bold">{selectedMember.morale}%</div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">PLT / GUN</div>
              <div className="text-white font-bold">
                {selectedMember.stats.pilot} / {selectedMember.stats.gunnery}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[#10191C] border border-[#1E2C30]">
              <div className="text-[10px] text-slate-400">TEC / CMD</div>
              <div className="text-white font-bold">
                {selectedMember.stats.tech} / {selectedMember.stats.command}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCap ? (
              <select
                aria-label={`Role for ${selectedMember.name}`}
                value={selectedMember.role}
                onChange={(e) => onChangeRole(selectedMember.id, e.target.value as CrewRole)}
                className="h-9 px-2.5 rounded-lg bg-[#050809] border border-[#2A3B40] text-xs font-medium text-emerald-300 cursor-pointer"
              >
                {CREW_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-700/70 text-xs font-semibold text-emerald-300">
                Captain
              </span>
            )}

            <button
              type="button"
              disabled={selectedMember.morale >= 100 || state.credits < 80}
              onClick={() => onPayBonus(selectedMember.id)}
              className="min-h-[36px] px-3 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-medium text-amber-300 flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Bonus (80 cr)</span>
            </button>

            <button
              type="button"
              disabled={selectedMember.hp >= selectedMember.maxHp || state.credits < 100}
              onClick={() => onHealCrew(selectedMember.id)}
              className="min-h-[36px] px-3 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-medium text-emerald-300 flex items-center gap-1 cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5" />
              <span>Medkit (100 cr)</span>
            </button>

            {!isCap && (
              <>
                <button
                  type="button"
                  disabled={!selectedMember.isOfficer && officerCount >= state.ship.maxOfficers}
                  onClick={() => onToggleOfficer(selectedMember.id)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-medium text-emerald-300 flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{selectedMember.isOfficer ? 'Demote' : 'Promote'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissCrew(selectedMember.id)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#0D1416] hover:bg-fuchsia-950/70 border border-[#223035] text-xs font-medium text-fuchsia-400 flex items-center gap-1 ml-auto cursor-pointer"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  <span>Dismiss</span>
                </button>
              </>
            )}
          </div>

          {selectedMember.talents.length > 0 && (
            <div className="text-[11px] text-slate-400">
              Talents:{' '}
              <span className="text-slate-200">
                {selectedMember.talents.map((tid) => TALENTS[tid]?.name ?? tid).join(' · ')}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Sleek Crew Selector & Recruiter Panel */}
      <div className="lg:col-span-6 bg-[#091012] border border-[#223035] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              Berths {state.crew.length}/{state.ship.maxCrew} · Officers {officerCount}/{state.ship.maxOfficers} · {upkeep.toLocaleString()} cr/wk
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-0.5">
              3D Crew Manifest
            </h3>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setDrawerTab('roster')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                drawerTab === 'roster'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-[#10191C] text-slate-300 hover:bg-[#19262A]'
              }`}
            >
              Active ({state.crew.length})
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('recruit')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
                drawerTab === 'recruit'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-[#10191C] text-slate-300 hover:bg-[#19262A]'
              }`}
            >
              Recruit ({sys.recruitPool.length})
            </button>
          </div>
        </div>

        {drawerTab === 'roster' ? (
          <div className="space-y-2 overflow-y-auto max-h-[460px] pr-1">
            {state.crew.map((m) => {
              const active = m.id === selectedMember.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedCrewId(m.id)}
                  className={`w-full min-h-[56px] p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-950/45 border-emerald-400 text-white'
                      : 'bg-[#0D1518] border-[#223035] text-slate-300 hover:border-[#344A52]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{m.name}</div>
                    <div className="text-xs text-slate-400">
                      {m.role} · {m.isOfficer ? 'Officer' : 'Crew'} · Lvl {m.level} · {m.trait}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs tabular-nums shrink-0">
                    <div className="text-emerald-400">HP {m.hp}/{m.maxHp}</div>
                    <div className="text-fuchsia-300">{m.morale}% Morale</div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3 overflow-y-auto max-h-[460px] pr-1">
            {sys.recruitPool.length === 0 ? (
              <p className="text-sm text-slate-400 py-4">
                No candidates waiting at {sys.name}. Jump to another starport to scout new specialists.
              </p>
            ) : (
              sys.recruitPool.map((cand) => {
                const hireFee = cand.salary * 5;
                const canHire =
                  state.crew.length < state.ship.maxCrew && state.credits >= hireFee;
                return (
                  <div
                    key={cand.id}
                    className="p-4 rounded-xl bg-[#0D1518] border border-[#223035] flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{cand.name}</div>
                      <div className="text-xs text-emerald-400">
                        {cand.role} · Lvl {cand.level} · {cand.trait}
                      </div>
                      <div className="text-xs font-mono text-slate-400 mt-1 tabular-nums">
                        PLT {cand.stats.pilot} · GUN {cand.stats.gunnery} · TEC {cand.stats.tech} · CMD {cand.stats.command}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canHire}
                      onClick={() => onRecruit(cand.id)}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:bg-[#152024] disabled:text-slate-500 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Hire ({hireFee.toLocaleString()} cr)</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
