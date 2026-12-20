#!/bin/sh
# Drives .githooks/pre-commit in a throwaway repository with a made-up term,
# so neither this repository nor the real list is touched.
set -eu
hook=$(cd "$(dirname "$0")/../.githooks" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
failed=0

git init -q "$tmp/main"
cd "$tmp/main"
git config user.name check
git config user.email check@example.invalid
git config commit.gpgsign false
git config core.hooksPath "$hook"
echo .forbidden-terms > .gitignore
echo zzplanted > .forbidden-terms
git add .gitignore
git commit -qm base
git worktree add -q "$tmp/tree" -b tree

# expect <refused|committed> <text the output must hold> <case name> <staged line>
expect() {
  echo "$4" > "file-$(echo "$3" | tr ' ' '-').txt"
  git add -A
  if out=$(git commit -m "$3" 2>&1); then got=committed; else got=refused; fi
  case "$got:$out" in
    "$1:"*"$2"*) echo "ok    $3: $got" ;;
    *) echo "FAIL  $3: $got, expected $1 with \"$2\""; echo "$out"; failed=1 ;;
  esac
  git reset -q --hard
}

cd "$tmp/main"
expect refused ': zzplanted' 'main checkout planted term' 'a zzplanted line'
expect committed '' 'main checkout clean change' 'a clean line'
cd "$tmp/tree"
expect refused ': zzplanted' 'fresh worktree planted term' 'a zzplanted line'
expect committed '' 'fresh worktree clean change' 'a clean line'
mkdir -p sub && cd sub
expect refused ': zzplanted' 'worktree subfolder planted term' 'a zzplanted line'
cd "$tmp/tree"
mv "$tmp/main/.forbidden-terms" "$tmp/list"
expect refused 'no forbidden-terms list' 'no list anywhere' 'a clean line'
: > .forbidden-terms
expect refused 'no forbidden-terms list' 'empty list' 'a clean line'
echo zzlocal > .forbidden-terms
expect refused ': zzlocal' 'worktree list comes first' 'a zzlocal line'
chmod 000 .forbidden-terms
expect refused 'could not scan' 'unreadable list' 'a clean line'
exit $failed
