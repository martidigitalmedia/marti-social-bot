"""Backup way to get a LinkedIn access token, if the developer portal's token generator isn't available.

Run it yourself on your PC:   python bot/connect_linkedin.py
It asks for your LinkedIn app's Client ID and Client Secret (typing is hidden), opens LinkedIn's
own sign-in page in your browser, and then shows the access token in YOUR terminal only.
Copy that token into GitHub (Settings > Secrets and variables > Actions > LINKEDIN_TOKEN).
Never paste it into a chat. In your LinkedIn app, add this redirect URL first:
    http://localhost:8765/callback
"""
import getpass, http.server, json, secrets, urllib.parse, urllib.request, webbrowser

REDIRECT = "http://localhost:8765/callback"
SCOPES = "openid profile w_member_social"


def main():
    cid = input("LinkedIn app Client ID: ").strip()
    secret = getpass.getpass("LinkedIn app Client Secret (hidden): ").strip()
    state = secrets.token_urlsafe(16)
    url = "https://www.linkedin.com/oauth/v2/authorization?" + urllib.parse.urlencode(
        {"response_type": "code", "client_id": cid, "redirect_uri": REDIRECT, "scope": SCOPES, "state": state})
    got = {}

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            got.update({k: v[0] for k, v in q.items()})
            self.send_response(200); self.send_header("Content-Type", "text/html"); self.end_headers()
            self.wfile.write(b"<h2>Done. You can close this tab and go back to the terminal.</h2>")

        def log_message(self, *a):
            pass

    print("Opening LinkedIn in your browser. Sign in there and click Allow.")
    webbrowser.open(url)
    http.server.HTTPServer(("localhost", 8765), H).handle_request()
    if got.get("state") != state or "code" not in got:
        raise SystemExit(f"LinkedIn did not return a code: {got.get('error_description') or got}")
    body = urllib.parse.urlencode({"grant_type": "authorization_code", "code": got["code"], "redirect_uri": REDIRECT,
                                   "client_id": cid, "client_secret": secret}).encode()
    with urllib.request.urlopen(urllib.request.Request("https://www.linkedin.com/oauth/v2/accessToken", data=body)) as r:
        tok = json.load(r)
    print(f"\nAccess token (valid about {int(tok.get('expires_in', 0)) // 86400} days). Copy it into the GitHub secret LINKEDIN_TOKEN:\n")
    print(tok["access_token"])


if __name__ == "__main__":
    main()
