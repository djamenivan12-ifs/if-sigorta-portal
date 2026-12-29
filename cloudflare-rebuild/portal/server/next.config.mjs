import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
const config = {
  env: { NEXT_PUBLIC_SITE_URL: "https://if-sigorta-next-preview.djamenivan12.workers.dev" },
  output:"standalone", outputFileTracingRoot:root, poweredByHeader:false,
  images:{unoptimized:true}, turbopack:{root}, experimental:{cpus:2}
};
export default config;
