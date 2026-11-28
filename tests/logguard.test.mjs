import test from 'node:test'
import assert from 'node:assert/strict'
import { makeGuard, reduce, installLogGuard, authLogArgs, LIMITS } from '../src/lib/logguard.js'

const mk = (t0 = 1_000_000) => { const out = []; const clock = { t: t0 }; return { out, clock, g: makeGuard((l) => out.push(l), () => clock.t), bytes: (re) => out.filter(l => !re || re.test(l)).reduce((n, l) => n + l.length + 1, 0), has: (re) => out.some(l => re.test(l)) } }
const stackErr = () => { const e = new Error('CredentialsSignin'); e.type = 'CredentialsSignin'; return e }
const DAY = LIMITS.dayMs, WIN = LIMITS.windowMs

test('R7-2: righe senza stack, max 3 righe e 400 caratteri', () => {
  const r = reduce(['[auth-anon][error]', stackErr()])
  assert.ok(!/\n\s+at\s/.test(r) && r.split('\n').length <= 3, r)
  assert.ok(reduce(['x'.repeat(5000)]).length <= LIMITS.lineChars + 1)
})
test('R7-2: 200.000 login errati in una finestra = al massimo 1 KB e 5 righe', () => {
  const { g, out, bytes } = mk()
  for (let i = 0; i < 200_000; i++) g(['[auth-anon][error]', 'CredentialsSignin', 'Read more at https://errors.authjs.dev#credentialssignin'])
  assert.ok(out.length <= LIMITS.perKey, `righe ${out.length}`); assert.ok(bytes() <= LIMITS.authBytes, `byte ${bytes()}`)
})
test('R9-1 regressione: flood di [auth-anon][error] con testi del client DIVERSI non sopprime un [donate] né un [notes/webhook]', () => {
  const { g, has } = mk()
  for (let i = 0; i < 50_000; i++) g(['[auth-anon][error]', 'Error', `Provider with id "${'x'.repeat(i % 150)}${i}" not found. Read more at https://errors.authjs.dev`])   // l'attaccante varia il testo dalla 37ª lettera
  for (let i = 0; i < 20_000; i++) g([`riga di framework ${i} ${'y'.repeat(i % 90)}`])                                                        // rumore senza tag, chiavi diverse
  assert.equal(g(['[donate] Invalid API Key provided: sk_test_***']), true, '[donate] emesso')
  assert.equal(g(['[notes/webhook] sessione non corrispondente', 'cs_1']), true, '[notes/webhook] emesso')
  assert.equal(g(['[stream] prisma error:', 'Can\'t reach database']), true, '[stream] emesso')
  assert.equal(g(['[auth][error]', 'CallbackRouteError', 'Read more | causa: P1001 Can\'t reach database server']), true, '[auth] operativo (DB giù) emesso nonostante il flood [auth-anon]')
  assert.ok(has(/\[donate\]/) && has(/\[notes\/webhook\]/) && has(/\[stream\]/))
})
test('R9-1: un flood di un tag applicativo non toglie budget a un altro tag; budget per classe rispettati', () => {
  const { g, out, bytes } = mk()
  for (let i = 0; i < 10_000; i++) g(['[donate] Invalid API Key', i])
  assert.equal(g(['[notes/webhook] errore reale']), true)
  assert.ok(bytes(/\[donate\]/) <= LIMITS.tagBytes); assert.ok(out.filter(l => /\[donate\]/.test(l)).length <= LIMITS.perKey)
})
test('R9-1: riepilogo per classe alla finestra successiva, senza testo del client; poi di nuovo ammesse', () => {
  const { g, out, clock } = mk()
  for (let i = 0; i < 1000; i++) g(['[auth-anon][error]', 'Error', `Provider "${'SEGRETO-CLIENT'}${i}"`])
  clock.t += WIN + 1; assert.equal(g(['[auth-anon][error]', 'Error', 'ancora']), true)
  const s = out.find(l => /\[logguard\]/.test(l)); assert.ok(s && /\[auth-anon\]=\d+/.test(s) && !/SEGRETO/.test(s), s)
})
test('R9-2 regressione: dopo 12 giorni del flood massimo di ogni classe, un errore NUOVO/raro è ancora emesso (riserva per classe)', () => {
  const { g, out, clock, bytes } = mk()
  const flood = () => { for (let i = 0; i < 40; i++) { g(['[auth-anon][error]', 'Error', `x${i}`.padEnd(200, 'a')]); g([`framework ${i}`.padEnd(200, 'b')]); g(['[donate]', `k${i}`.padEnd(30, 'c'), 'z'.repeat(250)]) } }
  for (let m = 0; m < 12 * 24 * 60; m++) { clock.t += WIN + 1; flood() }                  // 12 giorni, ogni minuto il massimo
  const day = bytes() / 12; assert.ok(day <= LIMITS.dayBytes, `giorno ${day}`)
  assert.equal(g(['[prisma] errore raro dopo 12 giorni']), true, 'nuova classe emessa')
  assert.equal(g(['[stripe] altro errore raro']), true)
})
test('R9-2: tetto giornaliero 20 MB raggiunto: le classi rumorose esauriscono la sola riserva (100 righe/24 h) e il giorno dopo si riparte', () => {
  const { g, out, clock } = mk()
  // forza il consumo del tetto con tante classi rumorose (32 tag + other) ad alto ritmo
  for (let m = 0; m < 24 * 60; m++) { clock.t += WIN + 1; for (let k = 0; k < 40; k++) for (let i = 0; i < 6; i++) g([`[t${k}]`, `v${i}`.padEnd(250, 'q')]) }
  const before = out.length; let reserveUsed = 0; for (let i = 0; i < 1000; i++) { if (g(['[t0]', `dopo-tetto-${i}`.padEnd(30, 'r')])) reserveUsed++ }
  assert.ok(reserveUsed <= LIMITS.perKey * 1 && out.length - before === reserveUsed)
  clock.t += DAY; assert.equal(g(['[nuovo-giorno] riparte']), true)
})
test('installLogGuard: console.* ridotto e limitato (stderr)', () => {
  const lines = []; const fake = { error: (l) => lines.push(l), warn() {}, info() {}, log() {}, debug() {} }
  installLogGuard(fake)
  for (let i = 0; i < 5000; i++) fake.error('[auth-anon][error]', stackErr())
  assert.ok(lines.length <= LIMITS.perKey, `righe ${lines.length}`); assert.ok(lines.every(l => !/\n\s+at\s/.test(l)))
})

