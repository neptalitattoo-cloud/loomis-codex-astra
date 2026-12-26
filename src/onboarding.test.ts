import { afterEach, describe, expect, it, vi } from 'vitest'
import { onboardingKey, onboardingSeen, rememberOnboarding } from './onboarding'

function area(failing = false) {
  const data = new Map<string, string>()
  const guard = () => {
    if (failing) throw new DOMException('Lleno', 'QuotaExceededError')
  }
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      guard()
      data.set(key, value)
    },
  }
}
afterEach(() => vi.unstubAllGlobals())

describe('Bienvenida', () => {
  it('se muestra una vez y recuerda si se completó o se saltó', () => {
    const [local, session] = [area(), area()]
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
    expect(onboardingSeen()).toBe(false)
    rememberOnboarding('saltado')
    expect(onboardingSeen()).toBe(true)
    rememberOnboarding('completado')
    expect(local.data.get(onboardingKey)).toBe('completado')
    expect(session.data.size).toBe(0)
  })

  it('con localStorage lleno, al menos no reaparece durante la visita', () => {
    const session = area()
    vi.stubGlobal('localStorage', area(true))
    vi.stubGlobal('sessionStorage', session)
    rememberOnboarding('completado')
    expect(session.data.get(onboardingKey)).toBe('completado')
    expect(onboardingSeen()).toBe(true)
  })

  it('con todo el almacenamiento bloqueado se muestra, pero nunca falla', () => {
    const blocked = {
      get getItem(): never {
        throw new DOMException('Bloqueado', 'SecurityError')
      },
      get setItem(): never {
        throw new DOMException('Bloqueado', 'SecurityError')
      },
    }
    vi.stubGlobal('localStorage', blocked)
    vi.stubGlobal('sessionStorage', blocked)
    expect(() => rememberOnboarding('saltado')).not.toThrow()
    expect(onboardingSeen()).toBe(false)
  })
})
