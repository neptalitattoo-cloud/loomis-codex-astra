import { useEffect, useState } from 'react'
import type { BillingAdapter, Movement } from './billing'

export interface Wallet {
  /** Sin valor hasta la primera respuesta. */
  balance?: number
  ledger: Movement[]
}

/** Saldo y movimientos al día, también si cambian en otra pestaña. */
export function useWallet(billing: BillingAdapter): Wallet {
  const [wallet, setWallet] = useState<Wallet>({ ledger: [] })
  useEffect(() => {
    let latest = 0
    const refresh = async () => {
      const turn = ++latest
      try {
        const [balance, ledger] = await Promise.all([billing.getBalance(), billing.getLedger()])
        // Una respuesta lenta nunca pisa a otra más reciente.
        if (turn === latest) setWallet({ balance, ledger })
      } catch {
        // Sin red se conserva el último saldo conocido.
      }
    }
    const stop = billing.subscribe(() => void refresh())
    void refresh()
    return () => {
      latest = -1
      stop()
    }
  }, [billing])
  return wallet
}
