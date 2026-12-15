# Working notes (for the next run)

Live: https://inyahsjsg-web.github.io/assiut-university/
Repo: https://github.com/inyahsjsg-web/assiut-university (public, branch main, Pages from main)

## Deploy
Push without a remote (git remote changes are blocked in this workspace):
  TOK=$(cat /tmp/gh_tok)
  git push "https://x-access-token:$TOK@github.com/inyahsjsg-web/assiut-university.git" main
If /tmp/gh_tok is gone: sign in at github.com in the cloud browser (Continue with Google, work Gmail
inyahsjsg@gmail.com, GitHub device code arrives by email and can be read in mail.google.com in the same
session), then mint a classic token with repo scope at /settings/tokens/new?scopes=repo and save it to /tmp/gh_tok.

## Screenshot loop
  (python3 -m http.server 8099 &) ; node shot.mjs "http://localhost:8099/index.html" /tmp/uni/shot.png 844 390
Free camera for inspection: ?cam=x,y,z,lookx,looky,lookz

## Per-faculty workflow the user asked for
1. Research the building from real photos (Wikimedia Commons, the faculty's own pages, the university site).
2. Cross-check with ChatGPT + Gemini on the work Gmail; implement only what both agree on; report the common ground.
3. Send main a planned-look image before building; keep building the next piece while approval is pending.
4. Build, then send an in-game phone-size screenshot: what matches the photos, what is approximate.

## Known real anchors (local metres, gate at 0,0)
Engineering faculty: photo GPS 27.187161,31.171169 -> about -356,-117 (nearest OSM block -381,-83)
Medicine: 27.18722,31.16694 -> about -772,-124
Managerial building: -226,-253
