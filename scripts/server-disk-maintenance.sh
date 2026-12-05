#!/usr/bin/env bash
# Sunucu disk bakımı — deploy öncesi/sonrası güvenli temizlik
# Bilinen iyi + rollback image'ları ASLA tam prune ile silinmez.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/read-known-good-manifest.sh"

MIN_FREE_GB="${MIN_FREE_GB:-5}"
LOG_TAG="[disk-maintenance]"
APP_DIR="${APP_DIR:-${MANIFEST_REMOTE_APP_DIR:-/opt/app}}"

log() { echo "${LOG_TAG} $*"; }

free_gb() {
  df -BG / | awk 'NR==2 { gsub(/G/,"",$4); print $4 }'
}

log "Başlangıç boş alan: $(free_gb) GB (minimum ${MIN_FREE_GB} GB)"

# Boş/bozuk DB yedekleri sil — uploads arşivlerine ve canlı uploads/ dizinine DOKUNMA
find "$APP_DIR/backups" /var/backups/meridyen -name '*.sql.gz' -size -10k -delete 2>/dev/null || true
# ASLA: apps/backend/uploads veya backups/uploads/*.tar.gz toptan silme

# Eski deploy arşivleri (image zaten var)
find "$APP_DIR" -maxdepth 1 -name 'sigorta-web-*.tar.gz' -mtime +14 -delete 2>/dev/null || true
find "$APP_DIR" -maxdepth 1 -name 'sigorta-web-*.tar' -mtime +14 -delete 2>/dev/null || true

# Alım öncesi veritabanı kopyası (pre_) birikir. Günlük backup_ ve uploads arşivi durur.
# Son 10 pre_ kalır; daha eskiler silinir. İki yer aynı kapıdadır.
trim_pre_sql() {
  local dir="$1"
  [ -d "$dir" ] || return 0
  mapfile -t _pre_backups < <(ls -1t "$dir"/pre_*.sql.gz 2>/dev/null || true)
  if [ "${#_pre_backups[@]}" -gt 10 ]; then
    for _old_backup in "${_pre_backups[@]:10}"; do
      rm -f "$_old_backup"
    done
  fi
}
trim_pre_sql "$APP_DIR/backups"
trim_pre_sql /var/backups/meridyen

log "=== Korunan Docker image'lar (manifest + çalışan container) ==="
PROTECTED_IMAGES=()
while IFS= read -r img; do
  [ -n "$img" ] || continue
  PROTECTED_IMAGES+=("$img")
  log "  korunacak: $img"
done < <(manifest_collect_protected_images)

log "=== Korunan image doğrulama ==="
manifest_verify_protected_images "$LOG_TAG" || true

# Docker build cache: önce 24 saatten eski. Hedefin altındaysa bugünün cache'i de gider (image tag'leri durur).
TARGET_FREE_GB="${TARGET_FREE_GB:-$MIN_FREE_GB}"
docker builder prune -af --filter 'until=24h' 2>/dev/null || true
if [ "$(free_gb)" -lt "${TARGET_FREE_GB}" ]; then
  log "Boş alan ${TARGET_FREE_GB} GB altında — bugünün build cache'i de temizlenir (çalışan image durur)"
  docker builder prune -af 2>/dev/null || true
fi

# Yalnızca dangling image'lar — bilinen iyi/rollback tag'leri korunur
# ASLA: docker image prune -af  (rollback image kaybına yol açar — v221 olayı)
log "Dangling image temizliği (tam prune -af YAPILMAZ)"
docker image prune -f 2>/dev/null || true

# Eski uygulama sürümleri: korunanlar (canlı + geri alma + çalışan) ve her depoda en yeni KEEP_RELEASES sürüm durur.
# Her backend image ~2,4 GB; 13.11.2026’da dokuz eski sürüm diski doldurdu.
KEEP_RELEASES="${KEEP_RELEASES:-4}"
RUNNING_IMAGES="$(docker ps --format '{{.Image}}' 2>/dev/null || true)"
for repo in app-backend sigorta-web; do
  mapfile -t _tags < <(docker images "$repo" --format '{{.Repository}}:{{.Tag}}' 2>/dev/null \
    | grep -E -- '-v[0-9]+-amd64$' \
    | awk -F'-v' '{ v=$NF; sub(/-amd64$/,"",v); print v" "$0 }' | sort -rn | awk '{ print $2 }' || true)
  idx=0
  for img in "${_tags[@]}"; do
    idx=$((idx + 1))
    [ "$idx" -le "$KEEP_RELEASES" ] && continue
    keep=0
    for p in "${PROTECTED_IMAGES[@]}"; do [ "$p" = "$img" ] && keep=1; done
    printf '%s\n' "$RUNNING_IMAGES" | grep -qx "$img" && keep=1
    if [ "$keep" = 1 ]; then
      log "  eski ama korunuyor: $img"
      continue
    fi
    log "  eski sürüm kaldırılıyor: $img"
    docker rmi "$img" >/dev/null 2>&1 || log "  kaldırılamadı (kullanımda): $img"
  done
done

# Dangling volume
docker volume prune -f 2>/dev/null || true

AFTER=$(free_gb)
log "Bitiş boş alan: ${AFTER} GB"

if [ "${AFTER}" -lt "${MIN_FREE_GB}" ]; then
  log "UYARI: Boş alan ${MIN_FREE_GB} GB altında — deploy riskli"
  exit 1
fi

exit 0
