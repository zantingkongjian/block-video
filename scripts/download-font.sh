#!/bin/sh
# Download Noto Sans SC (SIL OFL 1.1) into cache/fonts. Not committed.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DEST="$ROOT/cache/fonts/NotoSansSC-Regular.otf"
mkdir -p "$ROOT/cache/fonts"
if [ -s "$DEST" ]; then
  echo "$DEST"
  exit 0
fi
URL="https://github.com/notofonts/noto-cjk/raw/main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf"
echo "downloading Noto Sans SC..."
curl -fsSL -o "$DEST" -L "$URL"
echo "$DEST"
