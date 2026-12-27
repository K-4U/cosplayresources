import {
    AdminCreateUserCommand,
    AdminDeleteUserCommand,
    AdminGetUserCommand,
    AdminInitiateAuthCommand,
    AdminLinkProviderForUserCommand,
    AdminSetUserPasswordCommand,
    AdminUpdateUserAttributesCommand,
    type AttributeType,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    NotAuthorizedException,
    type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import {PutObjectCommand, S3Client} from '@aws-sdk/client-s3';
import {randomBytes} from 'crypto';
import {isNativeUsername, parseFederatedUsername, parseLinkedProviders} from '#modules/users/auth/federated-provider';
import {createInviteStore, invitesTableName} from '#modules/users/invites/invite-store';
import {BETA} from '#shared/config';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {UPLOADER_METADATA_KEY} from '#shared/member-keys';
import {reportError, withSentry} from '#shared/sentry';

const cognito = new CognitoIdentityProviderClient({});
const s3 = new S3Client({});
const dynamo = createDynamo(createDocumentClient());

function getUserPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

function getUserPoolClientId(): string {
    const id = process.env.USER_POOL_CLIENT_ID;
    if (!id) throw new Error('USER_POOL_CLIENT_ID env var not set');
    return id;
}

// Amplify's direct-Lambda AppSync resolver invokes this function with a flat payload built
// from $ctx.* (typeName/fieldName/arguments/identity/source/request/prev at the top level) --
// NOT the nested `{info: {fieldName}}` shape from @types/aws-lambda's AppSyncResolverEvent.
// Confirmed via @aws-amplify/graphql-function-transformer's request mapping template, and via
// a real CloudWatch failure: "Cannot read properties of undefined (reading 'fieldName')" when
// this handler assumed `event.info.fieldName`.
interface AppSyncIdentity {
    sub?: string;
    username?: string;
}

interface AppSyncEvent {
    typeName: string;
    fieldName: string;
    arguments: {
        password?: string | null;
        nativeUsername?: string | null;
        token?: string | null;
        username?: string | null;
        inviteCode?: string | null;
    };
    identity?: AppSyncIdentity;
}

const USERNAME_PATTERN = /^[a-z0-9_-]{3,20}$/;

function hasPasswordSet(attributes: AttributeType[] | undefined): boolean {
    return Boolean(attributes?.some((attr) => attr.Name === 'custom:passwordSetAt' && attr.Value));
}

// AppSync's Cognito User Pools auth receives whatever token the frontend's GraphQL client sends
// -- and Amplify's client (see @aws-amplify/api-graphql's headerBasedAuth) always sends the
// ACCESS token, never the ID token. Access tokens never carry `email`/`email_verified`, so
// `event.identity.claims.email` is always undefined and must never be relied on. Instead, look
// the caller up by their own (server-trusted) username via AdminGetUser -- this also means we
// never trust anything the client could have influenced.
async function getFederatedUserAttributes(username: string): Promise<{
    email?: string;
    emailVerified: boolean;
    picture?: string
}> {
    const response = await cognito.send(new AdminGetUserCommand({
        UserPoolId: getUserPoolId(),
        Username: username,
    }));

    const email = response.UserAttributes?.find((attr) => attr.Name === 'email')?.Value;
    const emailVerified = response.UserAttributes?.find((attr) => attr.Name === 'email_verified')?.Value === 'true';
    const picture = response.UserAttributes?.find((attr) => attr.Name === 'picture')?.Value;

    return {email, emailVerified, picture};
}

// Finds the single native (non-federated) Cognito user sharing this verified email, if any.
// Returns undefined when there isn't exactly one unambiguous candidate to link against.
async function findNativeUserByEmail(email: string, currentUsername?: string): Promise<UserType | undefined> {
    const response = await cognito.send(new ListUsersCommand({
        UserPoolId: getUserPoolId(),
        Filter: `email = ${JSON.stringify(email)}`,
    }));

    console.log('[link-federated-account] ListUsers by email', {
        email,
        allUsernames: (response.Users ?? []).map((user) => user.Username),
    });

    const nativeUsers = (response.Users ?? []).filter((user) => {
        const username = user.Username ?? '';

        // Exclude both by shape ("looks like a native username") AND by the exact username of the
        // currently signed-in caller. The pattern-based check protects normal cases; the exact
        // string exclusion is defense in depth so the caller can never be offered back to
        // themselves even if username classification logic changes again later.
        return username !== currentUsername && isNativeUsername(username);
    });
    return nativeUsers.length === 1 ? nativeUsers[0] : undefined;
}

async function linkProvider(nativeUsername: string, providerName: string, providerUserId: string): Promise<void> {
    await cognito.send(new AdminLinkProviderForUserCommand({
        UserPoolId: getUserPoolId(),
        DestinationUser: {
            ProviderName: 'Cognito',
            ProviderAttributeValue: nativeUsername,
        },
        SourceUser: {
            ProviderName: providerName,
            ProviderAttributeName: 'Cognito_Subject',
            ProviderAttributeValue: providerUserId,
        },
    }));
}

// Cognito's AdminLinkProviderForUser refuses to merge a federated identity that has already
// completed sign-up (its own confirmed shadow user record) -- it errors with
// "Merging is not currently supported, provide a SourceUser that has not been signed up in
// order to link". By the time our AppSync resolvers run, the OAuth/Hosted-UI callback has
// already fully created that shadow user, so it must be deleted first; linkProvider() then
// re-attaches the same federated identity (by ProviderName + subject) fresh, without ever
// requiring an existing signed-up user for it.
async function deleteFederatedShadowUser(federatedUsername: string): Promise<void> {
    await cognito.send(new AdminDeleteUserCommand({
        UserPoolId: getUserPoolId(),
        Username: federatedUsername,
    }));
}

const LINK_TOKEN_TTL_MS = 60_000;

// AdminLinkProviderForUser only affects FUTURE sign-ins -- the already-issued session for this
// request still belongs to the (now redundant) federated user, not the destination native
// account. To let the frontend land the user on their real account without a manual re-login,
// we issue a one-time token here that the CUSTOM_AUTH challenge triggers (see
// amplify/modules/users/auth/{define,create,verify}-auth-challenge) accept exactly once, within 60 seconds,
// to silently sign the frontend into the destination native user.
async function issueLinkToken(nativeUsername: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + LINK_TOKEN_TTL_MS;

    await cognito.send(new AdminUpdateUserAttributesCommand({
        UserPoolId: getUserPoolId(),
        Username: nativeUsername,
        UserAttributes: [
            {Name: 'custom:linkToken', Value: token},
            {Name: 'custom:linkTokenExp', Value: String(expiresAt)},
        ],
    }));

    return token;
}

async function isUsernameAvailable(username: string): Promise<boolean> {
    try {
        await cognito.send(new AdminGetUserCommand({
            UserPoolId: getUserPoolId(),
            Username: username,
        }));
        return false;
    }
    catch (error: any) {
        if (error?.name === 'UserNotFoundException') {
            return true;
        }

        reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername availability check failed'});
        throw error;
    }
}

// Native accounts created for first-time federated sign-ups are never meant to be used with a
// human-chosen password -- the user will always authenticate through their linked IdP. We still
// set a permanent password immediately because AdminCreateUser alone leaves the account in
// FORCE_CHANGE_PASSWORD, which cannot own app data reliably. Prefixing with `Aa1!` guarantees the
// common Cognito complexity classes (upper/lower/digit/symbol) even though auth/config.ts does
// not override the pool's password policy explicitly; the entropy lives in the random tail.
function generateClaimedAccountPassword(): string {
    return `Aa1!${randomBytes(32).toString('base64url')}`;
}

async function deleteNativeClaimTarget(nativeUsername: string): Promise<void> {
    await cognito.send(new AdminDeleteUserCommand({
        UserPoolId: getUserPoolId(),
        Username: nativeUsername,
    }));
}

// Shows just enough of the existing username to help the user recognize their own account
// without fully exposing it to whoever is sitting at this (freshly created) federated session.
function maskUsername(username: string): string {
    if (username.length <= 2) return `${username[0] ?? ''}***`;
    return `${username.slice(0, 2)}***${username.slice(-1)}`;
}

// `hasPassword` + `linkedProviders` tell the frontend which methods the user can verify with
// before anything is linked. No silent linking ever happens here: the caller must prove they own
// the existing account via one of these methods first.
interface FindLinkCandidateResult {
    found: boolean;
    maskedUsername?: string;
    hasPassword?: boolean;
    linkedProviders?: string[];
}

async function handleFindLinkCandidate(event: AppSyncEvent): Promise<FindLinkCandidateResult> {
    const federatedUsername = event.identity?.username;

    console.log('[link-federated-account] findLinkCandidate identity', JSON.stringify({
        sub: event.identity?.sub,
        username: event.identity?.username,
    }));

    if (!federatedUsername) {
        console.log('[link-federated-account] findLinkCandidate bailing early: no username on identity');
        return {found: false};
    }

    // Only federated (provider-prefixed) callers can be link candidates -- a native user is
    // already the "existing account" and has nothing to link.
    const federatedUser = parseFederatedUsername(federatedUsername);
    if (!federatedUser) {
        console.log('[link-federated-account] findLinkCandidate: not a federated username', federatedUsername);
        return {found: false};
    }

    const {email, emailVerified} = await getFederatedUserAttributes(federatedUsername);
    if (!email || !emailVerified) {
        console.log('[link-federated-account] findLinkCandidate bailing early', {
            hasEmail: Boolean(email),
            emailVerified,
        });
        return {found: false};
    }

    const nativeUser = await findNativeUserByEmail(email, federatedUsername);
    if (!nativeUser?.Username) {
        console.log('[link-federated-account] findLinkCandidate: no unambiguous native user match for email', email);
        return {found: false};
    }

    // ListUsers is only used to locate the account; read the authoritative attributes with
    // AdminGetUser so the linked-provider list (`identities`) never depends on what ListUsers returns.
    const nativeAttributes = (await cognito.send(new AdminGetUserCommand({
        UserPoolId: getUserPoolId(),
        Username: nativeUser.Username,
    }))).UserAttributes;

    const passwordSet = hasPasswordSet(nativeAttributes);
    const linkedProviders = parseLinkedProviders(
        nativeAttributes?.find((attr) => attr.Name === 'identities')?.Value,
    ).map((provider) => provider.key);

    console.log('[link-federated-account] findLinkCandidate: native match found', {
        username: nativeUser.Username,
        hasPassword: passwordSet,
        linkedProviders,
    });

    return {
        found: true,
        maskedUsername: maskUsername(nativeUser.Username),
        hasPassword: passwordSet,
        linkedProviders,
    };
}

interface LinkResult {
    success: boolean;
    reason?: 'invalid_password' | 'no_candidate' | 'username_taken' | 'invite_invalid' | 'error';
    nativeUsername?: string;
    linkToken?: string;
}

// First-time federated sign-ins with no existing native account still need a permanent native
// Cognito user before any Profile record is created: every model in this app is owned by Cognito
// `sub`, and the provider shadow user Cognito creates during OAuth callback is disposable by
// design. This path claims a native username server-side, recreates the account under that stable
// username, and only then links the provider identity onto it.
async function handleClaimNativeUsername(event: AppSyncEvent): Promise<LinkResult> {
    const federatedUsername = event.identity?.username;
    const requestedUsername = event.arguments.username?.trim();

    if (!federatedUsername || !requestedUsername) {
        return {success: false, reason: 'no_candidate'};
    }

    const federatedUser = parseFederatedUsername(federatedUsername);
    if (!federatedUser) {
        return {success: false, reason: 'no_candidate'};
    }

    // The frontend already validates and availability-checks the username, but this mutation is
    // the authority that actually creates the Cognito user. Re-validate here so a stale tab,
    // bypassed client, or race between two sign-ups can never create an invalid/taken username.
    if (!USERNAME_PATTERN.test(requestedUsername)) {
        return {success: false, reason: 'error'};
    }

    let usernameAvailable: boolean;
    try {
        usernameAvailable = await isUsernameAvailable(requestedUsername);
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername isUsernameAvailable'});
        return {success: false, reason: 'error'};
    }

    if (!usernameAvailable) {
        return {success: false, reason: 'username_taken'};
    }

    const {email, emailVerified, picture} = await getFederatedUserAttributes(federatedUsername);
    if (!email || !emailVerified) {
        return {success: false, reason: 'no_candidate'};
    }

    // Closed beta: hold the invite before anything is created. A failure further down keeps it held for this email address,
    // so the person can simply try again.
    if (BETA) {
        try {
            const reserved = await createInviteStore(dynamo, invitesTableName())
                .reserve(event.arguments.inviteCode, {username: requestedUsername, email});
            if (!reserved) return {success: false, reason: 'invite_invalid'};
        }
        catch (error) {
            reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername reserve invite failed'});
            return {success: false, reason: 'error'};
        }
    }

    let nativeSub: string | undefined;
    try {
        const created = await cognito.send(new AdminCreateUserCommand({
            UserPoolId: getUserPoolId(),
            Username: requestedUsername,
            UserAttributes: [
                {Name: 'email', Value: email},
                {Name: 'email_verified', Value: 'true'},
                // The shadow user (and its provider `picture`) is deleted below, so carry the
                // picture over -- importProviderAvatar reads it from here, including on retries.
                // Cognito caps standard attributes at 2048 chars; skip rather than fail the claim.
                ...(picture && picture.length <= 2048 ? [{Name: 'picture', Value: picture}] : []),
            ],
            // The verified email alias already lives on the caller's temporary federated shadow
            // user. ForceAliasCreation intentionally moves that alias to the permanent native user
            // we are creating here; otherwise AdminCreateUser would fail with AliasExistsException
            // before we ever got a chance to retire the disposable shadow account.
            ForceAliasCreation: true,
            // This account is backend-created purely as the durable owner for app data; sending a
            // welcome/reset email would incorrectly suggest the user should sign in with a password
            // we never intend to expose.
            MessageAction: 'SUPPRESS',
        }));
        nativeSub = created.User?.Attributes?.find((attr) => attr.Name === 'sub')?.Value;

        await cognito.send(new AdminSetUserPasswordCommand({
            UserPoolId: getUserPoolId(),
            Username: requestedUsername,
            Password: generateClaimedAccountPassword(),
            Permanent: true,
        }));
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername failed to create native user'});
        return {success: false, reason: 'error'};
    }

    try {
        await deleteFederatedShadowUser(federatedUsername);
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername failed to delete federated shadow user'});
        try {
            await deleteNativeClaimTarget(requestedUsername);
        }
        catch (cleanupError) {
            reportError(cleanupError, {handler: 'link-federated-account', stage: 'claimNativeUsername cleanup failed after shadow-delete error'});
        }
        return {success: false, reason: 'error'};
    }

    try {
        await linkProvider(requestedUsername, federatedUser.providerName, federatedUser.providerUserId);
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername AdminLinkProviderForUser failed'});
        try {
            await deleteNativeClaimTarget(requestedUsername);
        }
        catch (cleanupError) {
            reportError(cleanupError, {handler: 'link-federated-account', stage: 'claimNativeUsername cleanup failed after link error'});
        }
        return {success: false, reason: 'error'};
    }

    if (BETA) {
        // The account exists by now, so a failure here is reported and never blocks the person.
        try {
            const redeemed = Boolean(nativeSub) && await createInviteStore(dynamo, invitesTableName()).redeem(requestedUsername, nativeSub!);
            if (!redeemed) throw new Error('The reserved invite could not be redeemed');
        }
        catch (error) {
            reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername redeem invite failed'});
        }
    }

    try {
        const linkToken = await issueLinkToken(requestedUsername);
        return {success: true, nativeUsername: requestedUsername, linkToken};
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'claimNativeUsername issueLinkToken failed'});
        return {success: true, nativeUsername: requestedUsername};
    }
}

