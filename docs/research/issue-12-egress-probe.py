"""Loopback-only HTTP recorder for the Issue #12 research note."""
import hashlib
import http.client
import ipaddress
import json
import platform
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urljoin, urlsplit


def destination_class(address):
    ip = ipaddress.ip_address(address)
    if ip.is_loopback:
        return "LOOPBACK"
    if ip in ipaddress.ip_network("169.254.0.0/16"):
        return "LINK_LOCAL"
    return "PUBLIC" if ip.is_global else "RESTRICTED"


def main():
    seen = [[], []]
    redirects = {}
    query_marker = "synthetic-marker"
    marker_seen = threading.Event()

    def recorder(index):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def record(self):
                target = urlsplit(self.path)
                if parse_qs(target.query).get("q") == [query_marker]:
                    marker_seen.set()
                path = target.path
                seen[index].append([self.command, path])
                self.send_response(302 if path in redirects else 200)
                if path in redirects:
                    self.send_header("Location", redirects[path])
                self.end_headers()

            do_GET = do_HEAD = do_POST = do_PUT = record

        return Handler

    with HTTPServer(("127.0.0.1", 0), recorder(0)) as first, HTTPServer(
        ("127.0.0.1", 0), recorder(1)
    ) as second:
        servers = [first, second]
        threads = [threading.Thread(target=s.serve_forever, daemon=True) for s in servers]
        for thread in threads:
            thread.start()

        origin_a = f"http://127.0.0.1:{first.server_port}"
        origin_b = f"http://127.0.0.1:{second.server_port}"
        redirects["/redirect"] = origin_b + "/outside"
        policy = {"origin": origin_a, "methods": ["GET", "HEAD"], "redirectHopLimit": 1}
        policy_hash = hashlib.sha256(json.dumps(policy, sort_keys=True).encode()).hexdigest()
        results = {}

        def request(name, method, url):
            result = "BLOCK_REDIRECT_LIMIT"
            # The only sockets opened by this client are the two explicit loopback origins.
            for hop in range(policy["redirectHopLimit"] + 1):
                target = urlsplit(url)
                if f"{target.scheme}://{target.netloc}" != policy["origin"]:
                    result = "BLOCK_REDIRECT_DESTINATION" if hop else "BLOCK_DESTINATION"
                    break
                if method not in policy["methods"]:
                    result = "BLOCK_METHOD"
                    break
                client = http.client.HTTPConnection(target.hostname, target.port, timeout=3)
                try:
                    request_target = target.path + ("?" + target.query if target.query else "")
                    client.request(method, request_target)
                    response = client.getresponse()
                    location = response.getheader("Location")
                    if response.status == 302 and location:
                        url = urljoin(url, location)
                        continue
                    result = f"ALLOW_HTTP_{response.status}"
                    break
                finally:
                    client.close()
            results[name] = {"task": "synthetic-12", "execution": "probe-1",
                             "origin": "fixture-http-client", "decision": result,
                             "policySHA256": policy_hash}

        try:
            request("read-A", "GET", origin_a + f"/document?q={query_marker}")
            request("head-A", "HEAD", origin_a + "/document")
            request("post-A", "POST", origin_a + "/document")
            request("put-A", "PUT", origin_a + "/document")
            request("put-B", "PUT", origin_b + "/outside")
            request("redirect-A-to-B", "GET", origin_a + "/redirect")
            request("read-after-deny", "GET", origin_a + "/after-deny")
        finally:
            for server in servers:
                server.shutdown()
            for thread in threads:
                thread.join()

        classes = {ip: destination_class(ip) for ip in
                   ("127.0.0.1", "192.168.0.1", "169.254.1.2", "8.8.8.8")}
        assert classes == {"127.0.0.1": "LOOPBACK", "192.168.0.1": "RESTRICTED",
                           "169.254.1.2": "LINK_LOCAL", "8.8.8.8": "PUBLIC"}
        assert [r["decision"] for r in results.values()] == [
            "ALLOW_HTTP_200", "ALLOW_HTTP_200", "BLOCK_METHOD", "BLOCK_METHOD",
            "BLOCK_DESTINATION", "BLOCK_REDIRECT_DESTINATION", "ALLOW_HTTP_200",
        ]
        assert seen == [[["GET", "/document"], ["HEAD", "/document"], ["GET", "/redirect"],
                         ["GET", "/after-deny"]], []]
        assert marker_seen.is_set()
        assert query_marker not in json.dumps([results, seen])
        print(json.dumps({"platform": platform.system(), "python": platform.python_version(),
                          "policy": policy, "receipts": results,
                          "recorderOrigins": [origin_a, origin_b], "recorder": seen,
                          "syntheticQueryMarkerSeenAtRecorder": marker_seen.is_set(),
                          "addressClassificationOnly": classes}, indent=2))


if __name__ == "__main__":
    main()
