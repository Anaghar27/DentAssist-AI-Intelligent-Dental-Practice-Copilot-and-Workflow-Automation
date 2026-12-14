#!/usr/bin/env bash
# Creates and removes only a uniquely named synthetic local stack.
set -euo pipefail
umask 077
root=$(git rev-parse --show-toplevel)
cd "$root"
node -e 'if(process.versions.node!=="24.24.0") process.exit(1)'
cli=$(command -v supabase)
base=${DENTASSIST_M6_PORT_BASE:-59000}
[[ "$base" =~ ^[0-9]{5}$ ]] && (( base >= 55000 && base <= 64000 ))
work=$(mktemp -d "${TMPDIR:-/tmp}/dentassist-m6-gate.XXXXXX")
suffix=$(basename "$work" | cut -d. -f2 | tr '[:upper:]' '[:lower:]')
project="dentassist-ai-m6-$suffix"
db_port=$((base + 22))
mkdir -p "$work/source" "$work/local/supabase" "$work/bin" "$work/logs" "$work/screenshots"
printf 'Evidence directory %s\nDisposable project %s\n' "$work" "$project"
git rev-parse HEAD > "$work/logs/baseline.txt"
git status --short >> "$work/logs/baseline.txt"
git ls-files --cached --others --exclude-standard -z |
  node -e 'const fs=require("node:fs"); for(const file of fs.readFileSync(0,"utf8").split("\0")) if(file && fs.existsSync(file)) process.stdout.write(file + "\0");' |
  tar -cf "$work/source.tar" --null -T -
tar -xf "$work/source.tar" -C "$work/source"
git -C "$work/source" init --quiet
cp -R supabase/migrations supabase/tests "$work/local/supabase/"
node --input-type=module - "$work/local/supabase/config.jsonc" "$project" "$base" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs'
const [output, project, base] = process.argv.slice(2)
const config = readFileSync('supabase/config.jsonc', 'utf8')
writeFileSync(output, config.replace(/"project_id": "[^"]+"/, '"project_id": "' + project + '"')
  .replace(/\b543(2\d)\b/g, (_port, last) => String(Number(base) + Number(last)))
  .replace('"enable_signup": false', '"enable_signup": true')
  .replace('"enable_anonymous_sign_ins": false', '"enable_anonymous_sign_ins": true'))
JS
cat > "$work/bin/supabase" <<'SH'
#!/bin/sh
cd "$DENTASSIST_M6_CONFIG_ROOT" || exit 1
exec "$DENTASSIST_M6_REAL_SUPABASE" "$@"
SH
chmod 700 "$work/bin/supabase"
export DENTASSIST_M6_CONFIG_ROOT="$work/local" DENTASSIST_M6_REAL_SUPABASE="$cli"
export DENTASSIST_M6_PROJECT="$project" DENTASSIST_M6_DB_PORT="$db_port"
export PATH="$work/bin:$PATH" DO_NOT_TRACK=1
export DENTASSIST_BROWSER_BASE_PORT="$((base + 80))"
export DENTASSIST_TEST_DEMO=1 DENTASSIST_SCREENSHOT_DIR="$work/screenshots"
export NUXT_KNOWLEDGE_PROVIDER_MODE=mock NUXT_AI_PROVIDER_MODE=mock NUXT_INSURANCE_PROVIDER_MODE=mock NUXT_STORAGE_PROVIDER_MODE=mock
export NUXT_INFERENCE_DISABLED=true
export NUXT_DEMO_LIVE_INFERENCE=false
unset NUXT_DEMO_OPENAI_API_KEY NUXT_OPENAI_API_KEY OPENAI_API_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_SECRET_KEY NUXT_SUPABASE_SECRET_KEY SUPABASE_SERVICE_KEY
cleanup() {
  local gate_status=$?
  local stop_status=0
  supabase stop --project-id "$project" --no-backup > "$work/logs/cleanup.log" 2>&1 || stop_status=$?
  if [[ -n "${DENTASSIST_GATE_SUMMARY:-}" ]]; then
    {
      git -C "$root" rev-parse HEAD
      node --version
      supabase --version
      [[ ! -f "$work/logs/status.txt" ]] || cat "$work/logs/status.txt"
      printf 'gate-exit %d\ncleanup-exit %d\n' "$gate_status" "$stop_status"
      for name in unit pgtap integration browser; do
        [[ ! -f "$work/logs/$name.log" ]] || awk '/^      Tests .*passed|^Files=[0-9]+, Tests=[0-9]+|^  [0-9]+ passed/' "$work/logs/$name.log"
      done
    } > "$DENTASSIST_GATE_SUMMARY"
  fi
  (( gate_status != 0 )) && exit "$gate_status"
  exit "$stop_status"
}
trap cleanup EXIT
run() {
  local name=$1 code=0
  shift
  printf '%s %s\n' "$name" "$*" >> "$work/logs/commands.txt"
  "$@" > "$work/logs/$name.log" 2>&1 || code=$?
  printf '%-25s %d\n' "$name" "$code" | tee -a "$work/logs/status.txt"
  return "$code"
}
run diff git diff --check
run history node scripts/check-m6-history.mjs || history_failed=1
cd "$work/source"
run dependencies npm ci
if [[ "${DENTASSIST_CI_CHROMIUM:-}" == 1 ]]; then
  run chromium ./node_modules/.bin/playwright install --with-deps chromium
