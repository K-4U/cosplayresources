import {vueKeycloak} from '@josempgon/vue-keycloak'


export default defineNuxtPlugin((nuxtApp) => {
    const keycloak = {
        config: {
            realm: 'cosplayresources',
            url: 'https://auth.cosplayresources.nl',
            clientId: 'cosplay-resources-dev'
        }
    };
    nuxtApp.vueApp.use(vueKeycloak, keycloak);
});
