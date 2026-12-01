import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PAPI FINANÇAS",
    short_name: "PAPI",
    description: "O caos tem gerente.",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#081F38",
    theme_color: "#081F38",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
