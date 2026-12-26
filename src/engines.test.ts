import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { externalStudies } from './align'
import {
  changeOptions,
  forgetCredentials,
  hasSavedCredentials,
  hasSketch,
  isSharedOrigin,
  keepSketch,
  makeDrawing,
  readOptions,
  settingsFor,
  type Options,
} from './engines'
import type { Provider } from './external'
import { models, retirementNotice } from './models'
import type { Project } from './studio'

vi.mock('./align', () => ({ externalStudies: vi.fn(async () => ({ final: 'estudio' })) }))

const endpoint = 'https://mac.dibujo.ts.net/sketch'
let store: Map<string, string>

beforeEach(() => {
  store = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const saved = () => [...store.values()].join()
const edit = (provider: Provider, ...patches: Partial<Options>[]) =>
  patches.reduce<Options>(
    (options, patch) => changeOptions(provider, options, patch),
    readOptions(provider),
  )

describe('Recordar credenciales', () => {
  it('no guarda nada hasta marcar la casilla y lo borra al desmarcarla', () => {
    const typed = edit('gemini', { secret: 'clave' })
    expect(store.size).toBe(0)
    const kept = changeOptions('gemini', typed, { remember: true })
    expect(readOptions('gemini')).toMatchObject({ secret: 'clave', remember: true })
    changeOptions('gemini', kept, { remember: false })
    expect(store.size).toBe(0)
  })

  it('actualiza la clave guardada al editarla, y las indicaciones nunca se guardan', () => {
    edit('fal', { remember: true }, { secret: 'uno' }, { secret: 'dos' }, { notes: 'privado' })
    expect(readOptions('fal').secret).toBe('dos')
    expect(saved()).not.toContain('privado')
    expect(readOptions('openai').secret).toBe('')
  })

  it('vaciar la clave recordada también la borra del dispositivo', () => {
    edit('openai', { secret: 'clave', remember: true }, { secret: '' })
    expect(store.size).toBe(0)
  })

  it('en el puente recuerda la URL aunque todavía no haya token', () => {
    edit('server', { endpoint }, { remember: true })
    expect(readOptions('server')).toMatchObject({ endpoint, secret: '', remember: true })
    edit('server', { secret: 'token', timeout: 300_000 })
    expect(readOptions('server')).toMatchObject({ endpoint, secret: 'token', timeout: 300_000 })
  })

  it('no acepta recordar una URL no válida', () => {
    expect(() => edit('server', { endpoint: 'mac/sketch' }, { remember: true })).toThrow('URL completa')
    expect(store.size).toBe(0)
  })

  it('cambiar de puente borra el token y deja de recordarlo', () => {
    const options = edit(
      'server',
      { endpoint },
      { secret: 'token', remember: true },
      { endpoint: 'https://otro.ts.net/sketch' },
    )
    expect(options).toMatchObject({ secret: '', remember: false })
    expect(store.size).toBe(0)
  })

  it('ignora datos dañados y un almacenamiento bloqueado', () => {
    store.set('loomis:credencial:gemini', '{"secret":')
    store.set('loomis:credencial:server', '{"secret":"x","endpoint":"http://red.local/sketch"}')
    expect(readOptions('gemini').remember).toBe(false)
    expect(readOptions('server').endpoint).toBe('')
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new DOMException('Bloqueado', 'SecurityError')
      },
    })
    expect(readOptions('openai').secret).toBe('')
    expect(hasSavedCredentials()).toBe(false)
  })

  it('borra de una vez las credenciales de todos los proveedores', () => {
    edit('gemini', { secret: 'a', remember: true })
    edit('server', { endpoint }, { secret: 'b', remember: true })
    store.set('otra-app', 'intacta')
    expect(hasSavedCredentials()).toBe(true)
    forgetCredentials()
    expect(hasSavedCredentials()).toBe(false)
    expect([...store.keys()]).toEqual(['otra-app'])
  })

  it('reconoce los dominios compartidos con otros proyectos', () => {
    expect(isSharedOrigin('neptalitattoo-cloud.github.io')).toBe(true)
    expect(isSharedOrigin('taller.example.com')).toBe(false)
    expect(isSharedOrigin('github.io.example.com')).toBe(false)
  })
})

