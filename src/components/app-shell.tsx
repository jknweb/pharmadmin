"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Bell, Boxes, ChevronRight, Home, LogOut, Menu, Package, ShoppingCart, Sparkles, WifiOff } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { cx } from "@/components/ui";
import { navGroups, isAllowed } from "@/lib/navigation";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { daysUntil, formatDate } from "@/lib/format";
import { OfflineSync } from "@/components/offline-sync";
import { Logo } from "@/components/logo";

const bottomNav = [
  { href: "", label: "Accueil", icon: Home },
  { href: "/produits", label: "Produits", icon: Package },
  { href: "/stocks", label: "Stocks", icon: Boxes },
  { href: "/ventes", label: "Ventes", icon: ShoppingCart },
  { href: "/menu", label: "Menu", icon: Menu },
];

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

const longDate = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// Date du jour lue côté client seulement, pour garder un rendu serveur stable
const noopSubscribe = () => () => {};
function useTodayLabel() {
  return useSyncExternalStore(
    noopSubscribe,
    () => {
      const text = longDate.format(new Date());
      return text.charAt(0).toUpperCase() + text.slice(1);
    },
    () => "",
  );
}

export async function signOut(router: ReturnType<typeof useRouter>) {
  await supabaseBrowser().auth.signOut();
  router.replace("/connexion");
  router.refresh();
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ws, href, can, branchId, setBranchId } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const online = useOnline();
  const base = href();

  const isActive = (path: string) => {
    const full = href(path);
    if (path === "") return pathname === base;
    if (path === "/ventes") return pathname === full;
    if (path === "/stocks") return pathname === full;
    return pathname === full || pathname.startsWith(`${full}/`);
  };
  const bottomActive = (path: string) => {
    const full = href(path);
    if (path === "") return pathname === base;
    if (path === "/menu") return pathname === full;
    return pathname === full || pathname.startsWith(`${full}/`);
  };

  const sub = ws.subscription;
  const initials = ws.pharmacy.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const todayLabel = useTodayLabel();
  const trialDays =
    sub?.status === "trialing" && sub.trial_ends_at ? daysUntil(sub.trial_ends_at.slice(0, 10)) : null;

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Barre latérale pour tablette et ordinateur */}
      <aside className="sticky top-0 hidden h-dvh w-[17rem] shrink-0 flex-col bg-surface md:flex">
        <Link href={base} className="px-5 pb-2 pt-5">
          <Logo />
          <span className="mt-1 block truncate pl-10 text-xs font-medium text-muted">{ws.pharmacy.name}</span>
        </Link>
        <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Navigation principale">
          {navGroups.map((group) => {
            const items = group.items.filter((i) => isAllowed(i, can));
            if (items.length === 0) return null;
            return (
              <div key={group.title} className="mt-3">
                <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted/80">{group.title}</p>
                {items.map((item) => (
                  <Link
                    key={item.href}
                    href={href(item.href)}
                    className={cx(
                      "mb-0.5 flex min-h-10 items-center gap-3 rounded-full px-3 text-sm font-medium transition-colors",
                      isActive(item.href) ? "bg-brand-700 text-white" : "text-ink/80 hover:bg-brand-50 hover:text-ink",
                    )}
                  >
                    <item.icon aria-hidden className="size-4.5 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.href === "/notifications" && ws.unread_notifications > 0 ? (
                      <span className="rounded-full bg-accent-400 px-1.5 text-xs font-bold text-brand-900">{ws.unread_notifications}</span>
                    ) : null}
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="flex flex-col gap-2 p-3">
          {sub && can("billing.view") ? (
            <Link href={href("/abonnement")} className="hero-card rounded-card p-4">
              <span className="grid size-8 place-items-center rounded-full bg-white/10">
                <Sparkles aria-hidden className="size-4 text-accent-400" />
              </span>
              <span className="mt-3 block text-sm font-bold">Formule {sub.plan.name}</span>
              <span className="mt-0.5 block text-xs text-white/70">
                {sub.status === "trialing" && trialDays !== null
                  ? `Essai : ${Math.max(trialDays, 0)} jour(s) restant(s)`
                  : sub.current_period_end
                    ? `Jusqu'au ${formatDate(sub.current_period_end)}`
                    : "Voir l'abonnement"}
              </span>
              <span className="relative z-10 mt-3 flex min-h-9 items-center justify-between rounded-full bg-white pl-4 pr-1 text-xs font-semibold text-brand-800">
                Gérer
                <span className="grid size-7 place-items-center rounded-full bg-brand-700 text-white">
                  <ChevronRight aria-hidden className="size-4" />
                </span>
              </span>
            </Link>
          ) : null}
          <p className="truncate px-3 text-xs text-muted">{ws.role.name}</p>
          <button
            type="button"
            onClick={() => signOut(router)}
            className="flex min-h-10 w-full items-center gap-3 rounded-full px-3 text-sm font-medium text-ink/80 hover:bg-brand-50"
          >
            <LogOut aria-hidden className="size-4" /> Se déconnecter
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 bg-canvas/90 pt-[env(safe-area-inset-top)] backdrop-blur-md md:bg-surface/95">
          <div className="flex min-h-16 items-center gap-2 px-4 md:min-h-[4.25rem] md:px-6">
            <Link href={href("/menu")} aria-label="Menu" className="-ml-1 grid size-9 shrink-0 place-items-center rounded-full text-ink md:hidden">
              <Menu aria-hidden className="size-5" />
            </Link>
            <Link href={base} className="flex min-w-0 flex-1 md:hidden">
              <Logo name={ws.pharmacy.name} />
            </Link>
            <div className="hidden min-w-0 flex-1 md:block">
              <p className="truncate text-lg font-bold tracking-tight">{ws.pharmacy.name}</p>
              <p className="text-xs text-muted">{todayLabel}</p>
            </div>
            {ws.branches.length > 1 ? (
              <select
                aria-label="Succursale"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="min-h-10 max-w-32 rounded-full border border-line bg-surface px-3 text-sm font-medium sm:max-w-56"
              >
                {ws.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="hidden rounded-full border border-line bg-surface px-3 py-2 text-sm font-medium text-muted sm:inline">{ws.branches[0]?.name}</span>
            )}
            <Link
              href={href("/notifications")}
              className="relative grid size-10 shrink-0 place-items-center rounded-full border border-line bg-surface hover:bg-brand-50"
              aria-label="Notifications"
            >
              <Bell aria-hidden className="size-[18px]" />
              {ws.unread_notifications > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-accent-400 px-1 text-center text-[10px] font-bold leading-4 text-brand-900 ring-2 ring-canvas">
                  {ws.unread_notifications > 99 ? "99+" : ws.unread_notifications}
                </span>
              ) : null}
            </Link>
            <Link
              href={href(can("settings.view") ? "/parametres" : "/menu")}
              aria-label="Mon compte"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-700 text-sm font-bold text-white"
            >
              {initials}
            </Link>
          </div>
          {!online ? (
            <p className="flex items-center gap-2 bg-amber-100 px-4 py-1.5 text-xs font-medium text-amber-900">
              <WifiOff aria-hidden className="size-3.5" /> Hors ligne : les ventes sont gardées sur cet appareil et envoyées au retour de la connexion.
            </p>
          ) : null}
          {ws.support ? (
            <p className="bg-sky-100 px-4 py-1.5 text-xs font-medium text-sky-900">Accès support en lecture seule, autorisé par la pharmacie.</p>
          ) : !ws.writable ? (
            <p className="bg-red-100 px-4 py-1.5 text-xs font-medium text-red-900">
              {ws.pharmacy.status === "suspended"
                ? `Pharmacie suspendue${ws.pharmacy.suspended_reason ? ` : ${ws.pharmacy.suspended_reason}` : ""}. Consultation seule.`
                : "Abonnement expiré : consultation seule. "}
              {can("billing.view") ? (
                <Link className="underline" href={href("/abonnement")}>
                  Voir l&apos;abonnement
                </Link>
              ) : null}
            </p>
          ) : trialDays !== null && trialDays <= 7 ? (
            <p className="bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-900">
              Essai gratuit : {trialDays <= 0 ? "se termine aujourd'hui" : `${trialDays} jour${trialDays > 1 ? "s" : ""} restant${trialDays > 1 ? "s" : ""}`} (fin le{" "}
              {formatDate(sub?.trial_ends_at)}).{" "}
              {can("billing.view") ? (
                <Link className="underline" href={href("/abonnement")}>
                  Choisir une formule
                </Link>
              ) : null}
            </p>
          ) : null}
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-2 sm:gap-4 md:bg-canvas md:px-6 md:pb-10 md:pt-5">
          {children}
        </main>
      </div>

      {/* Navigation basse sur mobile */}
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-5 gap-1 rounded-full bg-brand-800 p-1.5 shadow-[0_10px_30px_-10px_rgb(15_47_40/0.6)] md:hidden"
      >
        {bottomNav.map((item) => {
          const active = bottomActive(item.href);
          return (
            <Link
              key={item.href}
              href={href(item.href)}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-semibold transition-colors",
                active ? "bg-white text-brand-800" : "text-white/70 active:bg-white/10",
              )}
            >
              <item.icon aria-hidden className="size-[18px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <OfflineSync />
    </div>
  );
}
