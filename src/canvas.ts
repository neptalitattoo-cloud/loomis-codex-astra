/** Safari devuelve null si se agota la memoria de lienzos. Falla con un mensaje claro. */
export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No hay memoria para preparar el lienzo. Cierra otras pestañas.')
  return context
}
