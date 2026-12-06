#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
product_root="$project_root/.build/product"

"$project_root/scripts/build.sh"
cd "$product_root"
exec env \
  APP_ENV=development \
  PORT=31800 \
  HTTP_BIND_HOST=127.0.0.1 \
  APP_DB_PATH="$project_root/data/console.db" \
  KNOWLEDGE_FILE_STORAGE_DRIVER="${KNOWLEDGE_FILE_STORAGE_DRIVER:-local}" \
  KNOWLEDGE_STORAGE_PATH="${KNOWLEDGE_STORAGE_PATH:-$project_root/data/knowledge-storage}" \
  AUTH_DEFAULT_PASSWORD='Domainry!123' \
  AUTH_INITIAL_CREDENTIAL_ROTATION_REQUIRED=false \
  DOMAINRY_MODEL_TOKEN_FILE="${DOMAINRY_MODEL_TOKEN_FILE:-$project_root/config/tokens/model.token}" \
  DOMAINRY_USAGE_TOKEN_FILE="${DOMAINRY_USAGE_TOKEN_FILE:-$project_root/config/tokens/usage.token}" \
  DOMAINRY_SECRET_TOKEN_FILE="${DOMAINRY_SECRET_TOKEN_FILE:-$project_root/config/tokens/secret.token}" \
  "$product_root/bin/domainry-console"

