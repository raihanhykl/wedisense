"use client";

/**
 * The first screen after signing in: choose between the stock system and the
 * asset system. Someone with access to only one goes straight to it.
 */

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bike, Laptop } from "lucide-react";
import ProtectedRoute from "@/components/shared/protected-route";
import { SYSTEM_HOME, accessibleSystems, landingPath, type SystemKey } from "@/lib/systems";
import { useAuthStore } from "@/stores/auth.store";

const SYSTEMS: Record<
  SystemKey,
  { short: string; name: string; description: string; icon: typeof Bike; tint: string }
> = {
  sms: {
    short: "SMS",
    name: "Stock Management System",
    description: "Motorcycle stock per VIN: receiving, orders, RTO, returns and show units.",
    icon: Bike,
    tint: "bg-blue-50 text-blue-700",
  },
  ams: {
    short: "AMS",
    name: "Asset Management System",
    description: "Office assets: purchasing, assignments, maintenance, labels and reports.",
    icon: Laptop,
    tint: "bg-emerald-50 text-emerald-700",
  },
};

function SystemChooser() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const permissions = user?.permissions ?? [];
  const systems = accessibleSystems(permissions);
  const target = landingPath(permissions);
  const mustChoose = target === "/";

  useEffect(() => {
    if (!mustChoose) router.replace(target);
  }, [mustChoose, target, router]);

  if (!mustChoose) return null;

  return (
    <main className="flex min-h-screen flex-col bg-muted/40 px-4 py-8 sm:px-6">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between">
        <span className="text-lg font-bold tracking-tight">Wedisense</span>
        <button
          type="button"
          onClick={() => {
            logout();
            router.push("/auth/login");
          }}
          className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          Logout
        </button>
      </header>
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center py-8">
        <h1 className="break-words text-2xl font-bold tracking-tight">Hello, {user?.name}</h1>
        <p className="mt-1 text-muted-foreground">Which system do you want to open?</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2" data-tour="system-chooser">
          {systems.map((key) => {
            const { short, name, description, icon: Icon, tint } = SYSTEMS[key];
            return (
              <Link
                key={key}
                href={SYSTEM_HOME[key]}
                className="group flex flex-col rounded-xl border bg-card p-6 shadow-sm transition hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className={`flex h-12 w-12 items-center justify-center rounded-lg ${tint}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <span className="mt-5 text-2xl font-bold tracking-tight">{short}</span>
                <span className="text-sm font-medium">{name}</span>
                <span className="mt-2 text-sm text-muted-foreground">{description}</span>
                <span className="mt-6 inline-flex items-center gap-1 text-sm font-medium">
                  Open {short}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </main>
  );
}

export default function HomePage() {
  return (
    <ProtectedRoute>
      <SystemChooser />
    </ProtectedRoute>
  );
}
