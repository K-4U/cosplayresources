import {defineFunction} from '@aws-amplify/backend';
import {defineModule} from '../../../generic/AmplifyModule';

export const logAuditEvent = defineModule({
    name: 'logAuditEvent',
    resource: defineFunction({name: 'logAuditEvent', entry: './src/handler.ts', resourceGroupName: 'data'}),
    postInit(backend) {
        const auditTable = backend.data.resources.tables['AuditLog'];
        auditTable.grantWriteData(backend.logAuditEvent.resources.lambda);
        backend.logAuditEvent.resources.lambda.addEnvironment(
            'AUDIT_TABLE',
            auditTable.tableName
        );
    },
});
