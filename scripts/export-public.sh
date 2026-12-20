#!/bin/sh
# Publishes a snapshot of the development repository to the public one, as a single new commit.
# The public repository never receives development history, pull requests or issues.
#
#   scripts/export-public.sh                    check origin/main, publish nothing
#   scripts/export-public.sh <ref>              check <ref>, publish nothing
#   scripts/export-public.sh --push <url> [ref] check, then commit and push to <url>
#
# Fails closed: a missing forbidden-terms list, any hit against it or the identifier patterns
# below, or a commit identity that is not a GitHub noreply address stops the export before
# anything is pushed.
set -eu

remote=
if [ "${1-}" = "--push" ]; then
  remote=${2:?--push needs the public repository URL}
  shift 2
fi
ref=${1-origin/main}
[ -n "$ref" ] || { echo "export: empty ref (a clean tree makes git stash create print nothing)" >&2; exit 1; }

repo=$(git rev-parse --show-toplevel)
here=$repo/.forbidden-terms
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/.forbidden-terms
if [ -s "$here" ]; then terms_src=$here
elif [ -s "$main" ]; then terms_src=$main
else echo "export: no forbidden-terms list in $here or $main" >&2; exit 1
fi

if [ "$ref" = origin/main ]; then git fetch -q origin main; fi
sha=$(git rev-parse --verify "$ref^{commit}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# A CRLF ending or trailing space would silently disable a term, so normalise the list first.
tr -d '\r' < "$terms_src" | sed 's/[[:space:]]*$//; /^$/d' > "$work/terms"
[ -s "$work/terms" ] || { echo "export: $terms_src holds no terms" >&2; exit 1; }
# Longer terms are also matched inside identifiers and slugs (fooBar, foo_bar, foo-bar).
awk 'length($0) > 4' "$work/terms" > "$work/long-terms"

mkdir "$work/tree"
git archive "$sha" | tar -x -C "$work/tree"

# Machine and account identifiers that belong to one person, never to the game.
identifiers='/Users/[A-Za-z0-9._-]+/|/private/tmp/|/home/[a-z0-9._-]+/|prj_[A-Za-z0-9]{6,}|dpl_[A-Za-z0-9]{6,}|team_[A-Za-z0-9]{16,}|-projects\.vercel\.app|github\.com/[A-Za-z0-9-]+/retro-island(\.git)?/(pull|issues)|colo=[A-Z]{3}|BEGIN [A-Z ]*PRIVATE KEY'
email='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
allowed_email='@users\.noreply\.github\.com|@example\.(com|org|invalid)|@[a-z.]*example|noreply@|@[0-9]+\.[0-9]+\.[0-9]+|@types/|@react-three/|@cloudflare/'

fail=0
report() {
  [ -n "$1" ] || return 0
  printf '%s\n' "$1" | sed 's/^/  /' >&2
  fail=1
}
# grep exits 1 for no match and above 1 when it could not scan; prints file:line only.
scan() {
  set +e
  hits=$(cd "$work/tree" && grep -rIn "$@" . --exclude=package-lock.json | cut -d: -f1,2)
  status=$?
  set -e
  [ $status -le 1 ] || { echo "export: could not scan the snapshot" >&2; exit 1; }
  report "$hits"
}

echo "export: checking $(git rev-parse --short "$sha") against $terms_src" >&2
scan -iwF -f "$work/terms"
[ -s "$work/long-terms" ] && scan -iF -f "$work/long-terms"
# The script names its own patterns, so it alone is left out of the identifier scan.
scan -E "$identifiers" --exclude-dir=.git --exclude=export-public.sh
set +e
mails=$(cd "$work/tree" && grep -rIonE "$email" . --exclude=package-lock.json | grep -vE "$allowed_email" | cut -d: -f1,2)
set -e
report "$mails"
report "$(cd "$work/tree" && find . | grep -iF -f "$work/long-terms" || true)"
report "$(cd "$work/tree" && find . | grep -iwF -f "$work/terms" || true)"
for f in .env .env.local .forbidden-terms .vercel; do
  [ -e "$work/tree/$f" ] && report "$f is in the snapshot"
done
[ $fail -eq 0 ] || { echo "export: refused, fix the lines above on main first" >&2; exit 1; }
echo "export: clean ($(find "$work/tree" -type f | wc -l | tr -d ' ') files)" >&2

if [ -z "$remote" ]; then
  echo "export: dry run, nothing pushed. Pass --push <url> to publish." >&2
  exit 0
fi

# Only the repository's own identity, never a global one that could be a work address.
name=$(git -C "$repo" config --local user.name || true)
mail=$(git -C "$repo" config --local user.email || true)
case "$mail" in
  *@users.noreply.github.com) ;;
  *) echo "export: set a GitHub noreply user.email in this repository's local config first (got '$mail')" >&2; exit 1 ;;
esac
[ -n "$name" ] || { echo "export: set user.name in this repository's local config first" >&2; exit 1; }

git clone -q --no-checkout "$remote" "$work/public" || { echo "export: could not clone $remote" >&2; exit 1; }
cd "$work/public"
git config user.name "$name"
git config user.email "$mail"
git config commit.gpgsign false
if git rev-parse -q --verify refs/remotes/origin/main >/dev/null; then
  git checkout -q -B main origin/main
else
  git checkout -q --orphan main
fi
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$work/tree/." .
git add -A -f
if git diff --cached --quiet; then
  echo "export: the public repository already matches this snapshot" >&2
  exit 0
fi
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
GIT_AUTHOR_DATE=$now GIT_COMMITTER_DATE=$now git commit -q -m "Snapshot of ${now%T*}"
git push -q origin main
echo "export: pushed $(git rev-parse --short HEAD) to $remote" >&2
