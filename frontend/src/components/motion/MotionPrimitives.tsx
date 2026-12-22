"use client";

import type React from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Clock, RotateCcw } from "lucide-react";
import { PlanStatus } from "@/lib/schemas";

export const ATHLETIC_EASE = [0.22, 1, 0.36, 1] as const;

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0,
    },
  },
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: ATHLETIC_EASE,
    },
  },
};

export function StaggerList({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div variants={STAGGER_ITEM} className={className}>
      {children}
    </motion.div>
  );
}

export function TactileButton({
  children,
  className = "",
  onClick,
  type = "button",
  disabled = false,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  title?: string;
}) {
  return (
    <motion.button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      whileHover={disabled ? undefined : { y: -1, scale: 1.01 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.16, ease: ATHLETIC_EASE }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

export function AnimatedStatusBadge({
  status,
  version,
}: {
  status: PlanStatus;
  version?: string;
}) {
  const config =
    status === "ACTIVE"
      ? {
          label: "Approved & Active",
          bg: "bg-[#DCFCE7] border-[#86EFAC] text-[#15803D]",
          dot: "bg-[#15803D]",
          Icon: CheckCircle2,
        }
      : status !== "DRAFT"
        ? {
            label: status.replaceAll("_", " "),
            bg: "bg-[#FEE2E2] border-[#FCA5A5] text-[#B91C1C]",
            dot: "bg-[#B91C1C]",
            Icon: RotateCcw,
          }
        : {
            label: "Draft • Pending Review",
            bg: "bg-[#FEF3C7] border-[#FCD34D] text-[#D97706]",
            dot: "bg-[#D97706]",
            Icon: Clock,
          };

  const Icon = config.Icon;

  return (
    <AnimatePresence mode="wait">
      <motion.span
        key={`${status}-${version ?? ""}`}
        initial={{ opacity: 0, scale: 0.92, y: -3 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 3 }}
        transition={{ duration: 0.2, ease: ATHLETIC_EASE }}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-tight ${config.bg}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{config.label}</span>
        {version ? (
          <span className="ml-0.5 rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
            {version}
          </span>
        ) : null}
      </motion.span>
    </AnimatePresence>
  );
}

export function HoverLiftCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18, ease: ATHLETIC_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SlideDrawer({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 14 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2, ease: ATHLETIC_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export { PersonaAvatar } from "@/components/PersonaAvatar";
