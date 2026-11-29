#!/bin/sh
set -eu
source_dir="${1:?Informe o diretório do backup}"
bucket="${S3_BUCKET:-starter-private}"
case "$bucket" in *[!a-z0-9.-]*|'') echo "Bucket inválido" >&2; exit 1;; esac
test -s "$source_dir/postgres.dump"
test -s "$source_dir/objects.tar"
test -s "$source_dir/bucket"
python3 - "$source_dir/objects.tar" <<'PYCODE'
import pathlib, sys, tarfile
with tarfile.open(sys.argv[1], "r:") as archive:
    for entry in archive:
        path = pathlib.PurePosixPath(entry.name)
        if path.is_absolute() or ".." in path.parts or not (entry.isfile() or entry.isdir()):
            raise SystemExit("Arquivo de objetos contém caminho ou tipo inseguro")
PYCODE
test "$(cat "$source_dir/bucket")" = "$bucket"
tables="$(docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = '\''public'\''"' | tr -d '[:space:]')"
test "$tables" = 0 || { echo 'O banco de destino deve estar vazio.' >&2; exit 1; }
objects="$(docker compose exec -T minio sh -ec 'mc alias set starter http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null; mc ls --recursive "starter/$1"' sh "$bucket")"
test -z "$objects" || { echo 'O bucket de destino deve estar vazio.' >&2; exit 1; }
remote="/tmp/starter-restore-$(date +%s)-$$"
cleanup() { docker compose exec -T minio rm -rf "$remote" >/dev/null 2>&1 || true; }
trap cleanup EXIT HUP INT TERM
docker compose exec -T minio mkdir "$remote"
local_dir="$(mktemp -d)"
trap 'rm -rf "$local_dir"; cleanup' EXIT HUP INT TERM
tar -C "$local_dir" -xf "$source_dir/objects.tar"
container="$(docker compose ps -q minio)"
docker cp "$local_dir/." "$container:$remote/"
docker compose exec -T db sh -c 'pg_restore --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$source_dir/postgres.dump"
docker compose exec -T minio sh -ec 'mc mirror "$1" "starter/$2" >/dev/null' sh "$remote" "$bucket"
echo 'Restauração concluída.'
