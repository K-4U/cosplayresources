package nl.cosplayresources.infra;

import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.StackProps;

/**
 * CDK entry point. One stack per environment, selected with {@code -c env=<name>} (default {@code dev}).
 *
 * <pre>
 *   cdk synth -c env=dev
 *   cdk synth -c env=prod -c certArn=arn:aws:acm:us-east-1:...:certificate/...
 * </pre>
 *
 * Context keys are documented on {@link Settings}.
 */
public final class InfraApp {
    private InfraApp() {
    }

    public static void main(String[] args) {
        App app = new App();
        Settings settings = Settings.from(app);

        // Region is pinned: the SES identity and the existing data live in eu-central-1.
        // The account comes from the credentials in use, so the same code deploys to any account.
        Environment environment = Environment.builder()
                .account(System.getenv("CDK_DEFAULT_ACCOUNT"))
                .region("eu-central-1")
                .build();

        new CosplayResourcesStack(app, "CosplayResources-" + settings.env(), StackProps.builder()
                .env(environment)
                .description("CosplayResources backend, storage and hosting (" + settings.env() + ")")
                .terminationProtection(settings.prod())
                .build(), settings);

        app.synth();
    }
}
