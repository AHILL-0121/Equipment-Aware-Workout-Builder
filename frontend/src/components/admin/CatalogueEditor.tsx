"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import {
  EQUIPMENT_LABELS,
  EQUIPMENT_TYPES,
  EXPERIENCE_LEVELS,
  RESTRICTIONS,
  type EquipmentInventoryItem,
  type EquipmentType,
  type ExerciseCatalogItem,
} from "@/lib/schemas";

const field =
  "w-full rounded-xl border border-[#E2E0D8] bg-white px-3 py-2 text-xs text-[#14181F] outline-none transition focus:border-[#1B4332] focus:ring-2 focus:ring-[#1B4332]/15 disabled:cursor-not-allowed disabled:bg-[#F7F6F2] disabled:text-[#525866]";
const labelCls = "block text-[11px] font-semibold text-[#14181F]";
const button =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#143326] disabled:cursor-not-allowed disabled:opacity-50";

export type EquipmentEditorMode = "edit" | "create";

interface EquipmentEditorProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  mode?: EquipmentEditorMode;
  onModeChange?: (mode: EquipmentEditorMode) => void;
  selectedId?: string;
  onSelectId?: (id: string) => void;
  focusToken?: number;
}

interface EquipmentFormState {
  name: EquipmentType | "";
  category: string;
  zone: string;
  units_total: string;
  units_operational: string;
  maintenance_note: string;
}

interface EquipmentFieldErrors {
  name?: string;
  category?: string;
  zone?: string;
  units_total?: string;
  units_operational?: string;
  maintenance_note?: string;
}

function formFromStation(station: EquipmentInventoryItem | undefined): EquipmentFormState {
  return {
    name: station?.type ?? "",
    category: station?.category ?? "",
    zone: station?.zone ?? "",
    units_total: String(station?.units_total ?? 1),
    units_operational: String(station?.units_operational ?? 1),
    maintenance_note: station?.maintenance_note ?? "",
  };
}

function validateEquipmentForm(
  form: EquipmentFormState,
  mode: EquipmentEditorMode,
  existing: EquipmentInventoryItem[],
  editingStation: EquipmentInventoryItem | undefined,
): EquipmentFieldErrors {
  const errors: EquipmentFieldErrors = {};

  if (mode === "create") {
    if (!form.name) {
      errors.name = "Select an unregistered equipment type.";
    } else if (existing.some((r) => r.type === form.name)) {
      errors.name = "This equipment type is already registered. Switch to Edit existing equipment.";
    }
  } else if (!editingStation) {
    errors.name = "Select an existing equipment entry to update.";
  }

  const category = form.category.trim();
  if (!category) {
    errors.category = "Category is required (e.g., Training, Free weights).";
  } else if (category.length > 160) {
    errors.category = "Category must be 160 characters or fewer.";
  }

  const zone = form.zone.trim();
  if (mode === "create" && !zone) {
    errors.zone = "Zone is required for new equipment (e.g., Ground floor).";
  } else if (zone.length > 160) {
    errors.zone = "Zone must be 160 characters or fewer.";
  }

  const totalRaw = form.units_total.trim();
  const totalNum = Number(totalRaw);
  if (totalRaw === "" || !Number.isInteger(totalNum)) {
    errors.units_total = "Total units must be a whole number.";
  } else if (totalNum < 1) {
    errors.units_total = "Total units must be at least 1.";
  } else if (totalNum > 10000) {
    errors.units_total = "Total units cannot exceed 10,000.";
  }

  const opRaw = form.units_operational.trim();
  const opNum = Number(opRaw);
  if (opRaw === "" || !Number.isInteger(opNum)) {
    errors.units_operational = "Operational units must be a whole number.";
  } else if (opNum < 0) {
    errors.units_operational = "Operational units cannot be negative.";
  } else if (opNum > 10000) {
    errors.units_operational = "Operational units cannot exceed 10,000.";
  } else if (!errors.units_total && opNum > totalNum) {
    errors.units_operational = `Operational units cannot exceed total units (${totalNum}).`;
  }

  if (form.maintenance_note.length > 500) {
    errors.maintenance_note = "Maintenance note must be 500 characters or fewer.";
  }

  return errors;
}

