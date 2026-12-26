import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, PencilLine } from 'lucide-react'
import { coinsText, costs, qualities, startingCoins } from './billing'
import { context2d } from './canvas'
import { Coin } from './Coin'
import { Modal } from './Dialog'
import { construction, defaults, demoPoints, drawGuide } from './geometry'
import { guideCount } from './lessons'
import { isNativeApp } from './offline'
import type { OnboardingEnd } from './onboarding'
import { readPhoto } from './studio'

/** El retrato de la demo, con las mismas guías que dibuja el taller, una tras otra. */
function Construction() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let closed = false
    async function draw() {
      const photo = await readPhoto()
      const canvas = ref.current
      if (closed || !canvas) return
      canvas.width = photo.width
      canvas.height = photo.height
      const ctx = context2d(canvas)
      ctx.drawImage(photo, 0, 0)
      photo.width = photo.height = 0
      const shape = construction(demoPoints, defaults)
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      const next = (i: number) => {
        // Los tercios son líneas de medida: aquí solo distraen.
        if (i !== 4) drawGuide(ctx, shape, i, i < guideCount - 1 ? 0.8 : 1)
        if (i + 1 < guideCount) {
          if (still) next(i + 1)
          else timer = setTimeout(next, 420, i + 1)
        }
      }
      next(0)
    }
    // Sin la foto, el texto de la bienvenida se basta solo.
    draw().catch(() => {})
    return () => {
      closed = true
      clearTimeout(timer)
    }
  }, [])
  return <canvas ref={ref} width="4" height="5" aria-hidden="true" />
}

/** Una hoja a medio dibujar: la esfera encajada, la mandíbula y el primer sombreado. */
function Practice() {
  return (
    <div className="welcome-sheet" aria-hidden="true">
      <svg viewBox="0 0 320 300" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="#ff8959" strokeWidth="1.6">
          <circle cx="146" cy="118" r="78" />
          <path d="M70 108c44 22 108 23 152 2" strokeDasharray="5 5" />
          <path d="M150 40c-27 44-28 116-2 158" strokeDasharray="5 5" />
        </g>
        <g stroke="#2a2728" className="welcome-ink">
          <path strokeWidth="3.4" d="M75 96c8-40 42-64 78-61 40 3 70 31 73 70 1 16-1 25-6 37" />
          <path strokeWidth="4.2" d="M73 104c-1 26 5 45 9 66 5 26 24 53 46 66 12 7 27 5 38-4" />
          <path strokeWidth="3" d="M166 232c18-14 35-33 44-56 5-12 7-21 10-34" />
          <path strokeWidth="2.6" d="M90 122c8-6 21-7 30-2M91 131c9-5 19-5 27 1M140 122c9-7 24-8 35-2" />
          <path strokeWidth="2.4" d="M141 133c10-7 21-7 31 1M127 128c-3 15-8 26-11 38 5 5 12 6 19 3" />
          <path strokeWidth="2.8" d="M108 193c9-4 14-4 20-1 8-3 15-3 25 2-13 8-31 9-45-1Z" />
        </g>
        <path
          className="welcome-shade"
          stroke="#2a2728"
          strokeOpacity=".5"
          strokeWidth="2"
          d="m178 150 26-22m-28 36 34-28m-38 44 40-34m-44 50 41-35m-50 53 45-39m-56 56 47-41m-60 58 46-40"
        />
        <g className="welcome-pen">
          <path
            d="m213 213 13-21 62-62 11 11-62 62-24 10Z"
            fill="#f3f1ed"
            stroke="#1d1e20"
            strokeWidth="2"
          />
          <path d="m213 213 13-21 11 11-24 10Z" fill="#d9cfc4" stroke="#1d1e20" strokeWidth="2" />
          <path d="m213 213 5-8 4 4-9 4Z" fill="#1d1e20" />
        </g>
      </svg>
      <span className="welcome-chip">
        <Check />
        Guardado automático
      </span>
    </div>
  )
}

