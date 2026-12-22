"""User-run release preparation. Never builds, polls, fetches or rewrites history."""

import argparse
from datetime import date
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
VERSION = "desktop/version.json"
PACKAGES = {"desktop/package.json", "desktop/package-lock.json"}
GENERATED = {VERSION, "CHANGELOG.md"}
STABLE = re.compile(r"v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)", re.ASCII)
EXCLUDED_DIRS = {
    ".git", ".kilo", ".kilocode", ".opencode", ".idea", ".vscode", ".vs",
    "node_modules", "build", "dist", "distribution", "artifacts", "coverage",
    "__pycache__", ".pytest_cache", ".mypy_cache", ".cache", ".native-scaffold",
    "debug", "release", "generated files", "obj", "bin", "tmp", "temp",
    ".credentials", "credential-store", ".secrets", ".ssh", ".venv", "venv",
}
EXCLUDED_SUFFIXES = {
    ".log", ".tmp", ".temp", ".bak", ".pyc", ".pfx", ".p12", ".pem", ".key",
    ".snk", ".jks", ".keystore", ".kdbx", ".user", ".suo", ".exe", ".dll",
    ".appx", ".msix", ".zip", ".binlog", ".tsbuildinfo", ".pdb", ".obj",
    ".map", ".nupkg", ".7z", ".code-workspace",
}
SECRET_PATTERNS = (
    re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----"),
    re.compile(rb"gh[pousr]_[A-Za-z0-9_]{20,}"),
    re.compile(rb"github_pat_[A-Za-z0-9_]{30,}"),
    re.compile(rb"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
    re.compile(rb"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(rb'''(?i)(?:access[_-]?token|refresh[_-]?token|password|secret)\s*[:=]\s*['"][A-Za-z0-9/+_=.-]{20,}['"]'''),
)
KEY_MATERIAL = re.compile(rb"(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{43}=(?![A-Za-z0-9+/=])")


class ReleaseError(Exception):
    pass


def run(*args, ok=(0,), binary=False):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_OPTIONAL_LOCKS": "0"}
    result = subprocess.run(args, cwd=ROOT, env=env, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, **({} if binary else {"encoding": "utf-8", "errors": "strict"}))
    if result.returncode not in ok:
        # Do not echo remote URLs, credentials, diffs or arbitrary command output.
        raise ReleaseError(f"{args[0]} failed (exit code {result.returncode}). Check repository state and permissions.")
    return result


def git(*args, ok=(0,)):
    return run("git", *args, ok=ok).stdout.rstrip("\n")


def version_tuple(tag):
    match = STABLE.fullmatch(tag)
    if not match or any(int(part) > 65535 for part in match.groups()):
        raise ReleaseError("The tag must be a valid stable version compatible with Windows package version limits.")
    return tuple(map(int, match.groups()))


def next_tag(latest, bump="patch", explicit=None):
    if explicit is not None:
        tag = "v" + explicit
    elif latest is None:
        tag = "v0.1.0"
    else:
        major, minor, patch = version_tuple(latest)
        tag = {"major": f"v{major + 1}.0.0", "minor": f"v{major}.{minor + 1}.0",
               "patch": f"v{major}.{minor}.{patch + 1}"}[bump]
    parts = version_tuple(tag)
    if latest and parts <= version_tuple(latest):
        raise ReleaseError("The new version must be newer than the latest published version.")
    if latest is None and tag != "v0.1.0":
        raise ReleaseError("The first release must be v0.1.0.")
    return tag


def release_path(path):
    parts = PurePosixPath(path).parts
    lowered = tuple(part.lower() for part in parts)
    if not parts or path.startswith("/") or ".." in parts or "\\" in path or any(ord(char) < 32 for char in path):
        return False
    name = lowered[-1]
    if any(part in EXCLUDED_DIRS for part in lowered):
        return False
    if lowered[:2] == ("desktop", "windows"):
        return False
    if (name in {"agents.md", "kilo.json", ".ds_store", "thumbs.db", "desktop.ini",
                 "credentials.json", "tokens.json", "session.json", "secrets.json",
                 ".npmrc", ".netrc", ".git-credentials", ".pypirc"}
            or name.startswith(".env")
            or re.fullmatch(r"(?:credentials|tokens|session|secrets)\.(?:json|txt|yaml|yml|toml|ini)", name)
            or name.endswith(("~", ".env")) or PurePosixPath(name).suffix in EXCLUDED_SUFFIXES):
        return False
    return (path in {"README.md", "CHANGELOG.md", "release.py", ".gitignore"}
            or parts[0] in {"desktop", "docs", "scripts", "tests", "installers", "assets", "licenses"}
            or parts[:2] == (".github", "workflows")
            or (len(parts) == 1 and name.startswith(("license", "notice"))))


def content(ref, path):
    if ref is None:
        file = ROOT / path
        if file.is_symlink():
            raise ReleaseError("Symbolic links are not allowed in release files.")
        return file.read_bytes() if file.is_file() else None
    result = run("git", "show", f"{ref}:{path}", ok=(0, 128), binary=True)
    return result.stdout if result.returncode == 0 else None


def normalized(path, data):
    if path in GENERATED:
        return None
    if path in PACKAGES and data is not None:
        value = json.loads(data)
        value.pop("version", None)
        if isinstance(value.get("packages", {}).get(""), dict):
            value["packages"][""].pop("version", None)
        return value
    return data


def meaningful(path, before, after):
    return release_path(path) and normalized(path, before) != normalized(path, after)


def changed_paths(base, head):
    if head is None:
        return []
    args = ("diff", "--name-only", "--no-renames", "-z", base, head) if base else ("ls-tree", "-r", "--name-only", "-z", head)
    return [path for path in git(*args).split("\0") if path]


def committed_changes(base, head):
    return [path for path in changed_paths(base, head)
            if release_path(path) and path not in GENERATED
            and meaningful(path, content(base, path) if base else None, content(head, path))]


def workspace_changes(head):
    entries = git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames").split("\0")
    status = {entry[3:]: entry[:2] for entry in entries if entry}
    changed = []
    for path, flags in status.items():
        if "U" in flags or flags in {"AA", "DD"}:
            raise ReleaseError("Resolve repository conflicts first.")
        if release_path(path) and flags[0] not in {" ", "?"} and flags[1] != " ":
            # Do not overwrite a user's partially staged version with git add.
            raise ReleaseError("A release file has both staged and unstaged changes. Reconcile its staging state manually first.")
        if release_path(path) and path not in GENERATED:
            if meaningful(path, content(head, path) if head else None, content(None, path)):
                changed.append(path)
    return status, changed


def read_json_version(path, ref=None):
    data = content(ref, path)
    if data is None:
        raise ReleaseError(f"Version file is unavailable: {path}")
    return json.loads(data.decode("utf-8-sig"))


def check_version(tag=None, ref=None):
    version = read_json_version(VERSION, ref)["version"]
    version_tuple("v" + version)
    if tag and tag != "v" + version:
        raise ReleaseError("The authoritative version does not match the release tag.")
    package = read_json_version("desktop/package.json", ref)
    if package.get("version") != version:
        raise ReleaseError("The package.json version does not match the authoritative version.")
    lock_exists = content(ref, "desktop/package-lock.json") is not None
    if lock_exists:
        lock = read_json_version("desktop/package-lock.json", ref)
        if lock.get("version") != version or lock.get("packages", {}).get("", {}).get("version") != version:
            raise ReleaseError("Lockfile versions do not match the authoritative version.")
    return version


def ancestor(older, newer):
    result = run("git", "merge-base", "--is-ancestor", older, newer, ok=(0, 1))
    return result.returncode == 0


def remote_state(head):
    url = git("remote", "get-url", "origin")
    match = re.fullmatch(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?", url)
    if not match:
        raise ReleaseError("The origin remote must be a GitHub repository URL without embedded credentials.")
    repository = match[1]
    refs = {}
    for line in git("ls-remote", "origin", "refs/heads/main", "refs/tags/*").splitlines():
        sha, ref = line.split("\t")
        refs[ref] = sha
    branch = refs.get("refs/heads/main")
    if branch:
        if not head:
            raise ReleaseError("The remote branch exists. Fetch its history manually first.")
        if run("git", "cat-file", "-e", f"{branch}^{{commit}}", ok=(0, 1, 128)).returncode:
            raise ReleaseError("Remote branch history is unavailable locally. Fetch it manually first.")
        if not ancestor(branch, head):
            raise ReleaseError("The remote branch is ahead or diverged. Resolve the branch state manually first.")
    elif any(ref.startswith("refs/tags/") for ref in refs):
        raise ReleaseError("Remote tags exist, but the main branch is unavailable.")
    pages = json.loads(run("gh", "api", "--method", "GET", "--paginate", "--slurp",
                          f"repos/{repository}/releases?per_page=100").stdout)
    published = []
    for page in pages:
        for release in page:
            tag = release.get("tag_name", "")
            if not release.get("draft") and not release.get("prerelease") and STABLE.fullmatch(tag):
                version_tuple(tag)
                if "refs/tags/" + tag not in refs:
                    raise ReleaseError("A public release tag was not found on the remote.")
                published.append(tag)
    return refs, max(published, key=version_tuple) if published else None


def validate_tag(tag, obj, head=None):
    if git("cat-file", "-t", obj) != "tag":
        raise ReleaseError("Release tags must be annotated. Lightweight tags are not accepted.")
    header, _, annotation = git("cat-file", "-p", obj).partition("\n\n")
    if f"tag {tag}" not in header.splitlines() or "type commit" not in header.splitlines():
        raise ReleaseError("The release tag structure or name is inconsistent.")
    commit = git("rev-parse", f"{obj}^{{commit}}")
    check_version(tag, commit)
    if head and commit != head:
        raise ReleaseError("The unfinished release tag does not point to the current HEAD. Automatic recovery is unsafe.")
    if head and annotation.strip() != f"SmartDNS {tag}":
        raise ReleaseError("The unfinished tag annotation does not match the release tool marker.")
    return commit


def release_marker(head):
    if not head:
        return None
    message = git("log", "-1", "--format=%B", head)
    markers = re.findall(r"^SmartDNS-Release: (v[^\s]+)$", message, re.MULTILINE)
    if len(markers) > 1:
        raise ReleaseError("The preparation commit contains multiple release markers.")
    return markers[0] if markers else None


def planned_files(paths, version):
    generated = {}
    for path in (VERSION, "desktop/package.json", "desktop/package-lock.json"):
        if path.endswith("package-lock.json") and not (ROOT / path).is_file():
            raise ReleaseError("Prepare the dependency lockfile using the manual Lockfile stage first.")
        data = read_json_version(path)
        data["version"] = version
        if path.endswith("package-lock.json"):
            if not isinstance(data.get("packages", {}).get(""), dict):
                raise ReleaseError("The lockfile must contain a root package entry.")
            data["packages"][""]["version"] = version
        generated[path] = (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    changelog = ROOT / "CHANGELOG.md"
    old = changelog.read_text(encoding="utf-8-sig") if changelog.exists() else "# Changelog\n"
    entry = f"## v{version} - {date.today().isoformat()}\n\n" + "\n".join(f"- Updated: `{path}`" for path in sorted(paths)) + "\n\n"
    if not re.search(rf"^## v{re.escape(version)}(?:\s|$)", old, re.MULTILINE):
        first, _, rest = old.partition("\n")
        generated["CHANGELOG.md"] = (first + "\n\n" + entry + rest.lstrip("\n")).encode("utf-8")
    return {path: data for path, data in generated.items() if content(None, path) != data}


def commit_message(paths, tag):
    if any(path in {'release.py', '.github/workflows/release.yml'} for path in paths):
        return f'feat(release): prepare signed Windows distribution for {tag}'
    if any('Authentication' in path or 'Subscription' in path for path in paths):
        return f'feat(account): update login and subscription management for {tag}'
    if any(path.startswith('desktop/') for path in paths):
        return f'feat(desktop): update native Windows application for {tag}'
    if all(path.endswith('.md') for path in paths):
        return f'docs: update release guidance for {tag}'
    return f'chore(release): prepare validated source changes for {tag}'


def diff_summary(paths, status, head):
    added = sum(status.get(path, '').startswith(('A', '?')) for path in paths)
    deleted = sum('D' in status.get(path, '') for path in paths)
    modified = len(paths) - added - deleted
    insertions = deletions = 0
    if head and paths:
        for line in git('diff', '--no-ext-diff', '--no-renames', '--numstat', head, '--', *paths).splitlines():
            fields = line.split('\t', 2)
            if len(fields) == 3 and fields[0].isdigit() and fields[1].isdigit():
                insertions += int(fields[0]); deletions += int(fields[1])
    return f'Source paths: {added} added, {modified} modified/unreleased, {deleted} deleted. Tracked working diff: +{insertions}/-{deletions} lines.'


def validate_distribution():
    config = read_json_version('desktop/config.json')
    if config.get('releaseChannel') != 'stable':
        raise ReleaseError('Configure the stable channel in desktop/config.json before release.')
    if config.get('distributionMode') != 'signed':
        raise ReleaseError('Public releases require signed distribution mode. Use --dev for unsigned Actions artifacts without release tags.')
    # Signing prerequisites belong to CI packaging, not local Git preparation.
    # Never fabricate a publisher or relax the workflow's signature checks.


def validate_files(paths):
    for path in paths:
        if not release_path(path):
            raise ReleaseError("The file is outside the permitted release scope.")
        file = ROOT / path
        if file.is_symlink() or not file.resolve().is_relative_to(ROOT) or (file.exists() and not file.is_file()):
            raise ReleaseError("Only regular files within the repository or file deletions are accepted for release.")
        if file.exists() and file.stat().st_size > 20 * 1024 * 1024:
            raise ReleaseError("The release source file exceeds the size limit.")
        if file.is_file() and file.suffix.lower() == ".json":
            json.loads(file.read_text(encoding="utf-8-sig"))
        data = content(None, path)
        if data is not None:
            validate_secret_content(path, data)
            if path in FONT_PATHS:
                validate_font_license()
    if paths:
        git("diff", "--check", "--", *paths)
        git("diff", "--cached", "--check", "--", *paths)


FONT_PATHS = {f'desktop/assets/fonts/Vazirmatn-{weight}.ttf'
              for weight in ('Regular', 'Medium', 'SemiBold', 'Bold')}
FONT_LICENSE = 'desktop/assets/fonts/OFL.txt'


def validate_font_license(ref=None):
    license_data = content(ref, FONT_LICENSE)
    if (license_data is None or b'Vazirmatn Project Authors' not in license_data
            or b'SIL OPEN FONT LICENSE Version 1.1' not in license_data):
        raise ReleaseError('Bundled Vazirmatn fonts require their original desktop/assets/fonts/OFL.txt license.')


def validate_truetype(path, data):
    # Structural validation is not a claim of upstream authenticity or font safety.
    if len(data) < 12 or data[:4] != b'\x00\x01\x00\x00':
        raise ReleaseError(f'Expected a static TrueType font: {path}')
    count = int.from_bytes(data[4:6], 'big')
    directory_end = 12 + count * 16
    if not 1 <= count <= 256 or directory_end > len(data):
        raise ReleaseError(f'Invalid TrueType table directory: {path}')
    tables = set()
    for index in range(count):
        entry = data[12 + index * 16:28 + index * 16]
        tag = entry[:4]
        offset = int.from_bytes(entry[8:12], 'big')
        length = int.from_bytes(entry[12:16], 'big')
        if tag in tables or offset < directory_end or offset > len(data) or length > len(data) - offset:
            raise ReleaseError(f'Invalid TrueType table bounds: {path}')
        tables.add(tag)
    if not {b'head', b'maxp', b'cmap', b'name', b'glyf', b'loca'}.issubset(tables) or b'fvar' in tables:
        raise ReleaseError(f'Expected a static TrueType outline font with required tables: {path}')


def validate_secret_content(path, data):
    name = PurePosixPath(path).name.lower()
    if (name.startswith('.env') or name in {'id_rsa', 'id_ed25519', '.git-credentials', '.netrc', '.npmrc', '.pypirc',
                                         'credentials.json', 'tokens.json', 'session.json', 'secrets.json'}
            or PurePosixPath(name).suffix in {'.pfx', '.p12', '.pem', '.key', '.snk', '.jks', '.keystore', '.kdbx'}):
        raise ReleaseError(f"Credential-bearing paths must not be pushed: {path}")
    if len(data) > 20 * 1024 * 1024:
        raise ReleaseError(f"The file is too large for automatic review: {path}")
    patterns = SECRET_PATTERNS if path.endswith('package-lock.json') else (*SECRET_PATTERNS, KEY_MATERIAL)
    if any(pattern.search(data) for pattern in patterns):
        raise ReleaseError(f"Potential credentials or key material found in {path}; contents were not displayed.")
    if path in FONT_PATHS:
        validate_truetype(path, data)
        return
    images = {'.png': b'\x89PNG\r\n\x1a\n', '.jpg': b'\xff\xd8', '.jpeg': b'\xff\xd8', '.ico': b'\x00\x00\x01\x00'}
    signature = images.get(PurePosixPath(name).suffix)
    if signature and data.startswith(signature):
        return
    try:
        data.decode('utf-8-sig')
    except UnicodeDecodeError as error:
        raise ReleaseError(f"Unreviewed binary files must not be pushed: {path}") from error
    if b'\x00' in data:
        raise ReleaseError(f"Unreviewed binary content: {path}")


def validate_outgoing(head, refs):
    if not head:
        return
    branch = refs.get('refs/heads/main')
    commits = git('rev-list', f'{branch}..{head}' if branch else head).splitlines()
    inspected = set()
    for commit in commits:
        for entry in git('ls-tree', '-r', '-z', commit).split('\0'):
            if not entry:
                continue
            metadata, path = entry.split('\t', 1)
            mode, kind, blob = metadata.split()
            if mode not in {'100644', '100755'} or kind != 'blob':
                raise ReleaseError('Links or submodules in outgoing history require manual review.')
            # Check names even when a blob was already inspected at another path.
            if (path, blob) not in inspected:
                data = run('git', 'cat-file', 'blob', blob, binary=True).stdout
                validate_secret_content(path, data)
                if path in FONT_PATHS:
                    validate_font_license(commit)
                inspected.add((path, blob))


def scan_repository():
    paths = set(filter(None, git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0')))
    staged = set(filter(None, git('ls-files', '--cached', '-z').split('\0')))
    for path in paths:
        data = content(None, path)
        if data is not None:
            validate_secret_content(path, data)
            if path in FONT_PATHS:
                validate_font_license()
        if path in staged:
            data = content('', path)
            if data is not None:
                validate_secret_content(path, data)
                if path in FONT_PATHS:
                    validate_font_license('')
    print('Working-tree and staged contents inspected. This scan does not replace a manual security review.')


def print_urls(tag):
    url = git('remote', 'get-url', 'origin')
    match = re.fullmatch(r'(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?', url)
    if not match:
        raise ReleaseError('The remote URL is invalid for displaying release links.')
    print(f'https://github.com/{match[1]}/actions/workflows/release.yml')
    print(f'https://github.com/{match[1]}/releases/tag/{tag}')


def prepare_development(dry_run=False, message_override=None):
    """Push reviewed main source and dispatch an unsigned build, without a release."""
    if Path(git('rev-parse', '--show-toplevel')).resolve() != ROOT:
        raise ReleaseError('The script must be located at the Git repository root.')
    if git('rev-parse', '--is-shallow-repository') != 'false':
        raise ReleaseError('Complete repository history is required.')
    if git('symbolic-ref', '--quiet', '--short', 'HEAD') != 'main':
        raise ReleaseError('Unsigned development builds must use main.')
    for operation in ('MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'):
        state = Path(git('rev-parse', '--git-path', operation))
        if (state if state.is_absolute() else ROOT / state).exists():
            raise ReleaseError('Finish the active Git operation manually first.')
    head = git('rev-parse', '--verify', 'HEAD')
    config = read_json_version('desktop/config.json')
    if config.get('distributionMode') != 'unsigned-artifact':
        raise ReleaseError('--dev requires explicit unsigned-artifact distribution mode.')
    check_version()
    if content(None, 'desktop/package-lock.json') is None:
        raise ReleaseError('Prepare the dependency lockfile using the manual Lockfile stage first.')
    refs, latest = remote_state(head)
    status, _ = workspace_changes(head)
    selected = sorted(path for path in status if release_path(path))
    if any(flags[0] not in {' ', '?'} and path not in selected for path, flags in status.items()):
        raise ReleaseError('Unrelated staged files exist. Unstage them manually first.')
    snapshot = {path: content(None, path) for path in selected}
    validate_files(selected)
    validate_outgoing(head, refs)
    message = message_override or 'chore(desktop): prepare unsigned development build'
    if not message.strip() or len(message) > 120 or any(ord(char) < 32 for char in message):
        raise ReleaseError('The commit message must be one nonempty line of at most 120 characters.')
    validate_secret_content('commit-message.txt', message.encode('utf-8'))
    url = git('remote', 'get-url', 'origin')
    match = re.fullmatch(r'(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?', url)
    if not match:
        raise ReleaseError('The origin must be a GitHub URL without embedded credentials.')
    repository = match[1]
    if dry_run:
        print(json.dumps({'Mode': 'unsigned development build', 'Changed files': selected,
                          'Commit message': message if selected else None,
                          'Latest published version': latest, 'Version changes': False,
                          'Tag changes': False, 'Workflow': 'release.yml', 'Ref': 'main'}, indent=2))
        return
    if (git('rev-parse', 'HEAD') != head or git('symbolic-ref', '--short', 'HEAD') != 'main'
            or workspace_changes(head)[0] != status
            or any(content(None, path) != data for path, data in snapshot.items())
            or remote_state(head) != (refs, latest)):
        raise ReleaseError('Repository state changed during inspection; nothing was committed or pushed.')
    if selected:
        git('add', '--', *selected)
        staged = set(filter(None, git('diff', '--cached', '--name-only', '-z').split('\0')))
        if staged != set(selected):
            raise ReleaseError('The index differs from the reviewed development commit plan.')
        for path in staged:
            data = content('', path)
            reviewed = snapshot[path]
            if data != reviewed and (data is None or reviewed is None or data.replace(b'\r\n', b'\n') != reviewed.replace(b'\r\n', b'\n')):
                raise ReleaseError('Staged contents differ from reviewed files. Inspect line-ending/filter changes manually.')
            if data is not None:
                validate_secret_content(path, data)
                if path in FONT_PATHS:
                    validate_font_license('')
        git('commit', '-m', message)
    intended = git('rev-parse', 'HEAD')
    if any(release_path(path) for path in workspace_changes(intended)[0]):
        raise ReleaseError('Source changed during commit. Review changes before retrying --dev.')
    check_version(ref=intended)
    if read_json_version('desktop/config.json', intended).get('distributionMode') != 'unsigned-artifact':
        raise ReleaseError('The committed source no longer selects unsigned-artifact mode.')
    validate_outgoing(intended, refs)
    # Push only main. Pending release tags are neither resumed, changed nor pushed.
    git('push', '--atomic', 'origin', 'HEAD:refs/heads/main')
    current_refs, _ = remote_state(intended)
    if current_refs.get('refs/heads/main') != intended:
        raise ReleaseError('Remote main changed after push. No development build was dispatched.')
    run('gh', 'workflow', 'run', 'release.yml', '--repo', repository, '--ref', 'main')
    print('Unsigned development build requested. No version or tag was created/changed. CI success is not confirmed.')
    print(f'https://github.com/{repository}/actions/workflows/release.yml')


def prepare(dry_run=False, bump="patch", explicit=None, message_override=None, resume_only=False):
    if Path(git("rev-parse", "--show-toplevel")).resolve() != ROOT:
        raise ReleaseError("The script must be located at the root of this Git repository.")
    if git("rev-parse", "--is-shallow-repository") != "false":
        raise ReleaseError("Complete repository history is required for releases.")
    if git("symbolic-ref", "--quiet", "--short", "HEAD") != "main":
        raise ReleaseError("Releases are only allowed from the main branch.")
    for operation in ('MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'):
        state = Path(git('rev-parse', '--git-path', operation))
        if (state if state.is_absolute() else ROOT / state).exists():
            raise ReleaseError('Finish the active merge, rebase, cherry-pick or revert operation manually first.')
    head_result = run("git", "rev-parse", "--verify", "HEAD", ok=(0, 128))
    head = head_result.stdout.strip() if head_result.returncode == 0 else None
    status, working = workspace_changes(head)
    snapshot = {path: content(None, path) for path in set(status) | GENERATED | PACKAGES if release_path(path)}
    refs, latest = remote_state(head)
    local = {}
    for line in git("for-each-ref", "--format=%(refname:strip=2) %(objectname)", "refs/tags").splitlines():
        tag, sha = line.split(" ")
        if STABLE.fullmatch(tag):
            version_tuple(tag)
            local[tag] = sha
            if refs.get("refs/tags/" + tag, sha) != sha:
                raise ReleaseError("A local tag conflicts with the remote tag.")
    stable_remote = {ref[len("refs/tags/"):]: sha for ref, sha in refs.items()
                     if ref.startswith("refs/tags/") and STABLE.fullmatch(ref[len("refs/tags/"):])}
    base = None
    if latest:
        base = validate_tag(latest, stable_remote[latest])
        if not head or not ancestor(base, head):
            raise ReleaseError("The latest release is not an ancestor of HEAD.")
    pending = sorted((tag for tag in set(local) | set(stable_remote)
                      if latest is None or version_tuple(tag) > version_tuple(latest)), key=version_tuple)
    if len(pending) > 1:
        raise ReleaseError("Multiple unfinished release tags were found. Manual review is required.")
    committed = committed_changes(base, head)
    all_changes = sorted(set(working) | set(committed))
    marker = release_marker(head)
    resume = bool(pending) or bool(marker and (latest is None or version_tuple(marker) > version_tuple(latest)))
    pushed = False
    if pending:
        tag = pending[0]
        obj = local.get(tag) or stable_remote[tag]
        validate_tag(tag, obj, head)
        if not head or not committed:
            raise ReleaseError("The unfinished tag does not belong to a valid release commit with meaningful changes.")
        pushed = tag in stable_remote
    elif resume:
        tag = marker
        version_tuple(tag)
        check_version(tag, head)
        if not committed:
            raise ReleaseError("A preparation commit without meaningful changes cannot be resumed.")
    else:
        tag = next_tag(latest, bump, explicit) if all_changes else (latest or 'v0.1.0')
    if resume and (latest is None and tag != 'v0.1.0' or latest and version_tuple(tag) <= version_tuple(latest)):
        raise ReleaseError("The resumed version is not a valid successor to the latest release.")
    if resume and (explicit or bump != 'patch' or message_override):
        raise ReleaseError('Recovery must preserve the existing version and commit message.')
    if resume_only and not resume:
        raise ReleaseError('No unfinished release commit or tag is available to resume.')
    if resume:
        notes = content(head, "CHANGELOG.md")
        if (content(head, "desktop/package-lock.json") is None or notes is None
                or not re.search(rf"^## {re.escape(tag)}(?:\s|$)", notes.decode("utf-8-sig"), re.MULTILINE)):
            raise ReleaseError("Preparation metadata or changelog entries are incomplete for recovery.")
    if resume and status:
        raise ReleaseError("The working tree must be completely clean to resume a release.")
    required = bool(all_changes) or resume
    message = git("log", "-1", "--format=%s", head) if resume else (message_override or commit_message(all_changes, tag))
    if not message.strip() or len(message) > 120 or any(ord(char) < 32 for char in message):
        raise ReleaseError('The commit message must be a single nonempty line of at most 120 characters.')
    if dry_run:
        print(json.dumps({"Uncommitted changes": working, "Committed changes": committed,
                          "Relevant file status": {path: flags for path, flags in status.items() if release_path(path)},
                          "Latest published version": latest, "Proposed version": tag if required else latest,
                          "Proposed commit message": message if required else None,
                          "Release required": required and not pushed, "Recovery required": resume and not pushed,
                          "Pushed tag awaiting publication": pushed}, ensure_ascii=False, indent=2))
    if not required:
        if not dry_run:
            print("No changes detected. Release skipped.")
        return
    if pushed:
        if not dry_run:
            print("The tag has already been pushed. No new release was created. Check publication status manually.")
            print_urls(tag)
        return
    validate_outgoing(head, refs)
    validate_secret_content('commit-message.txt', message.encode('utf-8'))
    validate_distribution()
    summary = diff_summary(all_changes, status, head) if not resume else ''
    if not resume:
        excluded_staged = [path for path, flags in status.items() if flags[0] not in {" ", "?"}
                           and path not in set(working) | GENERATED | PACKAGES]
        if excluded_staged:
            raise ReleaseError("Unrelated staged files exist. Unstage them manually first.")
        # Validate before calculating file contents, and before any write or ref change.
        validate_files(all_changes)
        updates = planned_files(all_changes, tag[1:])
        selected = sorted(set(working) | set(updates) | {path for path in status if path in GENERATED | PACKAGES})
        validate_files(selected)
    else:
        updates, selected = {}, []
    if dry_run:
        return
    # Recheck branch and remote refs immediately before writing; never fetch or force.
    current_head = run("git", "rev-parse", "--verify", "HEAD", ok=(0, 128)).stdout.strip() or None
    if (current_head != head or git("symbolic-ref", "--quiet", "--short", "HEAD") != "main"
            or workspace_changes(head)[0] != status
            or any(content(None, path) != data for path, data in snapshot.items())
            or remote_state(head) != (refs, latest)):
        raise ReleaseError("Repository state changed during inspection. No automatic release was performed.")
    for path, data in updates.items():
        (ROOT / path).write_bytes(data)
    if selected:
        git("add", "--", *selected)
        staged = set(filter(None, git("diff", "--cached", "--name-only", "-z").split("\0")))
        if not staged.issubset(selected):
            raise ReleaseError("Staged files outside the release plan were found. No commit was created.")
        for path in staged:
            data = content('', path)
            if data is not None:
                validate_secret_content(path, data)
                if path in FONT_PATHS:
                    validate_font_license('')
        if run("git", "diff", "--cached", "--quiet", ok=(0, 1)).returncode:
            git("commit", "-m", message, "-m", f"SmartDNS-Release: {tag}\n\n{summary}")
    check_version(tag)
    intended = git("rev-parse", "HEAD")
    if workspace_changes(intended)[1]:
        raise ReleaseError("Uncommitted release changes remain after the commit. No tag was created or pushed.")
    validate_outgoing(intended, refs)
    if tag not in local:
        git("tag", "-a", tag, intended, "-m", f"SmartDNS {tag}")
    validate_tag(tag, git("rev-parse", "refs/tags/" + tag), intended)
    # Explicit refspecs prevent pushing unrelated tags; server must support atomic push.
    git("push", "--atomic", "origin", "HEAD:refs/heads/main", f"refs/tags/{tag}:refs/tags/{tag}")
    print(f"Release {tag} pushed. Builds and packaging run exclusively in GitHub Actions.")
    print_urls(tag)


def main():
    parser = argparse.ArgumentParser(description="Prepare releases without local builds")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true", help="Show the release decision without changing files or refs")
    group.add_argument("--check-version", action="store_true", help="Check version consistency in CI")
    group.add_argument('--scan-only', action='store_true', help='Inspect file contents before the first commit')
    versions = parser.add_mutually_exclusive_group()
    for bump in ('patch', 'minor', 'major'):
        versions.add_argument('--' + bump, action='store_const', const=bump, dest='bump')
    versions.add_argument('--version', help='New stable version without the v prefix')
    parser.add_argument('--message', help='Explicit single-line commit message')
    parser.add_argument('--resume', action='store_true', help='Resume an unfinished release without creating a new version')
    parser.add_argument('--dev', action='store_true', help='Commit/push reviewed main changes and request an unsigned artifact build without changing release tags or versions')
    parser.add_argument("--tag", help="Expected stable tag for version checks")
    args = parser.parse_args()
    try:
        if args.tag and not args.check_version:
            raise ReleaseError("--tag is only allowed with --check-version.")
        if args.dev and (args.check_version or args.scan_only or args.resume or args.bump or args.version):
            raise ReleaseError('--dev cannot be combined with release/version/recovery options.')
        if args.dev:
            prepare_development(args.dry_run, args.message)
        elif args.check_version:
            check_version(args.tag)
        elif args.scan_only:
            scan_repository()
        else:
            prepare(args.dry_run, args.bump or 'patch', args.version, args.message, args.resume)
    except ReleaseError as error:
        print(f"Release stopped: {error}", file=sys.stderr)
        return 1
    except (OSError, ValueError, KeyError, TypeError):
        print("Release stopped: Unable to read a file, run a tool or parse valid metadata. Check inputs and permissions.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
