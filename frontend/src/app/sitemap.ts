import type { MetadataRoute } from "next";
import { leerMapaSitio, SITIO_URL } from "@/lib/web-servidor";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const productos = (await leerMapaSitio()) ?? [];
  return [
    { url: `${SITIO_URL}/`, changeFrequency: "weekly", priority: 1 },
    ...productos.map((p) => ({ url: `${SITIO_URL}/catalogo/${p.id}`, lastModified: new Date(p.actualizado), changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
