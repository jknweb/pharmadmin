import Link from "next/link";
import { Logo } from "@/components/logo";
import type { ReactNode } from "react";

export function SimplePage({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 pb-10 pt-[max(2rem,env(safe-area-inset-top))]">
      <Link href="/" className="mb-6">
        <Logo />
      </Link>
      <div className={`w-full ${wide ? "max-w-xl" : "max-w-md"}`}>{children}</div>
    </main>
  );
}
