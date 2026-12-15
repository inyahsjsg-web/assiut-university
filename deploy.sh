#!/bin/bash
# Deploy the game to GitHub Pages. Usage: deploy.sh /path/to/token-file
set -euo pipefail
TOKEN="$(cat "${1:?token file path}")"
OWNER=inyahsjsg-web
REPO=assiut-university
API=https://api.github.com
AUTH=(-H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json")

echo "== account"
curl -s "${AUTH[@]}" "$API/user" | jq -r '.login // .message'

echo "== create repo"
code=$(curl -s -o /tmp/gh-create.json -w '%{http_code}' -X POST "${AUTH[@]}" "$API/user/repos" \
  -d "{\"name\":\"$REPO\",\"description\":\"Assiut University taxi game (web build)\",\"private\":false}")
echo "http $code: $(jq -r '.full_name // .message' /tmp/gh-create.json)"

echo "== push main"
git remote remove origin 2>/dev/null || true
git remote add origin "https://x-access-token:$TOKEN@github.com/$OWNER/$REPO.git"
git push -u origin main 2>&1 | tail -3
git remote remove origin

echo "== enable pages"
code=$(curl -s -o /tmp/gh-pages.json -w '%{http_code}' -X POST "${AUTH[@]}" "$API/repos/$OWNER/$REPO/pages" \
  -d '{"source":{"branch":"main","path":"/"}}')
echo "http $code: $(jq -r '.html_url // .message' /tmp/gh-pages.json)"
