/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Gen 3 backend's address, for Gen 3's client (vite.config.ts). Empty when not set. */
  readonly AMPLIFY_BACKEND_URL: string;
  /** The Gen 3 backend's publishable key: public, sent as apikey on every call. Empty when not set. */
  readonly AMPLIFY_BACKEND_PUBLISHABLE_KEY: string;
  /** The API's address, for example the Lambda Function URL. Empty in dev means the mock backend. */
  readonly VITE_API_BASE_URL?: string;
  /** Gen 3's Better Auth address. Defaults to /api/auth on the app's own origin. */
  readonly VITE_AUTH_BASE_URL?: string;
  /** "1" forces the mock backend. */
  readonly VITE_MOCK_API?: string;
  /** Dev only: sign in on this device and send this token, the local scripted API's fixture user token. */
  readonly VITE_FIXTURE_USER_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
