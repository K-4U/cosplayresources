import {createDocumentClient} from '../../../../generic/shared/dynamo';
import {withForbiddenLogging} from '../../../../generic/shared/forbidden';
import {notifier} from '../../../../generic/shared/notify';
import {withSentry} from '../../../../generic/shared/sentry';
import {createStoreLocations} from './locations';
import type {AddressResult, LocationResult} from './locations';
import {createPdokGeocoder} from './pdok';

const locations = createStoreLocations({
    dynamo: createDocumentClient(),
    geocoder: createPdokGeocoder(),
    notifier: notifier(),
    tables: {
        location: process.env.LOCATION_TABLE!,
        suggestion: process.env.LOCATION_SUGGESTION_TABLE!,
        flag: process.env.LOCATION_FLAG_TABLE!,
        store: process.env.STORE_TABLE!,
        draft: process.env.DRAFT_TABLE!,
        audit: process.env.AUDIT_TABLE!,
        rateLimit: process.env.RATE_LIMIT_TABLE!,
    },
});

/**
 * Amplify hands a custom mutation's Lambda `{typeName, fieldName, arguments, identity}` (the same shape as
 * notify-password-changed), not the AppSync resolver event with `info`. The field name picks the operation.
 */
interface AmplifyFieldEvent {
    typeName: string;
    fieldName: string;
    arguments: Record<string, any>;
    identity?: unknown;
}

/** One Lambda behind the address lookup and the seven shop-address mutations. */
const rawHandler = async (event: AmplifyFieldEvent): Promise<AddressResult | LocationResult | boolean> => {
    const {identity, arguments: args} = event;
    switch (event.fieldName) {
        case 'lookupAddress': return locations.lookupAddress(identity, args);
        case 'addLocation': return locations.addLocation(identity, args);
        case 'reviewLocation': return locations.reviewLocation(identity, args);
        case 'removeLocation': return locations.removeLocation(identity, args);
        case 'removeSuggestion': return locations.removeSuggestion(identity, args);
        case 'flagLocation': return locations.flagLocation(identity, args);
        case 'resolveFlag': return locations.resolveFlag(identity, args);
        case 'removeStoreLocations': return locations.removeStoreLocations(identity, args);
        default: throw new Error(`Unknown operation ${event.fieldName}`);
    }
};

// Expected refusals are RETURNED (`error` in the result). A refused caller throws ForbiddenError (logged to CloudWatch,
// dropped by Sentry); any other failure is thrown and reported.
export const handler = withSentry(withForbiddenLogging('storeLocations', rawHandler));
