import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BillingError,
  costs,
  createBilling,
  isSandbox,
  offeringOf,
  packs,
  startingCoins,
  withCoins,
  type BillingAdapter,
  type PackId,
} from '.'
import { createSandboxAdapter, sandboxKey } from './sandboxAdapter'

/** localStorage en memoria. `full` y `blocked` imitan los fallos del navegador. */
function memory() {
  const data = new Map<string, string>()
  const state = { full: false, blocked: false }
  const guard = (failing: boolean) => {
    if (failing) throw new DOMException('Sin permiso', 'SecurityError')
  }
  const area = {
    getItem: (key: string) => (guard(state.blocked), data.get(key) ?? null),
    setItem: (key: string, value: string) => (
      guard(state.blocked || state.full),
      void data.set(key, value)
    ),
    removeItem: (key: string) => (guard(state.blocked), void data.delete(key)),
  }
  return { data, state, storage: () => area }
}
function setup(now = () => 1_000) {
  const disk = memory()
  return { ...disk, billing: createSandboxAdapter({ ...disk, now }), now }
}
const spend = (requestId: string, coins = 1) => ({ requestId, coins, detail: 'Dibujo IA 2K' })
const spaces = (text: string) => text.replace(/\s/g, ' ')

afterEach(() => vi.unstubAllGlobals())

describe('Catálogo', () => {
  it('ofrece los cuatro paquetes con su precio y el coste por moneda', () => {
    const table = packs.map(offeringOf).map(({ pack, price, perCoin }) => {
      return [pack.id, pack.name, pack.coins, spaces(price), spaces(perCoin)]
    })
    expect(table).toEqual([
      ['sketch_8', 'Boceto', 8, '2,99 €', '0,37 €'],
      ['studio_25', 'Estudio', 25, '6,99 €', '0,28 €'],
      ['atelier_60', 'Taller', 60, '13,99 €', '0,23 €'],
      ['master_150', 'Maestro', 150, '27,99 €', '0,19 €'],
    ])
  })

  it('no regala monedas, y el 4K cuesta el doble que el 2K', () => {
    expect(startingCoins).toBe(0)
    expect(costs).toEqual({ '2K': 1, '4K': 2 })
  })

  it('los paquetes grandes abaratan cada moneda', () => {
    const each = packs.map(({ cents, coins }) => cents / coins)
    expect(each).toEqual([...each].sort((a, b) => b - a))
  })
})

