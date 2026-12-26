import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateSketch, validateSettings, type ExternalSettings, type Provider } from './external'
import { models } from './models'

const prompt = 'Retrato a lápiz sobre fondo blanco'
const key = 'clave-privada'
const endpoint = 'https://mac.dibujo.ts.net/sketch'
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const dataUrl = 'data:image/png;base64,' + png
const photo = new Blob([Uint8Array.from(atob(png), (s) => s.charCodeAt(0))], { type: 'image/png' })
const mock = vi.fn<typeof fetch>()
const config = (provider: Provider): ExternalSettings => ({
  provider,
  model: provider === 'server' ? '' : models[provider][0].id,
  endpoint,
  prompt,
})
const generate = (provider: Provider, secret = key, signal = new AbortController().signal) =>
  generateSketch(photo, config(provider), secret, signal)
const body = () => JSON.parse(mock.mock.calls[0][1]!.body as string)

beforeEach(() => {
  mock.mockReset()
  vi.stubGlobal('fetch', mock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function checkRequest(url: string) {
  const [address, options] = mock.mock.calls[0]
  expect(address).toBe(url)
  expect(options).toMatchObject({
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: expect.any(AbortSignal),
  })
  return new Headers(options!.headers)
}

async function checkPng(result: Blob) {
  expect(result.type).toBe('image/png')
  expect(await result.arrayBuffer()).toEqual(await photo.arrayBuffer())
}

describe('OpenAI', () => {
  it('envía una edición multipart con el modelo vigente y recibe el PNG en b64_json', async () => {
    mock.mockResolvedValueOnce(Response.json({ data: [{ b64_json: png }] }))
    await checkPng(await generate('openai', '  ' + key + '  '))
    const headers = checkRequest('https://api.openai.com/v1/images/edits')
    expect(headers.get('Authorization')).toBe('Bearer ' + key)
    // El navegador fija el boundary de multipart.
    expect(headers.has('Content-Type')).toBe(false)
    const form = mock.mock.calls[0][1]!.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('model')).toBe('gpt-image-2.6-flare')
    expect(form.has('input_fidelity')).toBe(false)
    expect(form.get('prompt')).toBe(prompt)
    await checkPng(form.get('image') as File)
  })

  it.each(['gpt-image-1', ''])('no envía la foto con el modelo retirado o vacío «%s»', async (model) => {
    const settings = { ...config('openai'), model }
    await expect(generateSketch(photo, settings, key, new AbortController().signal)).rejects.toThrow(
      'modelo disponible',
    )
    expect(mock).not.toHaveBeenCalled()
  })
})

describe('Google Gemini', () => {
  it.each(['inlineData', 'inline_data'])(
    'lee %s después de texto y aísla la clave en su cabecera',
    async (format) => {
      const inline = {
        [format]: { data: png, [format === 'inlineData' ? 'mimeType' : 'mime_type']: photo.type },
      }
      mock.mockResolvedValueOnce(
        Response.json({ candidates: [{}, { content: { parts: [{ text: 'Imagen' }, inline] } }] }),
      )
      await checkPng(await generate('gemini'))
      const headers = checkRequest(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
      )
      expect(headers.get('x-goog-api-key')).toBe(key)
      expect(headers.has('Authorization')).toBe(false)
      expect(headers.get('Content-Type')).toBe('application/json')
      expect(body()).toEqual({
        contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: photo.type, data: png } }] }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
      })
    },
  )

  it('usa el identificador que se escriba para el relevo, sin admitir rutas', async () => {
    mock.mockResolvedValueOnce(
      Response.json({ candidates: [{ content: { parts: [{ inlineData: { data: png } }] } }] }),
    )
    const settings = { ...config('gemini'), model: 'gemini-9-prueba-image' }
    await generateSketch(photo, settings, key, new AbortController().signal)
    expect(mock.mock.calls[0][0]).toContain('/models/gemini-9-prueba-image:generateContent')
    for (const model of ['gemini-x/../otro', 'gemini-a b', 'otro-modelo'])
      expect(() => validateSettings({ ...settings, model }, key)).toThrow('modelo disponible')
  })

  it('explica una respuesta que solo contiene texto', async () => {
    mock.mockResolvedValueOnce(
      Response.json({ candidates: [{ content: { parts: [{ text: 'Sin imagen' }] } }] }),
    )
    await expect(generate('gemini')).rejects.toThrow('Gemini no devolvió una imagen')
  })
})

