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
        <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="eyebrow">
              Gym floor
            </span>
            <h1 className="mt-1 page-title">
              Equipment
            </h1>
            <p className="mt-1.5 text-sm text-secondary-text">
              Taking a station out of service pauses affected workout plans.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm tabular-nums">
            <span className="font-semibold text-status-active">
              {equipmentInventory.length - outOfServiceItems.length} available
            </span>
            <span
              className={`border-l border-hairline pl-3 font-semibold ${
                outOfServiceItems.length > 0
                  ? "text-status-alert"
                  : "text-secondary-text"
              }`}
            >
              {outOfServiceItems.length} out of service
            </span>
          </div>
        </section>

        <div ref={editorRef} className="scroll-mt-20">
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
          <section className="equipment-alert rounded-md border-2 border-status-alert/35 bg-alert-soft/70 p-5"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-alert" />
              <div className="flex-1 text-xs">
                <div className="font-bold text-status-alert">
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
                      className="rounded-md bg-white/80 px-3 py-2 font-semibold text-ink"
                    >
                      {imp.name} ({imp.id}):{" "}
                      <span className="font-normal text-secondary-text">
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
                    className={`flex h-full flex-col rounded-md border p-4 transition-colors ${
                      isAvailable
                        ? isEditing
                          ? "border-brand bg-surface ring-2 ring-brand/20"
                          : "border-hairline bg-surface"
                        : isEditing
                          ? "border-status-alert bg-alert-soft/45 ring-2 ring-status-alert/20"
                          : "border-status-alert/35 bg-alert-soft/45"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="text-xs text-secondary-text">
                        {item.type}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          isAvailable
                            ? "text-status-active"
                            : "text-status-alert"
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

                    <h2 className="mt-2 text-base font-semibold text-ink">
                      {item.label}
                    </h2>
                    <div className="mt-1 text-xs text-secondary-text">
                      {item.zone || "Zone not set"} •{" "}
                      <span className="tabular-nums">
                        {item.units_operational}/{item.units_total} units
                      </span>
                    </div>
                    <p className="mt-2 flex-1 text-[13px] leading-snug text-secondary-text">
                      {item.maintenance_note || "No maintenance notes."}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                      <button
                        type="button"
                        aria-label={`Edit ${item.label}`}
                        onClick={() => handleCardEdit(item.id)}
                        className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand underline-offset-4 hover:underline"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleEquipmentStatus(item.type)}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded border px-2 text-xs font-semibold transition-colors ${
                          isAvailable
                            ? "border-hairline bg-canvas text-ink hover:border-status-alert/35 hover:bg-alert-soft hover:text-status-alert"
                            : "border-brand/25 bg-status-active text-white hover:bg-brand"
                        }`}
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        <span>
                          {isAvailable
                            ? "Mark out of service"
                            : "Restore service"}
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
