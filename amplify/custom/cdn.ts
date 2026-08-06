import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as s3 from 'aws-cdk-lib/aws-s3';
import {CfnOutput} from 'aws-cdk-lib';
import {Construct} from 'constructs';

const CUSTOM_DOMAIN = 'cdn.cosplayresources.nl';

/**
 * CloudFront CDN in front of the Amplify S3 bucket.
 *
 * Custom domain setup (one-time, manual):
 *  1. Create an ACM certificate in us-east-1 for cdn.cosplayresources.nl
 *     In the ACM console, choose DNS validation. You'll get a CNAME record to add —
 *     add it in Cloudflare (DNS only / grey cloud) to validate the cert.
 *  2. Once issued, set CUSTOM_DOMAINS_CERT_ARN=<arn> in your environment before deploying.
 *  3. After deploy, read the CdnDomain output and add a CNAME in Cloudflare:
 *       cdn.cosplayresources.nl → <that cloudfront.net value>
 *     ⚠️  Set it to DNS-only (grey cloud). Do NOT enable Cloudflare proxy —
 *     double-proxying breaks CloudFront's SSL certificate validation.
 */
export class CustomCdn extends Construct {
    readonly distributionDomainName: string;

    constructor(scope: Construct, id: string, props: { bucket: s3.IBucket }) {
        super(scope, id);

        const certArn = process.env.CUSTOM_DOMAINS_CERT_ARN;

        const distribution = new cloudfront.Distribution(this, 'CdnDistribution', {
            defaultBehavior: {
                origin: origins.S3BucketOrigin.withOriginAccessControl(props.bucket),
                viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
                cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
                cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
            },
            ...(certArn ? {
                certificate: acm.Certificate.fromCertificateArn(this, 'CdnCert', certArn),
                domainNames: [CUSTOM_DOMAIN],
            } : {}),
            comment: 'CDN for Cosplay Resources assets',
        });

        this.distributionDomainName = distribution.distributionDomainName;

        new CfnOutput(this, 'CdnDomain', {
            value: distribution.distributionDomainName,
            description: `Add a CNAME at your registrar: ${CUSTOM_DOMAIN} → <this value>`,
        });
    }
}
