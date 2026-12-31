#!/bin/sh
# Bundles the Tiptap that the race on the page runs against.
set -e
cd "$(dirname "$0")"
npm install
npx esbuild tiptap-entry.js --bundle --minify --format=esm --outfile=../web/tiptap.js \
  --banner:js="/*! Tiptap 3.35.4 (c) Tiptap GmbH, ProseMirror (c) Marijn Haverbeke and others. Both MIT licensed: https://github.com/ueberdosis/tiptap, https://github.com/ProseMirror */"
