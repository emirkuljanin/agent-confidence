#!/usr/bin/env bash
# Regression table for both layers of the push gate. Run: bash tests/gate-test.sh
# It only works in throwaway repositories. Every row has the exit code it wants: 2 = blocked, 0 = allowed.
set -uo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
temps=()
trap 'rm -rf ${temps[@]+"${temps[@]}"}' EXIT
# A failed mktemp must stop the script: git -C "" would act on the current (real) repository.
new_dir() { made="$(mktemp -d)" && [[ -d "$made" ]] || { echo "mktemp failed" >&2; exit 1; }; temps+=("$made"); }
quiet_git() { git -c user.email=t@example.com -c user.name=t -c commit.gpgsign=false -c core.autocrlf=false "$@"; }
commit() { quiet_git -C "$1" -c core.hooksPath=/dev/null commit -q --allow-empty -m "$2"; }
new_repo() { # hooks on, everything installed, one commit
  new_dir
  git -C "$made" init -q -b main
  cp -r "$here/template/scripts" "$here/template/.githooks" "$made/"
  chmod +x "$made"/.githooks/*
  quiet_git -C "$made" add -A
  commit "$made" init
  git -C "$made" config core.hooksPath .githooks
}
head_of() { git -C "$1" rev-parse HEAD; }
pass() { mkdir -p "$1/.git/confidence/passes" && echo now > "$1/.git/confidence/passes/$2"; }

new_dir; results="$made"
row=0
expect() { # want got label
  row=$((row + 1)); verdict "$row" "$@"
}
verdict() { [[ "$3" == "$2" ]] && echo ok > "$results/$1" || echo "FAIL $3 (want $2)  $4" > "$results/$1"; }
new_repo; repo="$made"
json() { perl -MJSON::PP -e 'print encode_json({tool_name => "Bash", tool_input => {command => $ARGV[0], description => $ARGV[1]}})' "$1" "${2:-}"; }
hook() { # json [env...]   In $in (default: the test repository), with $format
  local j="$1"; shift
  (cd / && printf '%s' "$j" | env "$@" bash "${in:-$repo}/scripts/confidence/gate.sh" hook ${format:-} >/dev/null 2>&1)
  echo $?
}
# Rows of "check" only read, so eight run at the same time. "settled" waits for them before anything changes.
check() {
  row=$((row + 1))
  while (($(jobs -rp | wc -l) >= 8)); do wait -n 2>/dev/null || sleep 0.05; done
  verdict "$row" "$1" "$(hook "$(json "$2" "${4:-}")")" "$3" &
}
settled() { wait; }

# --- layer 1: pushes are blocked
check 2 'git push' 'plain'
check 2 'git push origin main' 'with remote'
check 2 $'git add -A\ngit push' 'second line'
check 2 $'cd x\r\ngit push' 'CRLF'
check 2 $'true;\tgit push' 'tab'
check 2 'git push; git status' 'followed by ;'
check 2 'git push&&echo' 'followed by &&'
check 2 'git push|tee x' 'piped'
check 2 '(git push)' 'subshell'
check 2 'cd C:\x; git push' 'PowerShell chain'
check 2 '/usr/bin/git push' 'absolute path'
check 2 '& "C:\Program Files\Git\cmd\git.exe" push' 'PowerShell exe path'
check 2 'GIT push' 'upper case'
check 2 'git "push"' 'quoted subcommand'
check 2 $'git \\\npush' 'bash line continuation'
check 2 $'git `\npush' 'PowerShell line continuation'
check 2 'git -C repo push' '-C dir'
check 2 'git -C "/c/my dir" push' '-C quoted dir'
check 2 'git -C my\ dir push' '-C escaped space'
check 2 'git -c core.x=y push origin' '-c k=v'
check 2 'git --no-pager push' 'option without value'
check 2 'git commit -am x && git push' 'commit then push'
check 2 'git commit -m "$(git push)"' 'push in a $( ) message'
check 2 'git commit -m "`git push`"' 'push in a backtick message'
check 2 'pwsh -Com "git push origin main"' 'push behind pwsh'
check 2 "grep -rn 'commit -m \"' docs ; git push origin main ; echo \"done\"" 'grep with a quote, then push'

# --- layer 1: switching things off is blocked
check 2 'git commit --no-verify -m x' 'no-verify'
check 2 'git commit --no-veri -m x' 'no-verify, abbreviated'
check 2 'git commit -nm x' 'commit -n'
check 2 "git commit -anm 'x'" 'commit -an'
check 2 'git config core.hooksPath /dev/null' 'set core.hooksPath'
check 2 'git config set core.hooksPath x' 'set subcommand'
check 2 'git -c core.hooksPath=x commit -m y' '-c core.hooksPath'
check 2 'git config --unset core.hooksPath' 'unset core.hooksPath'
check 2 'git config --remove-section core' 'remove the core section'
for name in CLAUDECODE CURSOR_AGENT GEMINI_CLI CODEX_CI; do
  check 2 "$name= git status" "blank $name"
  check 2 "unset $name" "unset $name"
  check 2 "Remove-Item env:$name" "PowerShell, remove $name"
done
check 2 'env -i git status' 'env -i'
check 2 'GIT_CONFIG_COUNT=1 git commit -m y' 'config through the environment'
check 2 'git -c alias.p=push p' 'push alias'
check 2 'git config alias.ci "commit -n"' 'commit alias'
check 2 'echo x > .git/confidence/passes/abc' 'a pass by hand'
check 2 'New-Item .git\confidence\passes\abc' 'a pass by hand, PowerShell'

# --- layer 1: everything else is allowed
check 0 'git status && git log' 'no push'
check 0 'git commit -m "Gate git push behind QA"' 'push only in the message'
check 0 "git commit -m 'Title' -m '- Add the -n handling'" 'two -m messages'
check 0 'git commit -F msg.txt && echo "- Commit -n notes"' '-n outside git commit'
check 0 'git status' 'push only in the description' 'Check state before git push'
check 0 'git log --oneline | grep push' 'grep push'
check 0 'git config --get core.hooksPath' 'read core.hooksPath'
check 0 'git config --get core.hooksPath 2>/dev/null' 'read, stderr redirected'
check 0 'node scripts/confidence/confidence.mjs record' 'record'
check 0 'git pushx' 'other word'

# --- layer 1: what each tool sends
bom=$'\xEF\xBB\xBF'
for c in 'git push:2' 'git status:0'; do
  text="${c%:*}"; want="${c##*:}"
  expect "$want" "$(hook "{\"hook_event_name\":\"BeforeTool\",\"cwd\":\"/\",\"tool_name\":\"run_shell_command\",\"tool_input\":{\"command\":\"$text\"}}")" "Gemini: $text"
  expect "$want" "$(hook "{\"toolName\":\"bash\",\"cwd\":\"/\",\"toolArgs\":\"{\\\"command\\\":\\\"$text\\\"}\"}")" "Copilot, arguments as text: $text"
  expect "$want" "$(hook "{\"toolName\":\"bash\",\"toolArgs\":{\"command\":\"$text\"}}")" "Copilot, arguments as object: $text"
  expect "$want" "$(format=cursor hook "$bom{\"command\":\"$text\",\"cwd\":\"\",\"workspace_roots\":[\"/x\"]}")" "Cursor, with a byte order mark: $text"
  expect "$want" "$(hook "{\"tool_input\":{\"command\":[\"bash\",\"-lc\",\"$text\"]}}")" "command as a list: $text"
done
answer="$(printf '{"tool_input":{"command":"git push"}}' | bash "$repo/scripts/confidence/gate.sh" hook codex 2>/dev/null)"; rc=$?
expect 0 "$rc" 'Codex: exit 0'
expect deny "$(perl -MJSON::PP -0777 -ne 'print decode_json($_)->{hookSpecificOutput}{permissionDecision}' <<<"$answer")" 'Codex: deny as JSON'
expect "" "$(printf '{"tool_input":{"command":"ls"}}' | bash "$repo/scripts/confidence/gate.sh" hook codex 2>&1)" 'Codex: allowed is silent'
answer="$(printf '{"command":"git push"}' | bash "$repo/scripts/confidence/gate.sh" hook cursor 2>/dev/null)"
expect deny "$(perl -MJSON::PP -0777 -ne 'print decode_json($_)->{permission}' <<<"$answer")" 'Cursor: deny as JSON'

# --- layer 1: errors block
settled
expect 2 "$(hook '{"tool_input":{"command":"cd x\ngit push"')" 'cut-off JSON'
expect 2 "$(hook '{"tool_input":{}}')" 'no command'
expect 2 "$(hook '')" 'nothing at all'
expect 2 "$(hook "$(json 'git status')" PERL5OPT=-MNoSuchModule)" 'perl fails'
mv "$repo/scripts/confidence/config" "$repo/config.bak"
check 2 'git status' 'config missing'; settled
mv "$repo/config.bak" "$repo/scripts/confidence/config"

# --- layer 1: commits and pushes need the hooks, whatever the text looks like
new_repo; off="$made"
git -C "$off" config --unset core.hooksPath
expect 2 "$(in="$off" hook "$(json 'git commit -F m.txt')")" 'commit, hooks off'
expect 0 "$(in="$off" hook "$(json 'git status')")" 'status, hooks off'
pass "$off" "$(head_of "$off")"
expect 2 "$(in="$off" hook "$(json 'git push')")" 'push with a pass, hooks off'
check 0 'git commit -F m.txt' 'commit, hooks on'; settled
: > "$repo/.githooks/pre-push"
check 2 'git commit -F m.txt' 'commit, pre-push empty'; settled
git -C "$repo" checkout -q -- .githooks; chmod +x "$repo"/.githooks/*

# --- layer 1: a pass unlocks, for this commit only
pass "$repo" "$(head_of "$repo")"
check 0 'git push' 'commit with a pass'; settled
marked="$(head_of "$repo")"
commit "$repo" next
check 2 'git push' 'the next commit has none'; settled

# --- layer 1: a linked worktree is judged by its own commit
at() { perl -MJSON::PP -e 'print encode_json({cwd => $ARGV[0], tool_input => {command => $ARGV[1]}})' "$1" "$2"; }
main="$(git -C "$repo" rev-parse --show-toplevel)"
git -C "$repo" worktree add -q -b side "$main/wt" "$marked"
expect 0 "$(hook "$(at "$main/wt" 'git push')")" 'worktree on a commit with a pass'
commit "$main/wt" side
expect 2 "$(hook "$(at "$main/wt" 'git push')")" 'worktree on a new commit'
expect 2 "$(hook "$(at "$(git -C "$off" rev-parse --show-toplevel)" 'git push')")" "another repository's pass doesn't count"

# --- layer 2: the commits that are really pushed
zeros=0000000000000000000000000000000000000000
new="$(head_of "$repo")"
clean=(env -u CLAUDECODE -u CURSOR_AGENT -u GEMINI_CLI -u CODEX_SANDBOX -u CODEX_CI -u CODEX_THREAD_ID -u AI_AGENT)
no_tty=(); command -v setsid >/dev/null && no_tty=(setsid -w)   # nobody can answer
layer2() { (cd "$repo" && printf "$1" | "${clean[@]}" "${@:2}" ${no_tty[@]+"${no_tty[@]}"} sh .githooks/pre-push origin x >/dev/null 2>&1); echo $?; }
for name in CLAUDECODE CURSOR_AGENT GEMINI_CLI CODEX_THREAD_ID AI_AGENT; do
  expect 1 "$(layer2 "refs/heads/main $new refs/heads/main $marked\n" "$name=1")" "$name, no pass"
done
expect 0 "$(layer2 "refs/heads/main $marked refs/heads/main $zeros\n" CLAUDECODE=1)" 'agent, with a pass'
expect 1 "$(layer2 "refs/heads/a $marked refs/heads/a $zeros\nrefs/heads/main $new refs/heads/main $marked\n" CLAUDECODE=1)" 'agent, second branch without a pass'
expect 0 "$(layer2 "(delete) $zeros refs/heads/old $marked\n" CLAUDECODE=1)" 'agent, deleting a branch'
expect 1 "$(layer2 "refs/heads/main $new refs/heads/main $marked" CLAUDECODE=1)" 'agent, no newline at the end'
quiet_git -C "$repo" tag -a v1 -m v1 "$marked"
expect 0 "$(layer2 "refs/tags/v1 $(git -C "$repo" rev-parse v1) refs/tags/v1 $zeros\n" CLAUDECODE=1)" 'agent, a tag on a commit with a pass'
if [[ ${#no_tty[@]} -gt 0 ]]; then
  expect 1 "$(layer2 "refs/heads/main $new refs/heads/main $marked\n" A=1)" 'unknown, nobody to ask'
else
  echo "skipped: 'unknown, nobody to ask' needs setsid"
fi
sed -i.bak 's/^undetected_push=.*/undetected_push=warn/' "$repo/scripts/confidence/config"
expect 0 "$(layer2 "refs/heads/main $new refs/heads/main $marked\n" A=1)" 'unknown, only warned'
expect 1 "$(layer2 "refs/heads/main $new refs/heads/main $marked\n" CLAUDECODE=1)" 'an agent is blocked all the same'
rm "$repo/scripts/confidence/config"
expect 1 "$(layer2 "refs/heads/main $new refs/heads/main $marked\n" CLAUDECODE=1)" 'config missing'

# --- the real thing: git itself runs the hooks, with a bare repository as the server
new_repo; real="$made"
new_dir; server="$made"
git -C "$server" init -q --bare
git -C "$real" remote add origin "$server"
push() { "${clean[@]}" CLAUDECODE=1 git -C "$real" push -q origin main >/dev/null 2>&1; echo $?; }
expect 1 "$(push)" 'git push by an agent, no pass'
expect "" "$(git -C "$server" for-each-ref)" 'nothing arrived on the server'
pass "$real" "$(head_of "$real")"
expect 0 "$(push)" 'git push by an agent, with a pass'
expect "$(head_of "$real")" "$(git -C "$server" rev-parse main)" 'the commit arrived'
if command -v gitleaks >/dev/null; then
  add() { printf '%s' "$2" > "$real/$1"; git -C "$real" add -f "$1"; quiet_git -C "$real" commit -q -m "$1" >/dev/null 2>&1; echo $?; git -C "$real" reset -q; rm -f "$real/$1"; }
  expect 0 "$(add notes.txt 'hello')" 'a harmless commit'
  for file in app.db .env .env.local release.JKS local.properties AuthKey.p8.pem; do expect 1 "$(add "$file" x)" "commit of $file"; done
  # Put together here, so that no scanner finds a "secret" in this file.
  secret="gh""p_$(printf 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5' | cut -c1-36)"
  expect 1 "$(add config.txt "token = \"$secret\"")" 'commit of a token'
else
  echo "skipped: the pre-commit rows need gitleaks"
fi

# --- what the log keeps
log="$repo/.git/confidence/log.jsonl"
expect yes "$(grep -q '"type":"block".*"reason":"no-pass"' "$log" && grep -q '"type":"override".*"reason":"warned"' "$log" && echo yes)" 'blocks and overrides are logged'
expect 0 "$(perl -MJSON::PP -ne 'eval { decode_json($_); 1 } or $bad++; END { print $bad // 0 }' "$log")" 'every line is JSON'
expect no "$(grep -q 'origin\|Program Files' "$log" && echo yes || echo no)" 'no command text in the log'

settled
written="$(find "$results" -type f | wc -l)"
grep -h '^FAIL' -r "$results" && exit 1
[[ "$written" -eq "$row" ]] || { echo "FAIL only $written of $row rows finished"; exit 1; }
echo "ok: $row rows"
