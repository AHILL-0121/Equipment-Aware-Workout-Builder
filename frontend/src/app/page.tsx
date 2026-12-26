"use client";

import { GymLoader } from "@/components/motion/GymLoader";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";

export default function HomeRedirectPage() {
  const router = useRouter();
  const { authReady, destination } = useCoachPlan();

  useEffect(() => {
    if (!authReady) return;
    router.replace(destination);
  }, [authReady, destination, router]);

  return <GymLoader />;
}
