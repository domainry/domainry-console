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
if rg -n 'domainry-builder|Blueprint|Manifest' "$project_root/backend" "$project_root/frontend/src" >/dev/null; then
  echo "builder-owned delivery references are forbidden" >&2
  exit 1
fi
if [[ ! -f "$project_root/backend/model.json" || ! -f "$project_root/frontend/public/asset-manifest.json" ]]; then
  echo "source-owned model or frontend manifest is missing" >&2
  exit 1
fi

