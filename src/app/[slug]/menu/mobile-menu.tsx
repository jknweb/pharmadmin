"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Bell, ChevronRight, LogOut } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { signOut } from "@/components/app-shell";
import { visibleSections } from "@/lib/navigation";

const rowClass = "flex min-h-16 items-center gap-3 px-4 py-3 active:bg-brand-50/60";
const listClass = "divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-black/[0.03]";

export function MobileMenu() {
  const { ws, can, href } = useWorkspace();
  const router = useRouter();
  const sections = visibleSections(can, ws.branches.length);

  return (
    <>
      <div className="hero-card rounded-card p-5">
        <p className="text-lg font-bold">{ws.pharmacy.name}</p>
        <p className="mt-0.5 text-sm text-white/70">
          {ws.role.name}
          {ws.subscription ? ` · formule ${ws.subscription.plan.name}` : ""}
        </p>
      </div>

      <ul className={listClass}>
        {sections.map((section) => (
          <li key={section.key}>
            <Link href={href(section.tabs[0].href)} className={rowClass}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
                <section.icon aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{section.label}</span>
                <span className="block truncate text-xs text-muted">{section.hint}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>

      <ul className={listClass}>
        <li>
          <Link href={href("/notifications")} className={rowClass}>
            <Bell aria-hidden className="size-5 text-muted" />
            <span className="flex-1 font-medium">Alertes</span>
            {ws.unread_notifications > 0 ? (
              <span className="rounded-full bg-accent-400 px-2 text-xs font-bold text-brand-900">{ws.unread_notifications}</span>
            ) : null}
          </Link>
        </li>
        <li>
          <Link href="/espaces" className={rowClass}>
            <ArrowLeftRight aria-hidden className="size-5 text-muted" />
            <span className="flex-1 font-medium">Changer de pharmacie</span>
          </Link>
        </li>
        <li>
          <button type="button" onClick={() => signOut(router)} className={`${rowClass} w-full text-left text-red-700`}>
            <LogOut aria-hidden className="size-5" />
            <span className="font-medium">Se déconnecter</span>
          </button>
        </li>
      </ul>
    </>
  );
}
