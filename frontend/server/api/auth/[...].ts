import KeycloakProvider from 'next-auth/providers/keycloak'
import {NuxtAuthHandler} from '#auth'


export default NuxtAuthHandler({
    secret: 'my-secret',
    providers: [
        KeycloakProvider.default({
            clientId: 'cosplay-resources-dev',
            clientSecret: 'X6aWuEurF3tKesdUzwOCCS02FF1jwt6A',
            issuer: 'https://auth.cosplayresources.nl/realms/cosplayresources',
        })
    ],
    callbacks: {
        async jwt({token, account, profile}) {

            if (account) {
                // console.log('account', account, profile)
                token.accessToken = account.accessToken
                token.refreshToken = account.refreshToken
                token.expiresAt = account.expires_at
                token.profile = profile
                token.groups = profile.groups
                //TODO: Map roles? Other info i want?
                return token;
            }

            if (Date.now() < (token?.expiresAt ?? 0) * 1000) {
                return token
            }

            // Token has expired. Should we refresh it?
            return null;
        },
        async session({session, token}) {
            session.accessToken = token.accessToken
            session.refreshToken = token.refreshToken
            session.groups = token.profile.groups
            return session
        }
    }
})