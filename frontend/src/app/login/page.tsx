import type { Metadata } from "next";
import { AuthView } from "@/components/auth/RoleLoginView";

export const metadata: Metadata = { title: "Sign in · CoachPlan" };

export default function LoginPage() {
  return <AuthView />;
}
