import type { Metadata } from "next";
import { MovementsView } from "./movements-view";

export const metadata: Metadata = { title: "Entrées et sorties" };

export default function Page() {
  return <MovementsView />;
}
