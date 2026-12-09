import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-bold">Pharmacie introuvable</h1>
      <p className="text-sm text-muted">Cette adresse n&apos;existe pas ou vous n&apos;êtes pas membre de cette pharmacie.</p>
      <Link href="/espaces" className="rounded-full bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white">
        Mes pharmacies
      </Link>
    </main>
  );
}
