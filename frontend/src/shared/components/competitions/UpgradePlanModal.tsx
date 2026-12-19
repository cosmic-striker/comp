"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Lock, Sparkles, Check, X, ArrowRight } from "lucide-react";

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPlan?: "pro" | "enterprise";
  featureName?: string;
  onUpgrade?: (plan: "pro" | "enterprise") => void;
}

export function UpgradePlanModal({
  isOpen,
  onClose,
  targetPlan = "pro",
  featureName = "This advanced feature",
  onUpgrade,
}: UpgradePlanModalProps) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm font-sans">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-lg bg-[#0c101d] border border-cyan-500/30 rounded-2xl p-6 sm:p-8 shadow-2xl overflow-hidden"
        >
          {/* Background Glow */}
          <div className="absolute -top-24 -right-24 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

          {/* Close Button */}
          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X size={18} />
          </button>

          {/* Header */}
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Lock size={20} />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 font-bold">
                Tier Locked Feature
              </span>
              <h3 className="text-xl font-bold text-white">Upgrade to Unlock</h3>
            </div>
          </div>

          <p className="text-sm text-slate-300 mb-6 leading-relaxed">
            <span className="font-semibold text-white">{featureName}</span> requires the{" "}
            <span className="text-cyan-400 font-semibold">{targetPlan === "pro" ? "Pro Plan" : "Enterprise Plan"}</span>.
            Elevate your competition capacity and unlock full platform capabilities.
          </p>

          {/* Feature Comparison Box */}
          <div className="bg-[#131826] border border-white/10 rounded-xl p-4 mb-6 space-y-2.5 text-xs font-sans">
            <div className="flex items-center justify-between text-slate-400 pb-2 border-b border-white/5">
              <span>Feature</span>
              <span className="text-cyan-400 font-semibold">{targetPlan === "pro" ? "Pro (₹15,000)" : "Enterprise (₹120,000+)"}</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Event Duration</span>
              <span className="text-white font-medium">{targetPlan === "pro" ? "Up to 50 Hours" : "Up to 100 Hours"}</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Wave Releases</span>
              <span className="text-white font-medium">{targetPlan === "pro" ? "10 Waves" : "Unlimited Waves"}</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Anti-Cheat Telemetry</span>
              <span className="text-emerald-400 flex items-center gap-1"><Check size={14} /> Full Active</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Custom Subdomain</span>
              <span className="text-emerald-400 flex items-center gap-1"><Check size={14} /> Included</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>  Data Export</span>
              <span className="text-emerald-400 flex items-center gap-1"><Check size={14} /> 1-Click Export</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
            >
              Maybe Later
            </button>
            <button
              onClick={() => {
                if (onUpgrade) onUpgrade(targetPlan);
                onClose();
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-black text-xs font-bold transition-all shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2"
            >
              <Sparkles size={14} />
              <span>Upgrade to {targetPlan === "pro" ? "Pro" : "Enterprise"}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

