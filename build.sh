#!/bin/sh
# Builds the engine and the game: Blood to WebAssembly.
set -e
cd "$(dirname "$0")/core"
blood build paragore --cdylib --target wasm32-unknown-unknown -o ../web/paragore.wasm
cd ../game
blood build war --cdylib --target wasm32-unknown-unknown -o ../web/war.wasm
