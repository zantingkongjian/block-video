#!/bin/sh
# Download the official LDraw complete parts library into ./ldraw (not committed).
# License of that library is separate from this project. See NOTICE.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DEST="$ROOT/ldraw"
if [ -d "$DEST/parts" ]; then
  echo "$DEST"
  exit 0
fi
TMP=$(mktemp -d)
echo "downloading complete.zip from library.ldraw.org ..."
curl -fsSL -o "$TMP/complete.zip" -L "https://library.ldraw.org/library/updates/complete.zip"
unzip -q "$TMP/complete.zip" -d "$TMP"
# The archive extracts an ldraw/ directory.
if [ -d "$TMP/ldraw" ]; then
  rm -rf "$DEST"
  mv "$TMP/ldraw" "$DEST"
else
  echo "unexpected archive layout" >&2
  exit 1
fi
rm -rf "$TMP"
echo "$DEST"
