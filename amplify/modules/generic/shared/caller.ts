/** Cognito groups of an AppSync caller (identity.groups, falling back to the claim). Empty for API key / IAM. */
export function callerGroups(identity: unknown): string[] {
    const cognito = identity as { groups?: string[] | null; claims?: Record<string, unknown> } | null | undefined;
    if (Array.isArray(cognito?.groups)) return cognito.groups;
    const claim = cognito?.claims?.['cognito:groups'];
    return Array.isArray(claim) ? claim.filter((g): g is string => typeof g === 'string') : [];
}

export interface Caller {
    /** Cognito `sub`; undefined for API key / IAM callers. */
    sub?: string;
    /** Display name for audit rows: nickname, then preferred username, then Cognito username. */
    name: string;
    groups: string[];
}

/** Who is calling, from the AppSync identity (never from arguments, which the client controls). */
export function callerOf(identity: unknown): Caller {
    const cognito = identity as {
        sub?: string;
        username?: string;
        claims?: { sub?: string; nickname?: string; preferred_username?: string; 'cognito:username'?: string };
    } | null | undefined;
    return {
        sub: cognito?.sub ?? cognito?.claims?.sub,
        name: cognito?.claims?.nickname
            ?? cognito?.claims?.preferred_username
            ?? cognito?.claims?.['cognito:username']
            ?? cognito?.username
            ?? 'unknown',
        groups: callerGroups(identity),
    };
}
