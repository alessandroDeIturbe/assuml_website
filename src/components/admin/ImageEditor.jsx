'use client'
// Editor foto completo dell'admin: Filerobot Image Editor 4.9.1 (MIT), scaricato solo quando un admin lo apre (mai nelle pagine pubbliche).
// useBackendTranslations={false}: senza, Filerobot scarica traduzioni da ultrafast.io e invia testi a wordplex.io. I testi italiani sono qui.
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import Konva from 'konva'
import { btn } from '@/components/admin/parts'

const Filerobot = dynamic(() => import('react-filerobot-image-editor'), { ssr: false, loading: () => <p className="p-6 text-[15px] text-neutral-900">Caricamento dell'editor…</p> })

// Ritaglio libero (V6). Filerobot 4.9.1 passa al riquadro di ritaglio keepRatio={!custom || !ellipse}, cioè sempre true
// (lib/components/Layers/TransformersLayer/CropTransformer.js), e senza formato scelto mostra solo le maniglie d'angolo:
// il ritaglio resta bloccato sulle proporzioni della foto. keepRatio falso per tutti i Transformer di Konva: i formati fissi
// (Originale, 1:1, 4:5, 16:9) restano esatti perché li impone boundBoxFunc di Filerobot; Shift tiene le proporzioni a mano.
// ponytail: patch sul prototipo di Konva (unica copia, 9.3.6); da rivedere se si aggiorna Filerobot o Konva.
if (!Konva.Transformer.prototype.__assumlFreeCrop) {
  const keep = Konva.Transformer.prototype.keepRatio
  Konva.Transformer.prototype.keepRatio = function (v) { return arguments.length ? keep.call(this, v) : false }
  Konva.Transformer.prototype.__assumlFreeCrop = true
}

const IT = {
  save: 'Usa questa foto', saveAs: 'Salva come', back: 'Indietro', loading: 'Caricamento…', cancel: 'Annulla', apply: 'Applica', warning: 'Attenzione', confirm: 'Conferma',
  resetOperations: 'Annulla tutte le modifiche', changesLoseWarningHint: 'Le modifiche fatte finora si perdono. Continuare?',
  discardChangesWarningHint: "Se chiudi, l'ultima modifica non viene salvata.", discardChanges: 'Scarta le modifiche',
  undoTitle: "Annulla l'ultima operazione", redoTitle: 'Ripeti', showImageTitle: "Mostra l'originale", zoomInTitle: 'Ingrandisci', zoomOutTitle: 'Riduci', toggleZoomMenuTitle: 'Zoom',
  actualSize: 'Dimensione reale (100%)', fitSize: 'Adatta alla finestra', tabsMenu: 'Menu',
  adjustTab: 'Ritaglia e ruota', finetuneTab: 'Regola', filtersTab: 'Filtri', watermarkTab: 'Filigrana', annotateTabLabel: 'Annota', resizeTab: 'Dimensioni', resize: 'Dimensioni',
  cropTool: 'Ritaglia', original: 'Originale', custom: 'Libero', square: 'Quadrato', landscape: 'Orizzontale', portrait: 'Verticale', portrait45: 'Ritratto (comitato)', poster: 'Locandina A4', ellipse: 'Ellisse',
  cropItemNoEffect: 'Anteprima non disponibile per questo formato',
  rotateTool: 'Ruota', flipX: 'Specchia in orizzontale', flipY: 'Specchia in verticale', unFlipX: 'Togli lo specchio orizzontale', unFlipY: 'Togli lo specchio verticale',
  brightnessTool: 'Luminosità', contrastTool: 'Contrasto', hsvTool: 'Tonalità e saturazione', hue: 'Tonalità', brightness: 'Luminosità', saturation: 'Saturazione', value: 'Valore',
  warmthTool: 'Temperatura', blurTool: 'Sfocatura', blur: 'Sfocatura', textTool: 'Testo', penTool: 'Penna', lineTool: 'Linea', arrowTool: 'Freccia', rectangleTool: 'Rettangolo', ellipseTool: 'Ellisse', polygonTool: 'Poligono',
  imageTool: 'Immagine', addImage: '+ Aggiungi immagine', uploadImage: 'Carica immagine', addImageTitle: "Scegli l'immagine da aggiungere…", importing: 'Importazione…', fromGallery: 'Dalla galleria',
  addWatermark: '+ Aggiungi filigrana', addTextWatermark: '+ Filigrana di testo', addWatermarkTitle: 'Scegli il tipo di filigrana', uploadWatermark: 'Carica un logo', addWatermarkAsText: 'Aggiungi come testo',
  sides: 'Lati', cornerRadius: 'Arrotondamento', stroke: 'Contorno', opacity: 'Opacità', transparency: 'Trasparenza', shadow: 'Ombra', size: 'Dimensione', fontFamily: 'Carattere',
  textAlignment: 'Allineamento', textSpacings: 'Spaziature', letterSpacing: 'Spaziatura lettere', lineHeight: 'Interlinea', padding: 'Margine', paddings: 'Margini', position: 'Posizione', horizontal: 'Orizzontale', vertical: 'Verticale',
  width: 'Larghezza', height: 'Altezza', resizeWidthTitle: 'Larghezza in pixel', resizeHeightTitle: 'Altezza in pixel', toggleRatioLockTitle: 'Blocca le proporzioni', resetSize: 'Dimensioni originali',
  imageDimensionsHoverTitle: 'Dimensioni della foto salvata', cropSizeLowerThanResizedWarning: 'Il ritaglio è più piccolo delle dimensioni scelte: la qualità può calare.',
  invalidImageError: 'Foto non valida.', mutualizedFailedToLoadImg: 'Impossibile aprire la foto.', uploadImageError: "Errore nel caricamento dell'immagine.", isNotImage: "non è un'immagine", areNotImages: 'non sono immagini',
}
// si aggiungono ai formati predefiniti di Filerobot (Libero, Originale, 16:9, 9:16, Ellisse)
const PRESETS = [
  { titleKey: 'square', descriptionKey: '1:1', ratio: 1 },
  { titleKey: 'portrait45', descriptionKey: '4:5', ratio: 4 / 5 },
  { titleKey: 'poster', descriptionKey: '1:1,41', ratio: 1 / Math.SQRT2 },
]
// Tema nello stile del sito (DESIGN.md): inchiostro come accento, carta, acido per lo stato attivo (testo nero sopra), angoli vivi
const THEME = {
  palette: {
    'accent-primary': '#0A0A0A', 'accent-primary-hover': '#262626', 'accent-primary-active': '#0A0A0A', 'accent-stateless': '#0A0A0A',
    'btn-primary-text': '#0A0A0A', 'btn-secondary-text': '#0A0A0A',
    'bg-primary': '#FFFFFF', 'bg-secondary': '#F5F5F5', 'bg-stateless': '#FFFFFF', 'bg-primary-active': '#AAFF00', 'bg-hover': '#F5F5F5', 'bg-active': '#AAFF00',
    'txt-primary': '#0A0A0A', 'txt-secondary': '#6B6B6B', 'txt-placeholder': '#6B6B6B',
    'icon-primary': '#0A0A0A', 'icons-primary': '#0A0A0A', 'icons-secondary': '#6B6B6B', 'icons-primary-hover': '#0A0A0A',
    'borders-primary': '#0A0A0A', 'borders-secondary': '#E0E0E0', 'borders-strong': '#0A0A0A', 'borders-button': '#0A0A0A', 'borders-item': '#E0E0E0',
    'link-primary': '#0A0A0A', 'link-hover': '#0A0A0A', 'link-active': '#0A0A0A',
    'access-primary': '#FFFFFF', 'light-shadow': 'rgba(0, 0, 0, 0)',
  },
  typography: { fontFamily: 'var(--font-sans), Arial, sans-serif' },
  shape: { borderRadius: { sm: '0px', md: '0px', lg: '0px' } },
}
// Ritocchi che il tema non raggiunge: filetti da 2px, niente ombre né angoli tondi, titoli delle schede in Archivo
const CSS = `
.FIE_root, .FIE_root *, #SfxPopper, #SfxPopper * { border-radius: 0 !important; box-shadow: none !important; }
.FIE_topbar { border-bottom: 2px solid #0A0A0A; }
.FIE_tabs { border-right: 2px solid #0A0A0A; }
.FIE_tools-bar-wrapper { border-top: 2px solid #0A0A0A; }
.FIE_tab-label { font-family: var(--font-display), Arial, sans-serif; font-weight: 800; }
.FIE_topbar-save-button { min-height: 44px; border: 2px solid #0A0A0A !important; background: #FF4D4D !important; font-weight: 600; }
.FIE_topbar-save-button, .FIE_topbar-save-button * { color: #0A0A0A !important; }
#SfxPopper .SfxMenu-root { border: 2px solid #0A0A0A; }
`

// source: URL della foto (blob: per un file appena scelto, /api/img/... per una già caricata). onDone(canvas) con la foto modificata.
export default function ImageEditor({ source, onDone, onClose, title = 'Modifica foto' }) {
  const ref = useRef(null)
  // Filerobot 4.9.1: al primo render la tela non è misurata e il ritaglio iniziale prende le misure dell'immagine non ingrandita;
  // per le foto più piccole della tela resta un angolo in alto a sinistra. Per 2 s dall'apertura: se il ritaglio è più piccolo
  // dell'immagine mostrata e l'utente non ha ancora toccato nulla (nessun annulla), torna a tutta l'immagine (null).
  const updateState = useRef(null)
  useEffect(() => {
    const whole = (s) => {
      const c = s.adjustments?.crop, d = s.shownImageDimensions ?? {}
      return s.initialCanvasWidth && !s.hasUndo && c?.width && c.width < d.width - 1 && c.height < d.height - 1 ? { adjustments: { crop: { width: null, height: null, x: 0, y: 0 } } } : null
    }
    let raf = 0, frames = 0
    const tick = () => { updateState.current?.(whole); if (++frames < 120) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  // figli di body prima che Filerobot crei il contenitore dei suoi menu: solo questi diventano inert
  const [before] = useState(() => [...document.body.children])
  // chi ha aperto l'editor (pulsante o campo file): riceve di nuovo il focus alla chiusura
  const [opener] = useState(() => document.activeElement)
  // famiglie vere dei font del sito (next/font le rinomina): servono a Konva per il testo disegnato sulla foto
  const [fonts] = useState(() => {
    const cs = getComputedStyle(document.body)
    return { sans: cs.getPropertyValue('--font-sans').trim() || 'Arial', display: cs.getPropertyValue('--font-display').trim() || 'Arial' }
  })
  useEffect(() => {
    const d = ref.current
    // non modale: i menu di Filerobot vanno in un portale su body e un dialog modale (top layer) li coprirebbe
    if (d && !d.open) d.show()
    // dialog non modale: il resto della pagina diventa inert così Tab non finisce sotto l'editor
    const off = []
    for (let n = d; n && n !== document.body; n = n.parentElement) {
      for (const s of n.parentElement?.children ?? []) {
        if (s === n || s.inert || s.id === 'SfxPopper' || (n.parentElement === document.body && !before.includes(s))) continue
        s.inert = true
        off.push(s)
      }
    }
    // Esc anche con il focus su body (dopo un clic nei menu di Filerobot, che stanno fuori dal dialog)
    const esc = (e) => { if (e.key !== 'Escape' || e.target?.closest?.('input, textarea, select, [contenteditable="true"]') || [...document.querySelectorAll('#SfxPopper .SfxMenu-root')].some(m => m.getBoundingClientRect().height > 0)) return; e.preventDefault(); onClose() }
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('keydown', esc)
      off.forEach(s => { s.inert = false })
      d?.close?.()
      if (opener?.isConnected) opener.focus?.()
    }
  }, [before, opener])
  return (
    <dialog ref={ref} aria-label={title} aria-modal="true"
      className="fixed inset-0 z-[1000] m-0 p-0 w-screen max-w-none h-[100dvh] max-h-none bg-white text-neutral-900">
      <style>{CSS}</style>
      <div className="h-14 px-4 flex items-center justify-between gap-3 border-b-2 border-neutral-900">
        <p className="font-display font-extrabold text-lg">{title}</p>
        <button type="button" onClick={onClose} className={btn}>Chiudi senza salvare</button>
      </div>
      <div className="h-[calc(100dvh-3.5rem)]">
        <Filerobot
          source={source}
          useBackendTranslations={false}
          language="en"
          translations={IT}
          tabsIds={['Adjust', 'Finetune', 'Filters', 'Annotate', 'Watermark', 'Resize']}
          defaultTabId="Adjust"
          defaultToolId="Crop"
          Crop={{ presetsItems: PRESETS, autoResize: false, ratio: 'custom', ratioTitleKey: 'custom' }}
          Rotate={{ angle: 90, componentType: 'buttons' }}
          annotationsCommon={{ fill: '#FF4D4D', stroke: '#0A0A0A' }}
          Text={{ text: 'Testo', fontFamily: fonts.display, fonts: [{ label: 'Archivo', value: fonts.display }, { label: 'Work Sans', value: fonts.sans }, { label: 'Arial', value: 'Arial' }] }}
          Rect={{ cornerRadius: 0 }}
          theme={THEME}
          savingPixelRatio={1}
          previewPixelRatio={1}
          defaultSavedImageType="jpeg"
          defaultSavedImageQuality={0.92}
          onBeforeSave={() => false}
          onSave={(img) => { if (img?.imageCanvas) onDone(img.imageCanvas) }}
          onClose={onClose}
          observePluginContainerSize
          updateStateFnRef={updateState}
        />
      </div>
    </dialog>
  )
}
