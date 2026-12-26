"use client";
import {
  createContext,
  useContext,
  memo,
  useState,
  useEffect,
  useRef,
} from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Users,
  BookOpen,
  ClipboardCheck,
  Dumbbell,
  Menu,
  X,
  LogOut,
  LayoutDashboard,
  CalendarDays,
  ChevronRight,
  Check,
  AlertCircle,
  Wrench,
  ChartNoAxesCombined,
} from "lucide-react";
import { PasswordForm } from "@/components/MyProfileForm";
import { GymLoader } from "@/components/motion/GymLoader";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { PersonaAvatar } from "@/components/PersonaAvatar";
import { getProfileImage } from "@/lib/media";
import type { UserRole } from "@/lib/schemas";
import { MotionConfig } from "motion/react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { progressOptions } from "@/lib/trainerProgress";
import {
  rosterOptions,
  exerciseOptions,
} from "@/lib/adminQueries";

const links = {
  admin: [
    ["/admin", "Overview", LayoutDashboard],
    ["/admin/users", "People", Users],
    ["/admin/equipment", "Equipment", Wrench],
    ["/admin/exercises", "Exercise library", BookOpen],
  ],
  trainer: [
    ["/trainer", "My trainees", Users],
    ["/trainer/builder", "Workout builder", ClipboardCheck],
    ["/trainer/catalog", "Gym & exercises", BookOpen],
    ["/trainer/progress", "Progress", ChartNoAxesCombined],
  ],
  trainee: [
    ["/trainee", "My workouts", Dumbbell],
    ["/trainee/progress", "My progress", Activity],
  ],
} as const;
const names = { admin: "Gym admin", trainer: "Trainer", trainee: "Trainee" };
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="ml-auto text-xs" role="status">
      Opening…
    </span>
  ) : null;
}
const Navigation = memo(function Navigation({
  role,
  userId,
  path,
  close,
}: {
  role: UserRole;
  userId: string;
  path: string;
  close?: () => void;
}) {
  const client = useQueryClient();
  const prefetch = (href: string) => {
    if (path === href) return;
    if (href === "/trainer/progress") {
      void client.prefetchQuery(progressOptions(userId));
      return;
    }
    if (href === "/admin/users") {
      void client.prefetchQuery(rosterOptions());
    } else if (href === "/admin/exercises" || href === "/trainer/catalog")
      void client.prefetchQuery(exerciseOptions);
  };
  return (
    <nav aria-label="Workspace" className="space-y-1.5">
      {links[role].map(([href, label, Icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          prefetch={true}
          onMouseEnter={() => prefetch(href)}
          onFocus={() => prefetch(href)}
          onNavigate={() => {
            prefetch(href);
            close?.();
          }}
          className="side-link"
        >
          <Icon size={19} strokeWidth={1.8} />
          {label}
          <Pending />
        </Link>
      ))}
    </nav>
  );
});
// Keep the router outlet mounted during session restoration. Only an
// authenticated, matching shell allows a page to mount and issue queries.
const WorkspaceReady = createContext<"locked" | "loading" | "ready">("locked");
export function workspacePage(
  Content: React.ComponentType,
  { independent = false } = {},
) {
  return function WorkspacePage() {
    const state = useContext(WorkspaceReady);
    if (state === "locked") return null;
    if (state === "loading" && !independent)
      return (
        <div role="status" className="space-y-6">
          <span className="sr-only">Loading dashboard</span>
          <div className="h-10 w-60 animate-pulse rounded-lg bg-black/5" />
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-md bg-surface-muted" />
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="h-64 animate-pulse rounded-md bg-surface-muted" />
            <div className="h-64 animate-pulse rounded-md bg-surface-muted" />
          </div>
        </div>
      );
    return <Content />;
  };
}

// Keep background refresh notifications local to the header.
function SyncDate({ today }: { today: string }) {
  const fetching = useIsFetching({ queryKey: ["dashboard"] });
  if (!today) return null;
  if (fetching) return <>Updating…</>;
  return (
    <>
      <CalendarDays size={15} />
      {new Date(today + "T12:00:00").toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })}
    </>
  );
}

