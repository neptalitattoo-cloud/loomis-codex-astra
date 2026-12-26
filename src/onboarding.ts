export const onboardingKey = 'loomis.onboarding.v1'
export type OnboardingEnd = 'completado' | 'saltado'

// En github.io, el espacio de localStorage se comparte con las demás páginas de la
// cuenta y puede estar lleno. sessionStorage evita que la bienvenida reaparezca en cada
// recarga. Leer cualquiera de los dos puede fallar si el sitio los tiene bloqueados.
const areas = [() => localStorage, () => sessionStorage]

export function onboardingSeen() {
  return areas.some((area) => {
    try {
      return area().getItem(onboardingKey) !== null
    } catch {
      return false
    }
  })
}

export function rememberOnboarding(end: OnboardingEnd) {
  for (const area of areas)
    try {
      area().setItem(onboardingKey, end)
      return
    } catch {
      // Se prueba con el siguiente. Si no queda ninguno, volverá a mostrarse.
    }
}
