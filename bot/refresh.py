"""Weekly token care, run by GitHub Actions.

Instagram: long-lived tokens last 60 days and can be renewed. If a GH_PAT secret exists
(a GitHub token allowed to write this repo's secrets), the new token is saved back into the
IG_TOKEN secret automatically, so Instagram never needs reconnecting by hand.
LinkedIn: tokens last 60 days and can't be renewed by a small app, so the bot checks that it
still works and opens a 'Reconnect LinkedIn' issue (GitHub emails you) when it stops working.
With LINKEDIN_VIA_BUFFER=1 the bot posts through Buffer, so the Buffer key and Page are checked instead.
"""
import base64, os, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from post import BUFFER_KEY, LI_VIA_BUFFER, ApiError, alert, buffer_status, http, li_me  # noqa: E402

REPO = os.environ.get("GITHUB_REPOSITORY", "martidigitalmedia/marti-social-bot")


def save_secret(name, value, pat):
    from nacl import encoding, public  # installed by the workflow
    h = {"Authorization": f"Bearer {pat}", "Accept": "application/vnd.github+json"}
    _, _, key = http("GET", f"https://api.github.com/repos/{REPO}/actions/secrets/public-key", headers=h)
    box = public.SealedBox(public.PublicKey(key["key"].encode(), encoding.Base64Encoder()))
    enc = base64.b64encode(box.encrypt(value.encode())).decode()
    http("PUT", f"https://api.github.com/repos/{REPO}/actions/secrets/{name}", headers=h,
         json_body={"encrypted_value": enc, "key_id": key["key_id"]})


def main():
    ok = True
    ig = os.environ.get("IG_TOKEN")
    if ig and not ig.startswith("IG"):
        print("Instagram: system-user token, never expires, nothing to renew")
    elif ig:
        try:
            _, _, r = http("GET", "https://graph.instagram.com/refresh_access_token?" +
                           urllib.parse.urlencode({"grant_type": "ig_refresh_token", "access_token": ig}))
            days = int(r.get("expires_in", 0)) // 86400
            pat = os.environ.get("GH_PAT")
            if pat:
                save_secret("IG_TOKEN", r["access_token"], pat)
                print(f"Instagram: token renewed and saved (valid {days} more days)")
            else:
                print(f"Instagram: token renewed for {days} days, but no GH_PAT secret, so it could not be saved.")
                alert("Instagram token needs saving",
                      "The bot renewed the Instagram token but has no GH_PAT secret to store it. "
                      "Add GH_PAT (see SETUP.md, step 5) or reconnect Instagram before day 60.")
        except ApiError as e:
            ok = False
            print("Instagram: refresh failed:", e)
            alert("Reconnect Instagram", f"The weekly token renewal failed:\n```\n{e}\n```\nFollow 'Reconnect a platform' in SETUP.md.")
    li = os.environ.get("LINKEDIN_TOKEN")
    if LI_VIA_BUFFER:
        try:
            print("LinkedIn through Buffer:", buffer_status(BUFFER_KEY))
        except ApiError as e:
            ok = False
            print("LinkedIn through Buffer: problem:", e)
            alert("Reconnect Buffer (LinkedIn Page)", f"The weekly check failed:\n```\n{str(e)[:500]}\n```\n"
                  "Follow 'Reconnect a platform' in SETUP.md.")
    elif li:
        try:
            print("LinkedIn: token works for", li_me(li).get("name", "?"))
        except ApiError as e:
            ok = False
            print("LinkedIn: token problem:", e)
            alert("Reconnect LinkedIn", "The LinkedIn token stopped working (they last 60 days). "
                  "Follow 'Reconnect a platform' in SETUP.md. It takes 2 minutes.")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
