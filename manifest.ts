/**
 * k9o-redis-bridge: Redis connector for Kilimanjaro.
 *
 * A surface-only extension: it declares the two install-bound
 * analytics surfaces (Redis as a source, Redis as a sink) with the databridge grants and egress from the
 * operator binding. It ships no extension code, no tables, no migrations, no schema
 * block, no runtime API and no background logic. The unshipped helper library stays under src/.
 */

import type { Manifest } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

export const manifest: Manifest = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "redis-bridge",
  name: "Redis Bridge",
  version: "1.1.3",
  publisher: {
    name: "Kilimanjaro",
    url: "https://kilimanjaro.dev"
  },
  description:
    "Declares Redis as an install-bound source and sink for Kilimanjaro, with the databridge grants and egress to the host in the install's binding.",
  permissions: [
    // No documents, collections, attributes or webhooks grants. The extension ships no function, so nothing calls them; a webhook subscription needs a declared verification scheme and a handler first.
    // The databridge grants name the two surfaces; there is no extension code and no state table (a surface-only extension ships the canonical empty bundle); egress hosts come from the operator binding.
    { domain: "databridge", action: "write_analytics", qualifier: "*" },
    { domain: "databridge", action: "read_analytics", qualifier: "*" },
    { domain: "egress", action: "fetch", qualifier: "@binding" },
  ],
  surfaces: {
    // No extension code. Direction is the surface; the kind is the vendor field.
    console: null,
    runtime_api: null,
    background_logic: null,
    analytics_write: { target: "install-bound", source_vendor: "redis" },
    analytics_read: { target: "install-bound", sink_vendor: "redis" },
  },
  attribution: {
    built_by: "kilimanjaro",
    function_category: "data-bridge",
  },
  listing: {
    tagline: "Redis as a Kilimanjaro source and sink",
    documentation_url: "https://github.com/k9o-community/k9o-redis-bridge/docs/",
    long_description:
      "**Redis connector for Kilimanjaro.** Declares Redis as an install-bound source and as an install-bound sink, through two analytics surfaces with the databridge grants and an egress grant for the host in the install's binding. It has no Console, runtime API or background logic.",
    categories_secondary: ["data-bridge", "redis-bridge"],
    keywords: ["redis-bridge", "data-bridge", "redis"],
  } as Manifest["listing"] & {
    readonly appIconUrl?: string;
    readonly bannerUrl?: string;
    readonly previewUrls?: readonly string[];
  },
};
