// Tetto ai log dell'app (R7-2 QA) SENZA permettere a un anonimo di mascherare gli errori reali (R9-1) né di azzittire lo slot per giorni (R9-2).
// Ogni riga è ridotta (niente stack: righe "    at ..." scartate, max 3 righe e 400 caratteri). Il budget è PER CLASSE, la classe è il tag in testa alla riga:
//   '[auth-anon]' (rumore anonimo: login errati, provider inventati, CSRF mancante: scelto da lib/auth.js) 1 KB/min; '[auth]' = errori di autenticazione NON anonimi (DB giù, config) ha budget PROPRIO come ogni altro tag;
//   righe senza tag (rumore del framework) e tag oltre i primi 32 ("(other)") 2 KB/min in comune;
//   ogni altro tag ('[donate]', '[notes/webhook]', '[stream]', ...) 1,5 KB/min PROPRIO: un flood di una classe non toglie nulla alle altre. Per classe max 5 righe/min per "chiave"
//   (tag + tipo = prime due parole dopo il tag: il testo riflesso dal client non crea chiavi nuove). Oltre il budget: soppresse e contate PER CLASSE (riepilogo alla finestra dopo, senza testo del client).
// Tetto GIORNALIERO (non per processo): 20 MB/24 h; raggiunto quello, ogni classe conserva comunque una RISERVA di 100 righe/24 h, quindi un errore nuovo o raro resta visibile.
// ponytail: per processo/slot, nessuna rotazione durante la corsa (vedi `bg.sh logrotate`, da pianificare); se serve audit dei login usare un contatore/metrica, non un log per richiesta.
import util from 'node:util'

export const LIMITS = { windowMs: 60_000, authBytes: 1024, otherBytes: 2048, tagBytes: 1536, perKey: 3, dayMs: 86_400_000, dayBytes: 20 * 1024 * 1024, reserveLines: 100, lineChars: 400, lines: 3, maxTags: 32 }

export function reduce(args) {
  const text = util.format(...args).split('\n').filter(l => !/^\s+at\s/.test(l)).slice(0, LIMITS.lines).join('\n')
  return text.length > LIMITS.lineChars ? text.slice(0, LIMITS.lineChars) + '…' : text
}

const TAG = /^(\[[^\]\s]{1,40}\])(\[[^\]\s]{1,40}\])?/
const keyOf = (line, tag) => line.slice(tag.length).trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 40)

export function makeGuard(emit, now = Date.now) {
  let winStart = now(), dayStart = winStart, dayBytes = 0
  let cls = new Map()                       // classe -> { bytes, keys: Map, supp, reserve }
  const tags = new Set(); const reserve = new Map()
  const st = (c) => { let s = cls.get(c); if (!s) cls.set(c, s = { bytes: 0, keys: new Map(), supp: 0 }); return s }
  const budget = (c) => c === '[auth-anon]' ? LIMITS.authBytes : (c === '(untagged)' || c === '(other)') ? LIMITS.otherBytes : LIMITS.tagBytes
  return (args) => {
    const t = now()
    if (t - dayStart >= LIMITS.dayMs) { dayStart = t; dayBytes = 0; reserve.clear() }
    if (t - winStart >= LIMITS.windowMs) {
      const sup = [...cls].filter(([, s]) => s.supp > 0).map(([c, s]) => `${c}=${s.supp}`)
      winStart = t; cls = new Map()
      if (sup.length) { const m = `[logguard] righe soppresse nella finestra precedente: ${sup.join(' ')}`; dayBytes += m.length + 1; emit(m) }
    }
    const first = typeof args[0] === 'string' ? args[0] : ''
    const m = first.match(TAG)
    let c = m ? m[1] : '(untagged)'                                   // la classe è il primo [..]: '[donate]', '[notes/webhook]', '[auth-anon]'
    if (m && !tags.has(c)) { if (tags.size >= LIMITS.maxTags) c = '(other)'; else tags.add(c) }
    const s = st(c)
    if (s.bytes >= budget(c)) { s.supp++; return false }           // già esaurita: nessun formato (costo CPU limitato sotto flood)
    const line = reduce(args), key = keyOf(line, m ? m[0] : ''), n = (s.keys.get(key) ?? 0) + 1, len = line.length + 1
    const overBudget = s.bytes + len > budget(c) || n > LIMITS.perKey
    const overDay = dayBytes + len > LIMITS.dayBytes
    if (overBudget) { s.supp++; return false }
    if (overDay) { const r = (reserve.get(c) ?? 0) + 1; if (r > LIMITS.reserveLines) { s.supp++; return false } reserve.set(c, r) }
    s.keys.set(key, n); s.bytes += len; dayBytes += len; emit(line); return true
  }
}

export function installLogGuard(c = console) {
  const orig = {}
  for (const m of ['error', 'warn', 'info', 'log', 'debug']) orig[m] = c[m]?.bind(c)
  const ok = makeGuard((l) => orig.error(l))                  // tutto su stderr, una riga ridotta per volta
  for (const m of ['error', 'warn', 'info', 'log', 'debug']) c[m] = (...a) => { ok(a) }
  return orig
}

