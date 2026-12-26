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
  hidden: { opacity: 0, y: 0 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.15,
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
          label: "Approved and active",
          bg: "bg-surface-muted border-brand/25 text-status-active",
          Icon: CheckCircle2,
        }
      : status !== "DRAFT"
        ? {
            label: status.replaceAll("_", " "),
            bg: "bg-alert-soft border-status-alert/35 text-status-alert",
            Icon: RotateCcw,
          }
        : {
            label: "Draft · Pending review",
            bg: "bg-draft-soft border-ochre text-status-draft",
            Icon: Clock,
          };

  const Icon = config.Icon;

  return (
    <AnimatePresence mode="wait">
      <motion.span
        key={`${status}-${version ?? ""}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: ATHLETIC_EASE }}
        className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-semibold tracking-tight ${config.bg}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{config.label}</span>
        {version ? (
          <span className="ml-0.5 rounded bg-black/5 px-1.5 py-0.5 text-xs tabular-nums">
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
    <div className={className}>{children}</div>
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
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15, ease: ATHLETIC_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export { PersonaAvatar } from "@/components/PersonaAvatar";
