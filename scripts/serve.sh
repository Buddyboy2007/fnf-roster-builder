#!/bin/sh
# Local preview: static files only, no build step.
cd "$(dirname "$0")/.." && exec python3 -m http.server "${PORT:-8790}" --bind 127.0.0.1
