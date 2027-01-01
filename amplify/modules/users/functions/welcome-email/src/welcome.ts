import {buildEmail, emailLanguage} from '#modules/users/email-builder';
import {MIGRATION_MARK} from '#shared/migrated';
import type {DynamoDBBatchResponse, DynamoDBStreamEvent} from 'aws-lambda';

function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]!);
}

export function welcomeMessage(username: string, requestedLanguage: string | undefined, baseUrl: string) {
    const language = emailLanguage(requestedLanguage);
    const name = escapeHtml(username);
    const subject = language === 'nl' ? 'Welkom bij CosplayResources!' : 'Welcome to CosplayResources!';
    const bodyHtml = language === 'nl' ? `
        <p style="margin:0 0 16px;">Je account is klaar. Je gebruikersnaam is <strong>${name}</strong>.</p>
        <p style="margin:0 0 8px;font-weight:600;">Zo kun je beginnen:</p>
        <ul style="margin:0 0 16px;padding-left:20px;">
          <li>Ontdek tips en technieken voor je volgende cosplay.</li>
          <li>Bekijk winkels voor materialen en benodigdheden.</li>
          <li>Maak je profiel persoonlijk en deel je eigen tips.</li>
        </ul>
    ` : `
        <p style="margin:0 0 16px;">Your account is ready. Your username is <strong>${name}</strong>.</p>
        <p style="margin:0 0 8px;font-weight:600;">Here are a few ways to get started:</p>
        <ul style="margin:0 0 16px;padding-left:20px;">
          <li>Explore tips and techniques for your next cosplay.</li>
          <li>Browse stores for materials and supplies.</li>
          <li>Personalize your profile and share your own tips.</li>
        </ul>
    `;
    return {
        subject,
        html: buildEmail({
            subject,
            language,
            preheader: language === 'nl' ? 'Je account is klaar' : 'Your account is ready',
            bodyHtml,
            buttons: [
                {label: language === 'nl' ? 'Ontdek tips' : 'Explore tips', url: `${baseUrl}/tips`, primary: true},
                {label: language === 'nl' ? 'Bekijk winkels' : 'Browse stores', url: `${baseUrl}/stores`, primary: false},
            ],
        }),
    };
}

export interface WelcomeDependencies {
    findProfile(userId: string): Promise<{sent: boolean; username?: string} | undefined>;
    getUser(username: string): Promise<{userId: string; username: string; email: string; emailVerified: boolean; locale?: string}>;
    send(email: string, message: {subject: string; html: string}): Promise<void>;
    markSent(userId: string): Promise<void>;
    baseUrl: string;
}

export function createWelcomeSender(deps: WelcomeDependencies) {
    return async (userId: string) => {
        const profile = await deps.findProfile(userId);
        if (!profile || profile.sent) return;
        if (!profile.username) throw new Error('Welcome email requires a profile username');
        const user = await deps.getUser(profile.username);
        if (user.userId !== userId) throw new Error('Profile username belongs to a different Cognito user');
        if (!user.username || !user.email || !user.emailVerified) {
            throw new Error('Welcome email requires a username and verified email');
        }

        await deps.send(user.email, welcomeMessage(user.username, user.locale, deps.baseUrl));
        await deps.markSent(userId);
    };
}

export async function processWelcomeRecords(
    event: DynamoDBStreamEvent,
    sendWelcome: (userId: string) => Promise<void>,
    report: (error: unknown) => void,
): Promise<DynamoDBBatchResponse> {
    const batchItemFailures: DynamoDBBatchResponse['batchItemFailures'] = [];
    for (const record of event.Records) {
        try {
            if (record.eventName !== 'INSERT' || record.dynamodb?.NewImage?.[MIGRATION_MARK]) continue;
            const userId = record.dynamodb?.NewImage?.userId?.S;
            if (!userId) throw new Error('Profile stream record has no userId');
            await sendWelcome(userId);
        } catch (error) {
            report(error);
            const sequence = record.dynamodb?.SequenceNumber;
            if (!sequence) throw error;
            batchItemFailures.push({itemIdentifier: sequence});
        }
    }
    return {batchItemFailures};
}
