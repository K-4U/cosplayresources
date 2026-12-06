import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import {CfnOutput, Duration} from 'aws-cdk-lib';
import {Construct} from 'constructs';
import {ORIGINALS_PREFIX, RESIZED_PREFIX} from '#modules/featured/featured-keys';
import {CDN_CUSTOM_DOMAIN} from '#shared/config';

const CUSTOM_DOMAIN = CDN_CUSTOM_DOMAIN;

/**
 * CloudFront CDN in front of the Amplify S3 bucket.
 *
 * Featured cosplay photos:
 *  - `featured/originals/*` must never be public: CloudFront Function answers 403 at the edge (uncached), and a bucket
 *    policy Deny for the CloudFront service principal covers path-pattern bypasses (encoded URLs etc.).
 *  - `featured/resized/*` are immutable (version in the key), cached for a year.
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
    readonly distribution: cloudfront.Distribution;

    constructor(scope: Construct, id: string, props: { bucket: s3.IBucket }) {
        super(scope, id);

        const certArn = process.env.CUSTOM_DOMAINS_CERT_ARN;

        // One origin (one OAC) shared by every behavior.
        const origin = origins.S3BucketOrigin.withOriginAccessControl(props.bucket);

        const denyOriginals = new cloudfront.Function(this, 'DenyFeaturedOriginals', {
            runtime: cloudfront.FunctionRuntime.JS_2_0,
            comment: 'Block public access to featured cosplay originals',
            code: cloudfront.FunctionCode.fromInline(
                `function handler() {
  return {
    statusCode: 403,
    statusDescription: 'Forbidden',
    headers: {'cache-control': {value: 'no-store'}}
  };
}`,
            ),
        });

        const featuredVariantsCachePolicy = new cloudfront.CachePolicy(this, 'FeaturedVariantsCachePolicy', {
            comment: 'Immutable featured cosplay variants: versioned keys, 1-year cache',
            minTtl: Duration.days(365),
            defaultTtl: Duration.days(365),
            maxTtl: Duration.days(365),
            enableAcceptEncodingGzip: true,
            enableAcceptEncodingBrotli: true,
        });

        const viewerProtocolPolicy = cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS;
        const readOnly = {
            allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
            cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
        };

        this.distribution = new cloudfront.Distribution(this, 'CdnDistribution', {
            defaultBehavior: {
                origin,
                viewerProtocolPolicy,
                ...readOnly,
                cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
            },
            additionalBehaviors: {
                [`${ORIGINALS_PREFIX}*`]: {
                    origin,
                    viewerProtocolPolicy,
                    ...readOnly,
                    cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
                    functionAssociations: [{
                        function: denyOriginals,
                        eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
                    }],
                },
                [`${RESIZED_PREFIX}*`]: {
                    origin,
                    viewerProtocolPolicy,
                    ...readOnly,
                    cachePolicy: featuredVariantsCachePolicy,
                    compress: true,
                },
            },
            ...(certArn ? {
                certificate: acm.Certificate.fromCertificateArn(this, 'CdnCert', certArn),
                domainNames: [CUSTOM_DOMAIN],
            } : {}),
            comment: 'CDN for Cosplay Resources assets',
        });

        // Defence in depth: even if a request slips past the behavior above, CloudFront (OAC) may not read originals.
        props.bucket.addToResourcePolicy(new iam.PolicyStatement({
            sid: 'DenyCloudFrontFeaturedOriginals',
            effect: iam.Effect.DENY,
            principals: [new iam.ServicePrincipal('cloudfront.amazonaws.com')],
            actions: ['s3:GetObject'],
            resources: [props.bucket.arnForObjects(`${ORIGINALS_PREFIX}*`)],
        }));

        this.distributionDomainName = this.distribution.distributionDomainName;

        new CfnOutput(this, 'CdnDomain', {
            value: this.distribution.distributionDomainName,
            description: `Add a CNAME at your registrar: ${CUSTOM_DOMAIN} → <this value>`,
        });
    }
}