// Argomenti di console.error per un errore di next-auth (usata da lib/auth.js; qui perché testabile senza next-auth/prisma).
// Classificazione SOLO da campi assegnati dalle librerie (type, name/code/errorCode della causa), MAI dal testo dei messaggi (può contenere input di client/IdP).
// Fail-safe: [auth-anon] solo se la causa è POSITIVAMENTE rumore OAuth noto (OAUTH_*, OperationProcessingError) e non ha un codice operativo; causa assente, stringa o sconosciuta = [auth] (visibile).
// Un codice operativo attendibile (Pxxxx, PrismaClient*, ECONN*...) entra nel tipo (`CallbackRouteError:P1001`): è parte della chiave del budget, quindi errori operativi diversi non si mascherano a vicenda.
const one = (x) => String(x ?? '').split('\n').map(l => l.trim()).filter(Boolean).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 200) ?? ''
// tipi provocabili da un client anonimo (verificato su @auth/core 0.41: OAuthCallbackError = ?error=... con cause piatta {providerId,error,error_description}; InvalidCallbackUrl = ?callbackUrl=...)
const ANON_TYPES = ['CredentialsSignin', 'MissingCSRF', 'UnknownAction', 'InvalidProvider', 'InvalidCheck', 'AccessDenied', 'OAuthCallbackError', 'InvalidCallbackUrl']
const OPS = /^(PrismaClient|P\d{4}$|UND_ERR_|E(CONN|TIMEDOUT|NOTFOUND|AI_|PIPE|HOSTUNREACH))/
// catena delle cause (max 6 livelli, anti-ciclo): i codici operativi ANNIDATI (TypeError "fetch failed" -> cause ECONNRESET) distinguono la chiave del budget
const chain = (c) => { const out = []; const seen = new Set(); for (let n = c, i = 0; n && typeof n === 'object' && !seen.has(n) && i < 6; n = n.cause?.err ?? n.cause, i++) { seen.add(n); out.push(n) } return out }
// messaggi COSTANTI della libreria (anchored, nessun testo del client: i nomi di parametro sono fissi) per errori provocabili dal client SENZA `parameters`/code:
// oauth4webapi 3.8 authorizationCodeGrantRequest (callback senza `code`) e getURLSearchParameter (parametro duplicato); @auth/core jwt.js decode (cookie JWE con kid sconosciuto, anche dopo rotazione del segreto).
// Se la libreria cambia il testo, l'errore torna [auth] (visibile): fail-safe.
const CLIENT_MSG = /^(no authorization code in "callbackParameters"|"(response|iss|state|error|error_description|error_uri|id_token|token|code|session_state)" parameter must be provided only once)$/
const KID_MSG = 'no matching decryption secret'
// Rumore OAuth PROVOCABILE dal client (oauth4webapi 3.8): validateAuthResponse() prima di ogni rete (OAUTH_INVALID_RESPONSE con cause {parameters}) e code inventato rifiutato dall'IdP (invalid_grant).
// Ogni altro codice OAUTH_* (metadata, claim, chiavi, invalid_client, risposta del token endpoint non valida...) e TypeError di config (client_id mancante) sono errori di CONFIGURAZIONE/IdP: restano [auth].
const clientOAuth = (c) => (c?.code === 'OAUTH_INVALID_RESPONSE' && ((c.cause && typeof c.cause === 'object' && 'parameters' in c.cause) || (typeof c.message === 'string' && CLIENT_MSG.test(c.message)))) || (c?.code === 'OAUTH_RESPONSE_BODY_ERROR' && c.error === 'invalid_grant') || (c?.code === 'OAUTH_UNSUPPORTED_OPERATION' && c.message === 'implicit and hybrid flows are not supported')   // ?state=<valido>&code=..&id_token=|token=.. (validateAuthResponse); gli altri UNSUPPORTED_OPERATION (DPoP, algoritmi...) sono configurazione
const JOSE_NOISE = /^(ERR_(JWE|JWT|JWS|JOSE)|JWE|JWT|JWS|JOSE)/   // JWTSessionError da cookie di sessione falso/scaduto/cifrato con altro segreto (jose); con causa operativa (DB nel callback jwt) resta [auth]
export function authLogArgs(e) {
  const c = e?.cause?.err ?? e?.cause
  const obj = c && typeof c === 'object' ? c : null
  const all = chain(obj).flatMap(n => [n.code, n.errorCode, n.name]).filter(v => typeof v === 'string')   // tutta la catena (code/errorCode/name di ogni livello)
  const ids = obj ? [obj.code, obj.errorCode, obj.name].filter(v => typeof v === 'string') : []
  const ops = all.find(v => OPS.test(v))?.replace(/\W/g, '_').slice(0, 40)
  const anon = (e?.type === 'CallbackRouteError' && !ops && clientOAuth(obj)) || (e?.type === 'JWTSessionError' && !ops && (ids.some(v => JOSE_NOISE.test(v)) || (obj?.message === KID_MSG && obj.code === undefined))) || ANON_TYPES.includes(e?.type) || /^(Provider with id|Unsupported action|Unknown action)/.test(String(e?.message ?? ''))
  const type = String(e?.type ?? e?.name ?? '') + (!anon && ops ? ':' + ops : '')
  const msg = obj ? (typeof obj.message === 'string' ? obj.message : '') : typeof c === 'string' ? c : ''
  return [anon ? '[auth-anon][error]' : '[auth][error]', type, one(e?.message), c ? '| causa: ' + String(ids[0] ?? '').replace(/[^\w.:-]/g, '_').slice(0, 40) + ' ' + one(msg) : '']
}
