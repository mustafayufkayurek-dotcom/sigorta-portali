#!/usr/bin/env bash
# Web + backend canlı deploy — compose projesi ve routing doğrulaması dahil
# Kullanım: bash scripts/deploy-full-production.sh v128-etiket
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/deploy-env.sh"

DEPLOY_TAG="${1:?Kullanım: deploy-full-production.sh ETİKET}"
SKIP_RSYNC="${2:-}"

run_remote() {
  ssh -o BatchMode=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=20 "$REMOTE_HOST" "$@"
}

# Laptop: kaynak + bitmiş iş kilitleri. --skip-rsync bunları atlamaz (v583 alımı atladı).
# Sunucuda git yoksa bu blok düşer.
if git -C "$PROJECT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  bash "$SCRIPT_DIR/assert-deploy-source.sh"
  bash "$SCRIPT_DIR/smoke-canli-bitmis-is.sh"
fi

WEB_VERSION="$(printf '%s' "$DEPLOY_TAG" | grep -oE 'v[0-9]+' | head -1 || true)"
if [ -z "$WEB_VERSION" ]; then
  echo "HATA: ETİKET içinde sürüm olmalı (ör. v128-multi-district)"
  exit 1
fi

BACKEND_VERSION="${BACKEND_VERSION:-$WEB_VERSION}"
WEB_IMAGE="sigorta-web:dalga2-agreement-hr-01-${WEB_VERSION}-amd64"
BACKEND_IMAGE="app-backend:dalga2-agreement-hr-01-${BACKEND_VERSION}-amd64"
API_URL="${NEXT_PUBLIC_API_URL:-https://app.meridyen-tr.com/api/v1}"
if printf '%s' "$API_URL" | grep -qiE 'localhost|127\.0\.0\.1'; then
  echo "HATA: NEXT_PUBLIC_API_URL localhost olamaz (canlı derleme bozulur)."
  exit 1
fi

echo "=== Full deploy: $DEPLOY_TAG ==="
echo "Web: $WEB_IMAGE"
echo "Backend: $BACKEND_IMAGE"

echo "=== Alım sırasında disk temizliği bekler ==="
run_remote "mkdir -p $REMOTE_APP/logs && touch $REMOTE_APP/logs/disk-watchdog.hold"
trap 'run_remote "rm -f $REMOTE_APP/logs/disk-watchdog.hold" || true' EXIT

# Tam alım iki image derler (~10 GB geçici yer). 13.11.2026: 9 GB ile başlayan v691 diski doldurdu, veritabanı durdu.
FULL_DEPLOY_MIN_FREE_GB="${FULL_DEPLOY_MIN_FREE_GB:-12}"
BUILD_STEP_MIN_FREE_GB="${BUILD_STEP_MIN_FREE_GB:-4}"

if [ "$SKIP_RSYNC" != "--skip-rsync" ]; then
  echo "=== Sunucu disk (kod kopyalamadan önce) ==="
  run_remote "free_gb() { df -BG / | awk 'NR==2 { gsub(/G/,\"\",\$4); print \$4 }'; }
