package nl.cosplayresources.infra;

import nl.cosplayresources.infra.constructs.Api;
import nl.cosplayresources.infra.constructs.Api.ApiProps;
import nl.cosplayresources.infra.constructs.Assets;
import nl.cosplayresources.infra.constructs.Assets.AssetsProps;
import nl.cosplayresources.infra.constructs.Auth;
import nl.cosplayresources.infra.constructs.Auth.AuthProps;
import nl.cosplayresources.infra.constructs.BackendCode;
import nl.cosplayresources.infra.constructs.CleanupJob;
import nl.cosplayresources.infra.constructs.CleanupJob.CleanupJobProps;
import nl.cosplayresources.infra.constructs.Data;
import nl.cosplayresources.infra.constructs.Data.DataProps;
import nl.cosplayresources.infra.constructs.FeaturedImages;
import nl.cosplayresources.infra.constructs.FeaturedImages.FeaturedImagesProps;
import nl.cosplayresources.infra.constructs.LambdaDefaults;
import nl.cosplayresources.infra.constructs.Search;
import nl.cosplayresources.infra.constructs.Search.SearchProps;
import nl.cosplayresources.infra.constructs.StoreScreenshots;
import nl.cosplayresources.infra.constructs.StoreScreenshots.StoreScreenshotsProps;
import nl.cosplayresources.infra.constructs.TagSeed;
import nl.cosplayresources.infra.constructs.TagSeed.TagSeedProps;
import nl.cosplayresources.infra.constructs.WebHosting;
import nl.cosplayresources.infra.constructs.WebHosting.WebHostingProps;
import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import java.util.LinkedHashMap;
import java.util.Map;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.ssm.StringParameter;
import software.constructs.Construct;

/**
 * Everything the Amplify Gen 2 backend used to create, for one environment. This class only composes the
 * constructs in {@code nl.cosplayresources.infra.constructs} and publishes the outputs the frontend needs.
 *
 * <p>Construct ids here are part of every resource's logical id. Never rename {@code Data}, {@code Assets} or
 * {@code Auth}: CloudFormation would replace the tables, bucket or user pool.
 */
public class CosplayResourcesStack extends Stack {
    /** Paths are relative to {@code infra/}, where cdk runs. */
    static final String BACKEND_DIR = "../backend";
    static final String FRONTEND_DIR = "../frontend";
    static final String ROUTES_FILE = "../backend/api-routes.json";
    /** Cloudflare's published always-pass Turnstile site key, used outside prod. */
    static final String TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
    static final String CHROMIUM_LAYER_ZIP = "layers/chromium-v133.0.0-layer.zip";
    static final String SEED_DIR = "seed";
    /** Source of the Node (non-Quarkus) resize function, and the layer and demo images it uses (relative to infra/). */
    static final String RESIZE_SOURCE_DIR = "../backend/featured-resize";
    /** Source of the Python search function (relative to infra/). */
    static final String SEARCH_SOURCE_DIR = "../backend/search";
    static final String SHARP_LAYER_DIR = "layers/sharp";
    static final String PLACEHOLDERS_DIR = "seed/featured-placeholders";

