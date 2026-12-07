import { Suspense } from "react";
import { Boxes, CalendarClock, ShieldCheck, ShoppingCart } from "lucide-react";
import { getPublicPlans } from "@/lib/plans";
import { formatMoney } from "@/lib/domain/money";

const features = [
  { icon: ShoppingCart, title: "Caisse rapide", text: "Ventes sur smartphone, USD, CDF et Mobile Money." },
  { icon: Boxes, title: "Stocks par lot", text: "Chaque entrée et sortie est tracée, lot par lot." },
  { icon: CalendarClock, title: "Péremptions", text: "Les lots qui expirent en premier sortent en premier." },
  { icon: ShieldCheck, title: "Données isolées", text: "Chaque pharmacie ne voit que ses propres données." },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 pb-12 pt-[max(2rem,env(safe-area-inset-top))] sm:px-6">
      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-11 place-items-center rounded-xl bg-brand-700 text-xl font-bold text-white">
            P
          </span>
          <span className="text-xl font-semibold tracking-tight">PharmaGest</span>
        </div>
        <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          La gestion de votre pharmacie, depuis votre téléphone.
        </h1>
        <p className="max-w-2xl text-base text-muted sm:text-lg">
          Ventes, stocks, lots, péremptions et rapports, pensés pour les pharmacies de la RDC.
        </p>
        <p className="w-fit rounded-full bg-brand-100 px-3 py-1 text-sm font-medium text-brand-800">
          Plateforme en cours de construction
        </p>
      </header>

      <section aria-labelledby="features-title" className="flex flex-col gap-4">
        <h2 id="features-title" className="sr-only">
          Fonctionnalités
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {features.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3 rounded-2xl border border-line bg-surface p-4">
              <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-600" />
              <div>
                <p className="font-semibold">{title}</p>
                <p className="text-sm text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="plans-title" className="flex flex-col gap-4">
        <h2 id="plans-title" className="text-xl font-semibold">
          Formules
        </h2>
        <p className="text-sm text-muted">14 jours d&apos;essai gratuit, sans engagement.</p>
        <Suspense fallback={<PlansSkeleton />}>
          <Plans />
        </Suspense>
      </section>
    </main>
  );
}

async function Plans() {
  let plans;
  try {
    plans = await getPublicPlans();
  } catch {
    return (
      <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Les formules ne peuvent pas être affichées pour le moment. Vérifiez votre connexion puis rechargez la page.
      </p>
    );
  }

  if (plans.length === 0) {
    return <p className="text-sm text-muted">Aucune formule disponible pour le moment.</p>;
  }

  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {plans.map((plan) => {
        const features = Array.isArray(plan.features) ? plan.features.filter((f): f is string => typeof f === "string") : [];
        return (
          <li key={plan.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
            <div>
              <p className="text-lg font-semibold">{plan.name}</p>
              {plan.description ? <p className="text-sm text-muted">{plan.description}</p> : null}
            </div>
            <p>
              <span className="text-2xl font-bold">{formatMoney(Number(plan.price_monthly), plan.currency)}</span>
              <span className="text-sm text-muted"> / mois</span>
            </p>
            <p className="text-sm text-muted">ou {formatMoney(Number(plan.price_yearly), plan.currency)} par an</p>
            <ul className="flex flex-col gap-1 text-sm">
              {features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <span aria-hidden className="text-brand-600">✓</span>
                  {feature}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

function PlansSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-3" aria-busy="true" aria-label="Chargement des formules">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-48 animate-pulse rounded-2xl border border-line bg-surface" />
      ))}
    </div>
  );
}