async function handleLinkFederatedAccount(event: AppSyncEvent): Promise<LinkResult> {
    const federatedUsername = event.identity?.username;
    const password = event.arguments.password;

    if (!federatedUsername || !password) {
        return {success: false, reason: 'no_candidate'};
    }

    const {email, emailVerified} = await getFederatedUserAttributes(federatedUsername);
    if (!email || !emailVerified) {
        return {success: false, reason: 'no_candidate'};
    }

    const federatedUser = parseFederatedUsername(federatedUsername);
    if (!federatedUser) {
        return {success: false, reason: 'no_candidate'};
    }

    const nativeUser = await findNativeUserByEmail(email, federatedUsername);
    const nativeUsername = nativeUser?.Username;
    if (!nativeUsername) {
        return {success: false, reason: 'no_candidate'};
    }

    try {
        // Verify the entered password actually belongs to the existing native account before
        // linking anything -- this is the whole point of this Lambda: no silent auto-linking.
        await cognito.send(new AdminInitiateAuthCommand({
            UserPoolId: getUserPoolId(),
            ClientId: getUserPoolClientId(),
            AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
            AuthParameters: {
                USERNAME: nativeUsername,
                PASSWORD: password,
            },
        }));
    }
    catch (error) {
        if (error instanceof NotAuthorizedException) {
            return {success: false, reason: 'invalid_password'};
        }
        reportError(error, {handler: 'link-federated-account', stage: 'AdminInitiateAuth failed unexpectedly'});
        return {success: false, reason: 'error'};
    }

    try {
        await deleteFederatedShadowUser(federatedUsername);
        await linkProvider(nativeUsername, federatedUser.providerName, federatedUser.providerUserId);
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'AdminLinkProviderForUser failed'});
        return {success: false, reason: 'error'};
    }

    try {
        const linkToken = await issueLinkToken(nativeUsername);
        return {success: true, nativeUsername, linkToken};
    }
    catch (error) {
        // Linking itself already succeeded -- losing the silent re-auth token just means the
        // frontend falls back to asking the user to sign in again, not a failed link.
        reportError(error, {handler: 'link-federated-account', stage: 'issueLinkToken failed'});
        return {success: true, nativeUsername};
    }
}