function Prices() {
  return (
    <div className="welcome-prices">
      <div>
        <p>
          <PencilLine />
          <strong>En tu dispositivo</strong>
          <b>Siempre gratis</b>
        </p>
        <ul>
          {['Guías Loomis', 'Grafito local', 'Práctica', 'Capas para Procreate'].map((feature) => (
            <li key={feature}>
              <Check />
              {feature}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p>
          <Coin />
          <strong>Acabado con IA</strong>
          <b>Opcional</b>
        </p>
        <ul>
          {qualities.map((quality) => (
            <li key={quality}>
              <Coin />
              {quality}: {coinsText(costs[quality])}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

const pages: { art: ReactNode; title: string; text: string; note?: string }[] = [
  {
    art: <Construction />,
    title: 'De tu foto al retrato, paso a paso',
    text: 'Construye el rostro con el método Loomis en diez pasos, de la esfera del cráneo al acabado a lápiz. Es gratis, funciona sin conexión y tu foto no sale del dispositivo.',
  },
  {
    art: <Practice />,
    title: 'Practica encima con tu lápiz',
    text: 'Dibuja con el Apple Pencil, el dedo o el ratón. Con el Pencil, el trazo responde a la presión y la app ignora la palma. Tu trabajo se guarda solo.',
  },
  {
    art: <Prices />,
    title: 'La IA es opcional',
    text: `Si quieres otro acabado, la IA se paga con monedas. Empiezas con ${startingCoins} y no las necesitas para aprender ni para exportar.`,
    note:
      'La IA es solo para mayores de 18 años.' +
      (isNativeApp() ? '' : ' En esta versión web, las compras son simuladas.'),
  },
]

export function Welcome({ close }: { close: (end: OnboardingEnd) => void }) {
  const [page, setPage] = useState(0)
  const content = useRef<HTMLDivElement>(null)
  const advance = useRef<HTMLButtonElement>(null)
  const swipe = useRef<number | undefined>(undefined)
  const { art, title, text, note } = pages[page]
  const last = page === pages.length - 1
  const move = (by: number) => setPage(Math.min(pages.length - 1, Math.max(0, page + by)))

  // El foco entra en la bienvenida, sin resaltar un botón que nadie ha tocado todavía.
  useLayoutEffect(() => content.current?.focus(), [])
  function back() {
    // «Atrás» desaparece en la primera pantalla. El foco no puede quedarse en él.
    if (page === 1) advance.current?.focus()
    move(-1)
  }

  return (
    <Modal label="Bienvenida al taller" className="welcome" dismiss={() => close('saltado')} firm>
      <div
        ref={content}
        className="welcome-content"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1)
          if (e.key === 'ArrowLeft') back()
        }}
        onPointerDown={(e) => (swipe.current = e.clientX)}
        onPointerUp={(e) => {
          const distance = e.clientX - (swipe.current ?? e.clientX)
          swipe.current = undefined
          if (distance < -60) move(1)
          else if (distance > 60) back()
        }}
      >
        <div className="welcome-top">
          <div
            className="welcome-dots"
            role="img"
            aria-label={`Pantalla ${page + 1} de ${pages.length}`}
          >
            {pages.map((_, i) => (
              <i key={i} className={i === page ? 'current' : ''} />
            ))}
          </div>
          <button className="welcome-skip" onClick={() => close('saltado')}>
            Saltar
          </button>
        </div>
        {/* La región no se recrea: solo cambia su contenido y el lector lo anuncia. */}
        <div className="welcome-page" aria-live="polite">
          <div className="welcome-art" key={page}>
            {art}
          </div>
          <div className="welcome-text">
            <h2>{title}</h2>
            <p>{text}</p>
            {note && <p className="welcome-note">{note}</p>}
          </div>
        </div>
        <div className="welcome-actions">
          {page > 0 && (
            <button className="secondary" onClick={back}>
              <ChevronLeft />
              Atrás
            </button>
          )}
          <button
            ref={advance}
            className="primary"
            onClick={() => (last ? close('completado') : move(1))}
          >
            {last ? 'Empezar a dibujar' : 'Siguiente'}
            {!last && <ChevronRight />}
          </button>
        </div>
      </div>
    </Modal>
  )
}
