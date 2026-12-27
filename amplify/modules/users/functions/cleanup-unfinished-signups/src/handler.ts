import {
    AdminDeleteUserCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import {createInviteStore, invitesTableName} from '#modules/users/invites/invite-store';
import {BETA} from '#shared/config';
import {createDocumentClient, createDynamo} from '#shared/dynamo';
import {reportError, withSentry} from '#shared/sentry';

const cognito = new CognitoIdentityProviderClient({});
const dynamo = createDynamo(createDocumentClient());

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function getUserPoolId(): string {
    const id = process.env.USER_POOL_ID;
    if (!id) throw new Error('USER_POOL_ID env var not set');
    return id;
}

function getProfileTable(): string {
    const name = process.env.PROFILE_TABLE_NAME;
    if (!name) throw new Error('PROFILE_TABLE_NAME env var not set');
    return name;
}

/** After the beta nobody needs to know who came in with which code: the privacy statement promises these rows are deleted. */
async function deleteInvites(): Promise<void> {
    try {
        const deleted = await createInviteStore(dynamo, invitesTableName()).deleteAll();
        if (deleted) console.log(`The beta is over: deleted ${deleted} invites`);
    } catch (err) {
        reportError(err, {handler: 'cleanup-unfinished-signups', stage: 'deleteInvites'});
    }
}

const rawHandler = async () => {
    if (!BETA) await deleteInvites();

    const cutoff = new Date(Date.now() - THIRTY_DAYS_MS);
    const userPoolId = getUserPoolId();
    const profileTable = getProfileTable();

    let paginationToken: string | undefined;
    const toDelete: UserType[] = [];

    do {
        const res = await cognito.send(
            new ListUsersCommand({
                UserPoolId: userPoolId,
                PaginationToken: paginationToken,
            })
        );

        for (const user of res.Users ?? []) {
            const createdAt = user.UserCreateDate;
            if (!createdAt || createdAt > cutoff) continue;

            const passwordSetAt = user.Attributes?.find(a => a.Name === 'custom:passwordSetAt')?.Value;
            if (!passwordSetAt) {
                toDelete.push(user);
            }
        }

        paginationToken = res.PaginationToken;
    } while (paginationToken);

    console.log(`Found ${toDelete.length} unfinished accounts to delete`);

    for (const user of toDelete) {
        const cognitoUsername = user.Username!;
        const sub = user.Attributes?.find(a => a.Name === 'sub')?.Value;

        try {
            await cognito.send(
                new AdminDeleteUserCommand({
                    UserPoolId: userPoolId,
                    Username: cognitoUsername,
                })
            );
            console.log(`Deleted Cognito user: ${cognitoUsername}`);
        } catch (err) {
            reportError(err, {handler: 'cleanup-unfinished-signups', stage: 'deleteCognitoUser', cognitoUsername});
            continue;
        }

        if (sub) {
            try {
                await dynamo.delete(profileTable, {userId: sub});
                console.log(`Deleted DynamoDB Profile for user: ${cognitoUsername} (sub: ${sub})`);
            } catch (err) {
                reportError(err, {handler: 'cleanup-unfinished-signups', stage: 'deleteProfile', cognitoUsername, sub});
            }
        }
    }

    return {deleted: toDelete.length};
};

export const handler = withSentry(rawHandler);
