import { describe, expect, it, vi } from 'vitest'
import type { Drawing } from './engines'
import { defaults } from './geometry'
import type { PencilStudies } from './pencil'
import { emptySession, hasWork, reduce, snapshotOf, type Session } from './session'
import type { Project, Stroke } from './studio'

const canvas = (name: string) =>
  ({
    name,
    toBlob: vi.fn((done: BlobCallback) => done(new Blob([name], { type: 'image/png' }))),
  }) as unknown as HTMLCanvasElement
const project = (name: string): Project => ({
  source: canvas(name),
  points: [{ x: 1, y: 1 }],
  demo: false,
  automatic: true,
})
const studies = (name: string) => ({ name }) as unknown as PencilStudies
const stroke = (width: number): Stroke => ({ width, erase: false, points: [] })
const drawing: Drawing = {
  studies: studies('externo'),
  sketch: {
    settings: { provider: 'gemini', model: 'gemini-2.5-flash-image', endpoint: '', prompt: 'x' },
    image: new Blob(['dibujo'], { type: 'image/png' }),
  },
}
const opened = (name = 'foto'): Session => reduce(emptySession, { type: 'open', project: project(name) })

describe('sesión de trabajo', () => {
  it('abrir una foto reinicia todo lo que pertenecía a la anterior', () => {
    let state = opened('una')
    const first = state.project!
    state = reduce(state, { type: 'stroke', stroke: stroke(1) })
    state = reduce(state, {
      type: 'set',
      patch: { step: 4, mirror: true, adjust: { ...defaults, x: 9 } },
    })
    state = reduce(state, { type: 'drawing', source: first.source, drawing })
    expect(state.engine).toBe('gemini')
    const next = project('dos')
    expect(reduce(state, { type: 'open', project: next })).toEqual({ ...emptySession, project: next })
  })

  it('la primera foto respeta la vista elegida mientras cargaba', () => {
    const state = reduce(emptySession, { type: 'set', patch: { mode: 'Lápiz', grid: true } })
    const first = project('demo')
    expect(reduce(state, { type: 'open', project: first })).toMatchObject({ mode: 'Lápiz', grid: true })
    // Lo recuperado de la visita anterior prevalece.
    const saved: Partial<Session> = { mode: 'Foto', step: 3 }
    expect(reduce(state, { type: 'open', project: first, saved })).toMatchObject({
      mode: 'Foto',
      step: 3,
    })
  })

  it('un resultado tardío de otra foto no cambia nada', () => {
    const old = project('una').source
    const state = opened('dos')
    expect(reduce(state, { type: 'studies', source: old, studies: studies('a'), isolated: false })).toBe(
      state,
    )
    expect(reduce(state, { type: 'studyFailed', source: old })).toBe(state)
    expect(reduce(state, { type: 'drawing', source: old, drawing })).toBe(state)
  })

  it('el grafito local no pisa un dibujo externo, y se puede volver a él', () => {
    let state = opened()
    const { source } = state.project!
    state = reduce(state, { type: 'drawing', source, drawing })
    const local = studies('local')
    state = reduce(state, { type: 'studies', source, studies: local, isolated: false })
    expect(state.project!.studies).toBe(drawing.studies)
    state = reduce(state, { type: 'local' })
    expect(state).toMatchObject({ engine: 'local', sketch: undefined })
    expect(state.project!.studies).toBe(local)
  })

  it('un fallo del dibujo queda señalado hasta que un cálculo termina', () => {
    let state = opened()
    const { source } = state.project!
    state = reduce(state, { type: 'studyFailed', source })
    expect(state.studyFailed).toBe(true)
    state = reduce(state, { type: 'studies', source, studies: studies('a'), isolated: false })
    expect(state.studyFailed).toBe(false)
    // Si ya hay un dibujo a la vista, un fallo posterior no lo oculta.
    expect(reduce(state, { type: 'studyFailed', source }).studyFailed).toBe(false)
  })

  it('reintentar la detección solo descarta las correcciones si encuentra un rostro', () => {
    const adjust = { ...defaults, x: 9 }
    const state = reduce(opened(), { type: 'set', patch: { adjust } })
    const { source, points } = state.project!
    const face = (automatic: boolean) =>
      reduce(state, { type: 'face', source, face: { points, automatic, detectorFailed: false } })
    expect(face(false).adjust).toBe(adjust)
    expect(face(true).adjust).toBe(defaults)
  })

  it('deshace, rehace y olvida lo deshecho al dibujar de nuevo', () => {
    const [a, b, c] = [stroke(1), stroke(2), stroke(3)]
    let state = [a, b].reduce((s, stroke) => reduce(s, { type: 'stroke', stroke }), opened())
    state = reduce(state, { type: 'undo' })
    expect(state.strokes).toEqual([a])
    expect(reduce(state, { type: 'redo' }).strokes).toEqual([a, b])
    state = reduce(state, { type: 'stroke', stroke: c })
    expect(reduce(state, { type: 'redo' })).toBe(state)
    expect(reduce(state, { type: 'clear' }).strokes).toEqual([])
  })

  it('reconoce cuándo hay trabajo propio que conservar', () => {
    const demo = { ...opened(), project: { ...project('demo'), demo: true } }
    expect(hasWork(demo)).toBe(false)
    expect(hasWork(reduce(demo, { type: 'set', patch: { step: 5 } }))).toBe(false)
    expect(hasWork(reduce(demo, { type: 'stroke', stroke: stroke(1) }))).toBe(true)
    expect(hasWork(opened())).toBe(true)
  })
})

describe('copia para guardar', () => {
  it('codifica la foto una sola vez y repite el mismo objeto si no cambia', async () => {
    const state = opened()
    const first = (await snapshotOf(state))!
    const second = (await snapshotOf(reduce(state, { type: 'stroke', stroke: stroke(1) })))!
    expect(second.photo).toBe(first.photo)
    expect(state.project!.source.toBlob).toHaveBeenCalledTimes(1)
    expect(first.photo).toMatchObject({ demo: false, automatic: true, image: { type: 'image/png' } })
  })

  it('la demo no ocupa espacio y nunca se guardan claves', async () => {
    const state = { ...opened(), project: { ...project('demo'), demo: true } }
    const { source } = state.project
    const snapshot = (await snapshotOf(reduce(state, { type: 'drawing', source, drawing })))!
    expect(snapshot.photo).toEqual({ demo: true })
    expect(Object.keys(snapshot.sketch!.settings)).toEqual(['provider', 'model', 'endpoint', 'prompt'])
    expect(source.toBlob).not.toHaveBeenCalled()
  })
})
