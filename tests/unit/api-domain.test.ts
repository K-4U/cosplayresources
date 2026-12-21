import {App, Stack} from 'aws-cdk-lib'
import {Match, Template} from 'aws-cdk-lib/assertions'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {ApiDomain} from '../../amplify/modules/generic/hosting/api-domain'
import {withApiDomain} from '@/utils/apiEndpoint'

const CERT = 'arn:aws:acm:us-east-1:123456789012:certificate/test'

function synthesize() {
    const stack = new Stack(new App(), 'Test')
    new ApiDomain(stack, 'ApiDomain', {apiId: 'api-1'})
    return Template.fromStack(stack)
}

afterEach(() => vi.unstubAllEnvs())

describe('ApiDomain', () => {
    it('creates the domain with the shared certificate and links it to the API', () => {
        vi.stubEnv('CUSTOM_DOMAINS_CERT_ARN', CERT)
        const template = synthesize()
        template.hasResourceProperties('AWS::AppSync::DomainName', {DomainName: 'api.cosplayresources.nl', CertificateArn: CERT})
        template.hasResourceProperties('AWS::AppSync::DomainNameApiAssociation', {
            ApiId: 'api-1',
            DomainName: {'Fn::GetAtt': [Match.stringLikeRegexp('DomainName'), 'DomainName']},
        })
    })

    it('refuses a missing certificate or one outside us-east-1', () => {
        vi.stubEnv('CUSTOM_DOMAINS_CERT_ARN', '')
        expect(synthesize).toThrow('not set')
        vi.stubEnv('CUSTOM_DOMAINS_CERT_ARN', CERT.replace('us-east-1', 'eu-central-1'))
        expect(synthesize).toThrow('us-east-1')
    })
})

describe('withApiDomain', () => {
    const data = {url: 'https://default.invalid/graphql', aws_region: 'eu-central-1'}

    it('uses the custom domain when the backend exposes one, and keeps the rest', () => {
        const outputs = {data, custom: {apiDomain: 'api.cosplayresources.nl', cdnDomain: 'x'}}
        expect(withApiDomain(outputs)).toEqual({...outputs, data: {...data, url: 'https://api.cosplayresources.nl/graphql'}})
    })

    it.each([[{data, custom: {cdnDomain: 'x'}}], [{data}], [{data, custom: {apiDomain: ''}}]])('keeps the default endpoint without one', (outputs) => {
        expect(withApiDomain(outputs)).toBe(outputs)
    })
})
