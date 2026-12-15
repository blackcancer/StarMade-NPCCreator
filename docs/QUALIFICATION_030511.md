# NPC Creator qualification on StarMade 0.305.11

On 15 December 2026, the Node 24 migration at `4a7cd35` plus the test and
runtime-profile corrections in this change passed all 28 steps listed in
`npm run test:qualification` and three additional SDK checks. This was a
local qualification assembled from successful runs of the individual steps.
The initial combined process ran out of host memory. Interrupted steps and
failed checks were rerun, including the complete runtime and native suites.
No publication or hosted CI run was part of this check.

## Automated checks

The host used Node 24.24.0, npm 11.21.3, Java 21, the installed game build
`0.305.11#20261012_094029`, Decoder 2.5.2, StarMade-3D 1.4.2 and the
StarMade-DB 2.5.2 sibling build. The build, offline assets, distribution
and audit passed. npm reported zero vulnerabilities at the time of the run.

| Scope | Results |
| --- | --- |
| General runtime | 2,403 passed |
| Projects and authoring | 844 and 170 passed |
| Native hooks | 282 passed, none pending |
| Native examples and simulation differential | 33 and 4 passed |
| Chromium | 47 browser tests and 3 editing workloads passed |
| Engine contracts | Java 350/350 lines and 62/62 branches, Bash 172/172 physical lines and 28/28 branches |
| Additional SDK scripts | `test:catalog:decoder`, `test:profile:decoder` and `test:sdk-interop` passed |

Suites overlap. Every measured file in the required c8 scopes reached 100%
lines and branches under blocking per-file checks. The JSON summaries covered
552 distinct files. Two SDK reports also supplied text tables. The tracked
source trees include three type-only modules with no emitted executable
statements. These figures do not measure StarMade internals, all generated
Lua paths or every possible gameplay combination.

The strict TypeScript consumer checks keep their original timeouts and
library checks. Their external `tsc --noEmit` processes run without V8
instrumentation of TypeScript itself. Project execution and test assertions
remain instrumented. The migration test sets and verifies the intended
public directory mode inside a private fixture even under umask 077.

The installed game manifest loads LuaValue, Varargs and LuaC from JME,
and JsePlatform from JSE. The new compiler profile pins all three JAR
digests. The generated fixtures compile with 200 locals and reject the
201st with the JME diagnostic. The earlier 0.304.7 profiles remain separate.

## Performance

All twelve graph workloads passed the frozen time and RSS budgets with
`NODE_OPTIONS=--max-semi-space-size=4` for the Node benchmark. With default
Node 24 heap settings, the chain and shared 250-node cases exceeded the
256 MiB budget at 316.9 and 347.0 MiB. The benchmark now sets this option
explicitly. The default CLI heap remains unqualified against that RSS limit.

| Nodes | Peak RSS range, MiB | Chromium balanced editing gap p95, ms |
| ---: | ---: | ---: |
| 250 | 181.6–206.0 | 53.0 |
| 1,000 | 240.6–270.5 | 158.3 |
| 5,000 | 475.8–511.5 | 748.1 |

RSS ranges span the four graph shapes. Chromium 153.0.8010.12 retained
the complete projects. Editing gaps are observations without a latency
threshold. The native construction and file-loading gate also passed.

## Campaign replay

Two graphical clients connected to an isolated loopback copy. The initial
concurrent connection failed under memory pressure. The completed routes
used successive sessions on one continuously running server. Alice took A
through all six campaigns, then Bob took B. A ship NPC hosted each of the
96 unmodified generated French scripts in turn. Separate setup conversations
gave each pilot 100 credits and 40 grey standard armor blocks at the start
of each campaign. Damage protection was enabled. Both completed the aid
missions at chapters 4, 8 and 12 and reached chapter 16 each time.

| Campaign | Alice visits | Bob visits | Alice credits / armor | Bob credits / armor |
| --- | ---: | ---: | ---: | ---: |
| Parliament of Exiles | 120 | 73 | 908 / 43 | 343 / 28 |
| Drowned clocks | 105 | 73 | 908 / 43 | 343 / 28 |
| Beacon choir | 89 | 89 | 908 / 43 | 343 / 59 |
| Library of the missing | 105 | 89 | 908 / 43 | 343 / 59 |
| Glass caravan | 105 | 73 | 660 / 28 | 343 / 59 |
| Wreck race | 105 | 168 | 828 / 43 | 343 / 59 |

The local driver matched each script hash, player, selection sequence,
callback codes, terminal text prefix and conversation close against fresh
server log ranges. The 1,194 completed visits included 4,688 selections
and 1,370 callback results. Bob encountered the expected 16 purchase
refusals and finished via rescue. The server logged no Lua errors.
Setup, interrupted menu navigation and a cancelled wrong selection before
any callback are outside those counts. The driver resumed from observed
choices without repeating confirmed effects.

After restoring the NPC script and shutting down cleanly, a read-only
HSQLDB copy showed 192 completed main quests, 36 completed aid quests,
no incomplete rows and no effect locks. Each of the 16 Glass depots
held two blocks. All 16 Wreck depots were empty. Decoder independently
read both final credit and armor balances from the saved player files.

The replay does not certify simultaneous client activity, combat, movement
between different NPCs, optional world actions such as wreck deployment
or forced diplomacy, or recovery after a live server crash. Historical
0.304.7 results remain tied to their original build.
