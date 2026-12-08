# The standard tools BioLoom is compared with, at fixed Ubuntu 24.04 package versions.
#     docker build -t bioloom-bench benchmarks
FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      clustalo mafft emboss prodigal aragorn \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /w
