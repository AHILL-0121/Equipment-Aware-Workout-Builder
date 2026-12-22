"use client";
import { useRef, useState } from "react";
import { workspacePage } from "@/components/layout/AppShell";

import {
  CatalogueEditor,
  type EquipmentEditorMode,
} from "@/components/admin/CatalogueEditor";

import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  ShieldAlert,
  Wrench,
} from "lucide-react";

import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

function AdminEquipmentInventoryPage() {
  const {
    equipmentInventory,
    toggleEquipmentStatus,
    conflicts: impactedPlans = [],
  } = useCoachPlan();
  const outOfServiceItems = equipmentInventory.filter(
    (item) => item.status === "Out of Service",
  );
  const [editorOpen, setEditorOpen] = useState(true);
  const [editorMode, setEditorMode] = useState<EquipmentEditorMode | undefined>(
    undefined,
  );
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string>("");
  const [focusToken, setFocusToken] = useState(0);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const handleCardEdit = (id: string) => {
    setSelectedEquipmentId(id);
    setEditorMode("edit");
    setEditorOpen(true);
    setFocusToken((t) => t + 1);
    requestAnimationFrame(() => {
      editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <>
      <div className="space-y-6">
        <section className="flex flex-col gap-3 rounded-2xl border border-[#E2E0D8] bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
              Gym floor
            </span>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-[#14181F]">
              Equipment
            </h1>
            <p className="mt-0.5 text-xs text-[#525866]">
              Taking a station out of service pauses affected workout plans.
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="rounded-lg border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-2 font-semibold text-[#15803D]">
              {equipmentInventory.length - outOfServiceItems.length} Available
            </span>
            <span
              className={`rounded-lg border px-3 py-2 font-semibold ${
                outOfServiceItems.length > 0
                  ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                  : "border-[#E2E0D8] bg-[#F7F6F2] text-[#525866]"
              }`}
            >
              {outOfServiceItems.length} Out of Service
            </span>
          </div>
        </section>

        <div ref={editorRef} className="scroll-mt-4">
          <CatalogueEditor
            inventory
            open={editorOpen}
            onOpenChange={setEditorOpen}
            mode={editorMode}
            onModeChange={setEditorMode}
            selectedId={selectedEquipmentId}
            onSelectId={setSelectedEquipmentId}
            focusToken={focusToken}
          />
        </div>
        {impactedPlans.length > 0 ? (
          <section className="equipment-alert rounded-2xl border-2 border-[#FCA5A5] bg-[#FEE2E2]/70 p-5"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
              <div className="flex-1 text-xs">
                <div className="font-bold uppercase tracking-wide text-[#B91C1C]">
                  Plans affected by equipment downtime
                </div>
                <p className="mt-1 text-[#7F1D1D]">
                  Trainers need to review these exercises before resuming the
                  plans.
                </p>
                <ul className="mt-2 space-y-1.5">
                  {impactedPlans.map((imp) => (
                    <li
                      key={imp.id}
                      className="rounded-lg bg-white/80 px-3 py-2 font-semibold text-[#14181F]"
                    >
                      {imp.name} ({imp.id}):{" "}
                      <span className="font-normal text-[#525866]">
                        Uses {imp.exercises.join(", ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        <section>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {equipmentInventory.map((item) => {
              const isAvailable = item.status === "Available";
              const isEditing =
                editorOpen &&
                (editorMode ?? "edit") === "edit" &&
                (selectedEquipmentId
                  ? selectedEquipmentId === item.id
                  : equipmentInventory[0]?.id === item.id);
              return (
                <div key={item.type} className="equipment-card">
                  <div
                    className={`flex h-full flex-col rounded-2xl border p-4 transition motion-safe:hover:-translate-y-0.5 ${
                      isAvailable
                        ? isEditing
                          ? "border-[#1B4332] bg-white ring-2 ring-[#1B4332]/20"
                          : "border-[#E2E0D8] bg-white"
                        : isEditing
                          ? "border-[#B91C1C] bg-[#FEE2E2]/45 ring-2 ring-[#B91C1C]/20"
                          : "border-[#FCA5A5] bg-[#FEE2E2]/45"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded bg-[#F7F6F2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
                        {item.type}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isAvailable
                            ? "bg-[#DCFCE7] text-[#15803D]"
                            : "bg-[#FEE2E2] text-[#B91C1C]"
                        }`}
                      >
                        {isAvailable ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {item.status}
                      </span>
                    </div>

                    <h2 className="mt-2.5 text-sm font-bold text-[#14181F]">
                      {item.label}
                    </h2>
                    <div className="mt-1 text-[11px] text-[#525866]">
                      {item.zone || "Zone not set"} •{" "}
                      <span className="font-mono tabular-nums">
                        {item.units_operational}/{item.units_total} units
                      </span>
                    </div>
                    <p className="mt-2 flex-1 text-[11px] leading-snug text-[#525866]">
                      {item.maintenance_note || "No maintenance note recorded."}
                    </p>

                    <div className="mt-3 flex flex-col gap-2">
                      <button
                        type="button"
                        aria-label={`Edit ${item.label}`}
                        onClick={() => handleCardEdit(item.id)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#1B4332]/25 bg-[#E8F1EC] px-3 py-2 text-xs font-semibold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-white motion-safe:hover:-translate-y-px motion-safe:active:scale-[.97]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleEquipmentStatus(item.type)}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition motion-safe:hover:-translate-y-px motion-safe:active:scale-[.97] ${
                          isAvailable
                            ? "border-[#E2E0D8] bg-[#F7F6F2] text-[#14181F] hover:border-[#FCA5A5] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                            : "border-[#86EFAC] bg-[#15803D] text-white hover:bg-[#166534]"
                        }`}
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        <span>
                          {isAvailable
                            ? "Mark Out of Service"
                            : "Restore to Available"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}

export default workspacePage(AdminEquipmentInventoryPage);
