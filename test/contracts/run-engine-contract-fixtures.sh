#!/usr/bin/env bash
set -euo pipefail

readonly ROOT="$(realpath -e "$(dirname "${BASH_SOURCE[0]}")/../..")"
readonly BUILD_DIR="$(mktemp -d "${TMPDIR:-/tmp}/l01-engine-contract.XXXXXX")"
readonly CLASS_DIR="${BUILD_DIR}/classes"
readonly JACOCO_VERSION="0.8.13"
readonly JACOCO_DIR="${BUILD_DIR}/jacoco"
readonly JACOCO_AGENT="${JACOCO_DIR}/jacocoagent.jar"
readonly JACOCO_CLI="${JACOCO_DIR}/jacococli.jar"
# The installed StarMade manifest resolves LuaJ core from JME and JsePlatform from JSE.
readonly CLASSPATH="/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar"
cleanup() {
  local original_status=$?
  # An EXIT trap must not turn a failed qualification into success merely because
  # its best-effort cleanup succeeded (or because the build is retained).
  trap - EXIT
  if test "${L01_KEEP_FIXTURE_BUILD:-0}" = '1'; then
    printf '%s\n' "L01_FIXTURE_BUILD_RETAINED ${BUILD_DIR}"
  else
    # BUILD_DIR is readonly and originates exclusively from mktemp above.
    if rm -rf -- "${BUILD_DIR}"; then
      printf '%s\n' 'L01_FIXTURE_BUILD_REMOVED'
    else
      printf '%s\n' 'L01_FIXTURE_BUILD_REMOVE_FAILED' >&2
    fi
  fi
  exit "${original_status}"
}
trap cleanup EXIT

fetch_jacoco() {
  mkdir -p "${JACOCO_DIR}"
  curl --fail --silent --show-error --location --max-time 60 \
    "https://repo1.maven.org/maven2/org/jacoco/org.jacoco.agent/${JACOCO_VERSION}/org.jacoco.agent-${JACOCO_VERSION}-runtime.jar" \
    --output "${JACOCO_AGENT}"
  curl --fail --silent --show-error --location --max-time 60 \
    "https://repo1.maven.org/maven2/org/jacoco/org.jacoco.cli/${JACOCO_VERSION}/org.jacoco.cli-${JACOCO_VERSION}-nodeps.jar" \
    --output "${JACOCO_CLI}"
  printf '%s  %s\n' \
    '47e700ccb0fdb9e27c5241353f8161938f4e53c3561dd35e063c5fe88dc3349b' "${JACOCO_AGENT}" \
    '8f748683833d4dc4d72cea5d6b43f49344687b831e0582c97bcb9b984e3de0a3' "${JACOCO_CLI}" | sha256sum --check --status
}

assert_complete_record() {
  local fixture="$1" marker="$2" assertions="$3" execution="$4"; shift 4
  local output status output_file="${execution}.out"
  set +e
  timeout --preserve-status 30s java -javaagent:"${JACOCO_AGENT}=destfile=${execution},append=false" -cp "${CLASS_DIR}:${CLASSPATH}" "${fixture}" "$@" >"${output_file}" 2>&1
  status=$?
  set -e
  output="$(<"${output_file}")"
  printf '%s\n' "${output}"
  if test "${status}" -ne 0; then
    return 1
  else
    :
  fi
  if grep -Fqx -- "${assertions}" "${output_file}"; then
    :
  else
    printf '%s\n' 'L01_ASSERTIONS_MARKER_MISSING' >&2
    return 1
  fi
  require_marker "${marker}" "${output_file}"
}

require_marker() {
  if grep -Fqx -- "$1" "$2"; then
    :
  else
    printf '%s\n' "L01_REQUIRED_MARKER_MISSING $1" >&2
    return 1
  fi
}

require_zero_status() {
  if test "$1" -eq 0; then
    :
  else
    return 1
  fi
}

reject_non_completion_record() {
  local execution="$1"; shift
  if assert_complete_record EarlyZeroExitFixture ENGINE_CONTRACT_FIXTURE_COMPLETE ENGINE_CONTRACT_ASSERTIONS_COMPLETE "${execution}" "$@"; then
    printf '%s\n' 'unexpected accepted non-completion record' >&2
    return 1
  else
    :
  fi
}

reject_nonzero_completion_record() {
  local execution="$1"
  if assert_complete_record EarlyZeroExitFixture ENGINE_CONTRACT_FIXTURE_COMPLETE ENGINE_CONTRACT_ASSERTIONS_COMPLETE "${execution}" --nonzero; then
    printf '%s\n' 'unexpected accepted nonzero completion record' >&2
    return 1
  else
    :
  fi
}

