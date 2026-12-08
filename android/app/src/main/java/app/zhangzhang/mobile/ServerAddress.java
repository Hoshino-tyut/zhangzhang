package app.zhangzhang.mobile;

import java.net.URI;
import java.util.Locale;

/** Canonical, user-selected origin. No credentials, path, query or fragment can be saved. */
final class ServerAddress {
    final String origin;
    final String mobileUrl;
    private final String scheme;
    private final String host;
    private final int port;

    private ServerAddress(String scheme, String host, int port) {
        this.scheme = scheme;
        this.host = host;
        this.port = port;
        int defaultPort = scheme.equals("https") ? 443 : 80;
        origin = scheme + "://" + host + (port == defaultPort ? "" : ":" + port);
        mobileUrl = origin + "/mobile";
    }

    static ServerAddress parse(String input, boolean allowPrivateHttp) {
        String value = input.trim();
        if (value.isEmpty()) throw new IllegalArgumentException();
        if (!value.contains("://")) value = "https://" + value;
        URI uri = URI.create(value);
        if (uri.getHost() == null || uri.getUserInfo() != null || uri.getRawQuery() != null
                || uri.getRawFragment() != null) throw new IllegalArgumentException();
        String path = uri.getRawPath();
        if (path != null && !path.isEmpty() && !path.equals("/") && !path.equals("/mobile")
                && !path.equals("/mobile/")) throw new IllegalArgumentException();
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if (!scheme.equals("https") && !(scheme.equals("http") && allowPrivateHttp && privateIpv4(host)))
            throw new IllegalArgumentException();
        int port = port(uri);
        if (port < 1 || port > 65535) throw new IllegalArgumentException();
        return new ServerAddress(scheme, host, port);
    }

    boolean allows(String candidate) {
        try {
            URI uri = URI.create(candidate);
            return uri.getUserInfo() == null && scheme.equalsIgnoreCase(uri.getScheme())
                    && host.equalsIgnoreCase(uri.getHost()) && port(uri) == port;
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    private static int port(URI uri) {
        return uri.getPort() == -1 ? ("https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80) : uri.getPort();
    }

    private static boolean privateIpv4(String host) {
        String[] parts = host.split("\\.", -1);
        if (parts.length != 4) return false;
        int[] octets = new int[4];
        for (int i = 0; i < 4; i++) {
            if (!parts[i].matches("0|[1-9][0-9]{0,2}")) return false;
            octets[i] = Integer.parseInt(parts[i]);
            if (octets[i] > 255) return false;
        }
        return octets[0] == 10 || (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31)
                || (octets[0] == 192 && octets[1] == 168);
    }
}
