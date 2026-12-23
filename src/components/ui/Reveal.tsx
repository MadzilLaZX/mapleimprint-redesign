"use client";

import { motion, type Variants } from "framer-motion";
import { cn } from "@/lib/cn";
import { useHydrationSafeReducedMotion } from "@/lib/useHydrationSafeReducedMotion";

export function Reveal({
  children,
  className,
  style,
  delay = 0,
  y = 24,
  once = true,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  delay?: number;
  y?: number;
  once?: boolean;
}) {
  const reduce = useHydrationSafeReducedMotion();

  return (
    <motion.div
      data-reveal
      className={cn(className)}
      style={style}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, amount: 0.3 }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function RevealGroup({
  children,
  className,
  stagger = 0.08,
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
}) {
  const reduce = useHydrationSafeReducedMotion();
  const container: Variants = {
    hidden: {},
    show: {
      transition: reduce ? undefined : { staggerChildren: stagger },
    },
  };

  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.2 }}
      variants={container}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({
  children,
  className,
  y = 20,
}: {
  children: React.ReactNode;
  className?: string;
  y?: number;
}) {
  const reduce = useHydrationSafeReducedMotion();
  const item: Variants = {
    hidden: reduce ? {} : { opacity: 0, y },
    show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] } },
  };

  return (
    <motion.div data-reveal className={className} variants={item}>
      {children}
    </motion.div>
  );
}
