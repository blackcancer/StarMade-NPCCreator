#!/usr/bin/env bash
set -euo pipefail

readonly ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly BUILD_DIR="${ROOT}/.contract-fixture-build"
readonly CLASSPATH="/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*"
trap 'rm -rf "${BUILD_DIR}"' EXIT

mkdir -p "${BUILD_DIR}"
java -m jdk.compiler/com.sun.tools.javac.Main -cp "${CLASSPATH}" -d "${BUILD_DIR}" "${ROOT}/test/contracts/java/EngineContractFixture.java" "${ROOT}/test/contracts/java/LuaJContractFixture.java"
java -cp "${BUILD_DIR}:${CLASSPATH}" EngineContractFixture
java -cp "${BUILD_DIR}:${CLASSPATH}" LuaJContractFixture
printf '%s\n' 'ENGINE_CONTRACT_HARNESS_COMPLETE'
