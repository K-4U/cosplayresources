/**
 * Longest old/new value an audit row keeps. Values hold a whole item (a tip's text, a deleted comment) so the cap is
 * generous; cutting JSON or prose short leaves something unreadable. A DynamoDB item may be 400 KB.
 */
export const MAX_AUDIT_VALUE_LENGTH = 100_000;
