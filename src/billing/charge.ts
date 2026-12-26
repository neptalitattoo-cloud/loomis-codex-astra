import { BillingError, type BillingAdapter, type Charge } from './types'

/**
 * Identificador único de una operación. `crypto.randomUUID` solo existe en páginas
 * seguras, y al probar la app desde otro equipo de la red no siempre lo son.
 */
export function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Reserva las monedas, hace el trabajo y confirma el gasto. Si el trabajo falla o se
 * cancela, las devuelve. Sin saldo suficiente, el trabajo ni siquiera empieza.
 */
export async function withCoins<T>(
  billing: BillingAdapter,
  charge: Charge,
  work: () => Promise<T>,
): Promise<T> {
  await billing.spendCoins(charge)
  let result: T
  try {
    result = await work()
  } catch (error) {
    try {
      await billing.refundCoins(charge.requestId, 'El dibujo no se completó')
    } catch {
      throw new BillingError(
        'reembolso_pendiente',
        `El dibujo falló y no se pudieron devolver las monedas. Guarda este código para reclamarlas: ${charge.requestId}`,
      )
    }
    throw error
  }
  // El dibujo ya está listo. Si no se pudiera confirmar, la reserva caduca y se devuelve.
  await billing.confirmSpend(charge.requestId).catch(() => {})
  return result
}
