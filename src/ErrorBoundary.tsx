import { Component, type ReactNode } from 'react'
import { createStore } from './persistence'

/** Última barrera. Sin ella, un error al pintar dejaría la pantalla en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  private discard = async () => {
    // Si el almacenamiento también falla, recargar sigue siendo la mejor salida.
    await createStore()
      .clear()
      .catch(() => {})
    location.reload()
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <main className="crash" role="alert">
        <h1>El taller se ha detenido</h1>
        <p>
          Ha ocurrido un error inesperado, quizá por falta de memoria. Tu foto y tus trazos se guardan
          automáticamente en este navegador. Vuelve a cargar para recuperarlos.
        </p>
        <button className="primary" onClick={() => location.reload()}>
          Volver a cargar
        </button>
        <p>
          Si el error se repite al cargar, empieza un proyecto nuevo. Se borrará el trabajo guardado.
        </p>
        <button className="secondary" onClick={this.discard}>
          Borrar el trabajo guardado y empezar de nuevo
        </button>
      </main>
    )
  }
}
