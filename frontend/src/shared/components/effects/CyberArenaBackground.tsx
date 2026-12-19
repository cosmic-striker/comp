"use client";

import { motion } from "framer-motion";

export function CyberArenaBackground() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-[#050505] pointer-events-none">
      <style dangerouslySetInnerHTML={{
        __html: `
        @keyframes grid-move {
          0% { transform: translateY(-60px); }
          100% { transform: translateY(0); }
        }
      `}} />

      {/* 1. Deep Ambient Lighting Orbs */}
      <motion.div
        animate={{
          scale: [1, 1.1, 1],
          opacity: [0.3, 0.4, 0.3],
        }}
        transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
        className="absolute left-[20%] top-[20%] h-[1000px] w-[1000px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-purple-600/15 blur-[120px]"
      />
      <motion.div
        animate={{
          scale: [1, 1.2, 1],
          opacity: [0.15, 0.25, 0.15],
        }}
        transition={{ duration: 15, repeat: Infinity, ease: "easeInOut", delay: 2 }}
        className="absolute right-[-10%] top-[60%] h-[800px] w-[800px] rounded-full bg-orange-600/10 blur-[120px]"
      />

      {/* 2. 3D Perspective Grid */}
      <div className="absolute inset-0 [perspective:1000px] flex items-center justify-center">
        <div className="absolute bottom-[-60%] top-[30%] w-[200%] left-[-50%] [transform:rotateX(75deg)]">
          {/* Moving Grid Lines */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:60px_60px] [mask-image:radial-gradient(ellipse_80%_50%_at_50%_50%,black,transparent)] animate-[grid-move_4s_linear_infinite]" />
        </div>
      </div>

      {/* 3. Static Noise Texture for that premium/handcrafted tactile feel */}
      <div 
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay pointer-events-none" 
        style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.65%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E")' }}
      />
      
      {/* 4. Vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,#050505_100%)] pointer-events-none opacity-80" />
    </div>
  );
}
