import type { Metadata } from "next";
import { Bricolage_Grotesque, DM_Sans } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Dumbbell, Plus } from "lucide-react";
import SessionRedirect from "./SessionRedirect";
import styles from "./notebook.module.css";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--notebook-display",
  display: "swap",
});
const body = DM_Sans({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "CoachPlan — Equipment-Aware Workout Builder",
  description:
    "Plan workouts, track sessions and manage your gym equipment in one place.",
};

const workspaces = [
  {
    role: "trainer",
    name: "Trainer",
    index: "01",
    heading: "Make every session count.",
    description:
      "Write the plan, see who showed up, and adjust before next week.",
    action: "Trainer sign in",
    guide:
      "Create workout plans, assign exercises and review trainee feedback.",
    art: "planning-desk",
    width: 488,
    height: 280,
  },
  {
    role: "trainee",
    name: "Trainee",
    index: "02",
    heading: "Show up. Get stronger.",
    description:
      "Your plan, your sets, and a place to log what you actually lifted.",
    action: "Trainee sign in",
    guide:
      "Follow your workouts, record completed sessions and request changes.",
    art: "workout-log",
    width: 464,
    height: 220,
  },
  {
    role: "admin",
    name: "Gym admin",
    index: "03",
    heading: "Keep the gym running.",
    description:
      "Keep track of who's coaching, what's broken and what's on the floor.",
    action: "Admin sign in",
    guide: "Manage accounts, gym equipment and the exercise catalogue.",
    art: "floor-plan",
    width: 360,
    height: 232,
  },
] as const;

export default function PortalPicker() {
  return (
    <div className={`${styles.paper} ${display.variable} ${body.className}`}>
      <SessionRedirect />
      <header className={styles.header}>
        <div className={styles.wrap}>
          <div className={styles.wordmark}>
            <Dumbbell aria-hidden="true" size={30} strokeWidth={2.3} />
            CoachPlan
          </div>
          <nav aria-label="On this page">
            <a href="#about">About</a>
            <a href="#role-guide">Role guide</a>
          </nav>
        </div>
      </header>
      <main className={styles.wrap}>
        <div className={styles.intro}>
          <div>
            <p className={styles.kicker}>Plan. Train. Progress.</p>
            <h1>Coaching, without the spreadsheets.</h1>
          </div>
          <p className={styles.description}>{metadata.description}</p>
        </div>
        <div className={styles.portals}>
          {workspaces.map((w) => (
            <Link
              key={w.role}
              href={`/login/${w.role}`}
              aria-labelledby={`action-${w.role}`}
              aria-describedby={`description-${w.role}`}
              className={`${styles.portal} ${styles[w.role]}`}
            >
              <div className={styles.copy}>
                <p className={styles.index}>
                  <span>{w.index} /</span> {w.name}
                </p>
                <h2>{w.heading}</h2>
                <p id={`description-${w.role}`}>{w.description}</p>
              </div>
              <span className={styles.action} id={`action-${w.role}`}>
                {w.action} <ArrowRight size={19} aria-hidden="true" />
              </span>
              <Image
                src={`/notebook/${w.art}.svg`}
                width={w.width}
                height={w.height}
                alt=""
                aria-hidden="true"
                unoptimized
                loading="eager"
              />
            </Link>
          ))}
        </div>
        <div className={styles.support}>
          <section id="role-guide">
            <h2>Not sure where to start?</h2>
            <details>
              <summary>
                Find your workspace <Plus aria-hidden="true" size={18} />
              </summary>
              <dl>
                {workspaces.map((w) => (
                  <div key={w.role}>
                    <dt>{w.name}</dt>
                    <dd>{w.guide}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </section>
          <section id="about">
            <h2>About</h2>
            <p>
              CoachPlan is an equipment-aware workout planning application
              developed as a technical simulation project. It connects trainers,
              trainees and gym administrators through workout planning, progress
              tracking and equipment management.
            </p>
          </section>
        </div>
      </main>
      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <strong>CoachPlan — Equipment-Aware Workout Builder</strong>
          <span>Developed by Kalyanakumar &amp; Samson · 2026</span>
          <span>Technical Simulation Project</span>
        </div>
      </footer>
    </div>
  );
}
