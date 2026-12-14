#!/usr/bin/env bash
# Run only after approval, using a private PGPASSFILE and provider CA.
set -euo pipefail
umask 077
mode=${1:-}
archive=${2:-}
key=${3:-}
[[ -n "$archive" && -f "$key" && -n "${PGPASSFILE:-}" && -f "$PGPASSFILE" ]]
[[ "$archive" = /* && "$key" = /* && "$PGPASSFILE" = /* ]]
[[ "$archive" != "$key" && "$archive" != "$PGPASSFILE" ]]
[[ -z "${PGSERVICE:-}${PGHOSTADDR:-}${PGOPTIONS:-}" ]]
export PGCONNECT_TIMEOUT=8
tmp=$(mktemp -d "${TMPDIR:-/tmp}/dentassist-archive.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cipher=(openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$key")
sha() { openssl dgst -sha256 -r "$1" | awk '{print $1}'; }
case "$mode" in
  backup)
    [[ "$PGHOST" == db.ybddfmgmdnmevjmipdeb.supabase.co || "$PGHOST" == db.pstxxvaztnxnjcqskpii.supabase.co ]]
    [[ "$PGSSLMODE" == verify-full && -f "$PGSSLROOTCERT" && "$PGPORT" == 5432 && "$PGDATABASE" == postgres ]]
    [[ ! -e "$archive" && ! -e "$archive.sha256" ]]
    pg_dump --no-password --format=custom --role=postgres --schema=public --schema=private --schema=supabase_migrations > "$tmp/archive"
    pg_restore --list "$tmp/archive" > /dev/null
    "${cipher[@]}" -in "$tmp/archive" -out "$tmp/encrypted"
    "${cipher[@]}" -d -in "$tmp/encrypted" -out "$tmp/readback"
    cmp "$tmp/archive" "$tmp/readback"
    (set -o noclobber; cat "$tmp/encrypted" > "$archive"; sha "$tmp/archive" > "$archive.sha256")
    echo 'Encrypted database archive verified by decryption, checksum and catalog listing.'
    ;;
  inspect|restore)
    [[ -f "$archive.sha256" ]]
    "${cipher[@]}" -d -in "$archive" -out "$tmp/archive"
    [[ "$(cat "$archive.sha256")" == "$(sha "$tmp/archive")" ]]
    pg_restore --list "$tmp/archive" > /dev/null
    if [[ "$mode" == restore ]]; then
      [[ "$PGHOST" == 127.0.0.1 && "$PGPORT" =~ ^(5[5-9]|6[0-3])[0-9]{3}$ && "$PGDATABASE" == postgres ]]
      [[ "$DENTASSIST_RESTORE_STACK" =~ ^dentassist-restore-[a-z0-9-]+$ ]]
      endpoint=$(docker port "supabase_db_$DENTASSIST_RESTORE_STACK" 5432/tcp)
      printf '%s\n' "$endpoint" | grep -Eq "^(127[.]0[.]0[.]1|0[.]0[.]0[.]0):$PGPORT$"
      # Restore a data-only copy into an independently migrated, unseeded stack.
      # Restore auth identities separately using an authorized test-data procedure.
      [[ "$(psql -XAtw -c "select count(*) from public.profiles")" == 0 ]]
      [[ "$(psql -XAtw -c "select count(*) from public.knowledge_sources")" == 0 ]]
      [[ "$(psql -XAtw -c "select count(*) from public.patients")" == 0 ]]
      pg_restore --list "$tmp/archive" > "$tmp/catalog"
      # The archive omits its FK DDL during data replay. Explicitly load the
      # managed corpus parent before chunks so live FK checks remain enabled.
      awk '
        NR == FNR { if (/TABLE DATA public knowledge_sources /) parent=$0; next }
        /TABLE DATA public knowledge_sources / { next }
        /TABLE DATA public knowledge_chunks / { if (parent == "") exit 2; print parent }
        { print }
      ' "$tmp/catalog" "$tmp/catalog" > "$tmp/ordered"
      pg_restore --use-list="$tmp/ordered" --data-only --no-owner --no-privileges \
        --schema=public --file="$tmp/public.sql" "$tmp/archive"
      # Leave FK checks in force. The already-sealed corpus is replayed with only
      # the managed chunk ingress trigger paused, in a single disposable transaction.
      psql -Xw -v ON_ERROR_STOP=1 --single-transaction \
        -c 'alter table public.knowledge_chunks disable trigger managed_knowledge_chunk_ingress' \
        -f "$tmp/public.sql" \
        -c 'alter table public.knowledge_chunks enable trigger managed_knowledge_chunk_ingress'
    fi
    echo 'Database archive checksum and catalog verified.'
    ;;
  *) echo 'Usage: m7-backup.sh backup|inspect|restore <archive> <key-file>' >&2; exit 2 ;;
esac
