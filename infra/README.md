# Infrastructure

AWS resources Shadowbox runs in its own account, in us-east-1, as CloudFormation and AWS SAM templates. Amplify Gen 3 itself (hosting, Postgres, sign-in, the Data API) is set up by `amplify.jsonc` at the repo root, not here.

| Template | What it creates |
|---|---|
| `template.yaml` (+ `samconfig.toml`) | The API stack, once per Amplify app: the Hono API on Lambda, the evidence bucket and the nightly check |
| `ci-role.yaml` | GitHub's OIDC provider and the role CI assumes to run the guard test set against Nova 2 Lite. It trusts only this repository's workflows and may only call that one model through the US profile |
| `deploy-role.yaml` | The role CI's "Deploy production" job assumes to run `aws amplifygen3 deploy -e production`. Only this repository's `production` environment can assume it |

## The API stack

One stack per Amplify Gen 3 app: `shadowbox-dev-api` for the dev app and `shadowbox-api` for production. Each holds:

- **The API:** the Hono app in `api/` on one Lambda, behind a Function URL with CORS for the app's addresses only. Every deploy publishes a version and points the `live` alias at it.
- **The evidence bucket:** private, encrypted, HTTPS only, with CORS for pre-signed POST uploads from the app. A lifecycle rule deletes anything under `cases/` after 61 days, as a backstop to the nightly purge.
- **The nightly check:** a Lambda that EventBridge Scheduler runs at 3 AM Toronto time. It calls `/health` and emails the alert address through SNS if it fails.

The API may call Nova 2 Lite only through the `us.` inference profile, so prompts stay in US Regions.

### Deploy

Needs the AWS CLI, the AWS SAM CLI and Shadowbox's AWS account. Bundle from the repo root, then deploy from `infra/`, where SAM finds `template.yaml` and `samconfig.toml`. If SAM can't read your `aws login` session, run `eval "$(aws configure export-credentials --profile shadowbox --format env)"` first.

```bash
# 1. Bundle the Lambda code into api/dist
npm ci --prefix api && npm run bundle --prefix api

# 2. Read the backend's URL and publishable key for the app
aws amplifygen3 backend info -e production --app shadowbox --output json

# 3. Deploy (dev: --config-env dev, and the dev app's values). SAM shows the change set
#    and asks before it changes anything.
cd infra
sam deploy --config-env prod --parameter-overrides \
  AppName=shadowbox \
  AllowedOrigins=https://<the production web address> \
  BackendUrl=<BackendUrl> PublishableKey=<PublishableKey> \
  PurgeSecret=<32+ random characters> AlertEmail=<alert address> \
  AppVersion=$(git -C .. rev-parse --short HEAD) DeployId=$(date +%s)
```

Then confirm the SNS subscription email, and check the stack's `ApiUrl` output: `curl <ApiUrl>health` answers `{"ok":true,...}`. The web app's `VITE_API_BASE_URL` is that `ApiUrl` without its trailing slash: `aws amplifygen3 var set VITE_API_BASE_URL <ApiUrl without the slash> -e production --app shadowbox` (dev: `-e preview --app shadowbox-dev`), then the app's next deploy builds it in.

**The purge secret.** Make it with `openssl rand -hex 24` for a stack's first deploy. On later deploys, pass the one the stack already has, so it doesn't change under you:

```bash
FN=$(aws cloudformation describe-stack-resource --stack-name shadowbox-api \
  --logical-resource-id ApiFunction --query StackResourceDetail.PhysicalResourceId --output text)
PURGE=$(aws lambda get-function-configuration --function-name "$FN" \
  --query Environment.Variables.PURGE_SECRET --output text)
# ... sam deploy ... PurgeSecret="$PURGE" ...
```

To keep a copy in a password manager, copy it straight to the clipboard, paste it, then copy something else. It never shows on screen and never goes in an email or a file: `aws lambda get-function-configuration --function-name "$FN" --query Environment.Variables.PURGE_SECRET --output text | pbcopy`.

### Roll back the API

```bash
aws lambda list-versions-by-function --function-name <ApiFunction name> --query 'Versions[].Version'
aws lambda update-alias --function-name <ApiFunction name> --name live --function-version <last good version>
```

The Function URL serves the `live` alias, so this takes effect at once. The next `sam deploy` moves the alias forward again.

## Set up the CI roles

Once, with the account's admin profile:

```bash
aws cloudformation deploy --template-file infra/ci-role.yaml --stack-name shadowbox-ci-role --capabilities CAPABILITY_NAMED_IAM --region us-east-1
aws cloudformation deploy --template-file infra/deploy-role.yaml --stack-name shadowbox-deploy-role --capabilities CAPABILITY_NAMED_IAM --region us-east-1

# Each stack's RoleArn output becomes a secret, so the account ID never shows in the
# repo's public Actions logs. Piping it in keeps it off the screen too.
aws cloudformation describe-stacks --stack-name shadowbox-ci-role --region us-east-1 \
  --query "Stacks[0].Outputs[?OutputKey=='RoleArn'].OutputValue" --output text | gh secret set AWS_GUARD_ROLE_ARN
aws cloudformation describe-stacks --stack-name shadowbox-deploy-role --region us-east-1 \
  --query "Stacks[0].Outputs[?OutputKey=='RoleArn'].OutputValue" --output text | gh secret set AWS_DEPLOY_ROLE_ARN --env production

# A repo variable switches each job on, once its role and the AWS side are ready.
gh variable set GUARD_LIVE --body on          # once Nova 2 Lite answers
gh variable set DEPLOY_PRODUCTION --body on   # once the production app exists
```

The deploy job runs in a GitHub environment named `production` (repo Settings, Environments), which holds its role's secret. Both jobs also mask the account ID in their logs.