describe('Monedero de prueba', () => {
  it('empieza a cero y sin escribir nada en el navegador', async () => {
    const { billing, data } = setup()
    expect(await billing.getBalance()).toBe(0)
    expect(await billing.getLedger()).toEqual([])
    expect(data.size).toBe(0)
  })

  it('abona una compra una sola vez aunque se repita la solicitud', async () => {
    const { billing } = setup()
    const first = await billing.purchasePack('studio_25', 'c1')
    const again = await billing.purchasePack('studio_25', 'c1')
    expect(again).toEqual(first)
    expect(await billing.getBalance()).toBe(25)
    await billing.purchasePack('sketch_8', 'c2')
    expect(await billing.getBalance()).toBe(33)
    expect((await billing.getLedger()).map(({ requestId }) => requestId)).toEqual(['c2', 'c1'])
  })

  it('rechaza un paquete que no existe', async () => {
    const { billing } = setup()
    await expect(billing.purchasePack('regalo' as PackId, 'c1')).rejects.toMatchObject({
      code: 'datos_no_validos',
    })
    expect(await billing.getBalance()).toBe(0)
  })

  it('no gasta sin saldo ni acepta costes que lo aumenten', async () => {
    const { billing } = setup()
    await expect(billing.spendCoins(spend('g1'))).rejects.toMatchObject({
      code: 'saldo_insuficiente',
      message: 'Necesitas 1 moneda y tienes 0.',
    })
    await billing.purchasePack('sketch_8', 'c1')
    for (const coins of [0, -5, 0.5, NaN])
      await expect(billing.spendCoins(spend('g2', coins))).rejects.toBeInstanceOf(BillingError)
    await expect(billing.spendCoins(spend('g3', 9))).rejects.toThrow('Necesitas 9 monedas y tienes 8.')
    expect(await billing.getBalance()).toBe(8)
  })

  it('repetir un gasto o un reembolso no lo duplica', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    await billing.spendCoins(spend('g1', 2))
    await billing.spendCoins(spend('g1', 2))
    expect(await billing.getBalance()).toBe(6)
    const refund = await billing.refundCoins('g1', 'Falló')
    expect(await billing.refundCoins('g1', 'Falló')).toEqual(refund)
    expect(await billing.getBalance()).toBe(8)
    // Con la solicitud ya cerrada, repetirla no puede dar un dibujo sin pagar.
    await expect(billing.spendCoins(spend('g1', 2))).rejects.toMatchObject({ code: 'solicitud_cerrada' })
  })

  it('un gasto confirmado o desconocido no se puede devolver', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    await billing.spendCoins(spend('g1'))
    expect((await billing.getLedger())[0].pending).toBe(true)
    await billing.confirmSpend('g1')
    expect((await billing.getLedger())[0].pending).toBeUndefined()
    expect(await billing.refundCoins('g1', 'Tarde')).toBeUndefined()
    expect(await billing.refundCoins('nunca', 'Nada')).toBeUndefined()
    expect(await billing.getBalance()).toBe(7)
  })

  it('conserva el saldo al recargar y devuelve las reservas abandonadas', async () => {
    let time = 0
    const { billing, storage, now } = setup(() => time)
    await billing.purchasePack('sketch_8', 'c1')
    await billing.spendCoins(spend('g1', 2))
    // Otra pestaña abierta durante la generación no la da por perdida.
    time = 60_000
    expect(await createSandboxAdapter({ storage, now }).getBalance()).toBe(6)
    time = 6 * 60_000
    const later = createSandboxAdapter({ storage, now })
    expect(await later.getBalance()).toBe(8)
    expect((await later.getLedger())[0]).toMatchObject({
      type: 'reembolso_error',
      coins: 2,
      detail: 'Generación interrumpida',
    })
  })

  it('dos pestañas comparten saldo sin pisarse', async () => {
    const { billing, storage } = setup()
    const other = createSandboxAdapter({ storage })
    await billing.purchasePack('sketch_8', 'c1')
    await other.spendCoins(spend('g1', 3))
    await billing.purchasePack('sketch_8', 'c2')
    expect(await other.getBalance()).toBe(13)
  })

  it('sin poder guardar, sigue en memoria y lo reconoce', async () => {
    for (const failure of ['full', 'blocked'] as const) {
      const { billing, state, data } = setup()
      expect(billing.isDurable()).toBe(true)
      state[failure] = true
      await billing.purchasePack('sketch_8', 'c1')
      await billing.spendCoins(spend('g1'))
      expect(await billing.getBalance()).toBe(7)
      expect(billing.isDurable()).toBe(false)
      expect(data.size).toBe(0)
      state[failure] = false
      await billing.confirmSpend('g1')
      expect(await billing.getBalance()).toBe(7)
      expect(billing.isDurable()).toBe(true)
    }
  })

  it('unos datos dañados equivalen a un monedero nuevo', async () => {
    const disk = memory()
    for (const raw of ['{', 'null', '[]', '{"balance":-4,"ledger":[]}', '{"balance":"9","ledger":[]}']) {
      disk.data.set(sandboxKey, raw)
      expect(await createSandboxAdapter(disk).getBalance(), raw).toBe(0)
    }
    disk.data.set(sandboxKey, '{"balance":3,"ledger":[null,{"type":"regalo"},7]}')
    const billing = createSandboxAdapter(disk)
    expect(await billing.getBalance()).toBe(3)
    expect(await billing.getLedger()).toEqual([])
  })

  it('recuerda los últimos cincuenta movimientos', async () => {
    const { billing } = setup()
    for (let i = 0; i < 60; i++) await billing.purchasePack('sketch_8', 'c' + i)
    const ledger = await billing.getLedger()
    expect(ledger).toHaveLength(50)
    expect(ledger[0].requestId).toBe('c59')
    expect(await billing.getBalance()).toBe(480)
  })

  it('avisa de los cambios, y reiniciar lo deja como recién instalado', async () => {
    const { billing, data } = setup()
    const listener = vi.fn()
    const stop = billing.subscribe(listener)
    await billing.purchasePack('sketch_8', 'c1')
    expect(listener).toHaveBeenCalledTimes(1)
    await billing.reset()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(data.size).toBe(0)
    expect(await billing.getBalance()).toBe(0)
    stop()
    await billing.purchasePack('sketch_8', 'c2')
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('no finge restaurar monedas', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    expect(await billing.restorePurchases()).toEqual([])
    expect(await billing.getBalance()).toBe(8)
  })
})

