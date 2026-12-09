import type { MetadataRoute } from "next";
import { SITIO_URL } from "@/lib/web-servidor";

/** El sistema y el ingreso no se indexan; solo la web pública. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/sistema", "/login", "/api/"] },
    sitemap: `${SITIO_URL}/sitemap.xml`,
  };
}
