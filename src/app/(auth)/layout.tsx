import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <Link href="/" className="mb-6">
        <Logo />
      </Link>
      <div className="w-full max-w-sm rounded-[1.75rem] bg-surface p-5 shadow-card ring-1 ring-black/[0.03] sm:p-7">{children}</div>
    </main>
  );
}
