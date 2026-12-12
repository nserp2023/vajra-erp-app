import React from 'react';

interface SplashScreenProps {
  exiting?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ exiting = false }) => {
  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-[#0a1430] to-slate-950 text-white transition-all duration-300 ease-out ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Soft ambient architectural light halos */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-blue-600/25 blur-3xl vajra-halo" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-rose-500/20 blur-3xl vajra-halo-delayed" />

      {/* Center Brand Emblem */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative flex items-center justify-center vajra-logo-pop">
          {/* Smooth glowing outer aura ring */}
          <div className="absolute -inset-3 rounded-[30px] bg-gradient-to-tr from-blue-500/40 via-sky-400/20 to-rose-500/40 blur-lg vajra-halo" />
          <div className="relative w-24 h-24 rounded-[26px] bg-white/[0.06] border border-white/15 backdrop-blur-xl shadow-2xl flex items-center justify-center p-3">
            <img
              src="./pwa-192x192.png"
              alt="VAJRA"
              className="w-full h-full object-contain drop-shadow-[0_6px_18px_rgba(56,189,248,0.35)]"
            />
          </div>
        </div>

        {/* Crisp Brand Wordmark */}
        <div className="mt-6 text-center vajra-text-rise">
          <div className="text-2xl font-black tracking-[0.22em] text-white leading-none">
            <span className="vajra-led-v">V</span>AJRA
            <span className="text-sky-400 font-extrabold tracking-[0.14em] ml-2 text-lg">ERP</span>
          </div>
          <div className="mt-2 text-[11px] font-bold tracking-[0.32em] uppercase text-slate-400">
            Lights &amp; Electricals
          </div>
        </div>

        {/* Smooth Shimmering Light-Beam Progress Track (replaces basic spinner!) */}
        <div className="mt-8 w-44 h-1.5 rounded-full bg-white/10 overflow-hidden relative">
          <div className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-sky-400 to-blue-500 vajra-beam-slide" />
        </div>
      </div>

      {/* Subtle footer tagline */}
      <div className="absolute bottom-8 safe-bottom text-[10px] font-bold tracking-[0.2em] uppercase text-slate-500 vajra-text-rise">
        Smart Billing • Cash • AI Studio
      </div>
    </div>
  );
};
