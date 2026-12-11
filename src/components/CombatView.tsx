import { useMemo, useState } from 'react';
import {
  Crosshair,
  Move,
  Compass,
  Zap,
  Swords,
  LogOut,
  SkipForward,
  ChevronDown,
  ChevronUp,
  Trophy,
  ArrowUpRight,
} from 'lucide-react';
import { TALENTS } from '../game/constants';
import {
  canLaunchBoarding,
  getActiveGrid,
  getActiveTacticalUnit,
  getAttackableTargets,
  getFlankInfo,
  getReachableTiles,
} from '../game/tacticalCombat';
import type { CombatState, GameState, TacticalFacing } from '../game/types';
import { TacticalCombat3DCanvas } from './three/TacticalCombat3DCanvas';

interface CombatViewProps {
  state: GameState;
  onTileClick: (x: number, z: number) => void;
  onUnitClick: (unitId: string) => void;
  onSetAction: (action: CombatState['selectedAction']) => void;
  onSelectWeapon: (weaponIndex: number) => void;
  onSetFacing: (facing: TacticalFacing) => void;
  onUseTalent: (talentId: string) => void;
  onBoardEnemy: () => void;
  onExtract: () => void;
  onAttemptEscape: () => void;
  onEndTurn: () => void;
  onFinalize: () => void;
}

