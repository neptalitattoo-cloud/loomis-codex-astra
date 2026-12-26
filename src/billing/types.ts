/** Identificadores provisionales de producto en App Store Connect y Play Console. */
export type PackId = 'sketch_8' | 'studio_25' | 'atelier_60' | 'master_150'

export interface CoinPack {
  id: PackId
  name: string
  coins: number
  /** Precio orientativo con IVA, en céntimos de euro. Las tiendas fijan el definitivo. */
  cents: number
  /** Etiqueta que orienta la elección. */
  badge?: string
  /** El que se destaca en la tienda. */
  recommended?: boolean
}

/** Paquete con los textos de precio que se muestran. En las tiendas llegan ya localizados. */
export interface Offering {
  pack: CoinPack
  price: string
  /** Precio aproximado de cada moneda. */
  perCoin: string
}

export type MovementType = 'compra_sandbox' | 'gasto_ia' | 'reembolso_error'

export interface Movement {
  type: MovementType
  /** Une una compra, un gasto o su reembolso con la operación que lo originó. */
  requestId: string
  /** Con signo: las compras y los reembolsos suman; los gastos restan. */
  coins: number
  /** Momento, en milisegundos. */
  at: number
  detail: string
  /** Gasto reservado cuya generación aún no ha terminado. */
  pending?: boolean
}

export interface Charge {
  requestId: string
  coins: number
  detail: string
}

export type BillingErrorCode =
  | 'saldo_insuficiente'
  /** La solicitud ya se cerró con un reembolso y no puede volver a cobrarse. */
  | 'solicitud_cerrada'
  | 'datos_no_validos'
  /** La devolución falló. El mensaje incluye el identificador para reclamarla. */
  | 'reembolso_pendiente'
  | 'no_disponible'

/** Su mensaje está en español y se puede mostrar tal cual. */
export class BillingError extends Error {
  readonly code: BillingErrorCode

  constructor(code: BillingErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * Monedero y pagos. La interfaz solo conoce este contrato, igual en la web de prueba
 * que con RevenueCat sobre StoreKit y Play Billing.
 *
 * En las tiendas, el saldo vive en el servidor: es el Worker quien reserva, confirma y
 * devuelve dentro de `POST /v1/generate`, con el mismo `requestId`. Allí `spendCoins`
 * solo comprobará el saldo, y `confirmSpend` y `refundCoins` lo volverán a consultar.
 */
export interface BillingAdapter {
  readonly kind: 'sandbox' | 'unavailable'
  loadOfferings(): Promise<Offering[]>
  /** Repetir un `requestId` devuelve la misma compra y no abona dos veces. */
  purchasePack(id: PackId, requestId: string): Promise<Movement>
  /** Nombres de las compras recuperadas. Las monedas gastables nunca aparecen aquí. */
  restorePurchases(): Promise<string[]>
  getBalance(): Promise<number>
  /** Reserva las monedas. Repetir un `requestId` no cobra dos veces. */
  spendCoins(charge: Charge): Promise<Movement>
  /** El trabajo terminó bien: la reserva pasa a ser un gasto definitivo. */
  confirmSpend(requestId: string): Promise<void>
  /** Devuelve una reserva. Sin reserva pendiente no hay nada que devolver. */
  refundCoins(requestId: string, detail: string): Promise<Movement | undefined>
  /** Últimos movimientos, el más reciente primero. */
  getLedger(): Promise<Movement[]>
  /** Avisa de cualquier cambio, también desde otra pestaña. Devuelve cómo darse de baja. */
  subscribe(listener: () => void): () => void
}

/** Solo en la web: compras simuladas, sin cobro real. */
export interface SandboxAdapter extends BillingAdapter {
  readonly kind: 'sandbox'
  /** Falso si el navegador no deja guardar y el saldo se perderá al cerrar. */
  isDurable(): boolean
  /** Deja el monedero como recién instalado. */
  reset(): Promise<void>
}
