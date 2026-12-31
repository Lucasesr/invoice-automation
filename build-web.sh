#!/usr/bin/env bash
# Gera dist-web/ (interface estática, sem rede). Instala dependências se faltarem; funciona em clone limpo.
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v pnpm >/dev/null 2>&1; then corepack enable; fi
pnpm install --frozen-lockfile
pnpm exec vite build --config web/vite.config.ts
test -f dist-web/index.html && echo "dist-web pronto em $(pwd)/dist-web"
