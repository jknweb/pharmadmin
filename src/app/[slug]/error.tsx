"use client";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const message = error instanceof Error && error.message ? error.message : "La page n'a pas pu être affichée.";
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-xl font-bold">Une erreur est survenue</h1>
      <p className="text-sm text-muted">{message}</p>
      <button type="button" onClick={() => retry()} className="rounded-full bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white">
        Réessayer
      </button>
    </div>
  );
}