export function AppShell({
  children,
  requiredRole,
}: {
  children: React.ReactNode;
  requiredRole: UserRole;
}) {
  const path = usePathname(),
    router = useRouter(),
    drawer = useRef<HTMLDialogElement>(null);
  const {
    authReady,
    destination,
    currentUser,
    role,
    trainer,
    activeTrainee,
    loadError,
    retryLoad,
    dashboardPending,
    logout,
    clearSyncNotice,
    noticeError,
    lastSyncNotice,
    today,
  } = useCoachPlan();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (authReady && !loadError && destination !== "/" + requiredRole)
      router.replace(destination);
  }, [authReady, destination, loadError, requiredRole, router]);
  if (loadError)
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="panel p-8">
          <h1 className="page-title">Workspace unavailable</h1>
          <p className="my-4">{loadError.message}</p>
          <button className="btn" onClick={() => void retryLoad()}>
            Try again
          </button>
        </div>
      </div>
    );
  if (!authReady || role !== requiredRole || !currentUser || currentUser.must_change_password)
    return (
      <>
        <GymLoader />
        {children}
      </>
    );
  const profile =
    role === "trainee" ? activeTrainee : role === "trainer" ? trainer : null;
  const signOut = async () => {
    setLeaving(true);
    if (await logout()) router.replace("/login");
    else setLeaving(false);
  };
  const sidebar = (mobile = false) => (
    <div className="flex min-h-full flex-col bg-brand px-4 py-6 text-canvas">
      <div className="flex items-center justify-between px-3">
        <Link
          href={"/" + role}
          className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight"
          onNavigate={() => drawer.current?.close()}
        >
          <Dumbbell size={30} strokeWidth={2.3} />
          CoachPlan
        </Link>
        {mobile && (
          <button
            className="grid size-10 place-items-center"
            aria-label="Close navigation"
            onClick={() => drawer.current?.close()}
          >
            <X />
          </button>
        )}
      </div>
      <p className="mt-6 mb-3 border-t border-white/20 px-3 pt-6 text-sm font-medium text-surface-muted">
        {names[role]} portal
      </p>
      <Navigation
        path={path}
        role={role}
        userId={currentUser.userId}
        close={mobile ? () => drawer.current?.close() : undefined}
      />
      <div className="mt-auto pt-12">
        <div className="flex items-center gap-3 border-t border-white/10 px-2 pt-5">
          <PersonaAvatar
            size="sm"
            src={
              profile && role !== "admin"
                ? getProfileImage(role, profile.gender)
                : undefined
            }
            alt=""
            initials={
              profile?.initials ??
              currentUser.userName.slice(0, 2).toUpperCase()
            }
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{currentUser.userName}</p>
            <p className="break-all text-xs text-surface-muted">User ID {currentUser.user_code}</p>
          </div>
        </div>
      </div>
    </div>
  );
  return (
    <div className="min-h-dvh lg:pl-[242px]">
      <aside className="fixed inset-y-0 left-0 hidden w-[242px] overflow-auto lg:block">
        {sidebar()}
      </aside>
      <dialog
        aria-label="Navigation"
        className="m-0 h-dvh max-h-dvh w-[276px] bg-brand backdrop:bg-black/40"
        ref={drawer}
        onClick={(e) => {
          if (e.target === e.currentTarget) drawer.current?.close();
        }}
      >
        {sidebar(true)}
      </dialog>
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-2 border-b border-hairline bg-canvas px-3 text-sm sm:px-7 lg:px-8">
        <button
          className="flex items-center min-h-11 gap-1 font-display text-base sm:gap-2 sm:text-lg font-bold tracking-tight lg:hidden"
          onClick={() => drawer.current?.showModal()}
          aria-label="Open navigation"
        >
          <Menu size={20} />
          CoachPlan
        </button>
        <div className="hidden items-center gap-2 lg:flex">
          <span className="text-secondary-text">{names[role]}</span>
          <ChevronRight size={14} />
          <b>{links[role].find(([href]) => path === href)?.[1]}</b>
        </div>
        <div className="flex items-center gap-1 sm:gap-3">
          <span className="hidden items-center gap-2 text-sm font-medium text-secondary-text md:flex">
            <SyncDate today={today} />
          </span>
          <PasswordForm />
          <button
            aria-label="Log out"
            title="Log out"
            className="icon-btn"
            disabled={leaving}
            onClick={signOut}
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>
      {lastSyncNotice && (
        <div
          className="fixed bottom-5 right-4 z-[70] flex max-w-[90vw] items-center gap-3 rounded-md bg-ink p-4 text-sm text-canvas"
          role={noticeError ? "alert" : "status"}
        >
          {noticeError ? (
            <AlertCircle size={17} className="shrink-0 text-red-300" />
          ) : (
            <Check size={17} />
          )}
          {lastSyncNotice}
          <button onClick={clearSyncNotice} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}
      <main className="workspace mx-auto min-w-0 max-w-[1440px] px-4 py-6 sm:px-7 lg:px-8 lg:py-7">
        <WorkspaceReady.Provider value={dashboardPending ? "loading" : "ready"}>
          <MotionConfig reducedMotion="user">{children}</MotionConfig>
        </WorkspaceReady.Provider>
      </main>
    </div>
  );
}