describe('fal.ai', () => {
  it('pide una sola edición síncrona con la foto en una URL de datos', async () => {
    mock.mockResolvedValueOnce(Response.json({ images: [{ url: dataUrl }] }))
    await checkPng(await generate('fal'))
    const headers = checkRequest('https://fal.run/fal-ai/flux-pro/kontext')
    expect(headers.get('Authorization')).toBe('Key ' + key)
    expect(body()).toEqual({ prompt, image_url: dataUrl, sync_mode: true, output_format: 'png' })
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('descarga una URL HTTPS sin reenviar clave, cookies ni referencia', async () => {
    const url = 'https://v3.fal.media/files/dibujo.png'
    mock
      .mockResolvedValueOnce(Response.json({ images: [{ url }] }))
      .mockResolvedValueOnce(new Response(photo))
    await checkPng(await generate('fal'))
    expect(mock.mock.calls[1]).toEqual([
      url,
      {
        signal: mock.mock.calls[0][1]!.signal,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      },
    ])
  })

  it.each([
    'http://v3.fal.media/dibujo.png',
    'https://example.org/dibujo.png',
    'https://fal.media.example.org/dibujo.png',
    'https://notfal.media/dibujo.png',
    'https://usuario:clave@fal.media/dibujo.png',
    'javascript:alert(1)',
  ])('no descarga %s', async (url) => {
    mock.mockResolvedValueOnce(Response.json({ images: [{ url }] }))
    await expect(generate('fal')).rejects.toThrow('imagen válida')
    expect(mock).toHaveBeenCalledTimes(1)
  })
})

describe('tamaño máximo de la respuesta', () => {
  it('rechaza por la cabecera sin leer el cuerpo', async () => {
    const cancel = vi.fn()
    const stream = new ReadableStream({ cancel })
    mock.mockResolvedValueOnce(
      new Response(stream, {
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(33 * 1024 * 1024) },
      }),
    )
    await expect(generate('server')).rejects.toThrow('32 MB')
    expect(cancel).toHaveBeenCalled()
  })

  it('corta una descarga sin tamaño declarado al superar el límite', async () => {
    let sent = 0
    const cancel = vi.fn()
    const stream = new ReadableStream({
      pull(controller) {
        sent++
        controller.enqueue(new Uint8Array(1024 * 1024))
      },
      cancel,
    })
    mock
      .mockResolvedValueOnce(Response.json({ images: [{ url: 'https://v3.fal.media/enorme.png' }] }))
      .mockResolvedValueOnce(new Response(stream))
    await expect(generate('fal')).rejects.toThrow('32 MB')
    expect(cancel).toHaveBeenCalled()
    expect(sent).toBeLessThan(40)
  })
})

describe('Mi computadora', () => {
  it.each(['imageBase64', 'image', 'dataUrl'])(
    'lee %s y envía JSON con el token Bearer',
    async (field) => {
      mock.mockResolvedValueOnce(Response.json({ [field]: field === 'dataUrl' ? dataUrl : png }))
      await checkPng(await generate('server'))
      const headers = checkRequest(endpoint)
      expect(headers.get('Content-Type')).toBe('application/json')
      expect(headers.get('Authorization')).toBe('Bearer ' + key)
      expect(body()).toEqual({ imageBase64: png, mimeType: photo.type, prompt })
    },
  )

  it.each([
    ['image/png', png],
    ['image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAA=='],
    ['image/webp', 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'],
  ])('acepta los bytes de %s', async (type, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (s) => s.charCodeAt(0))
    mock.mockResolvedValueOnce(new Response(bytes, { headers: { 'Content-Type': type } }))
    const result = await generate('server')
    expect(result.type).toBe(type)
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(bytes)
  })

  it('exige el token antes de enviar la foto', async () => {
    await expect(generate('server', ' ')).rejects.toThrow('token Bearer')
    expect(mock).not.toHaveBeenCalled()
  })

  it('codifica una foto grande sin perder bytes entre bloques', async () => {
    const bytes = Uint8Array.from({ length: 270_001 }, (_, i) => i % 256)
    mock.mockResolvedValueOnce(new Response(photo))
    await generateSketch(
      new Blob([bytes], { type: 'image/png' }),
      config('server'),
      key,
      new AbortController().signal,
    )
    expect(body().imageBase64).toBe(Buffer.from(bytes).toString('base64'))
  })

  it.each([
    'mac/sketch',
    '/sketch',
    'https://mac',
    'https://mac/otro',
    'ftp://mac/sketch',
    'https://mac:abc/sketch',
    'https://usuario:clave@mac/sketch',
    'https://mac/sketch?token=secreto',
    'https://mac/sketch#token',
  ])('rechaza %s antes de enviar la foto', async (url) => {
    const settings = { ...config('server'), endpoint: url }
    await expect(generateSketch(photo, settings, key, new AbortController().signal)).rejects.toThrow(
      '/sketch',
    )
    expect(mock).not.toHaveBeenCalled()
  })

  it('solo permite HTTP hacia el propio equipo y evita contenido mixto en HTTPS', () => {
    const check = (url: string) => () => validateSettings({ ...config('server'), endpoint: url }, key)
    vi.stubGlobal('location', { protocol: 'http:' })
    expect(check('http://localhost:9000/sketch')).not.toThrow()
    expect(check('http://127.0.0.1:8787/sketch')).not.toThrow()
    for (const url of [
      'http://192.168.1.20:8787/sketch',
      'http://mac.local/sketch',
      'http://localhost.example.org/sketch',
    ])
      expect(check(url)).toThrow('sin cifrar')
    vi.stubGlobal('location', { protocol: 'https:' })
    expect(check('http://localhost:9000/sketch')).toThrow('HTTPS')
    expect(check(endpoint)).not.toThrow()
  })
})

describe('errores y cancelación', () => {
  it.each(['openai', 'fal', 'gemini'] as const)('no llama a %s si falta la clave', async (provider) => {
    await expect(generate(provider, ' ')).rejects.toThrow('clave API')
    expect(mock).not.toHaveBeenCalled()
  })

  it.each([
    [400, 'rechazó'],
    [401, 'clave API o el token'],
    [403, 'permisos'],
    [404, 'otro modelo'],
    [429, 'cuota'],
    [503, 'servicio'],
  ] as const)(
    'explica HTTP %d sin mostrar la respuesta privada ni reintentar',
    async (status, reason) => {
      mock.mockResolvedValueOnce(new Response(key, { status }))
      const result = generate('openai')
      await expect(result).rejects.toThrow(reason)
      await expect(result).rejects.not.toThrow(key)
      expect(mock).toHaveBeenCalledTimes(1)
    },
  )

  it('indica que se revise la red y CORS sin filtrar el error original', async () => {
    mock.mockRejectedValueOnce(new TypeError(key))
    const result = generate('server')
    await expect(result).rejects.toThrow(/red.*CORS/)
    await expect(result).rejects.not.toThrow(key)
  })

  it.each([
    ['openai', {}],
    ['server', { image: '%%%?' }],
    ['server', { dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' }],
    ['server', { image: btoa('<html>') }],
    ['fal', { images: [] }],
  ] as const)('rechaza una respuesta incompleta o inválida de %s', async (provider, response) => {
    mock.mockResolvedValueOnce(Response.json(response))
    await expect(generate(provider)).rejects.toThrow('imagen válida')
  })

  it('no inicia una petición ya cancelada', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(generate('server', key, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(mock).not.toHaveBeenCalled()
  })

  function waitForAbort(_: RequestInfo | URL, options?: RequestInit): Promise<Response> {
    return new Promise((_, reject) => {
      options!.signal!.addEventListener('abort', () => reject(new DOMException('Cancel', 'AbortError')))
    })
  }

  it('interrumpe una petición en curso y quita el temporizador', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    mock.mockImplementationOnce(waitForAbort)
    const pending = generate('gemini', key, controller.signal)
    await vi.advanceTimersByTimeAsync(0)
    const signal = mock.mock.calls[0][1]!.signal!
    expect(signal.aborted).toBe(false)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('agota los 90 s también durante la descarga y aborta la red', async () => {
    vi.useFakeTimers()
    mock
      .mockResolvedValueOnce(Response.json({ images: [{ url: 'https://fal.media/dibujo.png' }] }))
      .mockImplementationOnce(waitForAbort)
    const check = expect(generate('fal')).rejects.toThrow('tiempo de espera de 90 s')
    await vi.advanceTimersByTimeAsync(89_999)
    const signal = mock.mock.calls[1][1]!.signal!
    expect(signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await check
    expect(signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    [undefined, 180],
    [300_000, 300],
  ])('el puente propio espera lo configurado (%s)', async (timeout, seconds) => {
    vi.useFakeTimers()
    mock.mockImplementationOnce(waitForAbort)
    const settings = { ...config('server'), timeout }
    const check = expect(
      generateSketch(photo, settings, key, new AbortController().signal),
    ).rejects.toThrow(`tiempo de espera de ${seconds} s`)
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1)
    expect(mock.mock.calls[0][1]!.signal!.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await check
  })
})
