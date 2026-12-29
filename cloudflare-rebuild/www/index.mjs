// The alias has no bindings, cookies, form handling or database access.
export default {
  fetch(request) {
    const url = new URL(request.url);
    const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer",
      "x-content-type-options":"nosniff", "x-robots-tag":"noindex" };
    if (url.hostname !== "www.ifsigorta.com" || url.port)
      return new Response(null, {status:404,headers});
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, {status:405,headers:{...headers,allow:"GET, HEAD"}});
    const target = new URL("https://ifsigorta.com");
    if (/^\/[a-z0-9_./-]*$/i.test(url.pathname) && !url.pathname.startsWith("//") &&
        !/^\/api(?:\/|$)/i.test(url.pathname)) target.pathname=url.pathname;
    const code = url.searchParams.get("code")?.trim().toUpperCase();
    if (["/suivi","/tracking"].includes(target.pathname) && code && /^[A-Z0-9-]{1,64}$/.test(code))
      target.searchParams.set("code",code);
    return new Response(null,{status:302,headers:{...headers,location:target.href}});
  },
};
