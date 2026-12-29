// Retain the first temporary preview link without keeping a second frontend.
const redirect = {
  fetch(request) {
    const url = new URL(request.url);
    if(url.origin !== "https://if-sigorta-original-preview.djamenivan12.workers.dev" ||
      !["GET","HEAD"].includes(request.method) || url.pathname.startsWith("/api/")) {
      return new Response(null,{status:404});
    }
    const target = new URL("https://if-sigorta-next-preview.djamenivan12.workers.dev");
    target.pathname = url.pathname;
    target.search = url.search;
    return new Response(null,{status:302,headers:{
      location:target.href,"cache-control":"no-store","referrer-policy":"no-referrer","x-robots-tag":"noindex, nofollow"
    }});
  },
};
export default redirect;
