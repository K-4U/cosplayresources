interface OwnedRow {
    owner?: unknown;
}

/**
 * Whether `sub` owns an entity. A live row is authoritative: its `owner` decides, and a Draft is never consulted.
 * Only an entity with no live row yet (never published) is owned through its Draft.
 *
 * `Draft` rows are keyed by a client-chosen (entityType, entityId) and any signed-in user may create one naming
 * themselves as `owner`, so a Draft must never grant anything on an entity that already has a live row.
 * Pass the live row even when it is soft-deleted: a deleted store cannot be claimed through a Draft either.
 */
export function ownsEntity(sub: string | undefined, live: OwnedRow | undefined, draft: OwnedRow | undefined): boolean {
    if (!sub) return false;
    return live ? live.owner === sub : draft?.owner === sub;
}
