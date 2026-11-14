package nl.cosplayresources.backend.jobs;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import nl.cosplayresources.backend.account.CognitoAttributes;
import nl.cosplayresources.backend.store.ItemStore;
import nl.cosplayresources.backend.telemetry.Telemetry;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ListUsersResponse;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserType;

/**
 * Daily job: deletes Cognito users older than 30 days that never set a password, plus their Profile row.
 * Ported from {@code amplify/jobs/cleanup-unfinished-signups/handler.ts}.
 */
public final class CleanupUnfinishedSignups {
    private static final Logger LOG = Logger.getLogger(CleanupUnfinishedSignups.class.getName());
    static final Duration MAX_AGE = Duration.ofDays(30);

    private final CognitoIdentityProviderClient cognito;
    private final ItemStore store;
    private final String userPoolId;
    private final String profileTable;
    private final Clock clock;

    public CleanupUnfinishedSignups(CognitoIdentityProviderClient cognito, ItemStore store, String userPoolId,
            String profileTable, Clock clock) {
        this.cognito = cognito;
        this.store = store;
        this.userPoolId = userPoolId;
        this.profileTable = profileTable;
        this.clock = clock;
    }

    /** @return number of accounts selected for deletion */
    public int run() {
        Instant cutoff = Instant.now(clock).minus(MAX_AGE);
        List<UserType> toDelete = new ArrayList<>();
        String token = null;
        do {
            String pagination = token;
            ListUsersResponse page = cognito.listUsers(b -> b.userPoolId(userPoolId).paginationToken(pagination));
            for (UserType user : page.users()) {
                Instant created = user.userCreateDate();
                if (created == null || created.isAfter(cutoff)) continue;
                if (!CognitoAttributes.hasPasswordSet(user.attributes())) toDelete.add(user);
            }
            token = page.paginationToken();
        } while (token != null);

        LOG.info("Found " + toDelete.size() + " unfinished accounts to delete");
        for (UserType user : toDelete) {
            try {
                cognito.adminDeleteUser(b -> b.userPoolId(userPoolId).username(user.username()));
            } catch (RuntimeException e) {
                Telemetry.capture(e, "cleanup-unfinished-signups.deleteCognitoUser");
                LOG.log(Level.SEVERE, "Failed to delete Cognito user " + user.username(), e);
                continue;
            }
            String sub = CognitoAttributes.value(user.attributes(), "sub");
            if (sub == null) continue;
            try {
                store.delete(profileTable, "userId", sub);
            } catch (RuntimeException e) {
                Telemetry.capture(e, "cleanup-unfinished-signups.deleteProfile");
                LOG.log(Level.SEVERE, "Failed to delete Profile for " + user.username(), e);
            }
        }
        return toDelete.size();
    }
}
