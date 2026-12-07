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

echo "== AMRFinderPlus amr_report"
cd /src/amr-amrfinder_v4.2.7
# musl defines stderr as a macro, which clashes with a member of that name in struct Warning.
sed -i '/^struct Warning/,/^};/ s/\bstderr\b/stderr_/g' common.hpp
# WebAssembly is 32-bit. amr_report only stores protein positions and counts, so a 4-byte
# size_t is enough; crosscheck.py confirms the output equals the native build.
sed -i 's/^  static_assert (sizeof (size_t) == 8);/  \/\/ size_t is 4 bytes in WebAssembly/' common.cpp
# WebAssembly has no stack traces; they are only used in crash messages.
mkdir -p stub
printf '%s\n' '#pragma once' \
  'static inline int backtrace(void **b, int n) { (void)b; (void)n; return 0; }' \
  'static inline char **backtrace_symbols(void *const *b, int n) { (void)b; (void)n; return 0; }' > stub/execinfo.h
em++ $FLAGS -std=gnu++17 -fexceptions -Istub -sEXPORT_NAME=createAmrReport -DNDEBUG -DSVN_REV='"4.2.7"' -w \
  amr_report.cpp common.cpp gff.cpp alignment.cpp seq.cpp graph.cpp -o /out/amr_report.mjs

ls -l /out
