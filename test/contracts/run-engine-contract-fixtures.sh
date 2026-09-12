#!/usr/bin/env bash
set -euo pipefail

readonly ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly BUILD_DIR="$(mktemp -d "${TMPDIR:-/tmp}/l01-engine-contract.XXXXXX")"
# Pin the class origins: LuaJ core comes from JSE; JME is available only after it.
readonly CLASSPATH="/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/luaj-jme-3.0.jar"
trap 'test -n "${BUILD_DIR}" && test -d "${BUILD_DIR}" && rm -rf -- "${BUILD_DIR}"' EXIT

run_marker() {
  local fixture="$1" marker="$2" output status
  set +e
  output="$(java -cp "${BUILD_DIR}:${CLASSPATH}" "${fixture}" 2>&1)"
  status=$?
  set -e
  printf '%s\n' "${output}"
  test "${status}" -eq 0
  [[ "${output}" == *"${marker}"* ]]
}

reject_early_zero_exit() {
  local output status
  set +e
  output="$(java -cp "${BUILD_DIR}:${CLASSPATH}" EarlyZeroExitFixture 2>&1)"
  status=$?
  set -e
  printf '%s\n' "${output}"
  test "${status}" -eq 0
  if [[ "${output}" == *"EARLY_ZERO_EXIT_FIXTURE_COMPLETE"* ]]; then
    return 1
  fi
}

java -m jdk.compiler/com.sun.tools.javac.Main -cp "${CLASSPATH}" -d "${BUILD_DIR}" \
  "${ROOT}/test/contracts/java/EngineContractFixture.java" \
  "${ROOT}/test/contracts/java/LuaJContractFixture.java" \
  "${ROOT}/test/contracts/java/EarlyZeroExitFixture.java"
run_marker EngineContractFixture ENGINE_CONTRACT_FIXTURE_COMPLETE
run_marker LuaJContractFixture LUAJ_CONTRACT_FIXTURE_COMPLETE
reject_early_zero_exit
printf '%s\n' 'ENGINE_CONTRACT_HARNESS_COMPLETE'
