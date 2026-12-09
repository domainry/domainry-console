#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ -e "$project_root/go.work" ]]; then
  echo "go.work is forbidden" >&2
  exit 1
fi
if [[ -d "$project_root/vendor" || -d "$project_root/frontend/vendor" ]]; then
  echo "vendored dependency source is forbidden" >&2
  exit 1
fi
if [[ -e "$project_root/.bootstrap-model.json" ]]; then
  echo "builder bootstrap residue is forbidden" >&2
  exit 1
fi
if rg -n -i 'domainry-builder|@domainry/builder|builder-cli|builder[[:space:]_-]+cli|\.bootstrap-model\.json' "$project_root/backend" "$project_root/frontend/src" >/dev/null; then
  echo "builder-owned delivery references are forbidden" >&2
  exit 1
fi
if [[ ! -f "$project_root/backend/model.json" || ! -f "$project_root/frontend/public/asset-manifest.json" ]]; then
  echo "source-owned model or frontend manifest is missing" >&2
  exit 1
fi

for retired_source in \
  "$project_root/backend/internal/httpapi/source.go" \
  "$project_root/backend/internal/httpapi/guard.go" \
  "$project_root/backend/internal/httpapi/code_control.go" \
  "$project_root/backend/internal/httpapi/service_conversation.go" \
  "$project_root/frontend/src/pages/SourceControlPages.tsx" \
  "$project_root/frontend/src/pages/CodeControlPages.tsx" \
  "$project_root/frontend/src/pages/GuardPage.tsx"; do
  if [[ -e "$retired_source" ]]; then
    echo "retired Guard/Model/Secret Console ownership returned: $retired_source" >&2
    exit 1
  fi
done
if rg -n 'DOMAINRY_(GUARD|MODEL|SECRET)_(ENDPOINT|TOKEN_FILE)|/api/(sources|guard)/|sourceClientsFromEnvironment|type sourceClient struct|projectClient\.(models|modelPolicies|secrets|guard)' \
  "$project_root/backend" "$project_root/frontend/src" >/dev/null; then
  echo "retired Guard/Model/Secret Console BFF contract is forbidden" >&2
  exit 1
fi
if rg -n 'PRAXIS_CONTROL_(ENDPOINT|CONTEXT_KEY_FILE)|X-Domainry-User-Context|domainry-control-principal|console-code-messages|code_message_binding' \
  "$project_root/backend" "$project_root/frontend/src" "$project_root/backend/model.json" >/dev/null; then
  echo "retired Console-to-Control HMAC or message proxy contract is forbidden" >&2
  exit 1
fi
if rg -n '/api/code/|codeControl\(|codeControlActions' "$project_root/backend" >/dev/null ||
  rg -n --glob '!*.test.*' '/api/code/|CodeControlPages|projectClient\.code\.' "$project_root/frontend/src" >/dev/null; then
  echo "retired Console Code page, client, or BFF contract is forbidden" >&2
  exit 1
fi

