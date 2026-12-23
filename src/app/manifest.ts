import type { MetadataRoute } from "next";
import { appManifest } from "@/kit/manifest";
import { siteConfig } from "@/lib/site";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest("seedmill", {
    description: siteConfig.description,
    themeColor: "#e6f1d2",
    backgroundColor: "#e6f1d2",
  });
}
