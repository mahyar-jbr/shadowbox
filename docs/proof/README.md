# Proof: the Amplify skill in the AWS Agent Toolkit

The hackathon Terms ask us to install the AWS Agent Toolkit with the AWS Amplify skill "and use it to build the application". This folder shows both: the install, then each step of the build the skill guided.

| What | Value |
|---|---|
| Skill | `aws-amplify`, version v3 (covers Amplify Gen 3: `amplify.jsonc`, `aws amplifygen3`) |
| Installed with | AWS CLI 2.43.3 (the toolkit needs 2.35.0 or later) |
| Installed to | The shared skills folder, `~/.agents/skills` |

## The install

```
$ aws agent-toolkit add-skill --skill-name aws-amplify --agent universal --region us-east-1
  Installed aws-amplify (v3) to Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf) — ~/.agents/skills.
```

This is the command's own output, copied as it printed.

## Screenshot

![The add-skill command in a terminal, answering that aws-amplify v3 is already installed](agent-toolkit-install.png)

The same command, run again later the same day in Mahyar's terminal, so it answers that `aws-amplify` (v3) is already installed in `~/.agents/skills`. Nothing else is on screen.

## How the skill built the app

We read the skill's own files (`SKILL.md` and `references/` in `~/.agents/skills/aws-amplify`) before each Gen 3 step and did what they say. These are the steps it guided, with the skill file behind each one.

| Date | Ticket | Step | What the skill told us | Skill file |
|---|---|---|---|---|
| Dec 7 | SB-11 | Set up the Gen 3 app in our repo | `local init --type fullstack` adds the backend files and `migrations/`. `amplify.jsonc` sits at the repo root and builds the web app in `web/`, publishing `web/dist` | `getting-started.md`, `backend-start.md`, `backend-local-setup.md`, `core-app.md` |
| Dec 7 | SB-11 | Make deep links work | `spa_fallback` serves `index.html` for every page of a single-page app | `core-routes.md` |
| Dec 7 | SB-11 | Set up sign-in | A `backend.auth` block replaces the defaults whole, so it must keep email and password on. Set `appName` so users don't see "App". List in `trustedOrigins` only origins Amplify doesn't host, such as the local dev server, and never `*` | `backend-auth-config.md`, `backend-local-dev-server.md` |
| Dec 7 | SB-11 | Run the backend on this machine | `local run` starts Postgres, sign-in and the Data API on Docker. We tested sign-up and a token against it | `backend-local-run.md` |
| Dec 7 | SB-11 | Set the rules for database changes | Each change is a new file in `migrations/`. Never edit one that has run. Every table's migration also grants access and turns on row-level security | `SKILL.md` (Backend Rules 2 and 4), `backend-migrations-create.md`, `backend-migrations-applied.md` |
| Dec 7 | SB-12 | Check the Gen 3 facts our design depends on | On a deployed app, sign-in keeps the session in the browser and sends a token, with no cookies across sites, so the web app, backend and API can live on different addresses. Each environment's database starts empty. Results in [ARCHITECTURE.md, section 14](../../ARCHITECTURE.md#14-to-verify) | `backend-sdk-auth.md`, `backend-environments.md` |
| Dec 7 | SB-53 | Deploy production only from CI | GitHub Actions signs in with OIDC and a role to assume. A production deploy waits for the owner's own yes, so it runs only from CI on `main`, after every check passes | `SKILL.md` (Critical Rule 3), `deployment-ci-cd.md` |
| Dec 7 | SB-13 | Handle the new account's app limit | Creating the first app failed because the new account's app limit was 0. The skill's error table says not to retry `create` and to contact AWS Support, so we asked AWS to raise the limit | `troubleshooting-errors.md` |
