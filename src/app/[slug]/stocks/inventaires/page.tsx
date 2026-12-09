import type { Metadata } from "next";
import { InventoryView } from "./inventory-view";

export const metadata: Metadata = { title: "Inventaires" };

export default function Page() {
  return <InventoryView />;
}
