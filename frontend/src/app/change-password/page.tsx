import type { Metadata } from "next";
import { AuthView } from "@/components/auth/RoleLoginView";

export const metadata: Metadata = { title: "Change password · CoachPlan" };

export default function ChangePasswordPage() {
  return <AuthView changePassword />;
}
