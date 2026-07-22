"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

// Motion primitives for lead-facing demo pages. Tasteful, not flashy:
// staggered entrance in the hero, scroll-reveal for sections, drifting
// gradient light in the background.

export function FadeUp({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay, ease: [0.21, 0.6, 0.35, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.21, 0.6, 0.35, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Two soft gradient lights drifting behind the hero. The eye-catcher. */
export function HeroBlobs() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <motion.div
        className="absolute -top-32 left-1/2 h-[28rem] w-[44rem] rounded-full bg-fuchsia-600/25 blur-3xl"
        animate={{ x: ["-60%", "-40%", "-60%"], y: [0, 40, 0], scale: [1, 1.15, 1] }}
        transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute top-24 left-1/2 h-80 w-80 rounded-full bg-violet-500/20 blur-3xl"
        animate={{ x: ["10%", "45%", "10%"], y: [20, -30, 20] }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}

/** Gentle hover lift for cards and gallery tiles. */
export function Lift({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div whileHover={{ y: -6, scale: 1.015 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} className={className}>
      {children}
    </motion.div>
  );
}
