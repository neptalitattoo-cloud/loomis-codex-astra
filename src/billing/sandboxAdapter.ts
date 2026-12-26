import { coinsText, offeringOf, packById, packs, startingCoins } from './catalog'
import { BillingError, type Movement, type MovementType, type SandboxAdapter } from './types'

export const sandboxKey = 'loomis.monedero.sandbox.v1'
/** Movimientos que se conservan. La repetición de un `requestId` se detecta entre ellos. */
const remembered = 50
/** Una generación espera 90 s como máximo. Pasado este tiempo, la reserva quedó huérfana. */
const abandoned = 5 * 60_000

type Book = { balance: number; ledger: Movement[] }
type Area = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const types: MovementType[] = ['compra_sandbox', 'gasto_ia', 'reembolso_error']
const blank = (): Book => ({ balance: startingCoins, ledger: [] })

function isMovement(value: unknown): value is Movement {
  const { type, requestId, coins, at, detail } = (value ?? {}) as Partial<Movement>
  return (
    types.includes(type as MovementType) &&
    typeof requestId === 'string' &&
    Number.isSafeInteger(coins) &&
    Number.isFinite(at) &&
    typeof detail === 'string'
  )
}

/** Unos datos dañados equivalen a un monedero nuevo: aquí nunca hay dinero real. */
function parse(raw: string | null): Book {
  try {
    const { balance, ledger } = JSON.parse(raw ?? 'null') as Book
    if (Number.isSafeInteger(balance) && balance >= 0 && Array.isArray(ledger))
      return { balance, ledger: ledger.filter(isMovement).slice(0, remembered) }
  } catch {
    // Sin datos o ilegibles.
  }
  return blank()
}

interface Options {
  storage?: () => Area
  now?: () => number
}

/**
 * Monedero de prueba para la web. Las compras son simuladas y no cobran nada.
 * Cada operación lee, cambia y escribe sin pausas, así que dos seguidas no se pisan.
 */
export function createSandboxAdapter({
  storage = () => localStorage,
  now = Date.now,
}: Options = {}): SandboxAdapter {
  const listeners = new Set<() => void>()
  let book = blank()
  /** Con el almacenamiento lleno o bloqueado, el monedero sigue en memoria. */
  let durable = true

  function read() {
    if (durable)
      try {
        book = parse(storage().getItem(sandboxKey))
      } catch {
        durable = false
      }
    return book
  }
  function write(next: Book) {
    book = next
    try {
      storage().setItem(sandboxKey, JSON.stringify(next))
      durable = true
    } catch {
      durable = false
    }
    for (const notify of listeners) notify()
  }
  const find = (requestId: string, type: MovementType) =>
    read().ledger.find((movement) => movement.requestId === requestId && movement.type === type)

  function record(movement: Omit<Movement, 'at'>): Movement {
    const { balance, ledger } = read()
    const entry = { ...movement, at: now() }
    write({ balance: balance + movement.coins, ledger: [entry, ...ledger].slice(0, remembered) })
    return entry
  }
  /** Cierra la reserva. Desde ese momento ya no se puede devolver. */
  function settle(requestId: string) {
    if (!find(requestId, 'gasto_ia')?.pending) return
    const { balance, ledger } = read()
    const settled = ledger.map((movement) =>
      movement.requestId === requestId ? { ...movement, pending: undefined } : movement,
    )
    write({ balance, ledger: settled })
  }
  function refund(requestId: string, detail: string) {
    const previous = find(requestId, 'reembolso_error')
    if (previous) return previous
    const spent = find(requestId, 'gasto_ia')
    if (!spent?.pending) return
    settle(requestId)
    return record({ type: 'reembolso_error', requestId, coins: -spent.coins, detail })
  }

  // Si la página se cerró a mitad de una generación, nadie devolvió esas monedas.
  for (const { requestId, pending, at } of read().ledger)
    if (pending && now() - at > abandoned) refund(requestId, 'Generación interrumpida')

  return {
    kind: 'sandbox',
    isDurable: () => durable,

    loadOfferings: async () => packs.map(offeringOf),

    async purchasePack(id, requestId) {
      const pack = packById(id)
      if (!pack) throw new BillingError('datos_no_validos', 'Ese paquete ya no está a la venta.')
      return (
        find(requestId, 'compra_sandbox') ??
        record({
          type: 'compra_sandbox',
          requestId,
          coins: pack.coins,
          detail: `Paquete ${pack.name}`,
        })
      )
    },

    // Las monedas se gastan, así que no se restauran. Todavía no hay compras permanentes.
    restorePurchases: async () => [],

    getBalance: async () => read().balance,

    async spendCoins({ requestId, coins, detail }) {
      if (!Number.isSafeInteger(coins) || coins <= 0)
        throw new BillingError('datos_no_validos', 'El coste del dibujo no es válido.')
      if (find(requestId, 'reembolso_error'))
        throw new BillingError(
          'solicitud_cerrada',
          'Ese dibujo se canceló y sus monedas ya se devolvieron. Vuelve a generarlo.',
        )
      const previous = find(requestId, 'gasto_ia')
      if (previous) return previous
      const { balance } = read()
      if (balance < coins)
        throw new BillingError(
          'saldo_insuficiente',
          `Necesitas ${coinsText(coins)} y tienes ${balance}.`,
        )
      return record({ type: 'gasto_ia', requestId, coins: -coins, detail, pending: true })
    },

    confirmSpend: async (requestId) => settle(requestId),

    refundCoins: async (requestId, detail) => refund(requestId, detail),

    getLedger: async () => read().ledger,

    subscribe(listener) {
      const elsewhere = ({ key }: StorageEvent) => {
        if (key === sandboxKey || key === null) listener()
      }
      listeners.add(listener)
      globalThis.addEventListener?.('storage', elsewhere)
      return () => {
        listeners.delete(listener)
        globalThis.removeEventListener?.('storage', elsewhere)
      }
    },

    async reset() {
      book = blank()
      try {
        storage().removeItem(sandboxKey)
      } catch {
        durable = false
      }
      for (const notify of listeners) notify()
    },
  }
}
