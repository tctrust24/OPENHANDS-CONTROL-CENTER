#!/usr/bin/env bash
# Prints the code tree of a commit: everything except the generated evidence
# directory. Deterministic: same commit, same tree, no worktree involved.
set -eu
commit=${1:-HEAD}
idx=$(mktemp)
trap 'rm -f "$idx"' EXIT
GIT_INDEX_FILE=$idx git read-tree "$commit"
GIT_INDEX_FILE=$idx git rm -r -q -f --cached --ignore-unmatch .ohcc/v7/evidence
tree=$(GIT_INDEX_FILE=$idx git write-tree)
files=$(GIT_INDEX_FILE=$idx git ls-files | wc -l)
rm -f "$idx"
echo "$commit code_tree=$tree files=$files"
