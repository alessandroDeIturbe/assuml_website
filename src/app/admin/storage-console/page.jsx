import Link from 'next/link'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { adminSession } from '@/lib/adminguard'
import { storageConsoleTarget } from '@/lib/consolelink'
import { AdminHeader, btn, hintCls } from '@/components/admin/parts'

export const metadata = { title: 'Console dello storage — Admin ASSUML' }
export const dynamic = 'force-dynamic'

// Reindirizza alla console dello storage SOLO se la richiesta arriva dal Mac dove gira lo stack (letta a runtime, non pubblica).
// MinIO (STORAGE=minio): console ufficiale su 127.0.0.1:MINIO_CONSOLE_PORT, con login. Env non migrati: STORAGE_CONSOLE_URL (filer SeaweedFS).
export default async function StorageConsolePage() {
  await adminSession()
  const h = await headers()
  // x-forwarded-host lo imposta il Worker: se c'è conta lui (l'Host che arriva al proxy locale può essere di loopback anche da remoto)
  const raw = process.env.STORAGE === 'minio' && process.env.MINIO_CONSOLE_PORT ? `http://127.0.0.1:${process.env.MINIO_CONSOLE_PORT}/` : process.env.STORAGE_CONSOLE_URL
  const target = storageConsoleTarget(raw, h.get('x-forwarded-host') || h.get('host'), h.get('cf-connecting-ip'))
  if (target.url) redirect(target.url)
  return (
    <>
      <AdminHeader title="Console dello storage" />
      <div className="px-4 sm:px-8 py-8 space-y-4 max-w-[72ch] text-[15px]">
        {target.reason === 'remoto' ? (
          <>
            <p>La console dello storage è pubblicata solo sul Mac dove gira il sito, all'indirizzo 127.0.0.1. Da questo dispositivo non è raggiungibile: 127.0.0.1 indica sempre il dispositivo che stai usando, non il server.</p>
            <p>Aprila dal browser del Mac: Admin → Sistema → Console storage. L'accesso richiede le credenziali di amministratore dello storage, che si trovano nel file dell'ambiente sul Mac (deploy/env/).</p>
          </>
        ) : (
          <>
            <p>La console dello storage non è attiva in questo ambiente.</p>
            <p className={hintCls}>Con MinIO si attiva sul Mac del server impostando STORAGE=minio e MINIO_CONSOLE_PORT nel file dell'ambiente e riavviando lo stack; si entra con le credenziali di amministratore dello storage. Negli ambienti ancora su SeaweedFS servono STORAGE_CONSOLE_PORT e STORAGE_CONSOLE_URL (console senza password, da attivare solo quando serve).</p>
          </>
        )}
        <p>Per sfogliare e scaricare i file senza console usa la pagina Storage.</p>
        <Link href="/admin/storage" className={btn}>Vai a Storage</Link>
      </div>
    </>
  )
}
