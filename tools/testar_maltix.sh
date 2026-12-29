#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 tools/validar_maltix.py maltix/maltix-roteiro.v1.json --sem-rede
node tools/testar_calc.js
node tools/testar_maltix.mjs