async function handleAbandonFederatedSignup(event: AppSyncEvent): Promise<{success: boolean}> {
    const federatedUsername = event.identity?.username;

    if (!federatedUsername || isNativeUsername(federatedUsername)) {
        // Refuse to delete anything that isn't clearly a federated (provider-prefixed) user --
        // this operation must never be able to delete a native account.
        return {success: false};
    }

    try {
        await cognito.send(new AdminDeleteUserCommand({
            UserPoolId: getUserPoolId(),
            Username: federatedUsername,
        }));
        return {success: true};
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'AdminDeleteUser failed'});
        return {success: false};
    }
}

interface BeginConnectResult {
    success: boolean;
    nativeUsername?: string;
    token?: string;
}

// Called by an already-signed-in NATIVE user right before redirecting to an IdP to attach an
// additional social login to their own account. Mints the same kind of short-lived, single-use
// token used elsewhere in this file, bound to the caller's own username -- the frontend carries
// it through the OAuth redirect and hands it back to linkAdditionalProvider, which re-validates
// it server-side before linking anything.
async function handleBeginConnectProvider(event: AppSyncEvent): Promise<BeginConnectResult> {
    const nativeUsername = event.identity?.username;

    if (!nativeUsername || !isNativeUsername(nativeUsername)) {
        // Only a native account can initiate this -- a federated session has nothing of its
        // own to attach another identity to.
        return {success: false};
    }

    try {
        const token = await issueLinkToken(nativeUsername);
        return {success: true, nativeUsername, token};
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'beginConnectProvider issueLinkToken failed'});
        return {success: false};
    }
}

