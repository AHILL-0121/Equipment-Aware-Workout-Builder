"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { GymLoader } from "@/components/motion/GymLoader";

export default function SessionRedirect({
  changePassword,
  children,
}: {
  changePassword: boolean;
  children: React.ReactNode;
}) {
  const { authReady, destination, loadError, retryLoad } = useCoachPlan();
  const router = useRouter();
  const here = changePassword ? "/change-password" : "/login";
  useEffect(() => {
    if (authReady && !loadError && destination !== here)
      router.replace(destination);
  }, [authReady, destination, here, loadError, router]);

  if (loadError)
    return (
      <div className="space-y-4" role="alert">
        <p>We couldn’t check your session. Check your connection and try again.</p>
        <button className="btn" onClick={() => void retryLoad()}>Try again</button>
      </div>
    );
  if (!authReady || destination !== here) return <GymLoader />;
  return children;
}
