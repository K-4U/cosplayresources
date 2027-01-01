import type {AppSyncResolverEvent} from 'aws-lambda';
import {createDocumentClient} from '#shared/dynamo';
import {withForbiddenLogging} from '#shared/forbidden';
import {withSentry} from '#shared/sentry';
import {createTagAdmin, type TagAdminArguments} from './tagAdmin';

const tagAdmin = createTagAdmin({
    client: createDocumentClient(),
    tables: {
        StoreTag: process.env.STORE_TAG_TABLE!,
        TipTag: process.env.TIP_TAG_TABLE!,
        Store: process.env.STORE_TABLE!,
        Tip: process.env.TIP_TABLE!,
        Draft: process.env.DRAFT_TABLE!,
        Suggestion: process.env.SUGGESTION_TABLE!,
        MaterialMapping: process.env.MATERIAL_MAPPING_TABLE!,
        AuditLog: process.env.AUDIT_TABLE!,
    },
});

/** Amplify passes the field name on the event itself; a direct Lambda resolver has it in `info`. */
type TagAdminEvent = AppSyncResolverEvent<TagAdminArguments> & {fieldName?: string};

const rawHandler = async (event: TagAdminEvent) =>
    tagAdmin(event.fieldName ?? event.info?.fieldName, event.identity, event.arguments);

export const handler = withSentry(withForbiddenLogging('tagAdmin', rawHandler));