// Called after the OAuth redirect completes, while authenticated as the brand-new federated
// shadow user created by the IdP callback. Links that identity to the native account named in
// `nativeUsername`, but only if `token` matches the one-time token minted for that exact
// account by handleBeginConnectProvider -- read fresh from Cognito, never trusted from the
// event beyond the caller's own (server-issued) username.
async function handleLinkAdditionalProvider(event: AppSyncEvent): Promise<LinkResult> {
    const federatedUsername = event.identity?.username;
    const {nativeUsername, token} = event.arguments;

    if (!federatedUsername || isNativeUsername(federatedUsername) || !nativeUsername || !token) {
        return {success: false, reason: 'no_candidate'};
    }

    const federatedUser = parseFederatedUsername(federatedUsername);
    if (!federatedUser) {
        return {success: false, reason: 'no_candidate'};
    }

    let expectedToken: string | undefined;
    let expiresAt: number | undefined;

    try {
        const user = await cognito.send(new AdminGetUserCommand({
            UserPoolId: getUserPoolId(),
            Username: nativeUsername,
        }));
        expectedToken = user.UserAttributes?.find((attr) => attr.Name === 'custom:linkToken')?.Value;
        const expValue = user.UserAttributes?.find((attr) => attr.Name === 'custom:linkTokenExp')?.Value;
        expiresAt = expValue ? Number(expValue) : undefined;
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'linkAdditionalProvider AdminGetUser failed'});
        return {success: false, reason: 'error'};
    }

    const isValid = Boolean(expectedToken)
        && expectedToken === token
        && Boolean(expiresAt)
        && Date.now() < (expiresAt as number);

    if (!isValid) {
        return {success: false, reason: 'invalid_password'};
    }

    try {
        await deleteFederatedShadowUser(federatedUsername);
        await linkProvider(nativeUsername, federatedUser.providerName, federatedUser.providerUserId);
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'linkAdditionalProvider AdminLinkProviderForUser failed'});
        return {success: false, reason: 'error'};
    }

    try {
        const linkToken = await issueLinkToken(nativeUsername);
        return {success: true, nativeUsername, linkToken};
    }
    catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'linkAdditionalProvider issueLinkToken failed'});
        return {success: true, nativeUsername};
    }
}

