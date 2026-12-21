/** The ACM certificate (us-east-1) shared by the custom domains of `main`. Throws at synth when it is missing or in another region. */
export function requireCustomDomainCertArn(usedFor: string): string {
    const certificateArn = process.env.CUSTOM_DOMAINS_CERT_ARN;
    if (!certificateArn) {
        throw new Error(`CUSTOM_DOMAINS_CERT_ARN env var not set (required on main for ${usedFor} custom domain)`);
    }
    if (!certificateArn.startsWith('arn:aws:acm:us-east-1:')) {
        throw new Error(`CUSTOM_DOMAINS_CERT_ARN must be an ACM certificate ARN in us-east-1 for ${usedFor} custom domain`);
    }
    return certificateArn;
}
