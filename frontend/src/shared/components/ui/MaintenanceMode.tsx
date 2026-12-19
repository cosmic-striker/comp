"use client";

import React from "react";
import { Wrench, ShieldAlert, Clock, AlertTriangle, Terminal, RefreshCw, Flame } from "lucide-react";

interface MaintenanceModeProps {
  title?: string;
  message?: string;
  template?: string;
  estimatedEndTime?: string;
  pageName?: string;
}

export function MaintenanceMode({
  title,
  message,
  template = "tactical",
  estimatedEndTime,
  pageName = "Service"
}: MaintenanceModeProps) {
  const displayTitle = title || `${pageName} is Under Construction`;
  const displayMessage = message || "Our engineering team is carrying out scheduled upgrades to platform infrastructure. Access will be restored shortly.";

  if (template === "construction") {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center font-mono bg-[#181510] text-[#fef08a] border-2 border-yellow-500/50 rounded-2xl relative overflow-hidden my-8 max-w-4xl mx-auto">
        <div className="absolute top-0 left-0 right-0 h-4 bg-[repeating-linear-gradient(45deg,#eab308,#eab308_15px,#181510_15px,#181510_30px)]" />
        <div className="p-4 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 mb-6">
          <Wrench size={40} className="animate-pulse" />
        </div>
        <span className="text-xs font-bold bg-yellow-500 text-black px-3 py-1 rounded-full uppercase tracking-widest mb-4">
          ⚠️ UNDER CONSTRUCTION
        </span>
        <h1 className="text-3xl font-extrabold text-white mb-4 tracking-tight">{displayTitle}</h1>
        <p className="text-sm text-yellow-200/70 max-w-lg leading-relaxed mb-6">{displayMessage}</p>
        {estimatedEndTime && (
          <div className="inline-flex items-center gap-2 text-xs font-bold text-yellow-400 border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 rounded-lg">
            <Clock size={16} />
            <span>ESTIMATED DOWNTIME: {estimatedEndTime}</span>
          </div>
        )}
      </div>
    );
  }

  if (template === "cyber") {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center font-mono bg-[#14101c] text-[#e9d5ff] border border-purple-500/40 rounded-2xl relative overflow-hidden my-8 max-w-4xl mx-auto backdrop-blur-xl">
        <div className="p-4 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-400 mb-6">
          <ShieldAlert size={40} className="animate-pulse" />
        </div>
        <span className="text-xs font-bold border border-purple-500/40 bg-purple-500/10 text-purple-300 px-3 py-1 rounded-full uppercase tracking-widest mb-4">
          🔒 CYBER SYSTEM UPGRADE IN PROGRESS
        </span>
        <h1 className="text-3xl font-extrabold text-white mb-4 tracking-tight">{displayTitle}</h1>
        <p className="text-sm text-purple-200/70 max-w-lg leading-relaxed mb-6">{displayMessage}</p>
        {estimatedEndTime && (
          <div className="inline-flex items-center gap-2 text-xs font-bold text-purple-300 border border-purple-500/30 bg-purple-500/10 px-4 py-2 rounded-lg">
            <Clock size={16} />
            <span>ESTIMATED DOWNTIME: {estimatedEndTime}</span>
          </div>
        )}
      </div>
    );
  }

  // Default: Tactical Command Template
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center font-mono bg-[#121315] text-[#e3e2e5] border border-amber-500/40 rounded-2xl relative overflow-hidden my-8 max-w-4xl mx-auto backdrop-blur-xl shadow-2xl">
      {/* Corner Bracket Accents */}
      <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-amber-500" />
      <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-amber-500" />

      <div className="p-4 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 mb-6">
        <Terminal size={40} className="animate-pulse" />
      </div>

      <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-4 py-1.5 text-xs font-bold text-amber-400 uppercase mb-4">
        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
        <span>[ SYSTEM STATUS: UNDER CONSTRUCTION ]</span>
      </div>

      <h1 className="text-3xl font-extrabold text-white tracking-tight mb-4">{displayTitle}</h1>

      <p className="text-sm text-white/60 max-w-lg leading-relaxed mb-8">{displayMessage}</p>

      {estimatedEndTime && (
        <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-400 border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 rounded-lg mb-8">
          <Clock size={16} />
          <span>ESTIMATED DOWNTIME: {estimatedEndTime}</span>
        </div>
      )}

      <div className="text-[10px] text-white/30 tracking-widest uppercase">
        SEC-OP-L-09 // SYSTEM MAINTENANCE LOCK
      </div>
    </div>
  );
}
