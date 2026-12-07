# Proof: the Amplify skill in the AWS Agent Toolkit

The hackathon asks for proof that the Amplify skill was installed in the AWS Agent Toolkit. We installed it on Dec 7, 2026.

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

## How we use the skill

We build on Gen 3 with the skill's tested steps. The Gen 3 facts our design depends on, checked against the skill and the official AWS docs, are in [ARCHITECTURE.md, section 14](../../ARCHITECTURE.md#14-to-verify).
