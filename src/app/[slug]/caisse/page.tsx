import type { Metadata } from "next";
import { CashView } from "./cash-view";

export const metadata: Metadata = { title: "Caisse" };

export default function Page() {
  return <CashView />;
}
