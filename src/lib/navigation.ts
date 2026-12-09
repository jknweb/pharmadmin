import { BarChart3, Home, Pill, Settings, ShoppingCart, Truck, Users, Wallet, type LucideIcon } from "lucide-react";

// Une page accessible depuis un menu, affichée comme onglet dans sa rubrique
export type NavTab = { href: string; label: string; permission?: string; anyOf?: string[]; multiBranch?: boolean };

// Une rubrique du menu principal : un mot simple, et ses onglets
export type NavSection = { key: string; label: string; hint: string; icon: LucideIcon; tabs: NavTab[] };

export const navSections: NavSection[] = [
  {
    key: "accueil",
    label: "Accueil",
    hint: "Le résumé de la journée",
    icon: Home,
    tabs: [{ href: "", label: "Accueil", permission: "dashboard.view" }],
  },
  {
    key: "vendre",
    label: "Vendre",
    hint: "Encaisser un client, revoir les ventes",
    icon: ShoppingCart,
    tabs: [
      { href: "/ventes", label: "Nouvelle vente", permission: "sales.create" },
      { href: "/ventes/historique", label: "Ventes passées", anyOf: ["sales.view_own", "sales.view_all"] },
    ],
  },
  {
    key: "medicaments",
    label: "Médicaments",
    hint: "La liste, le stock, l'expiration",
    icon: Pill,
    tabs: [
      { href: "/produits", label: "Liste", permission: "products.view" },
      { href: "/stocks", label: "Stock", permission: "stock.view" },
      { href: "/stocks/peremptions", label: "Expiration", permission: "expiry.view" },
      { href: "/stocks/inventaires", label: "Inventaire", permission: "inventory.manage" },
      { href: "/stocks/transferts", label: "Transferts", permission: "stock.transfer", multiBranch: true },
      { href: "/stocks/mouvements", label: "Entrées et sorties", permission: "stock.view" },
    ],
  },
  {
    key: "caisse",
    label: "Caisse",
    hint: "Ouvrir, fermer, noter une dépense",
    icon: Wallet,
    tabs: [{ href: "/caisse", label: "Caisse", anyOf: ["cash.open_close", "cash.view_all", "expenses.view"] }],
  },
  {
    key: "clients",
    label: "Clients",
    hint: "Les clients et leurs crédits",
    icon: Users,
    tabs: [{ href: "/clients", label: "Clients", permission: "customers.view" }],
  },
  {
    key: "achats",
    label: "Achats",
    hint: "Commander chez les fournisseurs",
    icon: Truck,
    tabs: [
      { href: "/achats", label: "Commandes", permission: "purchases.view" },
      { href: "/fournisseurs", label: "Fournisseurs", permission: "suppliers.view" },
    ],
  },
  {
    key: "rapports",
    label: "Rapports",
    hint: "Les chiffres de la pharmacie",
    icon: BarChart3,
    tabs: [{ href: "/rapports", label: "Rapports", permission: "reports.view" }],
  },
  {
    key: "reglages",
    label: "Réglages",
    hint: "La pharmacie, l'équipe, l'abonnement",
    icon: Settings,
    tabs: [
      { href: "/parametres", label: "Pharmacie", permission: "settings.view" },
      { href: "/personnel", label: "Équipe", permission: "staff.view" },
      { href: "/abonnement", label: "Abonnement", permission: "billing.view" },
    ],
  },
];

export function isAllowed(tab: NavTab, can: (p: string) => boolean, branchCount = 1): boolean {
  if (tab.permission && !can(tab.permission)) return false;
  if (tab.anyOf && !tab.anyOf.some(can)) return false;
  if (tab.multiBranch && branchCount < 2) return false;
  return true;
}

// Rubriques visibles pour l'utilisateur, avec seulement ses onglets autorisés
export function visibleSections(can: (p: string) => boolean, branchCount: number): NavSection[] {
  return navSections
    .map((s) => ({ ...s, tabs: s.tabs.filter((t) => isAllowed(t, can, branchCount)) }))
    .filter((s) => s.tabs.length > 0);
}

// Onglet correspondant au chemin courant (le plus long préfixe gagne)
export function findCurrent(sections: NavSection[], path: string): { section: NavSection; tab: NavTab } | null {
  let best: { section: NavSection; tab: NavTab } | null = null;
  for (const section of sections) {
    for (const tab of section.tabs) {
      const match = tab.href === "" ? path === "" : path === tab.href || path.startsWith(`${tab.href}/`);
      if (match && (!best || tab.href.length > best.tab.href.length)) best = { section, tab };
    }
  }
  return best;
}
