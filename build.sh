#!/bin/sh
# Builds the engine: Blood to WebAssembly.
set -e
cd "$(dirname "$0")/core"
blood build rubric --cdylib --target wasm32-unknown-unknown -o ../web/rubric.wasm
