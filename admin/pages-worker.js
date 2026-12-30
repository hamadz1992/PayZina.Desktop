const base = 'https://sfkexloenuyjkofkrktl.supabase.co/functions/v1/payzina-admin';
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response(null,{status:403});
    const headers = new Headers(request.headers);
    headers.set('x-pz-host',url.host);
    return fetch(base + url.pathname + url.search, {
      method:request.method, headers, body:request.body, redirect:'manual'
    });
  }
};
