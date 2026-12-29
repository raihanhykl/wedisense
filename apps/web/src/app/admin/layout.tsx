"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import ProtectedRoute from "@/components/shared/protected-route";
import AppSidebar from "@/components/shared/app-sidebar";
import NotificationBell from "@/components/shared/notification-bell";
import { ShowroomProvider, ShowroomSwitcher } from "@/components/sms/showroom-context";
import { systemOfPath } from "@/lib/systems";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Mobile-only drawer state. Always closed on initial render so a fresh
  // page load on desktop doesn't briefly render an overlay before the
  // CSS media query takes effect.
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // The showroom belongs to every stock page, so its selector sits in the top
  // bar and the provider wraps the bar as well as the page.
  const isStockPage = systemOfPath(usePathname()) === "sms";

  return (
    <ProtectedRoute>
      <ShowroomProvider enabled={isStockPage}>
        <div className="flex h-screen overflow-hidden">
          <AppSidebar
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-card px-4">
              {/* Hamburger — mobile only. Hidden on md+ where the sidebar is
                  permanent. Sized as a comfortable tap target (40px). */}
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
                className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">{isStockPage && <ShowroomSwitcher />}</div>
              <NotificationBell />
            </header>
            {/* `relative` keeps visually hidden inputs inside this scroll area. */}
            <main className="relative flex-1 overflow-y-auto">{children}</main>
          </div>
        </div>
      </ShowroomProvider>
    </ProtectedRoute>
  );
}
