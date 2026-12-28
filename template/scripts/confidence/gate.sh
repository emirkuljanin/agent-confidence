#!/usr/bin/env bash
# First layer of the push gate (docs/qa.md): a hook that AI tools call before they run a shell command.
#
#   gate.sh hook [codex|cursor]   Reads the tool's JSON on stdin. Blocks a push while HEAD has no pass,
#                                 and commands that would switch the git hooks off.
#   gate.sh log-block <reason> <sha> <agent>   Used by .githooks/pre-push.
#
# The second layer, .githooks/pre-push, checks the commits that are really pushed. This one is only earlier
# and clearer. Needs bash, git and perl (all three come with Git for Windows).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cmd="${1:-}"
format="${2:-}"

setting() { sed -n "s/^$1=//p" "$here/config" | tr -d '\r' | head -1; }
common_dir() { git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null; }

# Only fixed words go into the log, never the text of a command: it could hold a secret.
log_event() { # type reason sha agent
  local dir
  dir="$(common_dir "$here")/confidence" || return 0
  mkdir -p "$dir" 2>/dev/null || return 0
  printf '{"v":1,"type":"%s","at":"%s","reason":"%s","sha":"%s","agent":"%s"}\n' \
    "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$2" "$3" "$4" >> "$dir/log.jsonl" 2>/dev/null || true
}

# Most tools: exit code 2, with the reason on stderr. Any other failure lets the command run in some tools,
# so every error path below ends here.
deny() { # reason-word message
  trap - ERR
  log_event block "$1" "${sha:-}" "${format:-hook}"
  case "$format" in
    codex) # JSON with exit code 0: exit code 2 was reported as unreliable on Windows
      printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$2"
      exit 0 ;;
    cursor)
      printf '{"permission":"deny","user_message":"%s","agent_message":"%s"}\n' "$2" "$2" ;;
  esac
  echo "$2" >&2
  exit 2
}

case "$cmd" in
  hook) ;;
  log-block) log_event "${2:?}" "${3:?}" "${4:-}" "${5:-}"; exit 0 ;;
  *) sed -n '2,12p' "$0" >&2; exit 1 ;;
esac

trap 'deny error "Push gate: internal error; command blocked."' ERR
input="$(cat)"
[ -f "$here/config" ] || deny error "Push gate: scripts/confidence/config is missing; command blocked."
agent_env="$(setting agent_env)"
export agent_env

# One perl pass over the command. Exit codes: 42 = allow, 10 = push, 12 = commit, 11 = switches hooks off.
# Any other exit (bad JSON, no command field, perl missing or failing) blocks.
rc=0
perl -MJSON::PP -0777 -e '
  my $in = do { local $/; <STDIN> };
  $in =~ s/^\xEF\xBB\xBF//;                 # Cursor on Windows was reported to send a byte order mark
  my $d = eval { decode_json($in) };
  exit 3 unless ref $d eq "HASH";
  # Where tools put the command: tool_input.command, toolArgs.command (sometimes JSON inside a string), command.
  my $s;
  for my $args ($d->{tool_input}, $d->{toolArgs}, $d) {
    my $a = $args;
    $a = eval { decode_json($a) } if defined $a && !ref $a;
    if (ref $a eq "HASH" && defined $a->{command}) { $s = $a->{command}; last }
  }
  exit 3 unless defined $s;
  $s = join " ", @$s if ref $s eq "ARRAY";
  $s =~ s/\\\r?\n/ /g;      # bash line continuation
  $s =~ s/`\r?\n/ /g;       # PowerShell line continuation
  # "git <options>", with any path, case and quoting, as it starts a subcommand.
  my $opt = q{-\S+(?:\s+(?:"[^"]*"|\x27[^\x27]*\x27|[^-\s](?:\\\\\s|\S)*))?};
  my $git = qr/(?:^|[^\w.-])(?i:git)(?i:\.exe)?["\x27]?\s+(?:$opt\s+)*["\x27]?/;
  # Any command that mentions commit or push gets the real hooks check, whatever parsing says.
  my $mentions = $s =~ /\b(?:commit|push)\b/i;
  # Inside a git commit or tag only, drop the text of exactly -m, -am or --message. The flag
  # stays, so -nm keeps its -n. Double-quoted text with $(...), a backtick or \" is kept: it can
  # run a command (in PowerShell a backslash does not escape, so "a\" ; git push" runs).
  1 while $s =~ s{(${git}(?i:commit|tag)\b[^;&|\n]*?)(?<![\w-])(-a?m|--message)(\s+|=)(?:"((?:[^"\\]|\\.)*)"|\x27([^\x27]*)\x27)}
    { my ($pre, $flag, $sep, $dq) = ($1, $2, $3, defined $4);
      my $msg = $dq ? $4 : $5;
      ($dq && $msg =~ /\$\(|`|\\"/) ? "$pre$flag$sep\x01$msg\x01" : "$pre$flag${sep}MSG" }e;
  my $env = join "|", map { quotemeta } split " ", $ENV{agent_env};
  # Anything that would switch off the git hooks, hide the agent or fake a pass. git accepts abbreviated
  # long options, hence --no-veri.
  exit 11 if $s =~ /--no-veri/i
    || $s =~ /${git}(?i:commit)\b[^;&|\n]*\s-(?!-)[A-Za-z]*n[A-Za-z]*\b/
    || $s =~ /core\.hooksPath\s*=/i
    || $s =~ /${git}config\b[^;&|\n]*\bcore\.hooksPath["\x27]?\s+(?!\d*[<>]|#)[^\s;&|)<>-]/i
    || $s =~ /(?:--unset\S*|\bunset)\b[^;&|\n]*core\.hooksPath/i
    || $s =~ /(?:--)?(?:remove|rename)-section\b[^;&|\n]*\bcore\b/i
    || ($env ne "" && $s =~ /\b(?:$env)\b/i)
    || $s =~ /GIT_CONFIG_(?:COUNT|KEY_\d+|PARAMETERS)/i
    || $s =~ /\benv\s+(?:-i\b|--ignore-environment)/
    || $s =~ m{confidence[/\\]+passes}i
    || $s =~ /alias\.\S*=.*push/i
    || $s =~ /alias\.\S*?[=\s]+["\x27]?!?\s*(?:git\s+)?(?:commit|push)\b/i;
  exit 10 if $s =~ /${git}(?i:push)\b/;
  exit 12 if $mentions;
  exit 42;
' <<<"$input" || rc=$?
case "$rc" in
  42) exit 0 ;;
  10 | 12) ;;
  11) deny hooks-off "Push gate: agents may not skip or switch off git hooks, hide themselves or write a pass by hand (docs/qa.md)." ;;
  *) deny error "Push gate: could not check the command (detector exit $rc); command blocked." ;;
