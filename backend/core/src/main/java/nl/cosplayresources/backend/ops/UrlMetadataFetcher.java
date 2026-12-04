package nl.cosplayresources.backend.ops;

import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import nl.cosplayresources.backend.telemetry.Telemetry;

/**
 * Fetches title, description and favicon of a web page. Ported from
 * {@code amplify/functions/fetch-url-metadata/handler.ts} (same user agent, 10 s timeout, 200 KB cap).
 *
 * <p>One addition: hosts that resolve to loopback, link-local or private addresses are refused, so the endpoint
 * cannot be used to probe the Lambda's own network (e.g. the metadata/credentials endpoints).
 */
public class UrlMetadataFetcher {
    private static final int MAX_BYTES = 200_000;
    private static final String USER_AGENT = "CosplayResources-MetaFetcher/1.0 (+https://cosplayresources.nl)";

    public record UrlMetadata(String title, String description, String faviconUrl) {
    }

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    /** @return null when the URL is not a fetchable http(s) URL */
    public UrlMetadata fetch(String url) {
        URI uri;
        String origin;
        try {
            uri = URI.create(url);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            if (!(scheme.equals("http") || scheme.equals("https")) || uri.getHost() == null) return null;
            origin = scheme + "://" + uri.getHost() + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
            if (!isPublicHost(uri.getHost())) return null;
        } catch (RuntimeException e) {
            return null;
        }

        UrlMetadata fallback = new UrlMetadata(null, null, origin + "/favicon.ico");
        try {
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofSeconds(10))
                    .header("User-Agent", USER_AGENT)
                    .header("Accept", "text/html,application/xhtml+xml")
                    .GET().build();
            HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream body = response.body()) {
                if (response.statusCode() < 200 || response.statusCode() >= 300) return fallback;
                String contentType = response.headers().firstValue("content-type").orElse("");
                if (!contentType.contains("text/html")) return fallback;
                String html = new String(body.readNBytes(MAX_BYTES), StandardCharsets.UTF_8);
                return parse(html, origin);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return fallback;
        } catch (Exception e) {
            Telemetry.reportError(e, java.util.Map.of("handler", "fetch-url-metadata", "url", url));
            return fallback;
        }
    }

    static boolean isPublicHost(String host) {
        try {
            for (InetAddress address : InetAddress.getAllByName(host)) {
                if (address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isSiteLocalAddress()
                        || address.isAnyLocalAddress() || address.isMulticastAddress()) {
                    return false;
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public static UrlMetadata parse(String html, String origin) {
        String title = firstNonNull(meta(html, "og:title"), title(html));
        String description = firstNonNull(meta(html, "og:description"), meta(html, "description"));
        return new UrlMetadata(title, description, favicon(html, origin));
    }

    private static String meta(String html, String name) {
        String n = Pattern.quote(name);
        String[] patterns = {
                "<meta[^>]+(?:property|name)=[\"']" + n + "[\"'][^>]+content=[\"']([^\"']+)[\"']",
                "<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property|name)=[\"']" + n + "[\"']",
        };
        for (String pattern : patterns) {
            Matcher m = Pattern.compile(pattern, Pattern.CASE_INSENSITIVE).matcher(html);
            if (m.find()) return decode(m.group(1).trim());
        }
        return null;
    }

    private static String title(String html) {
        Matcher m = Pattern.compile("<title[^>]*>([^<]+)</title>", Pattern.CASE_INSENSITIVE).matcher(html);
        return m.find() ? decode(m.group(1).trim()) : null;
    }

    private static String favicon(String html, String origin) {
        String[] patterns = {
                "<link[^>]+rel=[\"'][^\"']*(?:shortcut )?icon[^\"']*[\"'][^>]+href=[\"']([^\"']+)[\"']",
                "<link[^>]+href=[\"']([^\"']+)[\"'][^>]+rel=[\"'][^\"']*(?:shortcut )?icon[^\"']*[\"']",
        };
        for (String pattern : patterns) {
            Matcher m = Pattern.compile(pattern, Pattern.CASE_INSENSITIVE).matcher(html);
            if (m.find()) {
                String href = m.group(1);
                if (href.startsWith("http")) return href;
                if (href.startsWith("//")) return "https:" + href;
                if (href.startsWith("/")) return origin + href;
                return origin + "/" + href;
            }
        }
        return origin + "/favicon.ico";
    }

    private static String decode(String s) {
        String out = s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&#39;", "'").replace("&nbsp;", " ");
        Matcher m = Pattern.compile("&#(\\d+);").matcher(out);
        return m.replaceAll(r -> Matcher.quoteReplacement(String.valueOf((char) Integer.parseInt(r.group(1)))));
    }

    private static String firstNonNull(String a, String b) {
        return a != null ? a : b;
    }
}
