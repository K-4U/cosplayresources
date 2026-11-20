package nl.cosplayresources.backend.crud;

/** A failure that maps directly onto an HTTP status. The message is safe to show to the client. */
public class ApiException extends RuntimeException {
    private final int status;

    public ApiException(int status, String message) {
        super(message);
        this.status = status;
    }

    public int status() {
        return status;
    }

    public static ApiException badRequest(String message) {
        return new ApiException(400, message);
    }

    public static ApiException unauthorized() {
        return new ApiException(401, "Not signed in");
    }

    public static ApiException forbidden() {
        return new ApiException(403, "Not authorized");
    }

    public static ApiException notFound(String what) {
        return new ApiException(404, what + " not found");
    }

    public static ApiException methodNotAllowed(String message) {
        return new ApiException(405, message);
    }

    public static ApiException conflict(String message) {
        return new ApiException(409, message);
    }
}
