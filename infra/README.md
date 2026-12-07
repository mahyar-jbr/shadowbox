# Infrastructure

AWS resources Shadowbox runs in its own account, in us-east-1, as CloudFormation templates. Amplify Gen 3 itself (hosting, Postgres, sign-in, the Data API) is set up by `amplify.jsonc` at the repo root, not here.

| Template | What it creates |
|---|---|
| `ci-role.yaml` | GitHub's OIDC provider and the role CI assumes to run the guard test set against Nova 2 Lite. It trusts only this repository's workflows and may only call that one model through the US profile |
| `deploy-role.yaml` | The role CI's "Deploy production" job assumes to run `aws amplifygen3 deploy -e production`. Only this repository's `production` environment can assume it |

The API stack (the Hono API on Lambda, the evidence bucket and the nightly check) lands here with its own template.

## Set up the CI roles

Once, with the account's admin profile:

```bash
aws cloudformation deploy --template-file infra/ci-role.yaml --stack-name shadowbox-ci-role --capabilities CAPABILITY_NAMED_IAM --region us-east-1
aws cloudformation deploy --template-file infra/deploy-role.yaml --stack-name shadowbox-deploy-role --capabilities CAPABILITY_NAMED_IAM --region us-east-1

# Each stack's RoleArn output becomes a repo variable; the jobs switch on when it exists.
gh variable set AWS_GUARD_ROLE_ARN --body <ci-role RoleArn>
gh variable set AWS_DEPLOY_ROLE_ARN --body <deploy-role RoleArn>
```

Also create a GitHub environment named `production` (repo Settings, Environments) for the deploy job.
