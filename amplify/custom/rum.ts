import {Stack} from 'aws-cdk-lib';
import {CfnAppMonitor} from 'aws-cdk-lib/aws-rum';
import {type IRole, PolicyStatement} from 'aws-cdk-lib/aws-iam';
import {Construct} from 'constructs';

/**
 * CloudWatch RUM app monitor: privacy-friendly analytics (page views, performance, JS errors).
 *
 * - Cookies are off on the monitor (`allowCookies: false`) and in the web client: no session or user ids.
 * - No X-Ray, no custom events, no CloudWatch Logs copy: RUM keeps the data itself for 30 days.
 * - Reuses the Cognito identity pool Amplify already created for guests. The web client gets credentials of the pool's
 *   unauthenticated role, so that role only needs `rum:PutRumEvents` on this one monitor.
 * - Created on `main` only (see backend.ts); other branches expose no `custom.rum` output and the frontend stays silent.
 *
 * Must be created in the same stack as the guest role (the auth stack) so the policy needs no cross-stack reference.
 */
export class CustomRum extends Construct {
    readonly applicationId: string;

    constructor(scope: Construct, id: string, props: {
        name: string;
        domains: string[];
        identityPoolId: string;
        guestRole: IRole;
    }) {
        super(scope, id);

        const monitor = new CfnAppMonitor(this, 'AppMonitor', {
            name: props.name,
            domainList: props.domains,
            cwLogEnabled: false,
            customEvents: {status: 'DISABLED'},
            appMonitorConfiguration: {
                allowCookies: false,
                enableXRay: false,
                sessionSampleRate: 1,
                telemetries: ['errors', 'performance'],
                identityPoolId: props.identityPoolId,
            },
        });

        props.guestRole.addToPrincipalPolicy(new PolicyStatement({
            actions: ['rum:PutRumEvents'],
            resources: [Stack.of(this).formatArn({service: 'rum', resource: 'appmonitor', resourceName: props.name})],
        }));

        this.applicationId = monitor.attrId;
    }
}
