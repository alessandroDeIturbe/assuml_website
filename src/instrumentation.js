// Next.js instrumentation: all'avvio del server Node applica il tetto ai log (src/lib/logguard.js).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./lib/logguard')).installLogGuard()
}