esac

# The command may run in a linked worktree of this repository, with its own HEAD. The JSON says where.
# A folder of any other repository is ignored: the second layer checks what is really pushed.
root="$(git -C "$here" rev-parse --show-toplevel)"
cwd="$(perl -CO -MJSON::PP -0777 -ne '
  s/^\xEF\xBB\xBF//;
  my $d = decode_json($_);
  my $c = $d->{cwd};
  $c = $d->{workspace_roots}[0] if !$c && ref $d->{workspace_roots} eq "ARRAY";
  print $c if defined $c' <<<"$input")"
if [[ -n "$cwd" ]] && at="$(common_dir "$cwd")" && [[ "$at" == "$(common_dir "$root")" ]]; then
  root="$(git -C "$cwd" rev-parse --show-toplevel)"
fi

# The real state, whatever the command looks like: the hooks must be on, and their files must be there.
hooks="$(git -C "$root" config --get core.hooksPath 2>/dev/null || true)"
hooks_dir=""
real_dir() { (cd "$1" 2>/dev/null && cd "$2" 2>/dev/null && pwd -P); }
if [[ "$hooks" == ".githooks" ]]; then
  hooks_dir="$root/.githooks"
# A worktree may point at the main checkout's hooks by full path. That's "on" too.
elif [[ -n "$hooks" ]] && main_hooks="$(real_dir "$(common_dir "$root")" ../.githooks)" &&
  [[ "$(real_dir "$root" "$hooks")" == "$main_hooks" ]]; then
  hooks_dir="$main_hooks"
fi
sha="$(git -C "$root" rev-parse -q --verify HEAD 2>/dev/null || true)"
[[ -n "$hooks_dir" ]] ||
  deny hooks-off "Push gate: the git hooks are off. Commits and pushes wait until the owner runs: git config core.hooksPath .githooks"
for name in pre-commit pre-push; do
  [[ -s "$hooks_dir/$name" && -x "$hooks_dir/$name" ]] ||   # git skips a hook that isn't executable
    deny hooks-off "Push gate: .githooks/$name is missing, empty or not executable. Restore it from git."
done
[[ "$rc" == 12 ]] && exit 0
[[ -n "$sha" ]] || deny error "Push gate: can't read HEAD; push blocked."
[[ -f "$(common_dir "$root")/confidence/passes/$sha" ]] && exit 0
deny no-pass "Push blocked: commit ${sha:0:7} has no pass. Follow the pre-push-qa skill (.agents/skills/pre-push-qa/SKILL.md), then record the pass."
