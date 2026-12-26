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
} from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { GymLoader } from "@/components/motion/GymLoader";
import { LoginFormSchema, type UserRole } from "@/lib/schemas";

const roles = {
  admin: ["Admin", "Manage your gym", "People, equipment and the exercise library", "floor-plan"],
  trainer: [
    "Trainer",
    "Coach your team",
    "Trainee profiles, workout plans and reviews",
    "planning-desk",
  ],
  trainee: [
    "Trainee",
    "Track your training",
    "Your workouts, session log and progress",
    "workout-log",
  ],
};
export function RoleLoginView({ role }: { role: UserRole }) {
  const router = useRouter();
  const { currentUser, authReady, loginAs, loadError } = useCoachPlan();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, heading, subtitle, illustration] = roles[role];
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
    <main className="sign-in grid min-h-dvh grid-rows-[auto_1fr] lg:grid-rows-1 bg-canvas lg:grid-cols-[46%_1fr]">
      <section
        className={`flex flex-col gap-6 border-b px-5 py-6 sm:p-10 lg:border-r lg:border-b-0 lg:p-12 ${
          role === "trainer"
            ? "border-brand bg-brand text-canvas"
            : role === "trainee"
              ? "border-hairline bg-canvas text-brand"
              : "border-hairline bg-surface-muted text-brand"
        }`}
      >
        <Link
          href="/login"
          className="flex w-fit items-center gap-2 font-display text-2xl font-bold tracking-tight"
        >
          <Dumbbell size={30} strokeWidth={2.3} />
          CoachPlan
        </Link>
        <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 lg:my-auto lg:max-w-md lg:flex-col-reverse lg:items-start lg:gap-10 lg:pb-12">
          <div>
            <p className="mb-1 text-sm font-semibold">{name} portal</p>
            <h1 className="text-[26px] leading-tight font-semibold sm:text-4xl lg:text-[42px]">
              {heading}
            </h1>
            <p className="mt-2 hidden text-base sm:block">{subtitle}</p>
          </div>
          <Image
            src={`/notebook/${illustration}.svg`}
            alt=""
            width={400}
            height={252}
            loading="eager"
            unoptimized
            className="h-auto max-h-28 w-[36%] object-contain lg:max-h-64 lg:w-full"
          />
        </div>
      </section>
      <div className="flex flex-col px-5 py-8 sm:px-12 lg:justify-center">
        <div className="mx-auto w-full max-w-[420px]">
          <Link
            href="/login"
            className="mb-6 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
          >
            <ArrowLeft size={17} />
            All portals
          </Link>
          <h2 className="text-3xl font-semibold sm:text-4xl">
            {name} sign in
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-secondary-text">
            {role === "admin"
              ? "Enter your admin username and password."
              : "Use the username and password from your gym admin."}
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
                <input
                  id="username"
                  name="username"
                  className="field h-12"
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
                <input
                  className="field h-12 pr-12"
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
                className="rounded bg-alert-soft p-3 text-sm text-status-alert"
              >
                {error || loadError?.message}
              </p>
            )}
            <button
              type="submit"
              disabled={!authReady || pending}
              className="btn h-12 w-full"
            >
              {pending ? "Signing in…" : "Sign in"} <ArrowRight size={18} />
            </button>
          </form>
          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-secondary-text">
            You can only sign in to your assigned portal.
          </p>
        </div>
      </div>
      {pending && <GymLoader />}
    </main>
  );
}
