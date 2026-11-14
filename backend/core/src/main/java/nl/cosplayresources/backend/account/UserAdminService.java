package nl.cosplayresources.backend.account;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import nl.cosplayresources.backend.crud.ApiException;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.ListUsersInGroupResponse;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserNotFoundException;
import software.amazon.awssdk.services.cognitoidentityprovider.model.UserType;

/**
 * Username/email availability and group membership. Ported from {@code check-availability} and
 * {@code set-user-group}.
 */
public final class UserAdminService {
    public record Availability(boolean usernameAvailable, boolean emailAvailable) {
    }

    private final CognitoIdentityProviderClient cognito;
    private final String userPoolId;

    public UserAdminService(CognitoIdentityProviderClient cognito, String userPoolId) {
        this.cognito = cognito;
        this.userPoolId = userPoolId;
    }

    public Availability checkAvailability(String username, String email) {
        boolean usernameAvailable = true;
        boolean emailAvailable = true;
        if (username != null && !username.isEmpty()) {
            try {
                cognito.adminGetUser(b -> b.userPoolId(userPoolId).username(username));
                usernameAvailable = false;
            } catch (UserNotFoundException e) {
                usernameAvailable = true;
            }
        }
        if (email != null && !email.isEmpty()) {
            emailAvailable = cognito.listUsers(b -> b.userPoolId(userPoolId)
                    .filter(CognitoAttributes.filter("email", email)).limit(1)).users().isEmpty();
        }
        return new Availability(usernameAvailable, emailAvailable);
    }

    /** Returns the {@code sub} of every member of the group. */
    public List<String> listGroupMembers(String groupName) {
        if (groupName == null || groupName.isBlank()) throw ApiException.badRequest("groupName is required");
        List<String> subs = new ArrayList<>();
        String next = null;
        do {
            String token = next;
            ListUsersInGroupResponse page = cognito.listUsersInGroup(b -> b.userPoolId(userPoolId)
                    .groupName(groupName).nextToken(token));
            for (UserType user : page.users()) subs.add(CognitoAttributes.value(user.attributes(), "sub"));
            next = page.nextToken();
        } while (next != null);
        subs.removeIf(Objects::isNull);
        return subs;
    }

    /** Adds or removes the user (identified by {@code sub}) from the group. The caller must already be an Admin. */
    public boolean setUserGroup(String userId, String groupName, Boolean inGroup) {
        if (userId == null || userId.isBlank()) throw ApiException.badRequest("userId is required");
        if (groupName == null || groupName.isBlank()) throw ApiException.badRequest("groupName is required");
        if (inGroup == null) throw ApiException.badRequest("inGroup is required for setUserGroup");

        List<UserType> users = cognito.listUsers(b -> b.userPoolId(userPoolId)
                .filter(CognitoAttributes.filter("sub", userId)).limit(1)).users();
        if (users.isEmpty()) throw ApiException.notFound("User");
        String username = users.get(0).username();

        if (inGroup) {
            cognito.adminAddUserToGroup(b -> b.userPoolId(userPoolId).username(username).groupName(groupName));
        } else {
            boolean member = cognito.adminListGroupsForUser(b -> b.userPoolId(userPoolId).username(username))
                    .groups().stream().anyMatch(g -> groupName.equals(g.groupName()));
            if (member) {
                cognito.adminRemoveUserFromGroup(b -> b.userPoolId(userPoolId).username(username)
                        .groupName(groupName));
            }
        }
        return true;
    }
}
