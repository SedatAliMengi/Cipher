import type { CipherApi } from '../electron/types'

declare global {
  interface Window {
    cipher: CipherApi
  }
}
