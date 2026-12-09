import type { Metadata } from "next";
import { StaffView } from "./staff-view";

export const metadata: Metadata = { title: "Équipe" };

export default function Page() {
  return <StaffView />;
}
