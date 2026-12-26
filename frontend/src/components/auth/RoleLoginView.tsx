"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { ArrowRight, Dumbbell, Eye, EyeOff } from "lucide-react";
import SessionRedirect from "@/app/login/SessionRedirect";
import styles from "@/app/login/notebook.module.css";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { LoginFormSchema } from "@/lib/schemas";

function PasswordField({
  name,
  label,
  minimum = 1,
}: {
  name: string;
  label: string;
  minimum?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={name}>{label}</label>
      <div className="relative">
        <input
          id={name}
          name={name}
          className="field h-12 pr-12"
          type={show ? "text" : "password"}
          autoComplete={minimum > 1 ? "new-password" : "current-password"}
          minLength={minimum}
          maxLength={256}
          required
        />
        <button
          className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-md text-brand"
          type="button"
          aria-label={`${show ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </div>
  );
}

export function AuthView({ changePassword = false }: { changePassword?: boolean }) {
  const { currentUser, loginAs, finishPasswordChange, logout } = useCoachPlan();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const minimum = currentUser?.role === "admin" ? 12 : 10;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError("");
    setBusy(true);
    try {
      if (changePassword) {
        if (fields.get("new_password") !== fields.get("confirm_password"))
          return setError("The two new passwords do not match.");
        if (fields.get("current_password") === fields.get("new_password"))
          return setError("Choose a password different from your temporary password.");
        await finishPasswordChange(fields);
      } else {
        const result = LoginFormSchema.safeParse(Object.fromEntries(fields));
        if (!result.success) return setError(result.error.issues[0].message);
        await loginAs(result.data);
      }
      form.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={`sign-in ${styles.paper}`}>
      <section className={styles.cover} aria-label="CoachPlan">
        <div className={styles.wordmark}>
          <Dumbbell size={30} strokeWidth={2.3} /> CoachPlan
        </div>
        <div className={styles.intro}>
          <Image
            src="/notebook/planning-desk.svg"
            alt=""
            width={488}
            height={280}
            loading="eager"
            unoptimized
          />
          <div>
            <h2>Plan. Train. Progress.</h2>
            <p>Plan workouts, track sessions and manage your gym equipment in one place.</p>
          </div>
        </div>
      </section>
      <section className={styles.page}>
        <div className={styles.entry}>
          <SessionRedirect changePassword={changePassword}>
            <h1>{changePassword ? "Set a new password" : "Welcome back"}</h1>
            <p className="mt-2 text-secondary-text">
              {changePassword
                ? `Before you continue, replace your temporary password. Use ${minimum}–256 characters.`
                : "Sign in to your CoachPlan account."}
            </p>
            <form className="mt-7 grid gap-5" onSubmit={submit} aria-busy={busy}>
              {changePassword ? (
                <>
                  <PasswordField name="current_password" label="Temporary or current password" />
                  <PasswordField name="new_password" label="New password" minimum={minimum} />
                  <PasswordField name="confirm_password" label="Confirm new password" minimum={minimum} />
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="username">User ID or Username</label>
                    <input
                      className="field h-12"
                      id="username"
                      name="username"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={48}
                      required
                    />
                  </div>
                  <PasswordField name="password" label="Password" />
                </>
              )}
              {error && <p className="text-sm font-medium text-status-alert" role="alert">{error}</p>}
              <button className="btn mt-1 min-h-12 w-full text-base" type="submit" disabled={busy}>
                {busy
                  ? changePassword ? "Changing password…" : "Signing in…"
                  : changePassword ? "Change password and continue" : "Sign in"}
                <ArrowRight size={18} />
              </button>
            </form>
            {changePassword ? (
              <button
                type="button"
                className="btn-quiet mt-4 w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  if (!(await logout())) setError("Unable to sign out. Please try again.");
                  setBusy(false);
                }}
              >
                Log out
              </button>
            ) : (
              <p className="mt-6 border-t border-hairline pt-5 text-sm leading-relaxed text-secondary-text">
                Need help signing in? Ask your gym admin for your user ID or a temporary password.
              </p>
            )}
          </SessionRedirect>
        </div>
      </section>
    </main>
  );
}