FREE=\$(free_gb); echo \"Disk boş: \${FREE} GB (minimum ${FULL_DEPLOY_MIN_FREE_GB} GB)\"
if [ \"\${FREE}\" -lt ${FULL_DEPLOY_MIN_FREE_GB} ]; then
  echo 'Disk az — güvenli temizlik (uploads ve yedek durur)'
  bash $REMOTE_APP/scripts/server-disk-maintenance.sh >/dev/null 2>&1 || true
  FREE=\$(free_gb); echo \"Temizlik sonrası boş: \${FREE} GB\"
fi
[ \"\${FREE}\" -ge ${FULL_DEPLOY_MIN_FREE_GB} ] || { echo 'HATA: Sunucuda yeterli disk yok — alım başlamadı, canlı aynı kaldı.'; exit 1; }"
  rsync -avz --delete \
    --exclude node_modules --exclude .next --exclude dist --exclude .DS_Store --exclude '._*' \
    --exclude '.env' --exclude '.env.local' --exclude '.env.*.local' \
    --exclude '.env.development' --exclude '.env.production' \
    --exclude 'src/app/dev/dinlenme-tarama' --exclude 'src/app/dev/dinlenme-tarama/**' \
    "$PROJECT_DIR/apps/web/" "$REMOTE_HOST:$REMOTE_APP/apps/web/"
  run_remote "rm -f $REMOTE_APP/apps/web/.env $REMOTE_APP/apps/web/.env.local $REMOTE_APP/apps/web/.env.*.local"

  # ZORUNLU: uploads asla --delete ile sync edilmez (rapor fotoğraf kaybı — 2026-08 olayı)
  rsync -avz --delete \
    --exclude node_modules --exclude dist --exclude .DS_Store --exclude '._*' \
    --exclude uploads --exclude 'uploads/**' \
    --filter 'protect uploads/' \
    --filter 'protect uploads/**' \
    "$PROJECT_DIR/apps/backend/" "$REMOTE_HOST:$REMOTE_APP/apps/backend/"

  rsync -avz --delete \
    --exclude node_modules --exclude dist --exclude .DS_Store --exclude '._*' \
    "$PROJECT_DIR/packages/shared/" "$REMOTE_HOST:$REMOTE_APP/packages/shared/"

  rsync -avz \
    "$PROJECT_DIR/Dockerfile.backend" \
    "$PROJECT_DIR/Dockerfile.web" \
    "$PROJECT_DIR/.dockerignore" \
    "$PROJECT_DIR/docker-compose.prod.yml" \
    "$PROJECT_DIR/package.json" \
    "$PROJECT_DIR/pnpm-workspace.yaml" \
    "$PROJECT_DIR/pnpm-lock.yaml" \
    "$PROJECT_DIR/tsconfig.base.json" \
    "$REMOTE_HOST:$REMOTE_APP/"

  rsync -avz \
    "$PROJECT_DIR/nginx/nginx.conf" \
    "$REMOTE_HOST:$REMOTE_APP/nginx/nginx.conf"

  rsync -avz \
    "$SCRIPT_DIR/"*.sh \
    "$REMOTE_HOST:$REMOTE_APP/scripts/"
fi

run_remote "set -e
cd $REMOTE_APP
free_gb() { df -BG / | awk 'NR==2 { gsub(/G/,\"\",\$4); print \$4 }'; }
disk_gate() {
  FREE=\$(free_gb)
  echo \"Disk boş (\$1): \${FREE} GB (minimum ${BUILD_STEP_MIN_FREE_GB} GB)\"
  [ \"\${FREE}\" -ge ${BUILD_STEP_MIN_FREE_GB} ] || { echo \"HATA: \$1 için disk yetmez — canlı servislere dokunulmadı.\"; exit 1; }
}
db_gate() {
  docker exec sigorta-postgres pg_isready -q || { echo 'HATA: veritabanı hazır değil — canlı servislere dokunulmadı.'; exit 1; }
}
bash scripts/pre-deploy-safety.sh $DEPLOY_TAG
disk_gate 'backend derleme'
echo '=== docker build backend ==='
docker build -f Dockerfile.backend -t $BACKEND_IMAGE .
docker builder prune -af >/dev/null 2>&1 || true
disk_gate 'web derleme'
echo '=== docker build web ==='
WEB_BUILD_FLAGS=''
if [ \"\${NO_CACHE:-}\" = '1' ]; then WEB_BUILD_FLAGS='--no-cache'; fi
docker build -f Dockerfile.web -t $WEB_IMAGE \$WEB_BUILD_FLAGS \
  --build-arg NEXT_PUBLIC_API_URL=$API_URL \
  --build-arg NEXT_PUBLIC_APP_VERSION=$WEB_VERSION \
  --build-arg NEXT_PUBLIC_BACKEND_VERSION=$BACKEND_VERSION \
  --build-arg NEXT_PUBLIC_APP_ENV=CANLI .
docker builder prune -af >/dev/null 2>&1 || true
disk_gate 'servis değişimi'
db_gate
TS=\$(date +%Y%m%d_%H%M%S)
cp -f docker-compose.override.yml backups/override_pre_\${TS}.yml
PREV_OVERRIDE=backups/override_pre_\${TS}.yml
backend_rollback() {
  echo \"HATA: \$1 — önceki backend’e dönülüyor\"
  cp -f \"\$PREV_OVERRIDE\" docker-compose.override.yml
  docker compose -p $COMPOSE_PROJECT_NAME --env-file .env.production -f docker-compose.prod.yml -f docker-compose.override.yml up -d --no-deps backend
  for i in \$(seq 1 30); do
    if docker exec sigorta-backend wget -qO- http://localhost:3000/api/v1/health >/dev/null 2>&1; then
      echo 'Önceki backend ayakta; canlı eski sürümde kaldı.'
      exit 1
    fi
    sleep 6
  done
  echo 'HATA: önceki backend de sağlık vermedi — veritabanı ve disk kontrol edilmeli.'
  exit 1
}
cat > docker-compose.override.yml <<EOF
services:
  backend:
    image: $BACKEND_IMAGE
  web:
    image: $WEB_IMAGE
EOF
# Oturum: .env.production / JWT_SECRET / Redis bellek silinmez.
# İki konteyner birden stop edilmez — kısa kesintide personel girişe düşmez.
echo '=== Yeni backend (eski web ayakta) ==='
docker compose -p $COMPOSE_PROJECT_NAME --env-file .env.production -f docker-compose.prod.yml -f docker-compose.override.yml up -d --no-deps backend
ok=0
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30; do
  if docker exec sigorta-backend wget -qO- http://localhost:3000/api/v1/health >/dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 6
done
[ \"\$ok\" = 1 ] || backend_rollback 'yeni backend sağlık vermedi'
docker exec sigorta-backend wget -qO- http://localhost:3000/api/v1/health
echo '=== prisma migrate deploy ==='
docker exec sigorta-backend sh -c 'cd /app/apps/backend && npx prisma migrate deploy' || {
  echo 'HATA: kayıt güncellemesi uygulanamadı — ekran alınmadı'
  exit 1
}
docker exec sigorta-backend wget -qO- http://localhost:3000/api/v1/health
echo '=== Yeni web (backend sağlık sonrası) ==='
bash scripts/restart-web-production.sh
docker exec sigorta-nginx nginx -s reload 2>/dev/null || true
sleep 2
bash scripts/verify-nginx-web-routing.sh
docker ps --format '{{.Names}} | {{.Image}} | {{.Status}}' | grep -E 'sigorta-backend|sigorta-web'
"

echo "=== Yerel smoke ==="
bash "$SCRIPT_DIR/post-deploy-smoke.sh" || {
  echo "UYARI: smoke kısmen FAIL — canlı health ve /giris kontrol edin"
}

echo "=== Deploy tamam: web $WEB_IMAGE backend $BACKEND_IMAGE ==="