export function CombatView({
  state,
  onTileClick,
  onUnitClick,
  onSetAction,
  onSelectWeapon,
  onSetFacing,
  onUseTalent,
  onBoardEnemy,
  onExtract,
  onAttemptEscape,
  onEndTurn,
  onFinalize,
}: CombatViewProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const combat = state.combat;
  if (!combat) return null;

  const activeUnit = getActiveTacticalUnit(combat);
  const isPlayerTurn = combat.outcome === 'ongoing' && activeUnit?.team === 'player';
  const { units } = getActiveGrid(combat);

  const selectedWeapon =
    combat.mode === 'space' && activeUnit?.isFlagship
      ? state.ship.weapons[combat.selectedWeaponIndex] ?? state.ship.weapons[0]
      : null;

  const rangeMin = selectedWeapon ? selectedWeapon.rangeMin : activeUnit?.rangeMin ?? 1;
  const rangeMax = selectedWeapon ? selectedWeapon.rangeMax : activeUnit?.rangeMax ?? 3;

  const reachableTiles = useMemo(() => {
    if (!activeUnit || !isPlayerTurn || activeUnit.hasMoved) return new Set<string>();
    return getReachableTiles(combat, activeUnit);
  }, [combat, activeUnit, isPlayerTurn]);

  const attackableTargets = useMemo(() => {
    if (!activeUnit || !isPlayerTurn || activeUnit.hasActed) return [];
    return getAttackableTargets(combat, activeUnit, rangeMin, rangeMax);
  }, [combat, activeUnit, isPlayerTurn, rangeMin, rangeMax]);

  const attackableIds = useMemo(
    () => new Set(attackableTargets.map((u) => u.id)),
    [attackableTargets]
  );

  const boardingReady = canLaunchBoarding(combat);
  const pFlagship = combat.spaceUnits.find((u) => u.id === 'p_flagship');
  const eFlagship = combat.spaceUnits.find((u) => u.id === 'e_flagship');

  const unitTalents = (activeUnit?.talents ?? [])
    .map((id) => TALENTS[id])
    .filter((t) => Boolean(t));

  return (
    <div className="relative w-full h-[calc(100vh-148px)] min-h-[580px] rounded-2xl overflow-hidden border border-[#223035] bg-[#050809]">
      {/* Live 3D Tactical Arena */}
      <div className="absolute inset-0">
        <TacticalCombat3DCanvas
          combat={combat}
          reachableTiles={reachableTiles}
          attackableUnitIds={attackableIds}
          onTileClick={onTileClick}
          onUnitClick={onUnitClick}
        />
      </div>

      {/* Top Floating Tactical Status + Initiative Queue */}
      <div className="relative z-10 pointer-events-none p-3 sm:p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-2.5">
        {/* Left Matchup & Mode Strip */}
        <div className="pointer-events-auto bg-[#070C0E]/92 border border-[#223035] rounded-xl px-3.5 py-2.5 max-w-xl shadow-xl">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono">
            <span className={combat.mode === 'boarding' ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>
              {combat.mode === 'boarding' ? 'DECK BOARDING SKIRMISH' : '3D SPACE TACTICAL GRID'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-300">Turn {combat.turn}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className={isPlayerTurn ? 'text-emerald-400 font-semibold' : 'text-fuchsia-400 font-semibold'}>
              {combat.outcome !== 'ongoing'
                ? combat.outcome.toUpperCase()
                : isPlayerTurn
                  ? `Active: ${activeUnit?.name}`
                  : `Enemy Acting: ${activeUnit?.name ?? '...'}`}
            </span>
          </div>

          <div className="mt-1.5 grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between bg-[#0D1518] border border-[#223035] rounded-lg px-2.5 py-1">
              <span className="text-emerald-300 truncate mr-2">{state.ship.name}</span>
              <span className="text-white shrink-0">
                {pFlagship?.hp ?? state.ship.hull} HP · {pFlagship?.shields ?? state.ship.shields} SH
              </span>
            </div>
            <div className="flex items-center justify-between bg-[#0D1518] border border-fuchsia-900/50 rounded-lg px-2.5 py-1">
              <span className="text-fuchsia-300 truncate mr-2">{combat.enemy.name}</span>
              <span className="text-white shrink-0">
                {eFlagship?.hp ?? combat.enemy.hull} HP · {eFlagship?.shields ?? combat.enemy.shields} SH
              </span>
            </div>
          </div>
        </div>

        {/* Right Initiative Turn Order */}
        <div className="pointer-events-auto bg-[#070C0E]/92 border border-[#223035] rounded-xl px-3 py-2 flex items-center gap-1.5 overflow-x-auto max-w-full shadow-xl">
          <span className="text-[10px] font-mono uppercase text-slate-400 mr-1 shrink-0">Order</span>
          {combat.turnQueue.map((uid) => {
            const u = units.find((x) => x.id === uid);
            if (!u || u.hp <= 0) return null;
            const isCur = u.id === combat.activeUnitId;
            return (
              <div
                key={u.id}
                className={`px-2 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  isCur
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                    : u.team === 'player'
                      ? 'bg-[#0D1518] border-emerald-800/60 text-emerald-200'
                      : 'bg-[#0D1518] border-fuchsia-900/60 text-fuchsia-200'
                }`}
              >
                {u.name.split(' ')[0]} · {u.hp}
              </div>
            );
          })}
        </div>
      </div>

      {/* Victory / Capture / Escape Outcome Overlay */}
      {combat.outcome !== 'ongoing' && (
        <div className="absolute inset-0 z-30 bg-[#040708]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#091012] border border-emerald-500/55 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
            <div>
              <div className="text-xs font-mono text-emerald-300 uppercase">
                {combat.outcome === 'captured'
                  ? 'Boarding Capture (+40% Salvage)'
                  : combat.outcome === 'victory'
                    ? 'Hostile Vessel Neutralized'
                    : 'Tactical Disengagement'}
              </div>
              <h3 className="font-display text-2xl font-bold text-white mt-1">
                {combat.outcome === 'captured'
                  ? `Captured ${combat.enemy.name}`
                  : combat.outcome === 'victory'
                    ? `Victory Over ${combat.enemy.name}`
                    : 'Escaped Combat'}
              </h3>
            </div>

            {combat.lootSalvaged && (
              <div className="p-3 rounded-xl bg-[#050809] border border-[#223035] text-xs font-mono tabular-nums text-slate-200">
                +{combat.lootSalvaged.credits.toLocaleString()} cr · +{combat.lootSalvaged.xp} Crew XP
                {combat.lootSalvaged.cargoQty
                  ? ` · +${combat.lootSalvaged.cargoQty}t Salvaged Freight`
                  : ''}
              </div>
            )}

            <button
              type="button"
              onClick={onFinalize}
              className="min-h-[48px] w-full rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Return to Bridge
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Tactical Command Dock */}
      {combat.outcome === 'ongoing' && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-4xl">
          <div className="flex justify-center mb-1.5">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="h-8 px-4 rounded-t-xl bg-[#091012]/95 border border-b-0 border-[#2A3B40] text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
            >
              {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{dockOpen ? 'Hide Tactical Dock' : 'Show Tactical Dock'}</span>
            </button>
          </div>

          {dockOpen && (
            <div className="bg-[#091012]/95 border border-[#223035] rounded-2xl p-3 sm:p-4 shadow-2xl space-y-2.5">
              {/* Primary Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!isPlayerTurn || Boolean(activeUnit?.hasMoved)}
                    onClick={() => onSetAction('move')}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      combat.selectedAction === 'move'
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-[#10191C] text-white hover:bg-[#19262A]'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                    <span>Move</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isPlayerTurn || Boolean(activeUnit?.hasActed)}
                    onClick={() => onSetAction('attack')}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      combat.selectedAction === 'attack' || combat.selectedAction === 'weapon'
                        ? 'bg-fuchsia-500 text-white'
                        : 'bg-[#10191C] text-white hover:bg-[#19262A]'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Attack</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isPlayerTurn || Boolean(activeUnit?.hasActed) || unitTalents.length === 0}
                    onClick={() => onSetAction('talent')}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      combat.selectedAction === 'talent'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-[#10191C] text-white hover:bg-[#19262A]'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Talents</span>
                  </button>

                  <button
                    type="button"
                    disabled={!isPlayerTurn}
                    onClick={() => onSetAction('face')}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                      combat.selectedAction === 'face'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#10191C] text-white hover:bg-[#19262A]'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Face ({activeUnit?.facing ?? 'E'})</span>
                  </button>

                  {combat.mode === 'space' ? (
                    <button
                      type="button"
                      disabled={!isPlayerTurn || !boardingReady}
                      onClick={onBoardEnemy}
                      title={
                        boardingReady
                          ? 'Deploy 3D crew boarding squad onto enemy decks'
                          : 'Close within 2 tiles or drop enemy shields below 35% to board'
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 disabled:opacity-40 text-xs font-semibold text-amber-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>Board Enemy</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isPlayerTurn}
                      onClick={onExtract}
                      className="min-h-[42px] px-3 rounded-xl bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-600/50 disabled:opacity-40 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Extract to Ship</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!isPlayerTurn}
                    onClick={onAttemptEscape}
                    className="min-h-[42px] px-3 rounded-xl bg-[#10191C] hover:bg-[#19262A] border border-[#223035] disabled:opacity-40 text-xs font-semibold text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Escape</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isPlayerTurn}
                    onClick={onEndTurn}
                    className="min-h-[42px] px-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>End Turn</span>
                  </button>
                </div>
              </div>

              {/* Sub-Action Context Strip */}
              {isPlayerTurn && combat.selectedAction === 'move' && (
                <div className="text-xs text-slate-300 bg-[#0D1518] border border-[#223035] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {activeUnit?.hasMoved
                      ? 'Movement used for this turn. Select Attack, Face, or End Turn.'
                      : `Tap any glowing emerald tile on the 3D grid to maneuver (${reachableTiles.size} reachable).`}
                  </span>
                  <span className="font-mono text-amber-300">
                    Flank: +25% DMG · Rear: +50% DMG
                  </span>
                </div>
              )}

              {isPlayerTurn && (combat.selectedAction === 'attack' || combat.selectedAction === 'weapon') && (
                <div className="space-y-2">
                  {combat.mode === 'space' && activeUnit?.isFlagship && (
                    <div className="flex flex-wrap gap-1.5">
                      {state.ship.weapons.map((w, idx) => (
                        <button
                          key={`${w.id}_${idx}`}
                          type="button"
                          onClick={() => onSelectWeapon(idx)}
                          className={`min-h-[36px] px-3 rounded-lg border text-xs font-mono cursor-pointer ${
                            combat.selectedWeaponIndex === idx
                              ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200 font-semibold'
                              : 'bg-[#0D1518] border-[#223035] text-slate-300'
                          }`}
                        >
                          {w.name} ({w.damageMin}-{w.damageMax} · R{w.rangeMin}-{w.rangeMax})
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {activeUnit?.hasActed ? (
                      <span className="text-xs text-slate-400">Weapon action already used this turn.</span>
                    ) : attackableTargets.length === 0 ? (
                      <span className="text-xs text-amber-300">
                        No hostiles inside range ({rangeMin}-{rangeMax} tiles). Move closer first!
                      </span>
                    ) : (
                      attackableTargets.map((target) => {
                        const flank = activeUnit ? getFlankInfo(activeUnit, target) : null;
                        return (
                          <button
                            key={target.id}
                            type="button"
                            onClick={() => onUnitClick(target.id)}
                            className="min-h-[40px] px-3 rounded-xl bg-fuchsia-950/70 hover:bg-fuchsia-900 border border-fuchsia-500/60 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                          >
                            <Crosshair className="w-3.5 h-3.5 text-fuchsia-300" />
                            <span>Fire on {target.name}</span>
                            {flank && (
                              <span className="font-mono text-[11px] text-amber-300">
                                {flank.label} {flank.mult}x
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {isPlayerTurn && combat.selectedAction === 'talent' && (
                <div className="flex flex-wrap gap-2">
                  {unitTalents.map((t) => {
                    const used = activeUnit?.usedTalents.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={Boolean(used) || Boolean(activeUnit?.hasActed)}
                        onClick={() => onUseTalent(t.id)}
                        title={t.description}
                        className="min-h-[40px] px-3 rounded-xl bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-600/50 disabled:opacity-40 text-xs font-semibold text-emerald-200 cursor-pointer"
                      >
                        {t.name} {used ? '(Used)' : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              {isPlayerTurn && combat.selectedAction === 'face' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">Orient unit front arc:</span>
                  {(['N', 'E', 'S', 'W'] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => onSetFacing(dir)}
                      className={`min-h-[38px] px-3.5 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                        activeUnit?.facing === dir
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#10191C] text-slate-200 hover:bg-[#19262A]'
                      }`}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
              )}

              {/* Compact 3-line Tactical Log */}
              <div className="max-h-16 overflow-y-auto border-t border-[#223035] pt-2 space-y-0.5 text-[11px]">
                {combat.logs.slice(0, 4).map((l) => (
                  <div key={l.id} className="truncate">
                    <span className="font-mono text-slate-500 mr-1.5">T{l.turn}</span>
                    <span
                      className={
                        l.actor === 'player'
                          ? 'text-emerald-300'
                          : l.actor === 'enemy'
                            ? 'text-fuchsia-300'
                            : 'text-amber-300'
                      }
                    >
                      {l.text}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
