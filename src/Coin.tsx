/** La moneda del taller: la esfera de la marca, con sus dos ejes, vista de canto. */
export function Coin() {
  return (
    <svg
      className="coin"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="10.4" cy="12" r="8.2" />
      <path d="M13.8 3.9c4.4.7 7.4 4 7.4 8.1s-3 7.4-7.4 8.1" />
      <path d="M3 9.9c4.2 2 10.2 2.1 15-.2M11.4 4c-3.6 4-3.9 11.6-.5 16" strokeWidth="1.25" />
    </svg>
  )
}
