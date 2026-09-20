/** @fileoverview Removed SQLite provider: explicit diagnostic for legacy JavaScript callers. */
/** @deprecated Use HsqlState with explicit project/module IDs. No automatic data migration. */
export class SqliteState {
  constructor(_options?: unknown) {
    throw new Error("SQLITE_PROVIDER_REMOVED: use HsqlState with explicit projectId/moduleId; existing SQLite files require separate reconciliation and are never opened as HSQLDB");
  }
}