reject_invalid_mode() {
  local fixture="$1" execution="$2" output status
  shift 2
  set +e
  output="$(timeout --preserve-status 30s java -javaagent:"${JACOCO_AGENT}=destfile=${execution},append=false" -cp "${CLASS_DIR}:${CLASSPATH}" "${fixture}" "$@" 2>&1)"
  status=$?
  set -e
  printf '%s\n' "${output}"
  if test "${status}" -ne 0; then
    :
  else
    return 1
  fi
  if [[ "${output}" == *"unsupported fixture mode"* ]]; then
    :
  else
    return 1
  fi
}

assert_native_missing_transition_exit() {
  local execution="$1" output_file status
  output_file="${execution}.out"
  set +e
  timeout --preserve-status 30s java -javaagent:"${JACOCO_AGENT}=destfile=${execution},append=false" -cp "${CLASS_DIR}:${CLASSPATH}" MissingTransitionNativeProbe --native-real >"${output_file}" 2>&1
  status=$?
  set -e
  cat "${output_file}"
  # The installed hook intentionally exits zero after catching FSMException. The
  # sentinel is immediately after that exact installed call in its real caller;
  # it must therefore be absent.  The paired control below proves the assertion
  # is live by returning through the same caller and requiring the sentinel.
  require_zero_status "${status}"
  require_marker 'NATIVE_MISSING_TRANSITION_PROBE_ENTERED' "${output_file}"
  require_marker 'org.schema.schine.ai.stateMachines.FSMException: L01_NATIVE_MISSING_TRANSITION_THROWN' "${output_file}"
  if grep -Fqx -- 'NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED' "${output_file}"; then
    printf '%s\n' 'L01_UNEXPECTED_FATAL_SENTINEL' >&2
    return 1
  else
    :
  fi
}

assert_native_missing_transition_control() {
  local execution="$1" output_file status
  output_file="${execution}.out"
  set +e
  timeout --preserve-status 30s java -javaagent:"${JACOCO_AGENT}=destfile=${execution},append=false" -cp "${CLASS_DIR}:${CLASSPATH}" MissingTransitionNativeProbe --control-return >"${output_file}" 2>&1
  status=$?
  set -e
  cat "${output_file}"
  require_zero_status "${status}"
  require_marker 'NATIVE_MISSING_TRANSITION_PROBE_ENTERED' "${output_file}"
  require_marker 'NATIVE_MISSING_TRANSITION_POST_HANDLE_SENTINEL' "${output_file}"
}

assert_native_missing_branch_control() {
  local execution="$1" output_file status
  output_file="${execution}.out"
  set +e
  timeout --preserve-status 30s java -javaagent:"${JACOCO_AGENT}=destfile=${execution},append=false" -cp "${CLASS_DIR}:${CLASSPATH}" MissingTransitionNativeProbe --missing-control-return >"${output_file}" 2>&1
  status=$?
  set -e
  cat "${output_file}"
  require_zero_status "${status}"
  require_marker 'NATIVE_MISSING_TRANSITION_PROBE_ENTERED' "${output_file}"
  require_marker 'NATIVE_MISSING_TRANSITION_POST_HANDLE_SENTINEL' "${output_file}"
}

assert_native_fatal_caller_control() {
  local execution="$1" output_file status
  output_file="${execution}.out"
  set +e
  timeout --preserve-status 30s java -javaagent:"${JACOCO_AGENT}=destfile=${execution},append=false" -cp "${CLASS_DIR}:${CLASSPATH}" MissingTransitionNativeProbe --native-real-control >"${output_file}" 2>&1
  status=$?
  set -e
  cat "${output_file}"
  require_zero_status "${status}"
  require_marker 'NATIVE_MISSING_TRANSITION_PROBE_ENTERED' "${output_file}"
  require_marker 'NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED' "${output_file}"
}

