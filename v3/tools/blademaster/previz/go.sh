#!/bin/bash
# Blademaster ultimate previz: bash v3/tools/blademaster/previz/go.sh <version> [step_s]   -> previz/out/<version>.gif
set -eo pipefail
cd "$(cd "$(dirname "$0")" && pwd)" && mkdir -p out
python3 previz.py "$1" | cut -c1-600
node shoot.js "$1" "${2:-0.05}" && python3 compose.py "$1"
