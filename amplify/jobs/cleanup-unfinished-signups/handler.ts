import {
    AdminDeleteUserCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import {DeleteItemCommand, DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {captureException, withSentry} from '../../shared/sentry';

const cognito = new CognitoIdentityProviderClient({});
const dynamo = new DynamoDBClient({});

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

const rawHandler = async () => {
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
            captureException(err, {handler: 'cleanup-unfinished-signups', stage: 'deleteCognitoUser', cognitoUsername});
            console.error(`Failed to delete Cognito user ${cognitoUsername}:`, err);
            continue;
        }

        if (sub) {
            try {
                await dynamo.send(
                    new DeleteItemCommand({
                        TableName: profileTable,
                        Key: {userId: {S: sub}},
                    })
                );
                console.log(`Deleted DynamoDB Profile for user: ${cognitoUsername} (sub: ${sub})`);
            } catch (err) {
                captureException(err, {handler: 'cleanup-unfinished-signups', stage: 'deleteProfile', cognitoUsername, sub});
                console.error(`Failed to delete DynamoDB Profile for ${cognitoUsername}:`, err);
            }
        }
    }

    return {deleted: toDelete.length};
};

export const handler = withSentry(rawHandler);
