import { Suspense } from "react";
import Link from "next/link";
import { Boxes, CalendarClock, Check, ChevronRight, ShieldCheck, ShoppingCart, Sparkles } from "lucide-react";
import { Logo } from "@/components/logo";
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
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 pb-12 pt-[max(1rem,env(safe-area-inset-top))] sm:gap-6 sm:px-6">
      <nav className="flex min-h-16 items-center justify-between gap-3">
        <Logo />
        <Link href="/connexion" className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-brand-50">
          Se connecter
        </Link>
      </nav>

      <header className="hero-card flex flex-col gap-5 rounded-[1.75rem] p-6 sm:p-10">
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85">
          <Sparkles aria-hidden className="size-3.5 text-accent-400" /> Essai gratuit de 14 jours
        </span>
        <h1 className="max-w-2xl text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
          La gestion de votre pharmacie, depuis votre téléphone.
        </h1>
        <p className="max-w-xl text-[15px] text-white/75 sm:text-lg">
          Ventes, stocks, lots, péremptions et rapports, pensés pour les pharmacies de la RDC.
        </p>
        <Link
          href="/inscription"
          className="relative z-10 flex min-h-13 w-full items-center justify-between rounded-full bg-white pl-6 pr-1.5 font-semibold text-brand-800 sm:w-80"
        >
          Créer ma pharmacie
          <span className="grid size-10 place-items-center rounded-full bg-brand-700 text-white">
            <ChevronRight aria-hidden className="size-5" />
          </span>
        </Link>
      </header>

      <section aria-labelledby="features-title" className="flex flex-col gap-3">
        <h2 id="features-title" className="sr-only">
          Fonctionnalités
        </h2>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card ring-1 ring-black/[0.03]">
              <span className="grid size-10 place-items-center rounded-full bg-brand-50 text-brand-700">
                <Icon aria-hidden className="size-5" />
              </span>
              <div>
                <p className="font-bold tracking-tight">{title}</p>
                <p className="mt-0.5 text-[13px] text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="plans-title" className="mt-4 flex flex-col gap-3">
        <div>
          <h2 id="plans-title" className="text-xl font-bold tracking-tight sm:text-2xl">
            Formules
          </h2>
          <p className="text-sm text-muted">14 jours d&apos;essai gratuit, sans engagement.</p>
        </div>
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
      <p role="alert" className="rounded-card border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Les formules ne peuvent pas être affichées pour le moment. Vérifiez votre connexion puis rechargez la page.
      </p>
    );
  }

  if (plans.length === 0) {
    return <p className="text-sm text-muted">Aucune formule disponible pour le moment.</p>;
  }

  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {plans.map((plan, index) => {
        const featured = index === 1;
        const features = Array.isArray(plan.features) ? plan.features.filter((f): f is string => typeof f === "string") : [];
        return (
          <li key={plan.id} className={`flex flex-col gap-3 rounded-card p-5 ${featured ? "hero-card" : "bg-surface shadow-card ring-1 ring-black/[0.03]"}`}>
            <div>
              <p className="text-lg font-bold">{plan.name}</p>
              {plan.description ? <p className={`text-sm ${featured ? "text-white/70" : "text-muted"}`}>{plan.description}</p> : null}
            </div>
            <p>
              <span className="text-3xl font-extrabold tracking-tight">{formatMoney(Number(plan.price_monthly), plan.currency)}</span>
              <span className={`text-sm ${featured ? "text-white/70" : "text-muted"}`}> / mois</span>
            </p>
            <p className={`text-sm ${featured ? "text-white/70" : "text-muted"}`}>ou {formatMoney(Number(plan.price_yearly), plan.currency)} par an</p>
            <ul className="flex flex-col gap-1 text-sm">
              {features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <Check aria-hidden className={`mt-0.5 size-4 shrink-0 ${featured ? "text-accent-400" : "text-brand-600"}`} />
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
        <div key={i} className="h-48 animate-pulse rounded-card bg-surface" />
      ))}
    </div>
  );
}
