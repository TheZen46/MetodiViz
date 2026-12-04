#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d "node_modules" ]; then
  echo "Installazione dipendenze al primo avvio..."
  npm install
fi

echo "Avvio MetodiViz nel browser..."
npm run dev -- --open