function EquipmentCatalogueEditor({
  open: controlledOpen,
  onOpenChange,
  mode: controlledMode,
  onModeChange,
  selectedId: controlledSelectedId,
  onSelectId,
  focusToken,
}: EquipmentEditorProps) {
  const { mutate, equipmentInventory, dashboardPending } = useCoachPlan();

  const unregistered = useMemo(
    () =>
      EQUIPMENT_TYPES.filter(
        (g) => !equipmentInventory.some((r) => r.type === g),
      ),
    [equipmentInventory],
  );
  const allRegistered =
    equipmentInventory.length > 0 && unregistered.length === 0;

  const [internalOpen, setInternalOpen] = useState(true);
  const isOpen = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const [internalMode, setInternalMode] = useState<EquipmentEditorMode | null>(
    null,
  );
  const resolvedMode: EquipmentEditorMode =
    controlledMode ??
    internalMode ??
    (equipmentInventory.length > 0 ? "edit" : "create");

  const setMode = (next: EquipmentEditorMode) => {
    setInternalMode(next);
    onModeChange?.(next);
    setFeedback(null);
    setShowErrors(false);
  };

  const [internalSelectedId, setInternalSelectedId] = useState("");
  const effectiveSelectedId = useMemo(() => {
    const candidate = controlledSelectedId ?? internalSelectedId;
    if (candidate && equipmentInventory.some((r) => r.id === candidate)) {
      return candidate;
    }
    return equipmentInventory[0]?.id ?? "";
  }, [controlledSelectedId, internalSelectedId, equipmentInventory]);

  const setSelectedId = (id: string) => {
    setInternalSelectedId(id);
    onSelectId?.(id);
    setFeedback(null);
    setShowErrors(false);
  };

  const selectedStation = useMemo(
    () => equipmentInventory.find((r) => r.id === effectiveSelectedId),
    [equipmentInventory, effectiveSelectedId],
  );

  const [draftsByKey, setDraftsByKey] = useState<
    Record<string, EquipmentFormState>
  >({});
  const formKey =
    resolvedMode === "edit" ? `edit:${selectedStation?.id ?? ""}` : "create";

  const baseForm: EquipmentFormState = useMemo(() => {
    if (resolvedMode === "edit") {
      return formFromStation(selectedStation);
    }
    return {
      name: unregistered[0] ?? "",
      category: "Training",
      zone: "",
      units_total: "1",
      units_operational: "1",
      maintenance_note: "",
    };
  }, [resolvedMode, selectedStation, unregistered]);

  const form = draftsByKey[formKey] ?? baseForm;
  const updateForm = (patch: Partial<EquipmentFormState>) => {
    setDraftsByKey((prev) => ({
      ...prev,
      [formKey]: { ...(prev[formKey] ?? baseForm), ...patch },
    }));
    if (feedback?.type === "success") setFeedback(null);
  };
  const clearDraft = (key: string) => {
    setDraftsByKey((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const [showErrors, setShowErrors] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const selectRef = useRef<HTMLSelectElement | null>(null);
  useEffect(() => {
    if (focusToken && isOpen) {
      selectRef.current?.focus();
    }
  }, [focusToken, isOpen]);

  const errors = useMemo(
    () =>
      validateEquipmentForm(form, resolvedMode, equipmentInventory, selectedStation),
    [form, resolvedMode, equipmentInventory, selectedStation],
  );
  const hasErrors = Object.keys(errors).length > 0;
  const totalParsed = Number(form.units_total.trim());
  const opParsed = Number(form.units_operational.trim());
  const previewAvailable =
    Number.isInteger(opParsed) &&
    Number.isInteger(totalParsed) &&
    totalParsed >= 1 &&
    opParsed > 0 &&
    opParsed <= totalParsed;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setShowErrors(true);

    if (resolvedMode === "create" && unregistered.length === 0) {
      setFeedback({
        type: "error",
        message:
          "All 8 supported equipment types are already registered. Select an existing equipment entry to update its details.",
      });
      return;
    }

    if (hasErrors) {
      setFeedback({
        type: "error",
        message: "Please fix the highlighted fields before saving.",
      });
      return;
    }

    const unitsTotal = Number(form.units_total.trim());
    const unitsOperational = Number(form.units_operational.trim());
    const category = form.category.trim();
    const zone = form.zone.trim();
    const maintenanceNote = form.maintenance_note.trim();

    setPending(true);
    try {
      if (resolvedMode === "edit" && selectedStation) {
        const body: Record<string, unknown> = {
          category,
          units_total: unitsTotal,
          units_operational: unitsOperational,
          maintenance_note: maintenanceNote,
        };
        if (zone) {
          body.zone = zone;
        }
        const result = await mutate(
          "/equipment/" + selectedStation.id,
          "PATCH",
          body,
          `Updated ${selectedStation.label} (${unitsOperational}/${unitsTotal} operational).`,
        );
        if (result.ok) {
          clearDraft(formKey);
          setShowErrors(false);
          setFeedback({
            type: "success",
            message: `${selectedStation.label} updated successfully (${unitsOperational}/${unitsTotal} operational). Equipment availability has been refreshed.`,
          });
        } else {
          setFeedback({
            type: "error",
            message:
              result.error ?? "Failed to update equipment. Please retry.",
          });
        }
      } else {
        const body = {
          name: form.name,
          category,
          zone,
          units_total: unitsTotal,
          units_operational: unitsOperational,
          maintenance_note: maintenanceNote,
        };
        const label = form.name ? EQUIPMENT_LABELS[form.name] : "Equipment";
        const result = await mutate(
          "/equipment",
          "POST",
          body,
          `Registered ${label} (${unitsOperational}/${unitsTotal} operational).`,
        );
        if (result.ok) {
          clearDraft(formKey);
          setShowErrors(false);
          setFeedback({
            type: "success",
            message: `${label} registered successfully (${unitsOperational}/${unitsTotal} operational).`,
          });
          if (unregistered.length <= 1) {
            setMode("edit");
          }
        } else {
          setFeedback({
            type: "error",
            message:
              result.error ?? "Failed to register equipment. Please retry.",
          });
        }
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby="equipment-editor-heading"
      className="rounded-2xl border border-[#E2E0D8] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1B4332]">
            Inventory management
          </span>
          <h2
            id="equipment-editor-heading"
            className="mt-0.5 text-base font-bold tracking-tight text-[#14181F]"
          >
            Edit or register equipment
          </h2>
          <p className="mt-0.5 text-xs text-[#525866]">
            {equipmentInventory.length} of {EQUIPMENT_TYPES.length} supported
            equipment types registered in PostgreSQL.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(!isOpen)}
          aria-expanded={isOpen}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] px-3 py-2 text-xs font-semibold text-[#14181F] transition hover:bg-[#EAE7DF]"
        >
          <span>{isOpen ? "Hide form" : "Open form"}</span>
          {isOpen ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {isOpen ? (
        <div className="mt-5 space-y-5 border-t border-[#E2E0D8] pt-5">
          {/* Separated Mode Selector */}
          <div
            role="tablist"
            aria-label="Equipment management mode"
            className="inline-flex w-full flex-col gap-1.5 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] p-1 sm:w-auto sm:flex-row"
          >
            <button
              type="button"
              role="tab"
              aria-selected={resolvedMode === "edit"}
              onClick={() => setMode("edit")}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                resolvedMode === "edit"
                  ? "bg-[#1B4332] text-white shadow-xs"
                  : "text-[#525866] hover:bg-white hover:text-[#14181F]"
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit existing equipment</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  resolvedMode === "edit"
                    ? "bg-white/20 text-white"
                    : "bg-[#E2E0D8] text-[#14181F]"
                }`}
              >
                {equipmentInventory.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={resolvedMode === "create"}
              onClick={() => setMode("create")}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                resolvedMode === "create"
                  ? "bg-[#1B4332] text-white shadow-xs"
                  : "text-[#525866] hover:bg-white hover:text-[#14181F]"
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Register new equipment</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  resolvedMode === "create"
                    ? "bg-white/20 text-white"
                    : "bg-[#E2E0D8] text-[#14181F]"
                }`}
              >
                {unregistered.length}
              </span>
            </button>
          </div>

          {dashboardPending ? (
            <div className="flex items-center gap-2 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] p-4 text-xs text-[#525866]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1B4332]" />
              <span>Loading registered equipment inventory…</span>
            </div>
          ) : resolvedMode === "create" && allRegistered ? (
            <div
              role="status"
              className="flex flex-col gap-4 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E8F1EC] text-[#1B4332]">
                  <Info className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-[#14181F]">
                    No unregistered equipment types remaining
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#525866]">
                    All 8 supported equipment types are already registered.
                    Select an existing equipment entry to update its details.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={button + " shrink-0"}
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit existing equipment</span>
              </button>
            </div>
          ) : resolvedMode === "edit" && equipmentInventory.length === 0 ? (
            <div className="flex flex-col gap-3 rounded-xl border border-[#E2E0D8] bg-[#F7F6F2] p-5 text-xs text-[#525866] sm:flex-row sm:items-center sm:justify-between">
              <span>
                No equipment records are registered yet. Register your first
                supported equipment type to begin.
              </span>
              <button
                type="button"
                onClick={() => setMode("create")}
                className={button}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Register new equipment</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {resolvedMode === "edit" ? (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="equipment-select" className={labelCls}>
                        Select registered equipment
                      </label>
                      <select
                        ref={selectRef}
                        id="equipment-select"
                        aria-label="Select registered equipment"
                        value={effectiveSelectedId}
                        onChange={(e) => setSelectedId(e.target.value)}
                        disabled={pending}
                        className={field}
                      >
                        {equipmentInventory.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label} ({item.units_operational}/
                            {item.units_total} · {item.status})
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-[#525866]">
                        {equipmentInventory.length} registered types available
                        to edit.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="equipment-name-ro" className={labelCls}>
                        Equipment name
                      </label>
                      <input
                        id="equipment-name-ro"
                        type="text"
                        readOnly
                        disabled
                        value={
                          selectedStation
                            ? `${selectedStation.label} (${selectedStation.type})`
                            : ""
                        }
                        className={field + " font-mono"}
                      />
                      <p className="text-[11px] text-[#525866]">
                        Canonical key used by backend & AI/ML safety checks.
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="equipment-new-name" className={labelCls}>
                      Equipment type{" "}
                      <span className="text-[#B91C1C]">*</span>
                    </label>
                    <select
                      ref={selectRef}
                      id="equipment-new-name"
                      name="name"
                      required
                      disabled={pending || unregistered.length === 0}
                      value={form.name}
                      onChange={(e) =>
                        updateForm({ name: e.target.value as EquipmentType })
                      }
                      className={field}
                    >
                      {unregistered.map((g) => (
                        <option key={g} value={g}>
                          {EQUIPMENT_LABELS[g]} ({g})
                        </option>
                      ))}
                    </select>
                    {showErrors && errors.name ? (
                      <p className="text-[11px] font-medium text-[#B91C1C]">
                        {errors.name}
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#525866]">
                        Already registered types are hidden to prevent
                        duplicates.
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="equipment-category" className={labelCls}>
                    Category <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    id="equipment-category"
                    name="category"
                    type="text"
                    required
                    maxLength={160}
                    disabled={pending}
                    placeholder="e.g., Training, Free weights"
                    value={form.category}
                    onChange={(e) => updateForm({ category: e.target.value })}
                    className={`${field} ${
                      showErrors && errors.category ? "border-[#B91C1C]" : ""
                    }`}
                  />
                  {showErrors && errors.category ? (
                    <p className="text-[11px] font-medium text-[#B91C1C]">
                      {errors.category}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="equipment-zone" className={labelCls}>
                    Zone{" "}
                    {resolvedMode === "create" ? (
                      <span className="text-[#B91C1C]">*</span>
                    ) : (
                      <span className="font-normal text-[#525866]">
                        (optional)
                      </span>
                    )}
                  </label>
                  <input
                    id="equipment-zone"
                    name="zone"
                    type="text"
                    maxLength={160}
                    disabled={pending}
                    placeholder="e.g., Ground floor, Strength zone"
                    value={form.zone}
                    onChange={(e) => updateForm({ zone: e.target.value })}
                    className={`${field} ${
                      showErrors && errors.zone ? "border-[#B91C1C]" : ""
                    }`}
                  />
                  {showErrors && errors.zone ? (
                    <p className="text-[11px] font-medium text-[#B91C1C]">
                      {errors.zone}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="equipment-total" className={labelCls}>
                    Total units <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    id="equipment-total"
                    name="units_total"
                    type="number"
                    min={1}
                    max={10000}
                    step={1}
                    required
                    disabled={pending}
                    value={form.units_total}
                    onChange={(e) =>
                      updateForm({ units_total: e.target.value })
                    }
                    className={`${field} font-mono tabular-nums ${
                      showErrors && errors.units_total ? "border-[#B91C1C]" : ""
                    }`}
                  />
                  {showErrors && errors.units_total ? (
                    <p className="text-[11px] font-medium text-[#B91C1C]">
                      {errors.units_total}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#525866]">
                      Whole number, minimum 1.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="equipment-operational" className={labelCls}>
                    Operational units <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    id="equipment-operational"
                    name="units_operational"
                    type="number"
                    min={0}
                    max={
                      Number.isInteger(totalParsed) && totalParsed >= 1
                        ? totalParsed
                        : 10000
                    }
                    step={1}
                    required
                    disabled={pending}
                    value={form.units_operational}
                    onChange={(e) =>
                      updateForm({ units_operational: e.target.value })
                    }
                    className={`${field} font-mono tabular-nums ${
                      showErrors && errors.units_operational
                        ? "border-[#B91C1C]"
                        : ""
                    }`}
                  />
                  {showErrors && errors.units_operational ? (
                    <p className="text-[11px] font-medium text-[#B91C1C]">
                      {errors.units_operational}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#525866]">
                      Setting to 0 marks out of service and pauses affected
                      plans.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                  <label htmlFor="equipment-note" className={labelCls}>
                    Maintenance note{" "}
                    <span className="font-normal text-[#525866]">
                      (optional, max 500 chars)
                    </span>
                  </label>
                  <textarea
                    id="equipment-note"
                    name="maintenance_note"
                    rows={2}
                    maxLength={500}
                    disabled={pending}
                    placeholder="Inspection notes, repair ETA, or floor guidance…"
                    value={form.maintenance_note}
                    onChange={(e) =>
                      updateForm({ maintenance_note: e.target.value })
                    }
                    className={`${field} resize-y ${
                      showErrors && errors.maintenance_note
                        ? "border-[#B91C1C]"
                        : ""
                    }`}
                  />
                  {showErrors && errors.maintenance_note ? (
                    <p className="text-[11px] font-medium text-[#B91C1C]">
                      {errors.maintenance_note}
                    </p>
                  ) : null}
                </div>
              </div>

              {feedback ? (
                <div
                  role={feedback.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    feedback.type === "success"
                      ? "border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]"
                      : "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                  }`}
                >
                  {feedback.type === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{feedback.message}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E0D8] pt-4">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#525866]">Resulting status:</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      previewAvailable
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : "bg-[#FEE2E2] text-[#B91C1C]"
                    }`}
                  >
                    {previewAvailable ? "Available" : "Out of Service"}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pending || !(formKey in draftsByKey)}
                    onClick={() => {
                      clearDraft(formKey);
                      setShowErrors(false);
                      setFeedback(null);
                    }}
                    className="rounded-xl border border-[#E2E0D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#525866] transition hover:bg-[#F7F6F2] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={pending || (showErrors && hasErrors)}
                    className={button}
                  >
                    {pending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving…</span>
                      </>
                    ) : resolvedMode === "edit" ? (
                      <span>Save equipment changes</span>
                    ) : (
                      <span>Register equipment</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function CatalogueEditor({
  inventory = false,
  records: exercises = [],
  open,
  onOpenChange,
  mode,
  onModeChange,
  selectedId,
  onSelectId,
  focusToken,
}: {
  inventory?: boolean;
  records?: ExerciseCatalogItem[];
} & EquipmentEditorProps) {
  const { mutate, equipmentInventory } = useCoachPlan();
  const [selected, select] = useState("");
  const [pending, setPending] = useState(false);

  if (inventory) {
    return (
      <EquipmentCatalogueEditor
        open={open}
        onOpenChange={onOpenChange}
        mode={mode}
        onModeChange={onModeChange}
        selectedId={selectedId}
        onSelectId={onSelectId}
        focusToken={focusToken}
      />
    );
  }

  const exercise = exercises.find((e) => e.id === selected);
  const target = "/exercises";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      code: form.get("code"),
      name: form.get("name"),
      muscle_group: form.get("muscle_group"),
      experience_level: form.get("experience_level"),
      equipment: form.getAll("equipment"),
      contraindications: form.getAll("contraindications"),
      source_note: form.get("source_note"),
      is_verified: true,
      coaching_cue: form.get("coaching_cue"),
      movement_pattern: form.get("movement_pattern"),
    };
    setPending(true);
    const result = await mutate(
      target + (exercise ? "/" + exercise.id : ""),
      exercise ? "PATCH" : "POST",
      body,
    );
    if (result.ok) select("");
    setPending(false);
  }

  return (
    <details className="rounded-xl border border-[#E2E0D8] bg-white p-4 text-xs">
      <summary className="cursor-pointer font-semibold text-[#1B4332]">
        Add or edit a verified exercise
      </summary>
      <select
        aria-label="Select record"
        className={field + " my-3 max-w-md"}
        value={selected}
        onChange={(e) => select(e.target.value)}
      >
        <option value="">New entry</option>
        {exercises.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
      <form
        key={selected}
        onSubmit={save}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <input
          className={field}
          name="code"
          required
          readOnly={!!exercise}
          placeholder="Exercise ID"
          defaultValue={exercise?.id}
        />
        <input
          className={field}
          name="name"
          required
          placeholder="Exercise name"
          defaultValue={exercise?.name}
        />
        <input
          className={field}
          name="muscle_group"
          required
          placeholder="Muscle group"
          defaultValue={exercise?.primary_muscle}
        />
        <input
          className={field}
          name="movement_pattern"
          required
          placeholder="Movement pattern"
          defaultValue={exercise?.movement_pattern}
        />
        <input
          className={field}
          name="coaching_cue"
          placeholder="Coaching cue"
          defaultValue={exercise?.coaching_cue}
        />
        <select
          className={field}
          name="experience_level"
          aria-label="Minimum experience"
          defaultValue={exercise?.min_experience}
        >
          {EXPERIENCE_LEVELS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <fieldset>
          <legend>Required equipment</legend>
          {equipmentInventory.map((g) => (
            <label key={g.id} className="block">
              <input
                name="equipment"
                type="checkbox"
                value={g.type}
                defaultChecked={exercise?.equipment.includes(g.type)}
              />{" "}
              {g.label}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Contraindications</legend>
          {RESTRICTIONS.map((r) => (
            <label className="block" key={r}>
              <input
                name="contraindications"
                type="checkbox"
                value={r}
                defaultChecked={exercise?.contraindicated_restrictions.includes(
                  r,
                )}
              />{" "}
              {r}
            </label>
          ))}
        </fieldset>
        <div className="space-y-3">
          <input
            className={field}
            name="source_note"
            required
            placeholder="Verification source"
            defaultValue={exercise?.source_note}
          />
          <label className="block">
            <input type="checkbox" required /> Metadata verified. Changes pause
            affected plans.
          </label>
        </div>
        <button className={button} disabled={pending}>
          Save changes
        </button>
        {exercise && (
          <button
            type="button"
            className="text-red-800"
            onClick={async () => {
              if (
                confirm("Withdraw this exercise and pause affected plans?") &&
                (await mutate(target + "/" + exercise.id, "DELETE")).ok
              )
                select("");
            }}
          >
            Withdraw exercise
          </button>
        )}
      </form>
    </details>
  );
}