test('R9-1 (QA): un flood di rumore SENZA tag (Next-Action inventate, cookie corrotti) non maschera [auth] né i tag applicativi; chiave con parole del client', () => {
  const { g } = mk()
  for (let i = 0; i < 30_000; i++) g([`Error: Failed to find Server Action "${i}${'z'.repeat(i % 80)}". This request might be from an older or newer deployment.`])
  assert.equal(g(['[auth][error]', 'CallbackRouteError', '| causa: P1001']), true); assert.equal(g(['[donate] errore']), true)
})

test('WEB-A02 (QA R10-1): flood di callback OAuth anonime + DB giù al login: l\'errore con causa DB resta visibile', () => {
  const { g, out } = mk()
  const oauth = (i) => ({ type: 'CallbackRouteError', message: `Read more at https://errors.authjs.dev#callbackrouteerror ${i}`, cause: { err: { name: 'OperationProcessingError', code: 'OAUTH_INVALID_RESPONSE', message: 'response parameter "iss" (issuer) missing', cause: { parameters: new URLSearchParams() } } } })
  const db = { type: 'CallbackRouteError', message: 'Read more at https://errors.authjs.dev#callbackrouteerror', cause: { err: { name: 'PrismaClientInitializationError', errorCode: 'P1001', message: "Can't reach database server at 127.0.0.1:5432" } } }
  for (let i = 0; i < 50_000; i++) g(authLogArgs(oauth(i)))
  assert.equal(g(authLogArgs(db)), true, 'errore DB emesso nonostante il flood')
  assert.ok(out.some(l => /^\[auth\]\[error\].*P1001|^\[auth\]\[error\].*PrismaClientInitializationError/.test(l)), out.join('\n'))
  assert.ok(!out.some(l => /^\[auth\]\[error\].*OAUTH_INVALID_RESPONSE/.test(l)), 'OAuth anonimo non in [auth]')
})

