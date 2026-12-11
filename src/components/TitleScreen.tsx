import { useState } from 'react';
import { Dices, Play, RotateCcw, Compass } from 'lucide-react';
import { CAPTAIN_PORTRAITS, GAME_ASSETS, SHIP_HULLS } from '../game/constants';
import { generateRandomSeed } from '../game/rng';
import { ArtImage } from './ArtImage';

interface TitleScreenProps {
  hasSavedGame: boolean;
  savedSummary?: { captainName: string; shipName: string; week: number; credits: number };
  onStartNew: (
    seed: string,
    captainName: string,
    shipName: string,
    portraitId: string
  ) => void;
  onContinue: () => void;
}

export function TitleScreen({
  hasSavedGame,
  savedSummary,
  onStartNew,
  onContinue,
}: TitleScreenProps) {
  const [seed, setSeed] = useState('NEON-77');
  const [captainName, setCaptainName] = useState('Kaelen Voss');
  const [shipName, setShipName] = useState('Valkyrie-09');
  const [portraitId, setPortraitId] = useState<string>(CAPTAIN_PORTRAITS[0].id);
  const [previewShipIdx, setPreviewShipIdx] = useState(
    Math.max(0, SHIP_HULLS.findIndex((h) => h.id === 'void_leviathan'))
  );

  const selectedPortrait =
    CAPTAIN_PORTRAITS.find((p) => p.id === portraitId) ?? CAPTAIN_PORTRAITS[0];
  const previewShip = SHIP_HULLS[previewShipIdx] ?? SHIP_HULLS[0];

  return (
    <div className="min-h-screen bg-[#050809] text-slate-100 flex flex-col">
      <div className="relative flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <ArtImage
            src={GAME_ASSETS.voidLeviathan}
            alt="Void Leviathan Biomech Dreadnought"
            className="w-full h-full opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050809] via-[#050809]/78 to-[#050809]/55" />
        </div>

        <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column: Setup & Portrait Selection */}
          <div className="lg:col-span-7 bg-[#0B1113]/95 border border-[#223035] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-400 tracking-wide mb-3">
                <span>3D Tactical Space RPG</span>
                <span aria-hidden="true">·</span>
                <span className="text-fuchsia-400">Biomech Cyber-Frontier</span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
                Void Ledger: Neon Frontiers
              </h1>

              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                Chart a procedural 3D sector, command 3D starport & boarding crews, exploit
                orbital trade markets, and fight grid-based tactical space and deck battles.
              </p>

              {/* Captain Portrait Selector */}
              <div className="mt-6">
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Select Captain Portrait
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {CAPTAIN_PORTRAITS.map((p, idx) => {
                    const active = p.id === portraitId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-label={`Captain portrait option ${idx + 1}`}
                        onClick={() => setPortraitId(p.id)}
                        className={`rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-400 ring-2 ring-emerald-400/30 bg-emerald-950/30'
                            : 'border-[#1E2A2E] hover:border-fuchsia-500/60 bg-[#050809]'
                        }`}
                      >
                        <div className="aspect-square">
                          <ArtImage
                            src={p.imageUrl}
                            alt={`Captain portrait option ${idx + 1}`}
                            className="w-full h-full"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Setup Inputs */}
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Captain Name
                  </label>
                  <input
                    type="text"
                    value={captainName}
                    onChange={(e) => setCaptainName(e.target.value)}
                    maxLength={28}
                    className="w-full h-11 px-3.5 rounded-lg bg-[#050809] border border-[#243338] text-sm text-white focus:outline-none focus:border-emerald-400"
                    placeholder="Kaelen Voss"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Vessel Callsign
                  </label>
                  <input
                    type="text"
                    value={shipName}
                    onChange={(e) => setShipName(e.target.value)}
                    maxLength={24}
                    className="w-full h-11 px-3.5 rounded-lg bg-[#050809] border border-[#243338] text-sm text-white focus:outline-none focus:border-emerald-400"
                    placeholder="Valkyrie-09"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Galaxy Seed
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={seed}
                      onChange={(e) => setSeed(e.target.value.toUpperCase())}
                      maxLength={18}
                      className="flex-1 h-11 px-3.5 rounded-lg bg-[#050809] border border-[#243338] font-mono text-sm text-emerald-300 focus:outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={() => setSeed(generateRandomSeed())}
                      className="h-11 px-4 rounded-lg bg-[#121D20] hover:bg-[#19282C] border border-[#28393F] text-sm font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Dices className="w-4 h-4 text-fuchsia-400" />
                      <span>Randomize</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-[#1D292D] flex flex-col sm:flex-row gap-3">
              {hasSavedGame && savedSummary && (
                <button
                  type="button"
                  onClick={onContinue}
                  className="h-12 px-6 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    Continue ({savedSummary.shipName} · Week {savedSummary.week})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onStartNew(seed, captainName, shipName, portraitId)}
                className={`h-12 px-6 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  hasSavedGame
                    ? 'bg-[#121D20] hover:bg-[#19282C] text-white border border-[#28393F]'
                    : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                }`}
              >
                {hasSavedGame ? <RotateCcw className="w-4 h-4" /> : <Compass className="w-4 h-4" />}
                <span>{hasSavedGame ? 'Start New Campaign' : 'Launch Campaign'}</span>
              </button>
            </div>
          </div>

          {/* Right Column: Fleet Art Showcase (Cycle all 4 ship hulls including Void Leviathan!) */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="flex-1 bg-[#0B1113]/95 border border-[#223035] rounded-2xl overflow-hidden flex flex-col">
              <div className="relative h-60 sm:h-72">
                <ArtImage
                  src={previewShip.imageUrl}
                  alt={previewShip.name}
                  className="w-full h-full"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1113] via-transparent to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-slate-300">
                  <span className="font-semibold text-white">{previewShip.name}</span>
                  <span className="font-mono text-emerald-300 tabular-nums">
                    {previewShip.maxCargo}t Hold · {previewShip.baseAp} AP
                  </span>
                </div>
              </div>

              <div className="p-4 border-t border-[#1D292D] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Fleet Hulls:</span>
                <div className="flex flex-wrap gap-1.5">
                  {SHIP_HULLS.map((h, i) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setPreviewShipIdx(i)}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                        previewShipIdx === i
                          ? h.id === 'void_leviathan'
                            ? 'bg-fuchsia-500 text-slate-950'
                            : 'bg-emerald-400 text-slate-950'
                          : 'bg-[#121D20] text-slate-300 hover:bg-[#1A292E] border border-[#243338]'
                      }`}
                    >
                      {h.id === 'void_leviathan' ? 'Leviathan' : h.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5 flex items-center gap-4 border-t border-[#1D292D]">
                <ArtImage
                  src={selectedPortrait.imageUrl}
                  alt={captainName || 'Captain portrait'}
                  className="w-16 h-16 rounded-xl border border-[#2A3B40] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {captainName.trim() || 'Unnamed Captain'}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 truncate">
                    {shipName.trim() || 'Valkyrie-09'} · 6 Starting Crew
                  </div>
                  <div className="text-xs text-amber-400 mt-1 font-mono tabular-nums">
                    4,800 cr Starting Capital
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
