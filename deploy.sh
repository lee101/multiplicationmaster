#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "Production Deployment for multiplicationmaster"
echo "=============================================="

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

STATIC_V=$(python3 static_version.py)
echo "static version (?v=): $STATIC_V"

echo -e "\n${YELLOW}Step 1: Syncing static files to R2${NC}"
R2_ENDPOINT="https://f76d25b8b86cfa5638f43016510d8f77.r2.cloudflarestorage.com"
SYNC_OPTS=(--endpoint-url "$R2_ENDPOINT" --cache-control "public, max-age=3600" --exclude "*.psd" --exclude ".DS_Store")

# Pre-R2 secret & sensitive-file scan (gitleaks + redacted rules)
/usr/bin/python3 /nvme0n1-disk/code/monitoring/r2_secret_guard.py ./static ./gameon/static || exit 1
aws s3 sync ./static s3://multiplicationmasterstatic/static "${SYNC_OPTS[@]}"
aws s3 sync ./gameon/static s3://multiplicationmasterstatic/gameon/static "${SYNC_OPTS[@]}"

echo -e "${GREEN}Static files synced to R2${NC}"

if [[ "${RESTART:-1}" == "1" ]] && systemctl list-unit-files multiplicationmaster.service >/dev/null 2>&1; then
    echo -e "\n${YELLOW}Step 2: Restarting app so pages reference ?v=$STATIC_V${NC}"
    sudo systemctl restart multiplicationmaster
    sleep 2
fi

echo -e "\n${YELLOW}Step 3: Clearing Cloudflare cache${NC}"
source ~/.secretbashrc >/dev/null 2>&1 || true
if [[ -n "${CLOUDFLARE_API_TOKEN:-}" ]]; then
    CF_AUTH=(-H "Authorization: Bearer $CLOUDFLARE_API_TOKEN")
else
    CF_AUTH=(-H "X-Auth-Email: ${CLOUDFLARE_EMAIL:-}" -H "X-Auth-Key: ${CLOUDFLARE_API_KEY:-${CLOUDFLARE_API:-}}")
fi
cf_purge() {
    curl -s -X POST "https://api.cloudflare.com/client/v4/zones/$1/purge_cache" "${CF_AUTH[@]}" \
        -H "Content-Type: application/json" --data "$2" | jq -r '.success'
}
if [[ -n "${CLOUDFLARE_ZONE_V5GAMES:-}" ]]; then
    echo "v5games.com host purge: $(cf_purge "$CLOUDFLARE_ZONE_V5GAMES" '{"hosts":["multiplicationmaster.v5games.com"]}')"
fi
ZID_MM="${CLOUDFLARE_ZONE_MULTIPLICATIONMASTER:-a5107dae8ca9c8d07df442fe593a415d}"
echo "multiplicationmaster.com host purge: $(cf_purge "$ZID_MM" '{"hosts":["multiplicationmaster.com","www.multiplicationmaster.com","multiplicationmasterstatic.multiplicationmaster.com"]}')"

echo -e "\n${GREEN}Deployment complete! static v=$STATIC_V${NC}"
