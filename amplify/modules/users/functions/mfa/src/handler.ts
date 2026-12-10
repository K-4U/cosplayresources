import {
    AdminDeleteSoftwareTokenCommand,
    AdminGetUserCommand,
    AdminUserGlobalSignOutCommand,
    CognitoIdentityProviderClient,
    ResourceNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import {SESv2Client, SendEmailCommand} from '@aws-sdk/client-sesv2';
import {CONTACT_EMAIL} from '#frontend/config/legal';
import {writeGroupAudit, writeMfaAudit} from '#shared/audit';
import {callerOf} from '#shared/caller';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {ForbiddenError, withForbiddenLogging} from '#shared/forbidden';
import {reportError, withSentry} from '#shared/sentry';
import {getCognitoUsername, revokeStaffRoles, syncPublicGroups} from '#modules/users/auth/cognitoGroups';
import {mfaFactsOf} from '#modules/users/auth/mfa';
import {type MfaEmailKind, mfaChangedMessage} from './message';

const cognito = new CognitoIdentityProviderClient({});
const ses = new SESv2Client({region: 'eu-central-1'});
const dynamo = createDynamo(createDocumentClient());

const APP_BASE_URL = process.env.APP_BASE_URL ?? 'http://localhost:5173';
const SES_FROM_ADDRESS = 'CosplayResources <no-reply@cosplayresources.nl>';

interface MfaEvent {
    typeName: string;
    fieldName: string;
    arguments?: { userId?: string | null };
    identity?: unknown;
}

interface MfaResult {
    success: boolean;
    /** `NO_MFA` (nothing to turn off) | `SELF_RESET` (an Admin cannot reset their own). */
    reason?: string;
    /** The staff roles that were taken away because the user may not hold them without TOTP. */
    revokedGroups?: string[];
}

function userPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

/** Removes the TOTP factor, then enforces the staff rule and signs a demoted user out everywhere. */
async function turnOffTotp(username: string, userId: string, actor: { sub: string; name: string }, action: 'disabled' | 'reset'): Promise<MfaResult> {
    const user = await cognito.send(new AdminGetUserCommand({UserPoolId: userPoolId(), Username: username}));
    if (!mfaFactsOf(user).totpEnabled) return {success: false, reason: 'NO_MFA'};

    try {
        await cognito.send(new AdminDeleteSoftwareTokenCommand({UserPoolId: userPoolId(), Username: username}));
    } catch (error) {
        if (!(error instanceof ResourceNotFoundException)) throw error;
    }

    const facts = {...mfaFactsOf(user), totpEnabled: false};
    const revokedGroups = await revokeStaffRoles(username, facts);
    // A reset signs the user out so a stolen session ends with it; a demotion also needs fresh tokens without the role.
    if (action === 'reset' || revokedGroups.length > 0) {
        await cognito.send(new AdminUserGlobalSignOutCommand({UserPoolId: userPoolId(), Username: username}));
    }

    await writeMfaAudit(dynamo, process.env.AUDIT_TABLE!, {actor, target: {userId, label: username}, action});
    for (const groupName of revokedGroups) {
        await writeGroupAudit(dynamo, process.env.AUDIT_TABLE!, {actor, target: {userId, label: username}, groupName, inGroup: false});
    }
    if (revokedGroups.length > 0) await syncPublicGroups(dynamo, process.env.PROFILE_TABLE!, userId, username);

    await notifyUser(user, action === 'reset' ? 'reset' : 'disabled', action === 'reset' ? actor.name : undefined);
    return {success: true, revokedGroups};
}

/** The tripwire: the owner hears about every turn-off. A failed email never undoes the change. */
async function notifyUser(user: { UserAttributes?: ReadonlyArray<{ Name?: string; Value?: string }> }, kind: MfaEmailKind, byAdmin?: string): Promise<void> {
    const attr = (name: string) => user.UserAttributes?.find(a => a.Name === name)?.Value;
    const email = attr('email');
    if (!email) {
        reportError(new Error('No email found for user'), {handler: 'mfa', stage: 'notify'});
        return;
    }
    const message = mfaChangedMessage(kind, attr('locale'), APP_BASE_URL, CONTACT_EMAIL, byAdmin);
    try {
        await ses.send(new SendEmailCommand({
            FromEmailAddress: SES_FROM_ADDRESS,
            Destination: {ToAddresses: [email]},
            Content: {Simple: {
                Subject: {Data: message.subject, Charset: 'UTF-8'},
                Body: {Html: {Data: message.html, Charset: 'UTF-8'}},
            }},
        }));
    } catch (error) {
        reportError(error, {handler: 'mfa', stage: 'sendEmail'});
    }
}

const rawHandler = async (event: MfaEvent): Promise<MfaResult> => {
    const caller = callerOf(event.identity);
    if (!caller.sub) {
        throw new ForbiddenError('Unauthorized: sign in required', {reason: 'not_signed_in', operation: event.fieldName});
    }
    const actor = {sub: caller.sub, name: caller.name};

    if (event.fieldName === 'disableOwnMfa') {
        const username = (event.identity as { username?: string }).username;
        if (!username) throw new ForbiddenError('Unauthorized: no username', {reason: 'no_username'});
        return turnOffTotp(username, caller.sub, actor, 'disabled');
    }

    if (event.fieldName === 'resetUserMfa') {
        if (!caller.groups.includes('Admin')) {
            throw new ForbiddenError('Unauthorized: Admin group membership required', {reason: 'not_admin'});
        }
        const userId = event.arguments?.userId;
        if (!userId) throw new Error('userId is required');
        if (userId === caller.sub) return {success: false, reason: 'SELF_RESET'};
        return turnOffTotp(await getCognitoUsername(userId), userId, actor, 'reset');
    }

    throw new Error(`Unknown operation: ${event.fieldName}`);
};

export const handler = withSentry(withForbiddenLogging('mfa', rawHandler));
