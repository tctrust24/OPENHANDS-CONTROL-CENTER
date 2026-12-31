#!/usr/bin/env bash
# Source tree of a commit: everything except the generated paths listed in
# generated-paths.txt. Deterministic and worktree-independent.
set -eu
commit=${1:-HEAD}
here=$(cd "$(dirname "$0")" && pwd)
list="$here/generated-paths.txt"
idx=$(mktemp)
trap 'rm -f "$idx"' EXIT
GIT_INDEX_FILE=$idx git read-tree "$commit"
while IFS= read -r path; do
  case "$path" in ''|'#'*) continue ;; esac
  GIT_INDEX_FILE=$idx git rm -r -q -f --cached --ignore-unmatch -- "$path" </dev/null
done < "$list"
tree=$(GIT_INDEX_FILE=$idx git write-tree)
files=$(GIT_INDEX_FILE=$idx git ls-files | wc -l)
echo "$commit source_tree=$tree files=$files"
