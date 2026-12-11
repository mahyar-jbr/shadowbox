/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Gen 3 backend's address, for Gen 3's client (vite.config.ts). Empty when not set. */
  readonly AMPLIFY_BACKEND_URL: string;
  /** The Gen 3 backend's publishable key: public, sent as apikey on every call. Empty when not set. */
  readonly AMPLIFY_BACKEND_PUBLISHABLE_KEY: string;
  /** The API's address, for example the Lambda Function URL. Empty in dev means the mock backend. */
  readonly VITE_API_BASE_URL?: string;
  /** "1" forces the mock backend. */
  readonly VITE_MOCK_API?: string;
  /** Dev only: sign in on this device and send this token, the local scripted API's fixture user token. */
  readonly VITE_FIXTURE_USER_TOKEN?: string;
  /** "1" reads replies in the natural voices (SB-88). Per environment; empty means the device's own voices. */
  readonly VITE_NATURAL_VOICES?: string;
  /** "1" shows Download PDF on the hearing pack, where its PDF route is live (SB-57). */
  readonly VITE_PACK_PDF?: string;
  /** "1" allows Night (SB-73): the device's dark mode, or the person's choice. Dev first; production after Gate 2. */
  readonly VITE_NIGHT_THEME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