test('WEB-A02: il testo controllato dal client/IdP ("database", ECONNREFUSED nel messaggio) NON sposta un errore OAuth in [auth]', () => {
  const e = { type: 'CallbackRouteError', message: 'database ECONNREFUSED P1001', cause: { err: { name: 'OperationProcessingError', code: 'OAUTH_INVALID_RESPONSE', message: 'database ECONNREFUSED P1001 PrismaClientInitializationError', cause: { parameters: new URLSearchParams() } } } }
  assert.equal(authLogArgs(e)[0], '[auth-anon][error]')
  assert.equal(authLogArgs({ type: 'CallbackRouteError', cause: { err: { code: 'ECONNREFUSED' } } })[0], '[auth][error]')
  assert.equal(authLogArgs({ type: 'CallbackRouteError', cause: { err: { name: 'PrismaClientKnownRequestError', code: 'P2002' } } })[0], '[auth][error]')
})

test('QA R11-1: codice operativo attendibile nella chiave: 10.000 P2002 poi P1001 (stesso CallbackRouteError) -> P1001 emesso', () => {
  const { g, out } = mk()
  const cb = (code, name) => ({ type: 'CallbackRouteError', message: 'Read more at https://errors.authjs.dev#callbackrouteerror', cause: { err: { name, code, message: 'x' } } })
  for (let i = 0; i < 10_000; i++) g(authLogArgs(cb('P2002', 'PrismaClientKnownRequestError')))
  assert.equal(g(authLogArgs(cb('P1001', 'PrismaClientInitializationError'))), true, 'P1001 emesso')
  assert.ok(out.some(l => /P1001/.test(l)))
  assert.equal(g(authLogArgs(cb('ECONNREFUSED', 'Error'))), true, 'ECONNREFUSED emesso (altro codice, altra chiave)')
})
test('QA R11-2: causa oggetto senza message o stringa non stampa [object Object]', () => {
  const a = authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: { code: 'P1001' } } }).join(' ')
  const b = authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: {} } }).join(' ')
  const c = authLogArgs({ type: 'AdapterError', message: 'm', cause: 'testo\nstringa' }).join(' ')
  for (const s of [a, b, c]) assert.ok(!/\[object Object\]/.test(s), s)
})
test('QA R11-3 fail-safe: causa assente/stringa/sconosciuta = [auth] (visibile), solo causa OAuth positivamente nota = [auth-anon]; il testo non decide', () => {
  assert.equal(authLogArgs({ type: 'CallbackRouteError', message: 'm' })[0], '[auth][error]')
  assert.equal(authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: 'OAUTH_INVALID_RESPONSE' })[0], '[auth][error]')
  assert.equal(authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: { name: 'Boh', code: 'XYZ', message: 'OAUTH_INVALID_RESPONSE' } } })[0], '[auth][error]')
  assert.equal(authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: { name: 'OperationProcessingError', code: 'OAUTH_INVALID_RESPONSE', cause: { parameters: new URLSearchParams() } } } })[0], '[auth-anon][error]')
  const { g } = mk()   // un flood di cause sconosciute non maschera P1001 (la chiave porta il codice attendibile)
  for (let i = 0; i < 10_000; i++) g(authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: `stringa ${i}` }))
  assert.equal(g(authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: { code: 'P1001', name: 'PrismaClientInitializationError' } } })), true)
})

