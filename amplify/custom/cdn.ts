import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import { Stack } from 'aws-cdk-lib';
import { Construct } from 'constructs';

export class CustomCdn extends Construct {
  public readonly distributionDomainName: string;

  constructor(scope: Construct, id: string, props: { bucket: s3.IBucket }) {
    super(scope, id);

    const domainName = 'cdn.cosplayresources.nl';
    const zoneName = 'cosplayresources.nl';

    // CloudFront requires certificates in us-east-1
    // In a real scenario, this certificate might need to be created in us-east-1 
    // regardless of the stack's region.
    // For now, we'll look up the hosted zone and assume a certificate might be needed or exists.
    
    // Note: Certificate lookup/creation is omitted here for simplicity unless we want to be very thorough.
    // Since we don't have the ARN, we'll create a standard distribution first 
    // and add comments on how to attach the custom domain.

    const distribution = new cloudfront.Distribution(this, 'CdnDistribution', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(props.bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
      },
      comment: 'CDN for Cosplay Resources profile pictures and assets',
    });

    this.distributionDomainName = distribution.distributionDomainName;

    // If we had the hosted zone and certificate, we would do:
    /*
    const zone = route53.HostedZone.fromLookup(this, 'Zone', { domainName: zoneName });
    new route53.ARecord(this, 'CdnAliasRecord', {
      zone,
      recordName: 'cdn',
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
    });
    */
  }
}
