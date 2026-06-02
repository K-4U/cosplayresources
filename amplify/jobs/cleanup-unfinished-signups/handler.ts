import {
    AdminDeleteUserCommand,
    CognitoIdentityProviderClient,
    ListUsersCommand,
    type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import {DeleteItemCommand, DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {GetParameterCommand, SSMClient} from '@aws-sdk/client-ssm';

const cognito = new CognitoIdentityProviderClient({});
const dynamo = new DynamoDBClient({});
const ssm = new SSMClient({});
let cachedUserPoolId: string | undefined;
let cachedProfileTable: string | undefined;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

async function getUserPoolId(): Promise<string> {
    if (cachedUserPoolId) {
        return cachedUserPoolId;
    }

    const result = await ssm.send(new GetParameterCommand({
        Name: '/cosplay/auth/userPoolId',
    }));
    const userPoolId = result.Parameter?.Value;

    if (!userPoolId) {
        throw new Error('User pool id not found in SSM');
    }

    cachedUserPoolId = userPoolId;
    return userPoolId;
}

async function getProfileTable(): Promise<string> {
    if (cachedProfileTable) {
        return cachedProfileTable;
    }

    const result = await ssm.send(new GetParameterCommand({
        Name: '/cosplay/data/tables/Profile',
    }));
    const profileTable = result.Parameter?.Value;

    if (!profileTable) {
        throw new Error('Profile table name not found in SSM');
    }

    cachedProfileTable = profileTable;
    return profileTable;
}

export const handler = async () => {
    const cutoff = new Date(Date.now() - THIRTY_DAYS_MS);
    const userPoolId = await getUserPoolId();
    const profileTable = await getProfileTable();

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
                console.error(`Failed to delete DynamoDB Profile for ${cognitoUsername}:`, err);
            }
        }
    }

    return {deleted: toDelete.length};
};
