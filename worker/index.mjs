// Cloudflare Worker: serves the online room API. Static files in dist/ are
// served by Workers Static Assets before this code runs (see wrangler.jsonc).
import {handleRoom} from '../scripts/rooms.mjs';
import bible from '../dist/bible.json';
import catholic from '../dist/catholic.json';
import general from '../dist/general.json';

const catalog = [bible, catholic, general].flat();

function hardened(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/sala') {
      try {
        return hardened(await handleRoom(request, env.DB, catalog));
      } catch (error) {
        console.error('Room service:', error.message);
        return hardened(Response.json({error: 'Sala temporariamente indisponível.'}, {status: 503, headers: {'Cache-Control': 'no-store'}}));
      }
    }
    // html_handling is "none" so cached ./sala.html never becomes a redirect;
    // the root therefore maps to index.html here.
    if (url.pathname === '/') return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
    return hardened(new Response('Página não encontrada.', {status: 404, headers: {'Content-Type': 'text/plain; charset=utf-8'}}));
  }
};
