# API stack

One AWS SAM stack per Amplify Gen 3 app: `shadowbox-dev-api` for the dev app and `shadowbox-api` for production, both in us-east-1. Each holds:

- **The API:** the Hono app in `api/` on one Lambda, behind a Function URL with CORS for the app's addresses only. Every deploy publishes a version and points the `live` alias at it.
- **The evidence bucket:** private, encrypted, HTTPS only, with CORS for pre-signed POST uploads from the app. A lifecycle rule deletes anything under `cases/` after 61 days, as a backstop to the nightly purge.
- **The nightly check:** a Lambda that EventBridge Scheduler runs at 3 AM Toronto time. It calls `/health` and emails the alert address through SNS if it fails.

The API may call Nova 2 Lite only through the `us.` inference profile, so prompts stay in US Regions.

## Deploy

Needs the AWS CLI, the AWS SAM CLI and Shadowbox's AWS account. Run from the repo root.

```bash
# 1. Bundle the Lambda code into api/dist
npm ci --prefix api && npm run bundle --prefix api

# 2. Read the backend's URL and publishable key for the app
aws amplifygen3 backend info -e production --app shadowbox --output json

# 3. Deploy (dev: --config-env dev, and the dev app's values)
sam deploy --config-file infra/samconfig.toml --config-env prod --parameter-overrides \
  AppName=shadowbox \
  AllowedOrigins=https://<the production web address> \
  BackendUrl=<BackendUrl> PublishableKey=<PublishableKey> \
  PurgeSecret=<32+ random characters> AlertEmail=<alert address> \
  AppVersion=$(git rev-parse --short HEAD)
```

Then confirm the SNS subscription email, and check the stack's `ApiUrl` output: `curl <ApiUrl>health` answers `{"ok":true,...}`. The web app's `VITE_API_BASE_URL` is that `ApiUrl` without its trailing slash.

## Roll back the API

```bash
aws lambda list-versions-by-function --function-name <ApiFunction name> --query 'Versions[].Version'
aws lambda update-alias --function-name <ApiFunction name> --name live --function-version <last good version>
```

The Function URL serves the `live` alias, so this takes effect at once. The next `sam deploy` moves the alias forward again.
