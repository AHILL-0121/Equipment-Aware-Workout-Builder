"use client";

import { useState } from "react";
import Image from "next/image";

export function PersonaAvatar({
  src,
  alt,
  initials,
  fallbackTag,
  size = "lg",
  accent = "emerald",
  loading = "eager",
}: {
  src?: string;
  alt: string;
  initials: string;
  fallbackTag?: "TRAINER" | "TRAINEE" | "ADMIN";
  size?: "sm" | "md" | "lg" | "xl" | "banner";
  accent?: "emerald" | "ink";
  loading?: "eager" | "lazy";
}) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === "sm"
      ? "h-9 w-9 text-xs"
      : size === "md"
        ? "h-12 w-12 text-sm"
        : size === "lg"
          ? "h-16 w-16 text-base"
          : size === "banner"
            ? "h-24 w-24 sm:h-28 sm:w-28 text-lg"
            : "h-20 w-20 text-lg";

  const showImg = Boolean(src) && !imgError;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border border-[#E2E0D8] ${dims} ${
        accent === "emerald"
          ? "bg-[#1B4332] text-[#F7F6F2]"
          : "bg-[#14181F] text-[#F7F6F2]"
      } flex flex-col items-center justify-center font-semibold tracking-wide`}
    >
      {showImg ? (
        <Image
          src={src ?? ""}
          alt={alt}
          fill
          loading={loading}
          sizes={
            size === "sm"
              ? "36px"
              : size === "md"
                ? "48px"
                : size === "banner"
                  ? "112px"
                  : size === "lg" ? "64px" : "80px"
          }
          onError={() => setImgError(true)}
          className="object-cover object-top"
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-0.5 text-center px-1">
          <span>{initials}</span>
          {fallbackTag && size !== "sm" ? (
            <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white">
              {fallbackTag}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
