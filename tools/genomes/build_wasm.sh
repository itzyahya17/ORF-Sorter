#!/bin/sh
# Runs inside the emscripten/emsdk Docker image (see build_wasm.py).
# /src holds the unpacked sources, /out receives <tool>.mjs and <tool>.wasm.
set -eu

FLAGS="-O3 -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH=1 \
  -sINITIAL_MEMORY=64MB -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=8MB -sINVOKE_RUN=0 -sEXIT_RUNTIME=1 \
  -sFORCE_FILESYSTEM=1 -sEXPORTED_RUNTIME_METHODS=FS,callMain"

echo "== Prodigal"
cd /src/Prodigal-2.6.3
emcc $FLAGS -sEXPORT_NAME=createProdigal -w *.c -lm -o /out/prodigal.mjs

echo "== ARAGORN"
cd /src
emcc $FLAGS -sEXPORT_NAME=createAragorn -w aragorn1.2.41.c -lm -o /out/aragorn.mjs

echo "== PILER-CR"
cd /src/pilercr1.06
em++ $FLAGS -std=c++14 -sEXPORT_NAME=createPilercr -DNDEBUG=1 -w $(ls *.cpp | grep -Ev "utils_(linux|unix|win32)") -lm -o /out/pilercr.mjs

ls -l /out
