"use client";

import { GymLoader } from "@/components/motion/GymLoader";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

export default function HomeRedirectPage() {
  const router = useRouter();
  const { authReady, role } = useCoachPlan();

  useEffect(() => {
    if (!authReady) return;
    router.replace(role ? "/" + role : "/login");
  }, [authReady, role, router]);

  return <GymLoader />;
}
