package app.zhangzhang.mobile;

public final class ServerAddressTest {
    private static int checks;
    private static void check(boolean value) {
        checks++;
        if (!value) throw new AssertionError("Address check failed: " + checks);
    }

    private static void rejects(String address, boolean debug) {
        try {
            ServerAddress.parse(address, debug);
        } catch (IllegalArgumentException expected) {
            checks++;
            return;
        }
        throw new AssertionError("Accepted unsafe/invalid address");
    }

    public static void main(String[] args) {
        ServerAddress server = ServerAddress.parse(" Ledger.Example:443/mobile ", false);
        check(server.origin.equals("https://ledger.example"));
        check(server.mobileUrl.equals("https://ledger.example/mobile"));
        check(server.allows("https://ledger.example:443/api/v1/transactions"));
        check(server.allows("https://LEDGER.EXAMPLE/#/transaction/bill-import"));
        check(!server.allows("https://ledger.example:8443/mobile"));
        check(!server.allows("http://ledger.example/mobile"));
        check(!server.allows("https://ledger.example.evil.example/mobile"));
        check(!server.allows("https://ledger.example@evil.example/mobile"));
        check(!server.allows("https://user@ledger.example/mobile"));
        check(!server.allows("file:///sdcard/Download/statement.csv"));
        check(!server.allows("content://documents/statement"));
        rejects("https://user:password@ledger.example", false);
        rejects("https://ledger.example?token=abcdef", false);
        rejects("https://ledger.example/mobile#secret", false);
        rejects("https://ledger.example/other", false);
        rejects("https://ledger.example:65536", false);
        rejects("https://ledger.example:0", false);
        rejects("http://ledger.example", true);
        rejects("http://192.168.0.12:18274", false);
        rejects("http://172.32.1.1", true);
        rejects("http://127.0.0.1", true);
        rejects("http://192.168.001.2", true);
        rejects("http://192.168.0.259", true);
        check(ServerAddress.parse("http://192.168.0.12:18274", true).allows("http://192.168.0.12:18274/mobile"));
        check(ServerAddress.parse("https://[2001:db8::1]:8443", false).origin.equals("https://[2001:db8::1]:8443"));
        System.out.println("Address and origin checks passed: " + checks);
    }
}