gate_coverage() {
  local branch_counter line_counter
  java -jar "${JACOCO_CLI}" merge "${BUILD_DIR}"/*.exec --destfile "${BUILD_DIR}/merged.exec"
  java -jar "${JACOCO_CLI}" report "${BUILD_DIR}/merged.exec" --classfiles "${CLASS_DIR}" --sourcefiles "${ROOT}/test/contracts/java" --xml "${BUILD_DIR}/jacoco.xml"
  branch_counter="$(grep -o '<counter type="BRANCH" missed="[0-9]*" covered="[0-9]*"/>' "${BUILD_DIR}/jacoco.xml" | tail -n 1)"
  line_counter="$(grep -o '<counter type="LINE" missed="[0-9]*" covered="[0-9]*"/>' "${BUILD_DIR}/jacoco.xml" | tail -n 1)"
  if [[ "${branch_counter}" == '<counter type="BRANCH" missed="0" covered="'*'"/>' ]]; then
    :
  else
    return 1
  fi
  if [[ "${line_counter}" == '<counter type="LINE" missed="0" covered="'*'"/>' ]]; then
    :
  else
    return 1
  fi
  printf '%s\n%s\n' "JACOCO_BRANCHES_100_PERCENT ${branch_counter}" "JACOCO_LINES_100_PERCENT ${line_counter}"
}

fetch_jacoco
mkdir -p "${CLASS_DIR}"
java -m jdk.compiler/com.sun.tools.javac.Main -cp "${CLASSPATH}:${JACOCO_AGENT}" -d "${CLASS_DIR}" \
  "${ROOT}/test/contracts/java/EngineContractFixture.java" \
  "${ROOT}/test/contracts/java/LuaJContractFixture.java" \
  "${ROOT}/test/contracts/java/EarlyZeroExitFixture.java" \
  "${ROOT}/test/contracts/java/ClassOriginFixture.java" \
  "${ROOT}/test/contracts/java/HsqldbContractFixture.java" \
  "${ROOT}/test/contracts/java/NativeHookFixture.java" \
  "${ROOT}/test/contracts/java/MissingTransitionNativeProbe.java"
assert_complete_record EngineContractFixture ENGINE_CONTRACT_FIXTURE_COMPLETE ENGINE_CONTRACT_ASSERTIONS_COMPLETE "${BUILD_DIR}/engine-normal.exec"
assert_complete_record EngineContractFixture ENGINE_CONTRACT_EXPECTED_FAILURE_COMPLETE ENGINE_CONTRACT_EXPECTED_FAILURE_ASSERTIONS_COMPLETE "${BUILD_DIR}/engine-negative.exec" --expected-failure
assert_complete_record LuaJContractFixture LUAJ_CONTRACT_FIXTURE_COMPLETE LUAJ_CONTRACT_ASSERTIONS_COMPLETE "${BUILD_DIR}/luaj-normal.exec"
assert_complete_record LuaJContractFixture LUAJ_CONTRACT_EXPECTED_FAILURE_COMPLETE LUAJ_CONTRACT_EXPECTED_FAILURE_ASSERTIONS_COMPLETE "${BUILD_DIR}/luaj-negative.exec" --expected-failure
assert_complete_record ClassOriginFixture CLASS_ORIGIN_FIXTURE_COMPLETE CLASS_ORIGIN_ASSERTIONS_COMPLETE "${BUILD_DIR}/origins.exec"
assert_complete_record HsqldbContractFixture HSQLDB_CONTRACT_FIXTURE_COMPLETE HSQLDB_CONTRACT_ASSERTIONS_COMPLETE "${BUILD_DIR}/hsqldb.exec"
assert_complete_record NativeHookFixture NATIVE_HOOK_FIXTURE_COMPLETE NATIVE_HOOK_ASSERTIONS_COMPLETE "${BUILD_DIR}/native-hook.exec"
assert_native_missing_transition_exit "${BUILD_DIR}/native-missing-transition.exec"
assert_native_missing_transition_control "${BUILD_DIR}/native-missing-transition-control.exec"
assert_native_missing_branch_control "${BUILD_DIR}/native-missing-transition-missing-control.exec"
assert_native_fatal_caller_control "${BUILD_DIR}/native-missing-transition-fatal-control.exec"
reject_invalid_mode EngineContractFixture "${BUILD_DIR}/engine-invalid-one.exec" --unsupported
reject_invalid_mode EngineContractFixture "${BUILD_DIR}/engine-invalid-many.exec" --unsupported --extra
reject_invalid_mode LuaJContractFixture "${BUILD_DIR}/luaj-invalid-one.exec" --unsupported
reject_invalid_mode LuaJContractFixture "${BUILD_DIR}/luaj-invalid-many.exec" --unsupported --extra
reject_non_completion_record "${BUILD_DIR}/early-zero.exec"
reject_non_completion_record "${BUILD_DIR}/early-substring.exec" --substring
reject_non_completion_record "${BUILD_DIR}/early-prefix.exec" --prefix
if reject_non_completion_record "${BUILD_DIR}/early-valid.exec" --valid; then
  printf '%s\n' 'L01_VALID_RECORD_REJECTED' >&2
  exit 1
else
  :
fi
reject_nonzero_completion_record "${BUILD_DIR}/early-nonzero.exec"
reject_invalid_mode EarlyZeroExitFixture "${BUILD_DIR}/early-invalid.exec" --invalid
reject_invalid_mode EarlyZeroExitFixture "${BUILD_DIR}/early-invalid-many.exec" --invalid --extra
reject_invalid_mode ClassOriginFixture "${BUILD_DIR}/origins-invalid.exec" --invalid
reject_invalid_mode HsqldbContractFixture "${BUILD_DIR}/hsqldb-invalid.exec" --invalid
reject_invalid_mode NativeHookFixture "${BUILD_DIR}/native-hook-invalid.exec" --invalid
reject_invalid_mode MissingTransitionNativeProbe "${BUILD_DIR}/native-missing-invalid-one.exec" --invalid
reject_invalid_mode MissingTransitionNativeProbe "${BUILD_DIR}/native-missing-invalid-many.exec" --invalid --extra
gate_coverage
printf '%s\n' 'ENGINE_CONTRACT_HARNESS_COMPLETE'
