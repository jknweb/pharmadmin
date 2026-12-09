import type { Metadata } from "next";
import { MobileMenu } from "./mobile-menu";

export const metadata: Metadata = { title: "Menu" };

export default function Page() {
  return <MobileMenu />;
}
