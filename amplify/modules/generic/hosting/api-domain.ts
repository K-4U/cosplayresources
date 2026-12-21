import {CfnOutput} from 'aws-cdk-lib';
import {CfnDomainName, CfnDomainNameApiAssociation} from 'aws-cdk-lib/aws-appsync';
import {Construct} from 'constructs';
import {API_CUSTOM_DOMAIN} from '#shared/config';
import {requireCustomDomainCertArn} from '#shared/customDomainCert';

/**
 * Custom domain of the AppSync API, on `main` only (see backend.ts). The default AppSync endpoint keeps working next to it.
 *
 * Manual steps (certificate, Cloudflare CNAME): DEPLOYMENT.md, "API domain".
 *
 * Another certificate ARN makes CloudFormation REPLACE the domain, which cannot be created while the old one still holds
 * the name: remove this construct in one deploy and add it back in the next.
 */
export class ApiDomain extends Construct {
    readonly domainName = API_CUSTOM_DOMAIN;

    constructor(scope: Construct, id: string, props: { apiId: string }) {
        super(scope, id);

        const domain = new CfnDomainName(this, 'DomainName', {
            domainName: API_CUSTOM_DOMAIN,
            certificateArn: requireCustomDomainCertArn('AppSync'),
        });

        new CfnDomainNameApiAssociation(this, 'ApiAssociation', {
            domainName: domain.attrDomainName,
            apiId: props.apiId,
        });

        new CfnOutput(this, 'ApiDomainTarget', {
            value: domain.attrAppSyncDomainName,
            description: `Add a CNAME in Cloudflare (DNS only): ${API_CUSTOM_DOMAIN} -> <this value>`,
        });
    }
}
