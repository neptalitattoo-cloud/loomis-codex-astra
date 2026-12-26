import type { CoinPack, Offering, PackId } from './types'

/** Regalar monedas al instalar cuesta más que el margen de casi todas las primeras compras. */
export const startingCoins = 0

export const packs: readonly CoinPack[] = [
  { id: 'sketch_8', name: 'Boceto', coins: 8, cents: 299 },
  { id: 'studio_25', name: 'Estudio', coins: 25, cents: 699, badge: 'Recomendado', recommended: true },
  { id: 'atelier_60', name: 'Taller', coins: 60, cents: 1399, badge: 'Uso frecuente' },
  { id: 'master_150', name: 'Maestro', coins: 150, cents: 2799 },
]

export const packById = (id: PackId) => packs.find((pack) => pack.id === id)

export const qualities = ['2K', '4K'] as const
export type Quality = (typeof qualities)[number]
/** Monedas por dibujo IA. A una moneda, el 4K costaría más de lo que ingresa. */
export const costs: Record<Quality, number> = { '2K': 1, '4K': 2 }

const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
export const euros = (cents: number) => euro.format(cents / 100)

/** Lo que cuestan esas monedas en euros, del paquete más ventajoso al más pequeño. */
export function worth(coins: number) {
  const each = packs.map((pack) => pack.cents / pack.coins)
  const [low, high] = [Math.min(...each), Math.max(...each)].map((cents) => euros(cents * coins))
  return `${low.replace(/\s€/, '')}–${high}`
}

export const coinsText = (coins: number) => `${coins} ${coins === 1 ? 'moneda' : 'monedas'}`

export const offeringOf = (pack: CoinPack): Offering => ({
  pack,
  price: euros(pack.cents),
  perCoin: euros(pack.cents / pack.coins),
})
