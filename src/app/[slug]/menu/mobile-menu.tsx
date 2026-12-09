"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, ChevronRight, LogOut } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { signOut } from "@/components/app-shell";
import { navGroups, isAllowed } from "@/lib/navigation";

export function MobileMenu() {
  const { ws, can, href } = useWorkspace();
  const router = useRouter();
  return (
    <>
      <div className="hero-card rounded-card p-5">
        <p className="text-lg font-bold">{ws.pharmacy.name}</p>
        <p className="mt-0.5 text-sm text-white/70">
          {ws.role.name}
          {ws.subscription ? ` · formule ${ws.subscription.plan.name}` : ""}
        </p>
      </div>
      {navGroups.map((group) => {
        const items = group.items.filter((i) => isAllowed(i, can));
        if (!items.length) return null;
        return (
          <section key={group.title}>
            <h2 className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{group.title}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-black/[0.03]">
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={href(item.href)} className="flex min-h-13 items-center gap-3 px-4 py-3 active:bg-brand-50/60">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
                      <item.icon aria-hidden className="size-[18px]" />
                    </span>
                    <span className="flex-1 text-[15px] font-medium">{item.label}</span>
                    {item.href === "/notifications" && ws.unread_notifications > 0 ? (
                      <span className="rounded-full bg-accent-400 px-2 text-xs font-bold text-brand-900">{ws.unread_notifications}</span>
                    ) : null}
                    <ChevronRight aria-hidden className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-black/[0.03]">
        <li>
          <Link href="/espaces" className="flex min-h-13 items-center gap-3 px-4 py-3">
            <ArrowLeftRight aria-hidden className="size-5 text-muted" />
            <span className="flex-1">Changer de pharmacie</span>
          </Link>
        </li>
        <li>
          <button type="button" onClick={() => signOut(router)} className="flex min-h-13 w-full items-center gap-3 px-4 py-3 text-left text-red-700">
            <LogOut aria-hidden className="size-5" />
            Se déconnecter
          </button>
        </li>
      </ul>
    </>
  );
}
