// Worker "assuml-web" (assuml-web.assuml.workers.dev): inoltra tutto al Mac
// via binding VPC "ORIGIN" -> tunnel assuml-web -> http://127.0.0.1:3400 (proxy locale di prod).
// Copia di RIFERIMENTO: il codice vivo sta nel Worker su Cloudflare (si incolla dalla dashboard); tenere le due versioni uguali.
// Il VPC Service è HTTP: l'URL inoltrato deve essere http:// (con https:// la connessione verso l'origine fallisce
// e il Worker lancia l'eccezione: errore Cloudflare 1101).
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const target = new URL(url);
    target.protocol = 'http:';
    const req = new Request(target, request);              // stessi metodo, header e corpo
    req.headers.set('x-forwarded-host', url.host);         // l'app (Auth.js, trustHost) ricostruisce l'URL pubblico da qui
    req.headers.set('x-forwarded-proto', 'https');
    try {
      return await env.ORIGIN.fetch(req);
    } catch (e) {
      console.error('ORIGIN.fetch', e && e.message);        // visibile nei log del Worker
      return new Response('Servizio temporaneamente non disponibile', { status: 502 });
    }
  },
};
