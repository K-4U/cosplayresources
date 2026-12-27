import type {InviteRow, InviteStore} from '#modules/users/invites/invite-store';

export interface InvitesEvent {
    fieldName: string;
    arguments: {code?: string | null; note?: string | null};
    identity?: unknown;
}

/** What an Admin sees: never the email hash or the creator's id. */
const present = ({code, status, note, createdAt, username, usedAt}: InviteRow) => ({code, status, note, createdAt, username, usedAt});

/** The four operations; the handler has already checked the caller. */
export async function answerInvites(store: InviteStore, event: InvitesEvent, callerSub: string | undefined) {
    switch (event.fieldName) {
        case 'checkInvite':
            return store.check(event.arguments.code);
        case 'listInvites':
            return (await store.list()).map(present);
        case 'createInvite':
            return present(await store.create(callerSub!, event.arguments.note));
        case 'revokeInvite':
            return store.revoke(event.arguments.code ?? '');
        default:
            throw new Error(`Unsupported field: ${event.fieldName}`);
    }
}