// Catene REALI di @auth/core (classi vere + errore jose vero): quello che il client può indurre.
const core = await import('@auth/core/errors')
const { jwtDecrypt } = await import('jose')
const joseErr = async (tok) => { try { await jwtDecrypt(tok, new Uint8Array(32)) } catch (e) { return e } }
test('security R11: OAuthCallbackError (error/error_description dal client) e JWTSessionError (cookie falso) = [auth-anon]; non consumano [auth] né mascherano P1001', async () => {
  const oc = new core.OAuthCallbackError('OAuth Provider returned an error', { providerId: 'google', error: 'access_denied', error_description: 'x'.repeat(500) + ' P1001 database' })
  const garbage = await joseErr('garbage.token.value'); const forged = await joseErr('a.b.c.d.e')
  const js = [new core.JWTSessionError(garbage), new core.JWTSessionError(forged)]
  assert.equal(authLogArgs(oc)[0], '[auth-anon][error]')
  for (const j of js) assert.equal(authLogArgs(j)[0], '[auth-anon][error]', JSON.stringify(authLogArgs(j)))
  assert.equal(authLogArgs(new core.InvalidCallbackUrl('Invalid callback URL. Received: x'))[0], '[auth-anon][error]')
  const { g, out } = mk()
  for (let i = 0; i < 20_000; i++) { g(authLogArgs(new core.OAuthCallbackError('OAuth Provider returned an error', { providerId: 'google', error: 'e' + i }))); g(authLogArgs(js[i % 2])) }
  assert.equal(g(authLogArgs(new core.CallbackRouteError(Object.assign(new Error("Can't reach"), { name: 'PrismaClientInitializationError', errorCode: 'P1001' }), { provider: 'credentials' }))), true, 'P1001 emesso')
  assert.ok(!out.some(l => /^\[auth\]\[error\]/.test(l) && /OAuthCallbackError|JWTSessionError/.test(l)), 'nessuna riga [auth] di rumore')
})
test('security R11: JWTSessionError con causa operativa (DB giù nel callback jwt/session) RESTA [auth] con codice nella chiave', () => {
  const e = new core.JWTSessionError(Object.assign(new Error("Can't reach database"), { name: 'PrismaClientInitializationError', errorCode: 'P1001' }))
  const a = authLogArgs(e); assert.equal(a[0], '[auth][error]'); assert.match(a[1], /JWTSessionError:P1001/)
})

test('QA N1: solo il rumore OAuth PROVOCABILE dal client è anonimo; errori di configurazione/IdP restano [auth]', () => {
  const cb = (err) => ({ type: 'CallbackRouteError', message: 'm', cause: { err } })
  const anon = (e) => authLogArgs(cb(e))[0]
  assert.equal(anon({ name: 'OperationProcessingError', code: 'OAUTH_INVALID_RESPONSE', cause: { parameters: new URLSearchParams('code=x') } }), '[auth-anon][error]', 'callback con parametri inventati')
  assert.equal(anon({ name: 'ResponseBodyError', code: 'OAUTH_RESPONSE_BODY_ERROR', error: 'invalid_grant' }), '[auth-anon][error]', 'code inventato rifiutato dall\'IdP')
  assert.equal(anon({ name: 'ResponseBodyError', code: 'OAUTH_RESPONSE_BODY_ERROR', error: 'invalid_client' }), '[auth][error]', 'client_secret errato = configurazione')
  assert.equal(anon({ name: 'OperationProcessingError', code: 'OAUTH_INVALID_RESPONSE', cause: { body: {} } }), '[auth][error]', 'risposta del token endpoint non valida (IdP/config)')
  for (const code of ['OAUTH_MISSING_SERVER_METADATA', 'OAUTH_INVALID_SERVER_METADATA', 'OAUTH_UNSUPPORTED_OPERATION', 'OAUTH_HTTP_REQUEST_FORBIDDEN', 'OAUTH_JWT_CLAIM_COMPARISON_FAILED', 'OAUTH_KEY_SELECTION_FAILED', 'OAUTH_RESPONSE_IS_NOT_JSON'])
    assert.equal(anon({ name: 'OperationProcessingError', code }), '[auth][error]', code)
  assert.equal(anon({ name: 'TypeError', code: 'ERR_INVALID_ARG_TYPE', message: '"client.client_id" must be a string' }), '[auth][error]', 'client_id mancante = configurazione')
})
test('security R12: id/codice della causa sanificati (niente righe iniettate, lunghezza limitata)', () => {
  const e = { type: 'CallbackRouteError', message: 'm', cause: { err: { code: 'X\n[auth][error] FINTO\u0007' + 'z'.repeat(500), message: 'ok' } } }
  const a = authLogArgs(e); const line = a.join(' ')
  assert.ok(!/[\n\u0000-\u001f\u007f]/.test(line), JSON.stringify(line)); assert.ok(line.length < 500, line.length)
  const p = authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: { code: 'P1001', name: 'PrismaClientInitializationError' + '\n[x]' } } })
  assert.ok(!/\n/.test(p.join(' ')) && /CallbackRouteError:P1001/.test(p[1]))
})

