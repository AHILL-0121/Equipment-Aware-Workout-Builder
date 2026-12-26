"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

// The shared provider already restores the session for every portal.
export default function SessionRedirect() {
  const { role } = useCoachPlan();
  const router = useRouter();
  useEffect(() => {
    if (role) router.replace("/" + role);
  }, [role, router]);
  return null;
}
