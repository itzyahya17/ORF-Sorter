#!/bin/sh
# Runs inside the emscripten/emsdk Docker image (see build_wasm.py).
# /src holds the unpacked ViennaRNA source, /out receives rnafold.mjs and rnafold.wasm.
set -eu

FLAGS="-O3 -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH=1 \
  -sINITIAL_MEMORY=64MB -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=8MB -sINVOKE_RUN=0 -sEXIT_RUNTIME=1 \
  -sFORCE_FILESYSTEM=1 -sEXPORTED_RUNTIME_METHODS=FS,callMain"

# Building inside the container is much faster than on a Windows folder shared with Docker.
# -a keeps the file times, so make does not try to rerun autotools.
cp -a /src/ViennaRNA-2.7.2 /tmp/v
cd /tmp/v
echo "== configure"
# No threads, OpenMP, SIMD or extra libraries: none of them exist in a plain WebAssembly build.
CFLAGS="-O3" emconfigure ./configure -q --disable-shared --enable-static --disable-openmp --disable-pthreads --disable-simd \
  --disable-lto --disable-mpfr --disable-tty-colors --disable-unittests --without-svm --without-gsl --without-swig \
  --without-perl --without-python --without-doc --without-cla --without-check --without-kinfold --without-forester \
  --without-rnalocmin --without-json > /tmp/configure.log 2>&1 || { tail -30 /tmp/configure.log; exit 1; }
echo "== RNAlib"
emmake make -j"$(nproc)" -C src/ViennaRNA > /tmp/lib.log 2>&1 || { tail -40 /tmp/lib.log; exit 1; }
echo "== RNAfold"
emmake make -C src/bin RNAfold > /tmp/bin.log 2>&1 || { tail -40 /tmp/bin.log; exit 1; }
cd src/bin
emcc $FLAGS -sEXPORT_NAME=createRnafold -o /out/rnafold.mjs RNAfold_cmdl.o RNAfold.o \
  ../ViennaRNA/.libs/libRNA_special_const.a ./.libs/libhelpers.a ../ViennaRNA/.libs/libRNA_conv.a -lm
ls -l /out
