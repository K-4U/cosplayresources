import {defineModule} from '#modules/generic/AmplifyModule';
import {softDeleteCommentFn} from './fn';

export {softDeleteCommentFn};

/** Backs the `softDeleteComment` mutation: the only write path that can delete a comment. */
export const softDeleteComment = defineModule({
    name: 'softDeleteComment',
    resource: softDeleteCommentFn,
    postInit(backend) {
        const lambda = backend.softDeleteComment.resources.lambda;
        const commentTable = backend.data.resources.tables['Comment'];
        const auditTable = backend.data.resources.tables['AuditLog'];

        // Reads the comment and updates it; only puts new audit rows (never reads or edits existing ones).
        commentTable.grantReadWriteData(lambda);
        auditTable.grantWriteData(lambda);

        lambda.addEnvironment('COMMENT_TABLE', commentTable.tableName);
        lambda.addEnvironment('AUDIT_TABLE', auditTable.tableName);
    },
});
