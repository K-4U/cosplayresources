import {GetParameterCommand, SSMClient} from '@aws-sdk/client-ssm';
import type {Config} from 'ddb-migration-tools';
import {userInfo} from 'os';
import packageJson from '../../../../package.json';
import {migrationParameter} from './parameter';

/**
 * Config of `ddb-migrate` (README.md). The stage is the branch in an Amplify build (AWS_APP_ID and AWS_BRANCH are set there),
 * otherwise `sandbox`: your own. Amplify generates the table names, so they come from the deployed backend.
 */
const {AWS_APP_ID, AWS_BRANCH} = process.env;

async function stages(): Promise<Config['stages']> {
    const ssm = new SSMClient({});
    const {Parameter} = await ssm.send(new GetParameterCommand({
        Name: AWS_APP_ID && AWS_BRANCH
            ? migrationParameter(AWS_APP_ID, AWS_BRANCH)
            : migrationParameter(packageJson.name, userInfo().username),
    }));
    return {[AWS_APP_ID && AWS_BRANCH ? AWS_BRANCH : 'sandbox']: {region: await ssm.config.region(), ...JSON.parse(Parameter!.Value!)}};
}

export default {
    appName: 'cosplayresources',
    migrationsDir: 'versions',
    ledger: {create: false},
    // `create` only writes a file: no AWS.
    stages: process.argv.includes('create') ? {} : await stages(),
} satisfies Config;
