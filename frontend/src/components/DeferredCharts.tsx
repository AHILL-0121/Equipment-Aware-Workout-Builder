"use client";
import dynamic from "next/dynamic";
export const ProgressCharts = dynamic(() => import("./ProgressCharts"), {
  ssr: false,
  loading: () => (
    <div className="panel h-80 animate-pulse p-6 text-sm" role="status">
      Loading weekly progress…
    </div>
  ),
});
