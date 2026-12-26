import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from './Controls'

interface ModalProps {
  label: string
  className?: string
  /** Escape, el gesto de volver de Android o, si se permite, un toque fuera. */
  dismiss: () => void
  /** Sigue abierto aunque el navegador insista en cerrarlo. */
  locked?: boolean
  /** Un toque fuera no lo cierra. */
  firm?: boolean
  children: ReactNode
}

export function Modal({ label, className, dismiss, locked, firm, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressedOutside = useRef(false)
  // La limpieza de useLayoutEffect se ejecuta con el diálogo aún en la página: el
  // navegador puede devolver el foco al botón que lo abrió.
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={className}
      onCancel={(e) => {
        if (e.target !== ref.current) return
        e.preventDefault()
        dismiss()
      }}
      // Chromium cierra el diálogo con un segundo Escape aunque se cancele el primero.
      // Sin esto, React seguiría creyendo que está abierto y no abriría ningún otro.
      onClose={(e) => {
        if (e.target !== ref.current) return
        if (locked) ref.current.showModal()
        dismiss()
      }}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === ref.current
      }}
      // Seleccionar texto y soltar fuera también termina en un clic sobre el fondo.
      onClick={(e) => {
        if (!firm && e.target === ref.current && pressedOutside.current) dismiss()
      }}
    >
      {children}
    </dialog>
  )
}

interface DialogProps {
  close: () => void
  title: string
  /** Motivo por el que no se puede cerrar todavía. Se muestra al intentarlo. */
  locked?: string
  className?: string
  children: ReactNode
}

export function Dialog({ close, title, locked, className, children }: DialogProps) {
  const [insisted, setInsisted] = useState(false)
  const attempt = () => (locked ? setInsisted(true) : close())
  return (
    <Modal label={title} className={className} dismiss={attempt} locked={!!locked}>
      <div className="dialog-content">
        <div className="dialog-title">
          <h2>{title}</h2>
          <IconButton label="Cerrar" onClick={attempt}>
            <X />
          </IconButton>
        </div>
        {children}
        <p role="status" className="warning dialog-locked">
          {insisted && locked}
        </p>
      </div>
    </Modal>
  )
}
