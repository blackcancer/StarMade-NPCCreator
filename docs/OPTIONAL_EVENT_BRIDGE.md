# Optional event bridge — L13 capability contract

Status: **DEFERRED_OPTIONAL**, 2026-10-07. This is a source/signature admission
contract, not an implemented connector, authenticated endpoint, durable
scheduler or live qualification. Ordinary offline authoring does not require it.
Background objectives, restart-persistent waits and external live-log streams
remain blocked until the optional L15-B/L16-Connector track proves them.

Reference: authorized StarMade-Open checkout
`e5a3b49d86943c4d618cea6512e28fa0b95901df`; installed target
`0.304.7#20260628_193755`, StarMade.jar SHA-256
`0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f`.
The source and binary are separate evidence. No game Java source is embedded
in the product or required as a runtime dependency.

## Real integration surfaces and limitations

Source paths below are relative to the authorized reference's `src/main/java/`.
Names and line references identify evidence; they do not redistribute source.

| Capability | Inspected surface | Required bridge behavior / limitation |
|---|---|---|
| Sector, death, join/leave, unload observations | `PlayerState:413`, `GameServerController:1824`, `Universe:1240`; `PlayerChangeSectorEvent`, `PlayerDeathEvent`, join/leave and unload events | Events have no demonstrated durable cursor, replay receipt or conversation-generation identity. Admit exact event classes/emitters and recheck authoritative owners. |
| Event subscriptions | `api/mod/StarLoader:106`, `registerListener` / `unregisterListener` | Dispatch is inline on the caller thread; collections are not synchronized. Own each subscription, coordinate registration/removal, bound callback work and never replace another owner's listeners. |
| Engine-thread work | `GameServerState:1741`, `scheduleExecutionJob`; FIFO consumed by `GameServerController:920–924` | Join events may originate in the login pool, not the server tick. Revalidate identity, lifecycle, permission and generation after dispatch to the engine thread. Jobs are memory-only; no automatic cancellation, persistence or retry is supplied. |
| Tick schedules | `api/utils/StarRunnable:25`, `runLater` / `runTimer` / `cancel`; server tick at `GameServerController:1510` | Tick delays use a strict comparison, not an epoch/monotonic deadline contract. Scheduler also operates client-side. Individual `disableMod` does not clear its tasks: cancel explicitly in `onDisable`, and verify unload cleanup independently. |
| World-save integration | `ServerInitializeEvent`, `WorldSaveEvent` PRE/POST at `GameServerController:2901` | PRE/POST is not an atomic transaction across HSQLDB, players and bridge jobs. The event's public `condition` shadows its parent's field; inherited `getCondition()` does not supply the intended phase. Test the installed class rather than assuming the accessor works. |
| Mod persistence | `api/mod/config/PersistentObjectUtil:168`, `save` | Direct JSON overwrite/error logging is not a durable scheduler, fsync receipt, transactional journal or recovery protocol. Do not replace the project's HSQLDB-only world-bound persistence with this helper. |
| Local logs | `org/schema/common/LogUtil:58`, logger; `api/mod/StarMod:220`, `logMessage` | A bridge-owned handler is a possible integration, not a verified stream. Logger setup resets LogManager, files rotate, and no authenticated HTTP/SSE/WebSocket stream or durable cursor was demonstrated. Do not replace global logging configuration. |
| Game transport | `api/network/Packet:20`, packet protocol; `PacketCSAdminCommand:52`, `isAdminOnly` / sender `isAdmin` | Native connection framing is not an externally callable admin API. Admin authorization applies to the checked command, not every custom packet. Revalidate the session and permission for every bridge operation; version/malformed/replayed packets must fail closed. |

`InventoryPutElementEvent` has a source class but no demonstrated emission site
in the inspected scope. Its name alone cannot authorize an inventory objective.
Likewise, no public dialog-close event carrying a complete conversation-generation
token was demonstrated; partner identity is insufficient after reopening the same
NPC. An event bridge must not invent that token or replace networking observers.

## Binary admission and lifecycle ownership

The reference's `FastListenerCommon` has owner-aware `register`, `unregister`
and `removeAllFromMod` methods. Those signatures are **absent** from the installed
jar; its collective clearing API cannot be used to remove only this bridge's
listeners. The StarLoader label `1.0` is not an ABI version check. The bridge must
pin the exact target and independently verify every required signature/behavior,
including API drift and permission denial. The source's build uses Java 21;
that does not establish a compatible distributed bridge artifact.

Every subscription/task/request belongs to an installation instance plus an
authoritative world/player/NPC/invocation generation. Bound pending work, receipt
retention and payload size. Disconnection, unload, death, entity disappearance,
mod disable and restart require explicit cleanup/recovery rules and counter-tests.
No durable continuation is advertised without a world-bound HSQLDB job protocol
and a demonstrated restart/replay reconciliation receipt.

## Native wait entry-state limitation

The installed `DialogTextEntryHook.handle` writes its start state before Lua and
end state after Lua, including follow-ups. `AIPlayer.setConversationState` does
not treat `NONE` or null as a preserve-state sentinel. Descriptor values are
copied into constructed hooks, so late descriptor setters cannot repair them.

The isolated native fixture reproduces that ordinary-wrapper loss with
non-default states. The original `NativeWaitEntry.ts` adapter now preserves
progression in installed-engine fixtures: an in-memory subclass intercepts exact
native onEnter calls, and the owned condition completes without executing the
state-writing follow-up wrapper. It uses the already installed ByteBuddy/LuaJava,
not new Java sources, an added JAR, a background bridge or global instrumentation.
See [SEQUENCES.md](SEQUENCES.md) for the target/JDK dependencies and receipts.
The current compiler now installs that protocol on actual factory-created states,
with owned pending wiring, source maps and strict inverse projection for
representable graphs. Installed-library whole-script tests preserve progression
and check target/resource admission failures. Bounded live recipes now qualify
notification-only close, disconnect, recoverable unload, combat death, permanent
disappearance and fresh reopen replacement. A dedicated live zero-gravity graph
also qualifies closure, real movement/arrival and consumed door opening, with
actual missing-effect controls. A sampled live weak-reference cohort checks
retired-object collection, and a native save/restart checks that pending in-memory
waits do not resume while a new generation works after reconnect. These exact
receipts do not qualify a durable scheduler, a global memory budget or global G5
acceptance. A creation-time
snapshot remains an insufficient substitute.

Frozen integrated qualification remains separately required.
Neither this contract nor the simulator enables
background execution or substitutes a narrow probe for those deliverables.
