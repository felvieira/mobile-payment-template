#!/bin/sh
set -eu
umask 077
destination="${1:?Informe um diretório novo para o backup}"
bucket="${S3_BUCKET:-starter-private}"
case "$bucket" in *[!a-z0-9.-]*|'') echo "Bucket inválido" >&2; exit 1;; esac
mkdir "$destination"
remote="/tmp/starter-backup-$(date +%s)-$$"
cleanup() { docker compose exec -T minio rm -rf "$remote" >/dev/null 2>&1 || true; }
trap cleanup EXIT HUP INT TERM
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$destination/postgres.dump"
docker compose exec -T minio sh -ec 'mc alias set starter http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null; mkdir "$1"; mc mirror "starter/$2" "$1" >/dev/null' sh "$remote" "$bucket"
container="$(docker compose ps -q minio)"
docker cp "$container:$remote" "$destination/objects"
tar -C "$destination/objects" -cf "$destination/objects.tar" .
rm -rf "$destination/objects"
printf '%s\n' "$bucket" > "$destination/bucket"
printf '%s\n' 'Backup criado. Preserve o diretório em armazenamento protegido.'
