import type { Metadata } from "next";
import { MovementsView } from "./movements-view";

export const metadata: Metadata = { title: "Mouvements de stock" };

export default function Page() {
  return <MovementsView />;
}
