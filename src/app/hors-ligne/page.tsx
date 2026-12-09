import type { Metadata } from "next";

export const metadata: Metadata = { title: "Hors ligne" };

export default function Page() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-bold">Pas de connexion</h1>
      <p className="text-sm text-muted">
        Cette page n&apos;a pas encore été ouverte sur cet appareil. Les pages déjà visitées, dont la caisse, restent disponibles hors ligne. Réessayez dès que le réseau
        revient.
      </p>
    </main>
  );
}
