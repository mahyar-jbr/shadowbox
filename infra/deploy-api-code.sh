#!/usr/bin/env bash
# Puts a new API bundle on each named API stack's two Lambdas, without touching the
# stack's template or settings. The API gets a new version, and its live alias moves to
# it; if /health doesn't answer ok, the alias goes back to the version before and the
# script stops, so later stacks keep their code. The nightly check runs the new code
# from its next run. Every AWS call prints only the field it needs: the functions'
# settings hold secrets.
#
# Usage: infra/deploy-api-code.sh <bundle.zip> <stack> [<stack> ...]
# CI runs it with shadowbox-dev-api first, then shadowbox-api.
set -euo pipefail
zip="$1"
shift

physical() {
  aws cloudformation describe-stack-resource --stack-name "$1" --logical-resource-id "$2" \
    --query StackResourceDetail.PhysicalResourceId --output text
}

for stack in "$@"; do
  api=$(physical "$stack" ApiFunction)
  nightly=$(physical "$stack" NightlyFunction)
  url=$(aws cloudformation describe-stacks --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
  previous=$(aws lambda get-alias --function-name "$api" --name live --query FunctionVersion --output text)

  version=$(aws lambda update-function-code --function-name "$api" --zip-file "fileb://$zip" \
    --publish --query Version --output text)
  aws lambda wait published-version-active --function-name "$api" --qualifier "$version"
  aws lambda update-alias --function-name "$api" --name live --function-version "$version" \
    --query FunctionVersion --output text > /dev/null
  echo "$stack: API version $previous -> $version"

  # A backend asleep after 5 idle minutes takes a few seconds to wake.
  ok=""
  for _ in 1 2 3 4; do
    if curl -sf --max-time 15 "${url}health" | grep -q '"ok":true'; then ok=1; break; fi
    sleep 10
  done
  if [ -z "$ok" ]; then
    aws lambda update-alias --function-name "$api" --name live --function-version "$previous" \
      --query FunctionVersion --output text > /dev/null
    echo "::error::$stack: /health failed on version $version, so the live alias is back on $previous."
    exit 1
  fi

  aws lambda update-function-code --function-name "$nightly" --zip-file "fileb://$zip" \
    --query LastUpdateStatus --output text > /dev/null
  aws lambda wait function-updated --function-name "$nightly"
  echo "$stack: /health ok on version $version; the nightly check has the new code"
done
