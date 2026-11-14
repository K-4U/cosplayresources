package nl.cosplayresources.infra.constructs;

import java.util.List;
import java.util.Map;
import nl.cosplayresources.infra.constructs.JavaFunction.JavaFunctionProps;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.services.dynamodb.TableV2;
import software.amazon.awscdk.services.events.Rule;
import software.amazon.awscdk.services.events.Schedule;
import software.amazon.awscdk.services.events.targets.LambdaFunction;
import software.amazon.awscdk.services.lambda.Code;
import software.constructs.Construct;

/**
 * Daily removal of sign-ups that never set a password, plus their Profile row (parity section 6).
 */
public class CleanupJob extends Construct {

    /**
     * @param defaults      shared Lambda settings
     * @param functionsCode the {@code functions} package
     * @param auth          the user pool to clean
     * @param profileTable  the Profile table
     */
    public record CleanupJobProps(LambdaDefaults defaults, Code functionsCode, Auth auth, TableV2 profileTable) {
    }

    public CleanupJob(Construct scope, String id, CleanupJobProps props) {
        super(scope, id);
        JavaFunction function = new JavaFunction(this, "Function",
                JavaFunctionProps.of(props.defaults(), props.functionsCode(), "cleanupUnfinishedSignups")
                        .withEnvironment(Map.of(
                                "USER_POOL_ID", props.auth().userPool().getUserPoolId(),
                                "TABLE_PROFILE", props.profileTable().getTableName()))
                        .withMemory(512)
                        .withTimeout(Duration.minutes(5))
                        .withoutSnapStart());
        props.auth().grantUserAdministration(function, "cognito-idp:ListUsers", "cognito-idp:AdminDeleteUser");
        props.profileTable().grant(function, "dynamodb:DeleteItem");

        Rule.Builder.create(this, "Schedule")
                .description("Daily removal of sign-ups that never set a password")
                .schedule(Schedule.rate(Duration.days(1)))
                .targets(List.of(new LambdaFunction(function)))
                .build();
    }
}
