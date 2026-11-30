'use client'
import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/contexts/LanguageContext'

const MAX = 10 * 1024 * 1024
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// Invio della ricevuta TWINT/bonifico per un ordine (POST multipart, il server controlla tipo, contenuto e stato). Poi ricarica la pagina.
export default function ReceiptUpload({ orderId }) {
  const { t } = useLang()
  const router = useRouter()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    const f = input.current?.files?.[0]
    if (!f) { setError(t('shop.receiptMissing')); input.current?.focus(); return }
    if (f.size > MAX) { setError(t('shop.receiptTooBig')); return }
    setBusy(true)
    setError('')
    const fd = new FormData()
    fd.set('receipt', f)
    const res = await fetch(`/api/shop/orders/${encodeURIComponent(orderId)}/receipt`, { method: 'POST', body: fd }).catch(() => null)
    const data = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res || !res.ok) { setError(res ? data.error ?? t('shop.errServer') : t('shop.errNetwork')); return }
    router.refresh()
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 border-2 border-neutral-900 dark:border-white p-4">
      <label htmlFor="rc-file" className="block font-semibold">{t('shop.receipt')}</label>
      <p id="rc-hint" className="text-sm">{t('shop.receiptHint')}</p>
      <input ref={input} id="rc-file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"
        aria-describedby={error ? 'rc-hint rc-err' : 'rc-hint'} aria-invalid={error ? true : undefined}
        className={`block w-full text-sm file:mr-3 file:min-h-11 file:border-0 file:px-4 file:bg-neutral-900 file:text-white dark:file:bg-white dark:file:text-neutral-900 ${focus}`} />
      {error && <p id="rc-err" role="alert" className="text-sm font-semibold text-ink-red dark:text-brand-red">{error}</p>}
      <button type="submit" disabled={busy} className={`min-h-11 px-5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-semibold disabled:opacity-40 ${focus}`}>{busy ? t('shop.uploading') : t('shop.upload')}</button>
    </form>
  )
}
