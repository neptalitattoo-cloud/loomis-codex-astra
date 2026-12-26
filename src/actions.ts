import { useLayoutEffect, useRef, useState } from 'react'
import type { Session } from './session'
import type { Stroke, Tool } from './studio'

export type DialogName = 'photo' | 'export' | 'help' | 'clear' | 'tip' | 'engine' | 'discard'

/** Lo que el lienzo, el recorrido y el panel pueden pedir al taller. */
export type Actions = {
  set: (patch: Partial<Pick<Session, 'opacity' | 'adjust' | 'history' | 'grid' | 'mirror'>>) => void
  selectStep: (step: number) => void
  changeTool: (tool: Tool) => void
  setSize: (size: number) => void
  addStroke: (stroke: Stroke) => void
  undo: () => void
  redo: () => void
  resetAdjust: () => void
  retryStudies: () => void
  isolate: () => void
  open: (dialog: DialogName) => void
  showSteps: (visible: boolean) => void
  toggleControls: () => void
  /** Pliega o despliega el panel inferior del móvil. */
  toggleFold: () => void
  /** Mientras se arrastra una guía, el panel se aparta. */
  setDragging: (dragging: boolean) => void
  toggleFocus: () => void
}

/**
 * Un único objeto que no cambia entre renderizados y siempre llama a la versión
 * actual de cada función. Así `memo` evita repintar los paneles que no cambian.
 */
export function useStableActions(actions: Actions): Actions {
  const latest = useRef(actions)
  useLayoutEffect(() => {
    latest.current = actions
  })
  const [stable] = useState(() => {
    const entries = Object.keys(actions).map((name) => [
      name,
      (...args: unknown[]) =>
        (latest.current[name as keyof Actions] as (...args: unknown[]) => void)(...args),
    ])
    return Object.fromEntries(entries) as Actions
  })
  return stable
}