test('QA R3-1: causa operativa ANNIDATA (TypeError fetch failed -> cause ECONNRESET/UND_ERR/Prisma) distinta per codice; catena ciclica non blocca', () => {
  const wrap = (inner) => ({ type: 'CallbackRouteError', message: 'm', cause: { err: Object.assign(new TypeError('fetch failed'), { cause: inner }) } })
  const a = authLogArgs(wrap(Object.assign(new Error('x'), { code: 'ECONNRESET' })))
  const b = authLogArgs(wrap(Object.assign(new Error('x'), { code: 'UND_ERR_CONNECT_TIMEOUT' })))
  const p = authLogArgs(wrap(Object.assign(new Error('x'), { name: 'PrismaClientInitializationError', errorCode: 'P1001' })))
  assert.match(a[1], /CallbackRouteError:ECONNRESET/); assert.match(b[1], /CallbackRouteError:UND_ERR_CONNECT_TIMEOUT/); assert.match(p[1], /CallbackRouteError:P1001/)
  const { g } = mk()   // 10.000 "fetch failed" senza codice annidato non maschera né ECONNRESET né P1001 (chiavi diverse)
  for (let i = 0; i < 10_000; i++) g(authLogArgs(wrap(new Error('boh ' + i))))
  assert.equal(g(a), true); assert.equal(g(p), true)
  const cyc = new Error('c'); cyc.cause = cyc; assert.equal(authLogArgs({ type: 'CallbackRouteError', message: 'm', cause: { err: cyc } })[0], '[auth][error]')
})
test('security R3 (libreria reale oauth4webapi): INVALID_RESPONSE provocabili dal client senza `parameters` (nessun code, parametro duplicato) = anonimi; altri restano [auth]', async () => {
  const o = await import('oauth4webapi')
  const as = { issuer: 'https://idp.example', authorization_endpoint: 'https://idp.example/a', token_endpoint: 'https://idp.example/t' }; const client = { client_id: 'c' }
  const real = async (f) => { try { await f() } catch (e) { return new core.CallbackRouteError(e, { provider: 'google' }) } throw new Error('nessun errore') }
  const dup = await real(() => o.validateAuthResponse(as, client, new URLSearchParams('state=s&state=t'), 's'))
  const nocode = await real(async () => o.authorizationCodeGrantRequest(as, client, o.None(), o.validateAuthResponse(as, client, new URLSearchParams('state=s'), 's'), 'https://app.example/cb', 'verifier'))
  assert.equal(dup.cause.err.code, 'OAUTH_INVALID_RESPONSE'); assert.equal(nocode.cause.err.code, 'OAUTH_INVALID_RESPONSE')
  assert.ok(!(nocode.cause.err.cause && 'parameters' in nocode.cause.err.cause), 'premessa: senza parameters')
  assert.equal(authLogArgs(dup)[0], '[auth-anon][error]', dup.cause.err.message); assert.equal(authLogArgs(nocode)[0], '[auth-anon][error]', nocode.cause.err.message)
  const ope = (message) => ({ type: 'CallbackRouteError', message: 'm', cause: { err: Object.assign(new Error(message), { name: 'OperationProcessingError', code: 'OAUTH_INVALID_RESPONSE' }) } })
  for (const m of ['"response" body "access_token" property must be a string', 'no authorization code in "callbackParameters" extra', '"foo\nbar" parameter must be provided only once', 'JWT signature verification failed'])
    assert.equal(authLogArgs(ope(m))[0], '[auth][error]', m)
})
test('security kid (libreria reale @auth/core + jose): cookie JWE con kid sconosciuto = [auth-anon]; Error generico con altro messaggio o DB giù restano [auth]', async () => {
  const { decode } = await import('@auth/core/jwt'); const { EncryptJWT } = await import('jose')
  const tok = await new EncryptJWT({ a: 1 }).setProtectedHeader({ alg: 'dir', enc: 'A256GCM', kid: 'kid-sconosciuto' }).encrypt(new Uint8Array(32))
  let err; try { await decode({ token: tok, secret: 'segreto-di-test', salt: 'authjs.session-token' }) } catch (e) { err = e }
  assert.ok(err, 'premessa: decode deve fallire'); assert.equal(err.message, 'no matching decryption secret')
  assert.equal(authLogArgs(new core.JWTSessionError(err))[0], '[auth-anon][error]')
  assert.equal(authLogArgs(new core.JWTSessionError(new Error('no matching decryption secret: altro')))[0], '[auth][error]')
  assert.equal(authLogArgs(new core.JWTSessionError(new Error('qualcosa di rotto')))[0], '[auth][error]')
  assert.equal(authLogArgs(new core.CallbackRouteError(err, {}))[0], '[auth][error]', 'solo JWTSessionError')
})
test('security N2 (libreria reale oauth4webapi): state valido + code + id_token/token = UnsupportedOperationError "implicit and hybrid flows are not supported" provocabile dal client = anonimo; altri UNSUPPORTED_OPERATION restano [auth]', async () => {
  const o = await import('oauth4webapi')
  const as = { issuer: 'https://idp.example', authorization_endpoint: 'https://idp.example/a', token_endpoint: 'https://idp.example/t' }; const client = { client_id: 'c' }
  const real = (qs) => { try { o.validateAuthResponse(as, client, new URLSearchParams(qs), 's') } catch (e) { return new core.CallbackRouteError(e, { provider: 'google' }) } throw new Error('nessun errore') }
  for (const qs of ['state=s&code=a&id_token=y', 'state=s&code=a&token=y']) {
    const e = real(qs); assert.equal(e.cause.err.code, 'OAUTH_UNSUPPORTED_OPERATION', 'premessa'); assert.equal(e.cause.err.message, 'implicit and hybrid flows are not supported', 'premessa')
    assert.equal(authLogArgs(e)[0], '[auth-anon][error]', qs)
  }
  const unsup = (message) => ({ type: 'CallbackRouteError', message: 'm', cause: { err: Object.assign(new Error(message), { name: 'UnsupportedOperationError', code: 'OAUTH_UNSUPPORTED_OPERATION' }) } })
  for (const m of ['', 'implicit and hybrid flows are not supported ', 'DPoP is not supported', 'JWT signing algorithm not supported'])
    assert.equal(authLogArgs(unsup(m))[0], '[auth][error]', JSON.stringify(m))
  const { g } = mk()   // flood del caso client-provocabile non maschera una vera UNSUPPORTED_OPERATION di configurazione
  for (let i = 0; i < 10_000; i++) g(authLogArgs(real('state=s&code=a' + i + '&id_token=y')))
  assert.equal(g(authLogArgs(unsup('DPoP is not supported'))), true)
})
