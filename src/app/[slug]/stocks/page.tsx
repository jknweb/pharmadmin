import type { Metadata } from "next";
import { StockView } from "./stock-view";

export const metadata: Metadata = { title: "Stocks" };

export default function Page() {
  return <StockView />;
}
