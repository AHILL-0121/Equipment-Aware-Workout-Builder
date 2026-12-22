"use client";
import { useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Dumbbell } from "lucide-react";
import { useCoachPlan } from "@/components/providers/CoachPlanProvider";
import { getProfileImage } from "@/lib/media";
const roles = [
  [
    "trainer",
    "Trainer",
    "Build plans and review your trainees’ progress.",
    getProfileImage("trainer", "female"),
  ],
  [
    "trainee",
    "Trainee",
    "Follow your approved plan and log your workouts.",
    getProfileImage("trainee", "female"),
  ],
  [
    "admin",
    "Gym admin",
    "Manage the roster, equipment and exercise library.",
    getProfileImage("trainer", "male"),
  ],
];
export default function PortalPicker() {
  const { role } = useCoachPlan(),
    router = useRouter();
  useEffect(() => {
    if (role) router.replace("/" + role);
  }, [role, router]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col justify-center px-5 py-10 sm:px-10">
      <div className="flex items-center gap-3 text-2xl font-extrabold tracking-tight">
        <Dumbbell className="text-brand" size={34} />
        CoachPlan
      </div>
      <h1 className="mb-7 mt-12 text-4xl font-extrabold tracking-tight sm:text-5xl">
        Choose your portal
      </h1>
      <div className="grid gap-5 md:grid-cols-3">
        {roles.map(([path, label, description, src]) => (
          <Link
            key={path}
            href={"/login/" + path}
            className="panel group grid grid-cols-[92px_1fr] overflow-hidden transition-colors hover:border-brand md:block"
          >
            <div className="relative overflow-hidden md:aspect-[5/4]">
              <Image
                fill
                src={src}
                alt=""
                loading="eager"
                sizes="(min-width:768px) 350px, 92px"
                className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </div>
            <div className="p-5 sm:p-6">
              <h2 className="flex items-center justify-between text-lg font-bold">
                {label}
                <ArrowUpRight className="text-brand" size={20} />
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-secondary-text">
                {description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
