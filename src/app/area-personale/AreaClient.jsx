'use client'
import { useState } from 'react'
import { useLang } from '@/contexts/LanguageContext'
import { dateLocale } from '@/lib/i18n.mjs'
import Link          from 'next/link'

const STATUS_LABEL = {
  PENDING_APPROVAL: { label: 'area.statusPending',  color: '#D4AF37' },
  APPROVED:         { label: 'area.statusApproved',      color: '#AAFF00' },
  REJECTED:         { label: 'area.statusRejected',      color: '#FF4D4D' },
}
const PURCHASE_STATUS = {
  ACTIVE:           { label: 'area.purchaseActive',      color: '#AAFF00' },
  PENDING_APPROVAL: { label: 'area.purchaseVerify',   color: '#D4AF37' },
  PENDING_RECEIPT:  { label: 'area.purchaseReceipt',  color: '#FF4D4D' },
}

export default function AreaClient({ user, myNotes, myPurchases }) {
  const { t, lang } = useLang()
  const [payInfo,   setPayInfo]   = useState(user?.paymentInfo ?? '')
  const [saving,    setSaving]    = useState(false)
  const [saveOk,    setSaveOk]    = useState(false)

  async function savePaymentInfo(e) {
    e.preventDefault()
    setSaving(true)
    const res = await fetch('/api/user/payment-info', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ paymentInfo: payInfo }),
    })
    setSaving(false)
    if (res.ok) { setSaveOk(true); setTimeout(() => setSaveOk(false), 2500) }
  }

  return (
    <div className="max-w-5xl mx-auto px-6">

      {/* Header profilo */}
      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-6">
        {user?.image ? (
          <img src={user.image} alt={t('area.avatar')} referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover border border-neutral-200 dark:border-neutral-700"
            onError={e => { e.currentTarget.style.display='none' }} />
        ) : (
          <div className="w-16 h-16 rounded-full bg-neutral-900 dark:bg-white flex items-center justify-center text-2xl font-black text-white dark:text-neutral-900">
            {user?.name?.[0]?.toUpperCase() ?? '?'}
          </div>
        )}
        <div>
          <h1 className="font-bold text-2xl text-neutral-900 dark:text-white">{user?.name ?? t('area.user')}</h1>
          <p className="text-sm font-mono text-neutral-600 dark:text-neutral-400">{user?.email}</p>
        </div>
      </section>

      {/* Coordinate di pagamento P2P */}
      <section className="py-12 border-b border-neutral-200 dark:border-neutral-800">
        <h2 className="font-bold text-xl text-neutral-900 dark:text-white mb-2">{t('area.payTitle')}</h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6 max-w-lg">
          {t('area.payIntro')}
        </p>
        <form onSubmit={savePaymentInfo} className="space-y-3 max-w-lg">
          <textarea
            rows={3}
            value={payInfo}
            onChange={e => setPayInfo(e.target.value)}
            placeholder={t('area.payPlaceholder')}
            className="w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-2 text-sm font-mono focus:outline-none focus:border-neutral-900 dark:focus:border-white transition resize-none"
          />
          {saveOk && <p className="text-[#AAFF00] text-xs font-mono">{t('area.paySaved')}</p>}
          <button type="submit" disabled={saving}
            className="px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40">
            {saving ? t('area.paySaving') : t('area.paySave')}
          </button>
        </form>
      </section>

      {/* Appunti caricati */}
      <section className="py-12 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between mb-8">
          <h2 className="font-bold text-xl text-neutral-900 dark:text-white">{t('area.notesTitle')}</h2>
          <Link href="/appunti/upload" className="text-xs font-mono underline underline-offset-4 hover:text-[#FF4D4D] transition">
            {t('area.uploadNew')}
          </Link>
        </div>
        {myNotes.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400 font-mono">{t('area.noNotes')}</p>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {myNotes.map(n => {
              const s = STATUS_LABEL[n.status] ?? { label: n.status, color: '#888' }
              return (
                <div key={n.id} className="py-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-neutral-900 dark:text-white">{n.title}</p>
                    <p className="text-xs font-mono text-neutral-600 dark:text-neutral-400 mt-0.5">
                      {new Date(n.createdAt).toLocaleDateString(dateLocale(lang))} ·{' '}
                      {n.price === 0 ? t('area.free') : `${n.price} ${n.currency}`}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 border shrink-0"
                    style={{ color: s.color, borderColor: s.color + '55' }}>
                    {t(s.label)}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Acquisti */}
      <section className="py-12">
        <h2 className="font-bold text-xl text-neutral-900 dark:text-white mb-8">{t('area.purchasesTitle')}</h2>
        {myPurchases.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400 font-mono">{t('area.noPurchases')}</p>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {myPurchases.map(p => {
              const ps = PURCHASE_STATUS[p.purchaseStatus] ?? { label: p.purchaseStatus, color: '#888' }
              // ricevuta rifiutata dall'admin: stato PENDING_RECEIPT con il motivo dell'ultimo rifiuto
              const rejected = p.purchaseStatus === 'PENDING_RECEIPT' && !!p.rejectReason
              return (
                <div key={p.id} className="py-5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-white">{p.note.title}</p>
                    <span className="text-[11px] font-mono px-2 py-0.5 border mt-1 inline-block"
                      style={{ color: ps.color, borderColor: ps.color + '55' }}>
                      {t(rejected ? 'area.purchaseRejected' : ps.label)}
                    </span>
                    {rejected && <p className="mt-2 text-sm text-neutral-900 dark:text-white break-words">{t('area.purchaseRejectedWhy', { reason: p.rejectReason })}</p>}
                  </div>
                  {p.purchaseStatus === 'PENDING_RECEIPT' && (
                    <Link href="/appunti"
                      className="text-xs font-mono underline underline-offset-4 hover:text-[#00CFCF] transition shrink-0">
                      {t('area.newReceipt')}
                    </Link>
                  )}
                  {p.purchaseStatus === 'ACTIVE' && (
                    <Link href={`/appunti/${p.note.id}`}
                      className="text-xs font-mono underline underline-offset-4 hover:text-[#00CFCF] transition shrink-0">
                      {t('area.read')}
                    </Link>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