// Social avatars are only ever fetched from the providers' own avatar CDNs. The URL comes from the
// caller's Cognito `picture` attribute (set by the IdP attribute mapping, or carried over by
// claimNativeUsername), never from client input -- so this can't be used to fetch arbitrary URLs.
// Add Facebook's CDN hosts here when it is re-enabled (its `picture` is nested JSON, not a URL).
const AVATAR_HOST_PATTERN = /^lh\d+\.googleusercontent\.com$/;
// SVG deliberately excluded: it can carry script and is served from our CDN domain.
const AVATAR_EXTENSIONS: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
};
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function isAllowedAvatarUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && AVATAR_HOST_PATTERN.test(url.hostname);
    } catch {
        return false;
    }
}

interface ImportAvatarResult {
    success: boolean;
    reason?: 'no_picture' | 'error';
    profilePicPath?: string;
}

// Copies the caller's social-provider profile picture into our bucket so Profile.profilePic can
// point at a stable, CDN-served key instead of a provider URL. Runs server-side so a browser
// extension, flaky network or CORS change can't silently drop the import, and failures land in
// this function's logs. Stored under profile-pics/{user pool sub}/, which can't collide with the
// browser-upload folders (those are keyed by identity-pool ID, "<region>:<uuid>").
async function handleImportProviderAvatar(event: AppSyncEvent): Promise<ImportAvatarResult> {
    const username = event.identity?.username;
    const sub = event.identity?.sub;
    if (!username || !sub) {
        return {success: false, reason: 'error'};
    }

    const bucket = process.env.BUCKET_NAME;
    if (!bucket) throw new Error('BUCKET_NAME env var not set');

    let picture: string | undefined;
    try {
        ({picture} = await getFederatedUserAttributes(username));
    } catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'importProviderAvatar AdminGetUser failed'});
        return {success: false, reason: 'error'};
    }

    if (!picture) {
        return {success: false, reason: 'no_picture'};
    }
    if (!isAllowedAvatarUrl(picture)) {
        let host = 'unparseable';
        try {
            host = new URL(picture).hostname;
        } catch {
            // keep 'unparseable'
        }
        console.warn('[link-federated-account] importProviderAvatar rejected picture host', {host});
        return {success: false, reason: 'no_picture'};
    }

    try {
        const response = await fetch(picture, {signal: AbortSignal.timeout(5000)});
        if (!response.ok) {
            throw new Error(`Avatar fetch failed with HTTP ${response.status}`);
        }
        // Redirects are followed, so re-check where the bytes actually came from.
        if (!isAllowedAvatarUrl(response.url)) {
            throw new Error(`Avatar fetch redirected to a disallowed host: ${new URL(response.url).hostname}`);
        }

        const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        const extension = AVATAR_EXTENSIONS[contentType];
        if (!extension) {
            throw new Error(`Avatar has unsupported content type "${contentType}"`);
        }

        const declaredLength = Number(response.headers.get('content-length') ?? 0);
        if (declaredLength > MAX_AVATAR_BYTES) {
            throw new Error(`Avatar too large (${declaredLength} bytes)`);
        }
        const body = Buffer.from(await response.arrayBuffer());
        if (body.byteLength > MAX_AVATAR_BYTES) {
            throw new Error(`Avatar too large (${body.byteLength} bytes)`);
        }

        const profilePicPath = `profile-pics/${sub}/${Date.now()}-social-avatar.${extension}`;
        await s3.send(new PutObjectCommand({
            Bucket: bucket,
            Key: profilePicPath,
            Body: body,
            ContentType: contentType,
            Metadata: {[UPLOADER_METADATA_KEY]: sub},
        }));

        return {success: true, profilePicPath};
    } catch (error) {
        reportError(error, {handler: 'link-federated-account', stage: 'importProviderAvatar failed'});
        return {success: false, reason: 'error'};
    }
}

const rawHandler = async (event: AppSyncEvent) => {
    switch (event.fieldName) {
        case 'findLinkCandidate':
            return handleFindLinkCandidate(event);
        case 'linkFederatedAccount':
            return handleLinkFederatedAccount(event);
        case 'claimNativeUsername':
            return handleClaimNativeUsername(event);
        case 'abandonFederatedSignup':
            return handleAbandonFederatedSignup(event);
        case 'beginConnectProvider':
            return handleBeginConnectProvider(event);
        case 'linkAdditionalProvider':
            return handleLinkAdditionalProvider(event);
        case 'importProviderAvatar':
            return handleImportProviderAvatar(event);
        default:
            throw new Error(`Unsupported field: ${event.fieldName}`);
    }
};

export const handler = withSentry(rawHandler);
