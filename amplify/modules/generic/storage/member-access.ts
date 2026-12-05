import {Effect, Policy, PolicyStatement} from 'aws-cdk-lib/aws-iam';
import type {IRole} from 'aws-cdk-lib/aws-iam';
import {Stack} from 'aws-cdk-lib';
import type {IBucket} from 'aws-cdk-lib/aws-s3';
import {MEMBER_OWNED_PREFIXES} from '../shared/member-keys';

/** IAM policy variable Cognito fills with the caller's identity pool id (what Amplify's `{entity_id}` becomes). */
export const IDENTITY_ID_VARIABLE = '${cognito-identity.amazonaws.com:sub}';

/**
 * Lets the members of every non-Admin Cognito group write and delete ONLY inside their own folder of each
 * member-owned prefix (see amplify/modules/generic/shared/member-keys.ts).
 *
 * Why this exists: a user who is in a Cognito group (every member is in `User`) assumes the GROUP's IAM role, not the
 * authenticated role, and `allow.entity('identity')` only ever lands on the authenticated role. `allow.groups(...)` has
 * no per-user form (its `{entity_id}` becomes `*`), so without this policy group members could either write nowhere or,
 * with `allow.groups(...).to(['write'])`, into EVERYONE's folder. The statement below is the group-role twin of
 * `allow.entity('identity').to(['write', 'delete'])`.
 */
export function grantMembersOwnFolders(bucket: IBucket, groupRoles: IRole[]): Policy | undefined {
    if (groupRoles.length === 0) return undefined;

    const policy = new Policy(Stack.of(bucket), 'MemberOwnFoldersAccess', {
        statements: [
            new PolicyStatement({
                effect: Effect.ALLOW,
                actions: ['s3:PutObject', 's3:DeleteObject'],
                resources: MEMBER_OWNED_PREFIXES.map(prefix => bucket.arnForObjects(`${prefix}${IDENTITY_ID_VARIABLE}/*`)),
            }),
        ],
    });
    for (const role of groupRoles) role.attachInlinePolicy(policy);
    return policy;
}
