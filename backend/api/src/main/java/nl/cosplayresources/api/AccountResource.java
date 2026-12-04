package nl.cosplayresources.api;

import io.vertx.ext.web.RoutingContext;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.util.List;
import nl.cosplayresources.backend.account.AccountLinkingService;
import nl.cosplayresources.backend.account.AccountLinkingService.BeginConnectResult;
import nl.cosplayresources.backend.account.AccountLinkingService.FindLinkCandidateResult;
import nl.cosplayresources.backend.account.AccountLinkingService.LinkResult;
import nl.cosplayresources.backend.account.AccountLinkingService.SuccessResult;
import nl.cosplayresources.backend.account.PasswordService;
import nl.cosplayresources.backend.account.PasswordService.SetInitialPasswordResult;
import nl.cosplayresources.backend.account.ProviderAvatarImporter;
import nl.cosplayresources.backend.account.ProviderAvatarImporter.AvatarImport;
import nl.cosplayresources.backend.account.UserAdminService;
import nl.cosplayresources.backend.account.UserAdminService.Availability;
import nl.cosplayresources.backend.crud.ApiException;
import nl.cosplayresources.backend.security.Caller;
import org.eclipse.microprofile.openapi.annotations.Operation;

/**
 * Everything that needs Cognito admin permissions. API Gateway routes {@code /api/account/*} to the separate
 * "account" Lambda function, which is the only one whose role may call {@code cognito-idp:Admin*} and SES.
 *
 * <p>{@code check-availability} and {@code list-group-members} are public routes (they were API-key queries);
 * every other route requires a token.
 */
@Path("/api/account")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class AccountResource {
    public record SetUserGroupRequest(String userId, String groupName, Boolean inGroup) {
    }

    public record PasswordRequest(String password) {
    }

    public record UsernameRequest(String username) {
    }

    public record LinkAdditionalProviderRequest(String nativeUsername, String token) {
    }

    public record NewPasswordRequest(String newPassword) {
    }

    public record NotifyPasswordChangedRequest(String context) {
    }

    @Inject
    UserAdminService users;
    @Inject
    AccountLinkingService linking;
    @Inject
    PasswordService passwords;
    @Inject
    ProviderAvatarImporter avatars;
    @Inject
    CallerResolver callers;
    @Inject
    RoutingContext routingContext;

    private Caller signedIn() {
        Caller caller = callers.resolve(routingContext);
        if (!caller.authenticated()) throw ApiException.unauthorized();
        return caller;
    }

    @GET
    @Path("check-availability")
    @Operation(operationId = "checkAvailability", summary = "Whether a username and/or email is still free. Public.")
    public Availability checkAvailability(@QueryParam("username") String username, @QueryParam("email") String email) {
        return users.checkAvailability(username, email);
    }

    @GET
    @Path("list-group-members")
    @Operation(operationId = "listGroupMembers", summary = "Subs of all members of a Cognito group. Public.")
    public List<String> listGroupMembers(@QueryParam("groupName") String groupName) {
        return users.listGroupMembers(groupName);
    }

    @POST
    @Path("set-user-group")
    @Operation(operationId = "setUserGroup", summary = "Add or remove a user from a group. Admin only.")
    public boolean setUserGroup(SetUserGroupRequest request) {
        if (!signedIn().isAdmin()) {
            throw ApiException.forbidden("not_admin", request == null ? null : request.userId());
        }
        if (request == null) throw ApiException.badRequest("Request body is required");
        return users.setUserGroup(request.userId(), request.groupName(), request.inGroup());
    }

    @GET
    @Path("find-link-candidate")
    @Operation(operationId = "findLinkCandidate",
            summary = "For a federated caller: is there a native account with the same verified email?")
    public FindLinkCandidateResult findLinkCandidate() {
        return linking.findLinkCandidate(signedIn().username());
    }

    @POST
    @Path("link-federated-account")
    @Operation(operationId = "linkFederatedAccount",
            summary = "Link the federated caller to the matching native account after a password check.")
    public LinkResult linkFederatedAccount(PasswordRequest request) {
        return linking.linkFederatedAccount(signedIn().username(), request == null ? null : request.password());
    }

    @POST
    @Path("claim-native-username")
    @Operation(operationId = "claimNativeUsername",
            summary = "Create the permanent native account for a first-time federated sign-in.")
    public LinkResult claimNativeUsername(UsernameRequest request) {
        return linking.claimNativeUsername(signedIn().username(), request == null ? null : request.username());
    }

    @POST
    @Path("abandon-federated-signup")
    @Operation(operationId = "abandonFederatedSignup", summary = "Delete the caller's federated shadow user.")
    public SuccessResult abandonFederatedSignup() {
        return linking.abandonFederatedSignup(signedIn().username());
    }

    @POST
    @Path("begin-connect-provider")
    @Operation(operationId = "beginConnectProvider",
            summary = "A native user starts attaching another social login; returns a one-time token.")
    public BeginConnectResult beginConnectProvider() {
        return linking.beginConnectProvider(signedIn().username());
    }

    @POST
    @Path("link-additional-provider")
    @Operation(operationId = "linkAdditionalProvider",
            summary = "Finish attaching a social login using the token from begin-connect-provider.")
    public LinkResult linkAdditionalProvider(LinkAdditionalProviderRequest request) {
        Caller caller = signedIn();
        if (request == null) return linking.linkAdditionalProvider(caller.username(), null, null);
        return linking.linkAdditionalProvider(caller.username(), request.nativeUsername(), request.token());
    }

    /**
     * Imports the caller's social-login picture. The URL comes from the caller's own Cognito record, never from the
     * request, so there is no body. {@code key} is null (with a {@code reason}) when nothing was imported; the
     * frontend then uses the default avatar.
     */
    @POST
    @Path("import-provider-avatar")
    @Operation(operationId = "importProviderAvatar",
            summary = "Store the caller's Google/Facebook profile picture under profile-pics/<sub>/.")
    public AvatarImport importProviderAvatar() {
        Caller caller = signedIn();
        return avatars.importFor(caller.username(), caller.sub());
    }

    @POST
    @Path("set-initial-password")
    @Operation(operationId = "setInitialPassword", summary = "Set the first password of a federated-only account.")
    public SetInitialPasswordResult setInitialPassword(NewPasswordRequest request) {
        return passwords.setInitialPassword(signedIn().username(), request == null ? null : request.newPassword());
    }

    @POST
    @Path("notify-password-changed")
    @Operation(operationId = "notifyPasswordChanged", summary = "Email the caller a password-changed notice.")
    public SuccessResult notifyPasswordChanged(NotifyPasswordChangedRequest request) {
        String context = request == null || request.context() == null ? "change" : request.context();
        return new SuccessResult(passwords.notifyPasswordChanged(signedIn().username(), context));
    }
}
