import { useEffect, useState } from 'react'
import { FlaskConical, RotateCcw } from 'lucide-react'
import {
  BillingError,
  coinsText,
  costs,
  isSandbox,
  newRequestId,
  startingCoins,
  type BillingAdapter,
  type Movement,
  type Offering,
  type PackId,
} from './billing'
import { Coin } from './Coin'
import { Preview } from './Controls'
import { Dialog } from './Dialog'
import type { Wallet } from './useWallet'

/** Cada paquete lleva el dibujo de una etapa del recorrido, de la esfera a los rasgos. */
const stages: Record<PackId, number> = { sketch_8: 0, studio_25: 1, atelier_60: 3, master_150: 5 }

const when = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

function describe({ type, detail, pending }: Movement) {
  if (type === 'compra_sandbox') return `Compra simulada · ${detail}`
  if (type === 'reembolso_error') return `Reembolso · ${detail}`
  return pending ? `${detail} · En curso` : detail
}

interface Props {
  billing: BillingAdapter
  wallet: Wallet
  close: () => void
}

export function ShopDialog({ billing, wallet, close }: Props) {
  const { balance = 0, ledger } = wallet
  const sandbox = isSandbox(billing) ? billing : undefined
  const [offerings, setOfferings] = useState<Offering[]>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    billing
      .loadOfferings()
      .then((list) => current && setOfferings(list))
      .catch(() => current && setOfferings([]))
    return () => {
      current = false
    }
  }, [billing])

  /** Una sola operación a la vez: dos toques seguidos no compran dos paquetes. */
  async function run(work: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      setMessage(await work())
    } catch (e) {
      setError(
        e instanceof BillingError
          ? e.message
          : 'No se pudo conectar con la tienda. No se ha cobrado nada: inténtalo de nuevo.',
      )
    } finally {
      setBusy(false)
    }
  }
  const buy = ({ pack }: Offering) =>
    run(async () => {
      const { coins } = await billing.purchasePack(pack.id, newRequestId())
      return `Compra simulada: ${coinsText(coins)} más. No se ha cobrado nada.`
    })
  const restore = () =>
    run(async () => {
      const restored = await billing.restorePurchases()
      return restored.length
        ? `Compras restauradas: ${restored.join(', ')}.`
        : 'No hay compras que restaurar. Las monedas son consumibles y, en las tiendas, el saldo se vinculará a tu identificador en el servidor. Este botón servirá para compras permanentes, como un futuro Taller Pro.'
    })

  return (
    <Dialog title="Tienda de monedas" className="shop" close={close}>
      {sandbox && (
        <p className="shop-sandbox">
          <FlaskConical />
          Modo sandbox (web): compras simuladas sin cobro real.
        </p>
      )}
      <div className="shop-balance">
        <Coin />
        <p>
          <span>Tu saldo</span>
          <strong data-testid="saldo">{coinsText(balance)}</strong>
        </p>
        <ul>
          <li>Modo local: siempre gratis</li>
          <li>
            IA 2K: {coinsText(costs['2K'])} · IA 4K: {coinsText(costs['4K'])}
          </li>
          <li>{coinsText(startingCoins)} incluidas al instalar</li>
        </ul>
      </div>
      {offerings?.length === 0 && (
        <p className="warning">La tienda de monedas aún no está disponible en esta versión.</p>
      )}
      <div className="shop-packs">
        {offerings?.map((offering) => {
          const { pack, price, perCoin } = offering
          return (
            <button
              key={pack.id}
              className={'pack' + (pack.recommended ? ' recommended' : '')}
              aria-label={
                `Comprar ${pack.name}: ${coinsText(pack.coins)} por ${price}, ` +
                `unos ${perCoin} por moneda` +
                (pack.badge ? `. ${pack.badge}` : '')
              }
              aria-disabled={busy}
              onClick={() => void buy(offering)}
            >
              <span className="pack-art">
                <Preview i={stages[pack.id]} />
              </span>
              <span className="pack-name">
                <strong>
                  {pack.name}
                  {pack.badge && <em>{pack.badge}</em>}
                </strong>
                <span>
                  {coinsText(pack.coins)}
                  <small>≈ {perCoin}/moneda</small>
                </span>
              </span>
              <span className="pack-price">{price}</span>
            </button>
          )
        })}
      </div>
      <div className="shop-message">
        <p role="status">{message}</p>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
      </div>
      {sandbox && balance > 0 && !sandbox.isDurable() && (
        <p className="warning">
          Este navegador no permite guardar el saldo de prueba. Se perderá al cerrar la página.
        </p>
      )}
      <button className="secondary wide" onClick={() => void restore()}>
        Restaurar compras
      </button>
      <details className="shop-history">
        <summary>Movimientos recientes</summary>
        {ledger.length ? (
          <ul>
            {ledger.slice(0, 20).map((movement) => (
              <li key={movement.requestId + movement.type}>
                <span>
                  {describe(movement)}
                  <small>{when.format(movement.at)}</small>
                </span>
                <b className={movement.coins > 0 ? 'gain' : ''}>
                  {movement.coins > 0 ? '+' : '−'}
                  {Math.abs(movement.coins)}
                </b>
              </li>
            ))}
          </ul>
        ) : (
          <p>Aún no hay movimientos.</p>
        )}
        {sandbox && (
          <button
            className="secondary"
            disabled={!ledger.length && !balance}
            onClick={() =>
              void run(async () => {
                await sandbox.reset()
                return 'Saldo de prueba reiniciado a 0 monedas.'
              })
            }
          >
            <RotateCcw />
            Reiniciar saldo de prueba
          </button>
        )}
      </details>
      <p className="small-text">
        Precios orientativos con IVA. Las monedas no caducan y solo sirven para los dibujos con IA, que
        son para mayores de 18 años.
      </p>
    </Dialog>
  )
}