describe('Modelos', () => {
  it('no ofrece modelos retirados', () => {
    expect(models.openai.map(({ id }) => id)).toEqual(['gpt-image-2.6-flare'])
  })

  it('sustituye un modelo retirado que estaba guardado y lo explica', () => {
    store.set('loomis:credencial:openai', JSON.stringify({ secret: 'clave', model: 'gpt-image-1' }))
    const options = readOptions('openai')
    expect(options).toMatchObject({ secret: 'clave', model: 'gpt-image-2.6-flare' })
    expect(options.replaced).toMatch(/gpt-image-1.*23 de octubre de 2026.*gpt-image-2\.6-flare/)
    expect(settingsFor('openai', options).model).toBe('gpt-image-2.6-flare')
  })

  it('lee las claves guardadas por la versión anterior, que no incluían modelo', () => {
    store.set('loomis:credencial:openai', JSON.stringify({ secret: 'clave' }))
    expect(readOptions('openai')).toMatchObject({ secret: 'clave', model: 'gpt-image-2.6-flare' })
    expect(readOptions('openai').replaced).toBeUndefined()
  })

  it('recuerda el identificador de Gemini que se haya escrito', () => {
    edit('gemini', { secret: 'clave', remember: true }, { model: 'gemini-9-prueba-image' })
    expect(readOptions('gemini').model).toBe('gemini-9-prueba-image')
  })

  it('avisa del relevo de Gemini antes y después de la fecha anunciada', () => {
    const notice = (date: string) =>
      retirementNotice('gemini', 'gemini-2.5-flash-image', new Date(date + 'T12:00:00Z'))
    expect(notice('2026-12-26')).toMatch(/retirará.*15 de marzo de 2027.*Nano Banana 3/)
    expect(notice('2027-03-15')).toMatch(/anunció la retirada.*Otro modelo/)
    expect(retirementNotice('gemini', 'gemini-9-prueba-image')).toBe('')
  })
})

describe('Dibujos externos', () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])
  const signal = new AbortController().signal
  const options: Options = {
    ...{ remember: false, timeout: 1000, notes: '' },
    endpoint,
    secret: 'x',
    model: '',
  }
  const settings = settingsFor('server', options)

  function setup() {
    const toBlob = vi.fn((done: BlobCallback, type?: string) => done(new Blob(['foto'], { type })))
    const source = { toBlob } as unknown as HTMLCanvasElement
    const fetch = vi.fn(async () => new Response(png, { headers: { 'Content-Type': 'image/png' } }))
    vi.stubGlobal('fetch', fetch)
    return { project: { source } as Project, toBlob, fetch }
  }

  it('envía un JPEG de alta calidad y reutiliza la respuesta sin otro envío', async () => {
    const { project, toBlob, fetch } = setup()
    const first = await makeDrawing(project, settings, 'x', signal, vi.fn())
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.92)
    const [, request] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(request.body as string).mimeType).toBe('image/jpeg')
    // Cambiar solo la espera no obliga a generar otra vez.
    const again = await makeDrawing(project, { ...settings, timeout: 5000 }, 'x', signal, vi.fn())
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(again.sketch.image).toBe(first.sketch.image)
  })

  it('un dibujo recuperado de la sesión anterior no necesita clave ni red', async () => {
    const { project, fetch } = setup()
    const sketch = { settings, image: new Blob([png], { type: 'image/png' }) }
    expect(hasSketch(project.source, settings)).toBe(false)
    keepSketch(project.source, sketch)
    expect(hasSketch(project.source, settings)).toBe(true)
    await makeDrawing(project, settings, '', signal, vi.fn())
    expect(externalStudies).toHaveBeenCalledWith(project, sketch.image, signal)
    expect(fetch).not.toHaveBeenCalled()
  })
})
