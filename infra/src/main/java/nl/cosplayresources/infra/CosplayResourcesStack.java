package nl.cosplayresources.infra;

import nl.cosplayresources.infra.constructs.Api;
import nl.cosplayresources.infra.constructs.Api.ApiProps;
import nl.cosplayresources.infra.constructs.Assets;
import nl.cosplayresources.infra.constructs.Assets.AssetsProps;
import nl.cosplayresources.infra.constructs.Auth;
import nl.cosplayresources.infra.constructs.Auth.AuthProps;
import nl.cosplayresources.infra.constructs.CleanupJob;
import nl.cosplayresources.infra.constructs.CleanupJob.CleanupJobProps;
import nl.cosplayresources.infra.constructs.Data;
import nl.cosplayresources.infra.constructs.Data.DataProps;
import nl.cosplayresources.infra.constructs.LambdaDefaults;
import nl.cosplayresources.infra.constructs.StoreScreenshots;
import nl.cosplayresources.infra.constructs.StoreScreenshots.StoreScreenshotsProps;
import nl.cosplayresources.infra.constructs.TagSeed;
import nl.cosplayresources.infra.constructs.TagSeed.TagSeedProps;
import nl.cosplayresources.infra.constructs.WebHosting;
import nl.cosplayresources.infra.constructs.WebHosting.WebHostingProps;
import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.lambda.Code;
import software.constructs.Construct;

/**
 * Everything the Amplify Gen 2 backend used to create, for one environment. This class only composes the
 * constructs in {@code nl.cosplayresources.infra.constructs} and publishes the outputs the frontend needs.
 *
 * <p>Construct ids here are part of every resource's logical id. Never rename {@code Data}, {@code Assets} or
 * {@code Auth}: CloudFormation would replace the tables, bucket or user pool.
 */
public class CosplayResourcesStack extends Stack {
    /** Built by {@code mvn package} in {@code backend/}; paths are relative to {@code infra/}. */
    static final String API_ZIP = "../backend/api/target/function.zip";
    static final String FUNCTIONS_ZIP = "../backend/functions/target/function.zip";
    static final String ROUTES_FILE = "../backend/api-routes.json";
    static final String CHROMIUM_LAYER_ZIP = "layers/chromium-v133.0.0-layer.zip";
    static final String SEED_DIR = "seed";

    public CosplayResourcesStack(Construct scope, String id, StackProps props, Settings settings) {
        super(scope, id, props);
        LambdaDefaults defaults = LambdaDefaults.from(settings);

        if (settings.importUserPool()) {
            // Phase 1 of adopting the Amplify user pool: CloudFormation can only import, not create, in one change
            // set, so this template contains nothing but the pool and its groups.
            new Auth(this, "Auth", new AuthProps(settings, defaults, null));
            return;
        }

        Code functionsCode = Code.fromAsset(FUNCTIONS_ZIP);
        Data data = new Data(this, "Data", new DataProps(settings));
        Assets assets = new Assets(this, "Assets", new AssetsProps(settings));
        Auth auth = new Auth(this, "Auth", new AuthProps(settings, defaults, functionsCode));
        StoreScreenshots screenshots = new StoreScreenshots(this, "Screenshots", new StoreScreenshotsProps(
                defaults, functionsCode, data.table("Store"), assets,
                settings.skipChromiumLayer() ? null : CHROMIUM_LAYER_ZIP));
        new CleanupJob(this, "CleanupJob", new CleanupJobProps(defaults, functionsCode, auth, data.table("Profile")));
        Api api = new Api(this, "Api", new ApiProps(settings, defaults, Code.fromAsset(API_ZIP), ROUTES_FILE,
                data, assets, auth, screenshots));
        if (!settings.skipSeed()) new TagSeed(this, "TagSeed", new TagSeedProps(SEED_DIR, data));
        WebHosting site = new WebHosting(this, "Site", new WebHostingProps(settings));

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
        output("SiteBucketName", site.bucketName(), "Upload the contents of dist/ here");
        output("SiteDistributionId", site.distributionId(), "Invalidate after each upload");
        output("SiteDomain", site.domainName(),
                "Web app URL. With siteCertArn set, point " + Settings.ROOT_DOMAIN + " and www at this value");
    }

    private void output(String name, String value, String description) {
        CfnOutput.Builder.create(this, name).value(value).description(description).build();
    }
}
