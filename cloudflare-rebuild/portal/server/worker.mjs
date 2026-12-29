import next from "./.open-next/worker.js";
import { serve } from "./gateway.ts";
import { portalApi } from "./contracts.mjs";
const worker = {
  async fetch(request, env, ctx) {
    const gateway = { ASSETS:env.ASSETS, API:{fetch:r=>portalApi(r,env)} };
    return serve(request, gateway, "https://if-sigorta-next-preview.djamenivan12.workers.dev",
      () => next.fetch(request, env, ctx));
  },
};
export default worker;