describe('Cobro de un dibujo', () => {
  it('cobra solo cuando el dibujo llega', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    const during = vi.fn(async () => {
      expect(await billing.getBalance()).toBe(6)
      return 'dibujo'
    })
    expect(await withCoins(billing, spend('g1', 2), during)).toBe('dibujo')
    expect(await billing.getBalance()).toBe(6)
    expect((await billing.getLedger())[0].pending).toBeUndefined()
  })

  it('sin saldo no llega a pedir el dibujo', async () => {
    const { billing } = setup()
    const work = vi.fn()
    await expect(withCoins(billing, spend('g1'), work)).rejects.toMatchObject({
      code: 'saldo_insuficiente',
    })
    expect(work).not.toHaveBeenCalled()
  })

  it('si falla o se cancela, devuelve las monedas y conserva el error original', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    const failure = new DOMException('Cancelada', 'AbortError')
    await expect(withCoins(billing, spend('g1', 2), () => Promise.reject(failure))).rejects.toBe(failure)
    expect(await billing.getBalance()).toBe(8)
    const [refund, spent] = await billing.getLedger()
    expect(refund).toMatchObject({ type: 'reembolso_error', requestId: 'g1', coins: 2 })
    expect(spent).toMatchObject({ type: 'gasto_ia', requestId: 'g1', coins: -2 })
  })

  it('si tampoco se pudo devolver, da un código para reclamar', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    const offline: BillingAdapter = { ...billing, refundCoins: () => Promise.reject(new Error('Red')) }
    await expect(
      withCoins(offline, spend('g-77'), () => Promise.reject(new Error('x'))),
    ).rejects.toThrow('Guarda este código para reclamarlas: g-77')
  })

  it('un fallo al confirmar no hace perder el dibujo', async () => {
    const { billing } = setup()
    await billing.purchasePack('sketch_8', 'c1')
    const flaky: BillingAdapter = { ...billing, confirmSpend: () => Promise.reject(new Error('Red')) }
    expect(await withCoins(flaky, spend('g1'), async () => 'dibujo')).toBe('dibujo')
  })
})

describe('Elección del adaptador', () => {
  it('en la web siempre es el de prueba', () => {
    expect(isSandbox(createBilling())).toBe(true)
  })

  it('en la app de las tiendas nunca se regalan monedas de prueba', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    const billing = createBilling()
    expect(isSandbox(billing)).toBe(false)
    expect(await billing.loadOfferings()).toEqual([])
    expect(await billing.getBalance()).toBe(0)
    await expect(billing.purchasePack('sketch_8', 'c1')).rejects.toMatchObject({ code: 'no_disponible' })
    await expect(billing.spendCoins(spend('g1'))).rejects.toThrow('modo local sigue siendo gratis')
  })
})
