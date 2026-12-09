import type { Metadata } from "next";
import { NotificationsView } from "./notifications-view";

export const metadata: Metadata = { title: "Alertes" };

export default function Page() {
  return <NotificationsView />;
}
