import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PharmaGest",
    short_name: "PharmaGest",
    description: "Gestion de pharmacie : ventes, stocks, lots, péremptions et rapports.",
    lang: "fr",
    start_url: "/espaces",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f2f4f3",
    theme_color: "#1b4d42",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
