import {
  BarChart3,
  Bell,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  History,
  Home,
  Package,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  UserCog,
  Wallet,
  ArrowLeftRight,
  ListOrdered,
  Building2,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; permission?: string; anyOf?: string[] };
export type NavGroup = { title: string; items: NavItem[] };

export const navGroups: NavGroup[] = [
  {
    title: "Activité",
    items: [
      { href: "", label: "Accueil", icon: Home, permission: "dashboard.view" },
      { href: "/ventes", label: "Vendre", icon: ShoppingCart, permission: "sales.create" },
      { href: "/ventes/historique", label: "Historique des ventes", icon: History, anyOf: ["sales.view_own", "sales.view_all"] },
      { href: "/caisse", label: "Caisse et dépenses", icon: Wallet, anyOf: ["cash.open_close", "cash.view_all", "expenses.view"] },
      { href: "/clients", label: "Clients", icon: Users, permission: "customers.view" },
    ],
  },
  {
    title: "Stock",
    items: [
      { href: "/produits", label: "Produits", icon: Package, permission: "products.view" },
      { href: "/stocks", label: "Stocks et lots", icon: Boxes, permission: "stock.view" },
      { href: "/stocks/peremptions", label: "Péremptions", icon: CalendarClock, permission: "expiry.view" },
      { href: "/stocks/mouvements", label: "Mouvements", icon: ListOrdered, permission: "stock.view" },
      { href: "/stocks/transferts", label: "Transferts", icon: ArrowLeftRight, permission: "stock.transfer" },
      { href: "/stocks/inventaires", label: "Inventaires", icon: ClipboardCheck, permission: "inventory.manage" },
    ],
  },
  {
    title: "Achats",
    items: [
      { href: "/achats", label: "Commandes", icon: Truck, permission: "purchases.view" },
      { href: "/fournisseurs", label: "Fournisseurs", icon: Building2, permission: "suppliers.view" },
    ],
  },
  {
    title: "Pilotage",
    items: [
      { href: "/rapports", label: "Rapports", icon: BarChart3, permission: "reports.view" },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/personnel", label: "Personnel", icon: UserCog, permission: "staff.view" },
      { href: "/parametres", label: "Paramètres", icon: Settings, permission: "settings.view" },
      { href: "/abonnement", label: "Abonnement", icon: CreditCard, permission: "billing.view" },
    ],
  },
];

export function isAllowed(item: NavItem, can: (p: string) => boolean): boolean {
  if (item.permission && !can(item.permission)) return false;
  if (item.anyOf && !item.anyOf.some(can)) return false;
  return true;
}
