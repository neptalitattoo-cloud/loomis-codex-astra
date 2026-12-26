import { isNativeApp } from '../offline'
import { createSandboxAdapter } from './sandboxAdapter'
import { BillingError, type BillingAdapter, type SandboxAdapter } from './types'

export * from './catalog'
export * from './charge'
export * from './types'

/**
 * Dentro de la app de las tiendas nunca se usa el monedero de prueba: daría monedas
 * gratis. Hasta conectar RevenueCat, las compras se rechazan con un mensaje claro.
 */
function createUnavailableAdapter(): BillingAdapter {
  const refuse = async () => {
    throw new BillingError(
      'no_disponible',
      'La tienda de monedas aún no está disponible en esta versión. El modo local sigue siendo gratis.',
    )
  }
  return {
    kind: 'unavailable',
    loadOfferings: async () => [],
    purchasePack: refuse,
    restorePurchases: refuse,
    getBalance: async () => 0,
    spendCoins: refuse,
    confirmSpend: async () => {},
    refundCoins: async () => undefined,
    getLedger: async () => [],
    subscribe: () => () => {},
  }
}

/** La web es siempre sandbox. Aquí se elegirá el adaptador de RevenueCat en iOS y Android. */
export function createBilling(native = isNativeApp()): BillingAdapter {
  return native ? createUnavailableAdapter() : createSandboxAdapter()
}

export const isSandbox = (billing: BillingAdapter): billing is SandboxAdapter =>
  billing.kind === 'sandbox'
