"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Dumbbell,
  Eye,
  EyeOff,
  ShieldCheck,
  UserRound,
  KeyRound,
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { GymLoader } from "@/components/motion/GymLoader";
import { LoginFormSchema, type UserRole } from "@/lib/schemas";
import { getProfileImage } from "@/lib/media";

const roles = {
  admin: ["Admin", "Manage your gym", "People, equipment and exercise library"],
  trainer: [
    "Trainer",
    "Coach your team",
    "Trainee profiles, workout plans and reviews",
  ],
  trainee: [
    "Trainee",
    "Track your training",
    "Your workouts, session log and progress",
  ],
};
export function RoleLoginView({ role }: { role: UserRole }) {
  const router = useRouter();
  const { currentUser, authReady, loginAs, loadError } = useCoachPlan();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, heading, subtitle] = roles[role];
  useEffect(() => {
    if (currentUser?.role === role) router.replace("/" + role);
    else router.prefetch("/" + role);
  }, [router, currentUser, role]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const data = LoginFormSchema.safeParse({
      role,
      username: fields.get("username"),
      password: fields.get("password"),
    });
    if (!data.success) {
      setError(data.error.issues[0].message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await loginAs(data.data);
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in. Please try again.",
      );
    }
  }
  const pending = busy || currentUser?.role === role;
  return (
    <main className="grid min-h-dvh grid-cols-1 bg-canvas lg:grid-cols-[1fr_1.06fr]">
      <section className="relative flex min-h-48 flex-col justify-between overflow-hidden bg-ink p-6 text-white sm:p-10 lg:min-h-dvh lg:p-12">
        <Image
          src={getProfileImage(
            role === "trainee" ? "trainee" : "trainer",
            role === "admin" ? "male" : "female",
          )}
          alt=""
          fill
          sizes="(min-width:1024px) 49vw, 100vw"
          preload
          className="object-cover object-[center_22%]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(10,22,20,.92),transparent_65%,rgba(10,22,20,.46))]" />
        <Link
          href="/login"
          className="relative flex w-fit items-center gap-3 text-2xl font-extrabold tracking-tight"
        >
          <Dumbbell className="text-[#bcf2d0]" size={34} />
          CoachPlan
        </Link>
        <div className="relative mt-10">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[.2em] text-[#c3efd6]">
            {name} portal
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight lg:text-5xl">
            {heading}
          </h1>
          <p className="mt-3 hidden text-sm text-[#e9f3ed] sm:block">
            {subtitle}
          </p>
        </div>
      </section>
      <div className="flex flex-col justify-center px-5 py-8 sm:px-12">
        <div
          className="login-panel mx-auto w-full max-w-[420px]"
        >
          <Link
            href="/login"
            className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-brand"
          >
            <ArrowLeft size={17} />
            All portals
          </Link>
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {name} sign in
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-secondary-text">
            {role === "admin"
              ? "Enter your administrator credentials."
              : "Use the username and password your gym administrator gave you."}
          </p>
          <form
            onSubmit={submit}
            className="mt-8 space-y-5"
            aria-busy={pending}
          >
            <div>
              <label htmlFor="username" className="text-sm font-bold">
                Username
              </label>
              <div className="relative mt-2">
                <UserRound
                  className="absolute left-4 top-4 text-secondary-text"
                  size={18}
                />
                <input
                  id="username"
                  name="username"
                  className="field h-[52px] !pl-12"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Enter your username"
                />
              </div>
            </div>
            <div>
              <label htmlFor="password" className="text-sm font-bold">
                Password
              </label>
              <div className="relative mt-2">
                <KeyRound
                  className="absolute left-4 top-4 text-secondary-text"
                  size={18}
                />
                <input
                  className="field h-[52px] !px-12"
                  id="password"
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 px-4 text-brand"
                  onClick={() => setShow(!show)}
                  aria-label={show ? "Hide password" : "Show password"}
                  aria-pressed={show}
                >
                  {show ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>
            {(error || loadError) && (
              <p
                role="alert"
                className="rounded-lg bg-[#FEE2E2] p-3 text-sm text-status-alert"
              >
                {error || loadError?.message}
              </p>
            )}
            <button
              type="submit"
              disabled={!authReady || pending}
              className="btn h-[52px] w-full !text-sm"
            >
              {pending ? "Signing in…" : "Sign in"} <ArrowRight size={18} />
            </button>
          </form>
          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-secondary-text">
            <ShieldCheck size={16} />
            Access is limited to your assigned role.
          </p>
        </div>
      </div>
      {pending && <GymLoader />}
    </main>
  );
}