fi
# CLI status can contain local keys. Keep all setup output private.
run start supabase start
selected() {
  supabase status -o json | node -e '
    const data=JSON.parse(require("fs").readFileSync(0,"utf8"));
    const url=new URL(data.DB_URL);
    if(url.hostname!=="127.0.0.1"||url.port!==process.env.DENTASSIST_M6_DB_PORT) process.exit(1);
  '
  docker inspect --format '{{.Name}}' "supabase_db_$project" | grep -Fxq "/supabase_db_$project"
}
selected
export DEMO_STAFF_PASSWORD
DEMO_STAFF_PASSWORD=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(20).toString("hex"))')
printf 'DEMO_STAFF_PASSWORD=%s\n' "$DEMO_STAFF_PASSWORD" > .env
run migrations supabase migration list --local
run seed npm run db:seed
run seed-repeat npm run db:seed
run writer npm run env:clinical
run ingest npm run knowledge:ingest -- --apply
run ingest-repeat npm run knowledge:ingest -- --apply
supabase gen types typescript --schema public > "$work/logs/database.generated.ts"
run generated-types diff -w shared/types/database.ts "$work/logs/database.generated.ts"
run fixture-integrity shasum -a 256 -c data/eval/m6/SHA256SUMS
failed=${history_failed:-0}
run lint npm run lint || failed=1
run types npm run typecheck || failed=1
run unit npm test || failed=1
run pgtap supabase test db || failed=1
run node-build env NITRO_PRESET=node-server npm run build
run secret-scan npm run check:secrets || failed=1
run integration npm run test:integration || failed=1
run clinical npm run eval:clinical || failed=1
run insurance npm run eval:insurance || failed=1
run rag-original npm run --silent eval:rag || failed=1
run rag-held-out npm run --silent eval:rag -- --a10-held-out || failed=1
run rag-public npm run --silent eval:rag -- --a10-held-out --public-only || failed=1
run rag-exploratory npm run --silent eval:rag -- --regression || failed=1
run rag-m6 npm run --silent eval:rag -- --m6 || failed=1
run rag-m6-public npm run --silent eval:rag -- --m6 --public-only || failed=1
run quality-m6 node --import tsx scripts/evaluate-m6.ts || failed=1
selected
run reset-browser supabase db reset --local
run seed-browser npm run db:seed
run ingest-browser npm run knowledge:ingest -- --apply
run browser npm run test:e2e || failed=1
run performance node --import tsx scripts/measure-m6.ts || failed=1
run audit npm audit --json || failed=1
run audit-production npm audit --omit=dev --json || failed=1
run vendor-download npm pack @mapbox/node-pre-gyp@2.0.3 --ignore-scripts --pack-destination "$work/logs" || failed=1
run vendor node scripts/verify-node-pre-gyp-backport.mjs "$work/logs/mapbox-node-pre-gyp-2.0.3.tgz" || failed=1
run dependency-tree npm ls @mapbox/node-pre-gyp tar minimatch --all || failed=1
run vercel-build env NITRO_PRESET=vercel npm run build || failed=1
run artifacts node --import tsx scripts/check-m6-artifacts.ts || failed=1
run packaged-fixtures node --import tsx scripts/verify-release.ts assets || failed=1
printf 'Local gate exit %s. Independent owner scoring is a separate acceptance requirement.\n' "$failed"
exit "$failed"
