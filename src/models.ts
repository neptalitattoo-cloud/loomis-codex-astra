import type { Provider } from './external'

export type CloudProvider = Exclude<Provider, 'server'>
type Model = { id: string; retires?: string }

// El primero de cada lista es el modelo por defecto.
export const models: Record<CloudProvider, Model[]> = {
  openai: [{ id: 'gpt-image-2.6-flare' }],
  // Relevo previsto: Nano Banana 3. Cuando confirmes su identificador en AI Studio,
  // ponlo el primero de esta lista. Hasta entonces se puede escribir en el panel.
  gemini: [{ id: 'gemini-2.5-flash-image', retires: '2027-03-15' }],
  fal: [{ id: 'fal-ai/flux-pro/kontext' }],
}

/** Modelos que ya no responden. Pueden seguir guardados en algún navegador. */
const retired: Record<string, string> = {
  'gpt-image-1': 'OpenAI lo retiró el 23 de octubre de 2026',
}

export const customModel = /^gemini-[a-z0-9][a-z0-9.-]{2,60}$/

export function isAvailable(provider: CloudProvider, id: string) {
  return (
    models[provider].some((model) => model.id === id) || (provider === 'gemini' && customModel.test(id))
  )
}

export function replacedNotice(id: string, current: string) {
  return `Tenías guardado el modelo ${id}. ${retired[id] ?? 'Ya no está disponible'}, así que ahora se usa ${current}.`
}

/** Aviso de una retirada anunciada. No bloquea: el proveedor puede ampliar el plazo. */
export function retirementNotice(provider: CloudProvider, id: string, now = new Date()) {
  const date = models[provider].find((model) => model.id === id)?.retires
  if (!date) return ''
  const day = new Date(date + 'T00:00:00Z')
  const text = day.toLocaleDateString('es', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return now < day
    ? `Google retirará ${id} a partir del ${text}. Cuando uses su relevo, Nano Banana 3, elige «Otro modelo» y pega su identificador de AI Studio.`
    : `Google anunció la retirada de ${id} desde el ${text}. Si falla, elige «Otro modelo» y pega el identificador de un modelo de imagen vigente.`
}
