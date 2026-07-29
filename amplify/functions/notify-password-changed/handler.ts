interface AppSyncIdentity {
    sub?: string;
    username?: string;
}

interface AppSyncEvent {
    typeName: string;
    fieldName: string;
    arguments?: {context?: string | null};
    identity?: AppSyncIdentity;
}

export const handler = async (event: AppSyncEvent): Promise<{success: boolean}> => {
    // Stub pending SES setup and uncommented emailConfiguration wiring in amplify/auth/resource.ts.
    console.log('[notify-password-changed] TODO: send email notification', {
        context: event.arguments?.context ?? null,
        username: event.identity?.username,
        sub: event.identity?.sub,
        typeName: event.typeName,
        fieldName: event.fieldName,
    });

    return {success: true};
};
