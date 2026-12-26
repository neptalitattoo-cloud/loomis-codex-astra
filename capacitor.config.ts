/**
 * Configuración de Capacitor para empaquetar el taller en iOS y Android.
 *
 * Capacitor todavía no es una dependencia: así `npm ci`, la web y su copia sin conexión
 * no cambian. Este tipo describe los campos que se usan. Al instalar `@capacitor/cli`,
 * sustitúyelo por `import type { CapacitorConfig } from '@capacitor/cli'`.
 * Los pasos están en docs/capacitor.md.
 */
type CapacitorConfig = {
  appId: string
  appName: string
  webDir: string
  backgroundColor?: string
  loggingBehavior?: 'none' | 'debug' | 'production'
  server?: {
    androidScheme?: string
    iosScheme?: string
    hostname?: string
    cleartext?: boolean
  }
  ios?: {
    contentInset?: 'automatic' | 'scrollableAxes' | 'never' | 'always'
    preferredContentMode?: 'recommended' | 'desktop' | 'mobile'
    scrollEnabled?: boolean
  }
  android?: {
    allowMixedContent?: boolean
    captureInput?: boolean
    webContentsDebuggingEnabled?: boolean
  }
}

const config = {
  // PROVISIONAL. Tras publicar la app no se puede cambiar: confírmalo junto con la marca.
  appId: 'com.neptalitattoo.loomistaller',
  appName: 'Loomis · Taller de retrato',
  // Compila antes con `VITE_BASE=./ npm run build`. Las rutas de GitHub Pages no existen aquí.
  webDir: 'dist',
  backgroundColor: '#1d1e20',
  // Sin registros en la versión publicada.
  loggingBehavior: 'debug',
  server: {
    // Contextos seguros en ambos sistemas. WKWebView no admite https para archivos propios.
    androidScheme: 'https',
    iosScheme: 'capacitor',
    hostname: 'localhost',
    cleartext: false,
  },
  ios: {
    // El CSS ya reserva las zonas de la muesca y del indicador de inicio.
    contentInset: 'never',
    // En iPad, «recommended» pediría la versión de escritorio.
    preferredContentMode: 'mobile',
  },
  android: {
    allowMixedContent: false,
    // El teclado alternativo de Capacitor pierde la autocorrección. No hace falta.
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
} as const satisfies CapacitorConfig

export default config
