import { defineFunction } from '@aws-amplify/backend'
import {defineModule} from '../../AmplifyModule';

export const preTokenGeneration = defineModule({
  name: 'preTokenGenerationFunction',
  resource: defineFunction({
    name: 'pre-token-generation',
    entry: './handler.ts',
    resourceGroupName: 'auth',
  }),
  postInit(backend) {
    const rolePermissionsTable = backend.data.resources.tables['RolePermission'];
    rolePermissionsTable.grantReadData(backend.preTokenGenerationFunction.resources.lambda);

    backend.preTokenGenerationFunction.resources.lambda.addEnvironment(
        'ROLE_PERMISSION_TABLE_NAME',
        rolePermissionsTable.tableName
    )
  }
})
