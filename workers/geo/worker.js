// Cloudflare Worker: returns only the visitor's country code, e.g. {"country":"FR"}. No IP address, no other visitor data.
// Route: estate.nightdestiny.com/api/geo  (the hostname must be proxied / orange cloud). Free plan: well inside 100k requests/day.
export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    const c = request.cf && typeof request.cf.country === 'string' ? request.cf.country.toUpperCase() : '';
    const country = /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null; // XX = unknown, T1 = Tor
    return new Response(JSON.stringify({ country }), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      },
    });
  },
};
