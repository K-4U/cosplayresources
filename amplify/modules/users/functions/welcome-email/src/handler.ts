import {AdminGetUserCommand, CognitoIdentityProviderClient} from '@aws-sdk/client-cognito-identity-provider';
import {SESv2Client, SendEmailCommand} from '@aws-sdk/client-sesv2';
import type {DynamoDBStreamEvent} from 'aws-lambda';
import {createDocumentClient, createDynamo} from '../../../../generic/shared/dynamo';
import {reportError, withSentry} from '../../../../generic/shared/sentry';
import {createWelcomeSender, processWelcomeRecords} from './welcome';

const cognito = new CognitoIdentityProviderClient({});
const ses = new SESv2Client({region: 'eu-central-1'});
const dynamo = createDynamo(createDocumentClient());
const profileTable = process.env.PROFILE_TABLE!;
const userPoolId = process.env.USER_POOL_ID!;

const sendWelcome = createWelcomeSender({
    baseUrl: process.env.APP_BASE_URL ?? 'http://localhost:5173',
    async findProfile(userId) {
        const profile = await dynamo.get(profileTable, {userId});
        return profile ? {
            sent: Boolean(profile._welcomeEmailSentAt),
            username: typeof profile.username === 'string' ? profile.username : undefined,
        } : undefined;
    },
    async getUser(username) {
        const user = await cognito.send(new AdminGetUserCommand({UserPoolId: userPoolId, Username: username}));
        const attribute = (name: string) => user.UserAttributes?.find(item => item.Name === name)?.Value;
        return {
            userId: attribute('sub') ?? '',
            username: user.Username ?? '',
            email: attribute('email') ?? '',
            emailVerified: attribute('email_verified') === 'true',
            locale: attribute('locale'),
        };
    },
    async send(email, message) {
        await ses.send(new SendEmailCommand({
            FromEmailAddress: 'CosplayResources <no-reply@cosplayresources.nl>',
            Destination: {ToAddresses: [email]},
            Content: {Simple: {
                Subject: {Data: message.subject, Charset: 'UTF-8'},
                Body: {Html: {Data: message.html, Charset: 'UTF-8'}},
            }},
        }));
    },
    async markSent(userId) {
        await dynamo.update(profileTable, {userId}, {
            set: {_welcomeEmailSentAt: new Date().toISOString()},
            condition: {expression: 'attribute_exists(userId)'},
        });
    },
});

const rawHandler = (event: DynamoDBStreamEvent) =>
    processWelcomeRecords(event, sendWelcome, error => reportError(error, {handler: 'welcome-email', stage: 'record'}));

export const handler = withSentry(rawHandler);