    public CosplayResourcesStack(Construct scope, String id, StackProps props, Settings settings) {
        super(scope, id, props);
        LambdaDefaults defaults = LambdaDefaults.from(settings);

        if (settings.importUserPool()) {
            // Phase 1 of adopting the Amplify user pool: CloudFormation can only import, not create, in one change
            // set, so this template contains nothing but the pool and its groups.
            new Auth(this, "Auth", new AuthProps(settings, defaults, null));
            return;
        }

        // Both Quarkus packages are built by CDK during synth (see BackendCode), unless prebuilt=true.
        Code functionsCode = BackendCode.forModule(BACKEND_DIR, "functions", settings.prebuilt());
        Data data = new Data(this, "Data", new DataProps(settings));
        Assets assets = new Assets(this, "Assets", new AssetsProps(settings));
        Auth auth = new Auth(this, "Auth", new AuthProps(settings, defaults, functionsCode));
        StoreScreenshots screenshots = new StoreScreenshots(this, "Screenshots", new StoreScreenshotsProps(
                defaults, functionsCode, data.table("Store"), assets,
                settings.skipChromiumLayer() ? null : CHROMIUM_LAYER_ZIP));
        new FeaturedImages(this, "FeaturedImages", new FeaturedImagesProps(settings, defaults, assets,
                data.table("FeaturedCosplay"), RESIZE_SOURCE_DIR,
                settings.skipSharpLayer() ? null : SHARP_LAYER_DIR, PLACEHOLDERS_DIR));
        new CleanupJob(this, "CleanupJob", new CleanupJobProps(defaults, functionsCode, auth, data.table("Profile")));
        Search search = new Search(this, "Search", new SearchProps(defaults, data, SEARCH_SOURCE_DIR));
        Api api = new Api(this, "Api", new ApiProps(settings, defaults,
                BackendCode.forModule(BACKEND_DIR, "api", settings.prebuilt()), ROUTES_FILE,
                data, assets, auth, screenshots, search));
        if (!settings.skipSeed()) new TagSeed(this, "TagSeed", new TagSeedProps(SEED_DIR, data, settings.demoContent()));
        WebHosting site = new WebHosting(this, "Site", new WebHostingProps(settings, FRONTEND_DIR,
                runtimeConfig(settings, auth, api, assets), Map.of(
                        "VITE_SENTRY_RELEASE", settings.release(),
                        "VITE_SENTRY_BRANCH", settings.prod() ? "main" : settings.env())));

        output("Region", getRegion(), "VITE_AWS_REGION");
        output("UserPoolId", auth.userPool().getUserPoolId(), "VITE_USER_POOL_ID");
        output("UserPoolClientId", auth.client().getUserPoolClientId(), "VITE_USER_POOL_CLIENT_ID");
        output("CognitoDomain", auth.hostedDomain(), "VITE_COGNITO_DOMAIN (OAuth / managed login host)");
        if (auth.customDomainTarget() != null) {
            output("AuthDomainTarget", auth.customDomainTarget(),
                    "Add a DNS-only CNAME " + Settings.AUTH_DOMAIN + " to this value");
        }
        output("ApiUrl", api.url(), "VITE_API_URL");
        output("CdnDomain", assets.cdnDomainName(),
                "VITE_CDN_DOMAIN. For prod add a DNS-only CNAME " + Settings.CDN_DOMAIN + " to this value");
        output("AssetBucketName", assets.bucketName(), "Target bucket for the S3 object copy");
        output("SiteBucketName", site.bucketName(), "Web app bucket (filled by the deploy)");
        output("SiteDistributionId", site.distributionId(), "Web app CloudFront distribution");
        output("SiteDomain", site.domainName(),
                "Web app URL. With siteCertArn set, point " + Settings.ROOT_DOMAIN + " and www at this value");
    }

    /**
     * Contents of the web app's {@code config.json} (read by frontend/src/config/backend.ts). Values that only
     * exist after deploy are tokens; BucketDeployment resolves them at deploy time.
     */
    private Map<String, Object> runtimeConfig(Settings settings, Auth auth, Api api, Assets assets) {
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("region", getRegion());
        config.put("userPoolId", auth.userPool().getUserPoolId());
        config.put("userPoolClientId", auth.client().getUserPoolClientId());
        config.put("cognitoDomain", auth.hostedDomain());
        config.put("apiUrl", api.url());
        config.put("cdnDomain", settings.useCustomDomains() ? Settings.CDN_DOMAIN : assets.cdnDomainName());
        // The site key is public; prod reads the real one from SSM at deploy time.
        config.put("turnstileSiteKey", settings.prod()
                ? StringParameter.valueForStringParameter(this, "/turnstile/SITE_KEY")
                : TURNSTILE_TEST_SITE_KEY);
        config.put("maintenance", settings.maintenance());
        config.put("socialProviders", settings.socialProviders());
        return config;
    }

    private void output(String name, String value, String description) {
        CfnOutput.Builder.create(this, name).value(value).description(description).build();
    }
}
