import {
    AdminDeleteUserCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import {DeleteItemCommand, DynamoDBClient} from '@aws-sdk/client-dynamodb';

const cognito = new CognitoIdentityProviderClient({});
const dynamo = new DynamoDBClient({});

const USER_POOL_ID = process.env.USER_POOL_ID!;
const PROFILE_TABLE = process.env.PROFILE_TABLE!;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const handler = async () => {
    const cutoff = new Date(Date.now() - THIRTY_DAYS_MS);

    let paginationToken: string | undefined;
    const toDelete: UserType[] = [];

    do {
        const res = await cognito.send(
            new ListUsersCommand({
                UserPoolId: USER_POOL_ID,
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
        // Cognito sub == Profile.userId (the DynamoDB primary key)
        const sub = user.Attributes?.find(a => a.Name === 'sub')?.Value;

        // Delete Cognito user
        try {
            await cognito.send(
                new AdminDeleteUserCommand({
                    UserPoolId: USER_POOL_ID,
                    Username: cognitoUsername,
                })
            );
            console.log(`Deleted Cognito user: ${cognitoUsername}`);
        } catch (err) {
            console.error(`Failed to delete Cognito user ${cognitoUsername}:`, err);
            continue;
        }

        // Delete DynamoDB Profile if one exists (sub == Profile.userId primary key)
        if (PROFILE_TABLE && sub) {
            try {
                await dynamo.send(
                    new DeleteItemCommand({
                        TableName: PROFILE_TABLE,
                        Key: {userId: {S: sub}},
                    })
                );
                console.log(`Deleted DynamoDB Profile for user: ${cognitoUsername} (sub: ${sub})`);
            } catch (err) {
                console.error(`Failed to delete DynamoDB Profile for ${cognitoUsername}:`, err);
            }
        }
    }

    return {deleted: toDelete.length};
};
