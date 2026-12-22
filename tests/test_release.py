"""Release policy tests. CI only; all command execution is mocked."""

from contextlib import ExitStack, redirect_stdout
import io
import json
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import release


class ChangePolicyTests(unittest.TestCase):
    def test_release_scope(self):
        for path in ["desktop/src/App.tsx", "desktop/src/services/credentials.ts", "desktop/config.json", "desktop/package-lock.json",
                     "docs/guide.md", "README.md", "scripts/ci.ps1", "release.py",
                     ".github/workflows/release.yml", "installers/setup.wxs", "assets/LICENSE"]:
            with self.subTest(path=path):
                self.assertTrue(release.release_path(path))

    def test_local_and_generated_files_excluded_even_if_tracked(self):
        for path in ["AGENTS.md", ".kilo/agent-manager.json", "desktop/.vscode/settings.json",
                     "desktop/node_modules/foo/index.js", "desktop/windows/app.cpp",
                     "desktop/build/output.json", "desktop/artifacts/update.json",
                     "desktop/.env.local", "desktop/secret.key", "desktop/credentials.json",
                     "desktop/output.log", "desktop/Thumbs.db", "desktop/kilo.json"]:
            with self.subTest(path=path):
                self.assertFalse(release.release_path(path))

    def test_generated_versions_do_not_trigger_release(self):
        self.assertFalse(release.meaningful(release.VERSION, b'old', b'new'))
        self.assertFalse(release.meaningful("CHANGELOG.md", b'old', b'new'))
        before = {"version": "0.1.0", "dependencies": {"react": "18.3.1"}}
        after = {**before, "version": "0.1.1"}
        self.assertFalse(release.meaningful("desktop/package.json", json.dumps(before), json.dumps(after)))
        after["dependencies"] = {"react": "changed"}
        self.assertTrue(release.meaningful("desktop/package.json", json.dumps(before), json.dumps(after)))

    def test_lock_root_version_is_generated_but_dependencies_are_not(self):
        before = {"version": "0.1.0", "packages": {"": {"version": "0.1.0"}, "node_modules/x": {"version": "1.0.0"}}}
        after = json.loads(json.dumps(before))
        after["version"] = after["packages"][""]["version"] = "0.1.1"
        self.assertFalse(release.meaningful("desktop/package-lock.json", json.dumps(before), json.dumps(after)))
        after["packages"]["node_modules/x"]["version"] = "1.0.1"
        self.assertTrue(release.meaningful("desktop/package-lock.json", json.dumps(before), json.dumps(after)))

    def test_exact_stable_versions(self):
        self.assertEqual(release.version_tuple("v0.1.0"), (0, 1, 0))
        for tag in ["v01.2.3", "v1.2.3-rc.1", "v1.2.3.4", "v1.2.3\n", "v65536.0.0", "v۱.۲.۳"]:
            with self.subTest(tag=tag), self.assertRaises(release.ReleaseError):
                release.version_tuple(tag)

    def test_staged_unstaged_untracked_and_deleted_paths(self):
        status = "M  desktop/a.ts\0 M desktop/b.ts\0?? desktop/c.ts\0 D desktop/d.ts\0?? .kilo/local.json\0"
        with patch.object(release, "git", return_value=status), patch.object(release, "content", side_effect=lambda ref, path: b"old" if ref else (None if path.endswith("d.ts") else b"new")):
            entries, changes = release.workspace_changes("head")
        self.assertEqual(len(entries), 5)
        self.assertEqual(set(changes), {"desktop/a.ts", "desktop/b.ts", "desktop/c.ts", "desktop/d.ts"})

    def test_conflicts_stop(self):
        with patch.object(release, "git", return_value="UU desktop/a.ts\0"), self.assertRaises(release.ReleaseError):
            release.workspace_changes("head")

    def test_partially_staged_work_is_not_overwritten(self):
        with patch.object(release, "git", return_value="MM desktop/a.ts\0"), self.assertRaises(release.ReleaseError):
            release.workspace_changes("head")

    def test_generated_changelog_is_english(self):
        def metadata(path):
            value = {"version": "0.1.0"}
            if path.endswith("package-lock.json"):
                value["packages"] = {"": {"version": "0.1.0"}}
            return value

        with patch.object(release, "read_json_version", side_effect=metadata), patch.object(release.Path, "is_file", return_value=True), patch.object(release.Path, "exists", return_value=False), patch.object(release, "content", return_value=None):
            updates = release.planned_files(["desktop/src/App.tsx"], "0.1.1")
        changelog = updates["CHANGELOG.md"].decode("utf-8")
        self.assertTrue(changelog.startswith("# Changelog\n"))
        self.assertIn("- Updated: `desktop/src/App.tsx`", changelog)
        self.assertNotRegex(changelog, r"[\u0600-\u06ff]")


class DecisionTests(unittest.TestCase):
    def scenario(self, *, working=(), committed=(), local_tag=None, marker=None,
                 latest="v0.1.0", dry_run=False, remote_tag=False, status=None, updates=None):
        calls = []
        state = status if status is not None else {path: " M" for path in working}
        refs = {"refs/tags/" + latest: "published"} if latest else {}
        if remote_tag:
            refs["refs/tags/" + local_tag] = "pending"

        def fake_git(*args, **kwargs):
            calls.append(args)
            if args[:2] == ("rev-parse", "--show-toplevel"):
                return str(release.ROOT)
            if args[:2] == ("rev-parse", "--is-shallow-repository"):
                return "false"
            if args[0] == "symbolic-ref":
                return "main"
            if args[0] == "for-each-ref":
                return f"{local_tag} pending" if local_tag else ""
            if args[:3] == ("diff", "--cached", "--name-only"):
                return "\0".join(working)
            if args[0] == "rev-parse":
                return "head"
            if args[0] == "log":
                return "release preparation"
            return ""

        output = io.StringIO()
        with ExitStack() as stack:
            stack.enter_context(patch.object(release, "git", side_effect=fake_git))
            stack.enter_context(patch.object(release, "run", side_effect=lambda *a, **k: SimpleNamespace(stdout="head\n", returncode=1 if a[:4] == ("git", "diff", "--cached", "--quiet") else 0)))
            # After the mocked commit no release-worthy work remains.
            checks = Mock(side_effect=[(state, list(working)), (state, list(working)), ({}, [])])
            stack.enter_context(patch.object(release, "workspace_changes", checks))
            stack.enter_context(patch.object(release, "content", side_effect=lambda ref, path: b"## v0.1.1\n" if path == "CHANGELOG.md" else b"source"))
            stack.enter_context(patch.object(release, "remote_state", return_value=(refs, latest)))
            stack.enter_context(patch.object(release, "validate_tag", return_value="base"))
            stack.enter_context(patch.object(release, "ancestor", return_value=True))
            stack.enter_context(patch.object(release, "committed_changes", return_value=list(committed)))
            stack.enter_context(patch.object(release, "release_marker", return_value=marker))
            planned = stack.enter_context(patch.object(release, "planned_files", return_value=updates or {}))
            stack.enter_context(patch.object(release, "validate_files"))
            stack.enter_context(patch.object(release, "validate_outgoing"))
            stack.enter_context(patch.object(release, "validate_distribution"))
            stack.enter_context(patch.object(release, "print_urls"))
            stack.enter_context(patch.object(release, "check_version"))
            stack.enter_context(redirect_stdout(output))
            release.prepare(dry_run)
        return calls, output.getvalue(), planned

    def test_no_changes_exact_output_no_mutation(self):
        calls, output, planned = self.scenario()
        self.assertEqual(output, "No changes detected. Release skipped.\n")
        planned.assert_not_called()
        self.assertFalse(any(call[0] in {"add", "commit", "tag", "push"} for call in calls))

    def test_uncommitted_changes_commit_annotate_and_atomic_push(self):
        calls, _, _ = self.scenario(working=["desktop/src/a.ts"])
        self.assertTrue(any(call[0] == "commit" for call in calls))
        self.assertIn(("tag", "-a", "v0.1.1", "head", "-m", "SmartDNS v0.1.1"), calls)
        self.assertIn(("push", "--atomic", "origin", "HEAD:refs/heads/main", "refs/tags/v0.1.1:refs/tags/v0.1.1"), calls)

    def test_clean_unreleased_commits_not_skipped(self):
        calls, _, planned = self.scenario(committed=["desktop/src/a.ts"])
        planned.assert_called_once()
        self.assertTrue(any(call[0] == "push" for call in calls))
        self.assertFalse(any(call[0] == "commit" for call in calls))

    def test_valid_unpushed_tag_resumes_without_new_tag(self):
        calls, _, planned = self.scenario(committed=["desktop/src/a.ts"], local_tag="v0.1.1", marker="v0.1.1")
        planned.assert_not_called()
        self.assertTrue(any(call[0] == "push" for call in calls))
        self.assertFalse(any(call[0] in {"commit", "tag"} for call in calls))

    def test_preparation_commit_resumes_same_version(self):
        calls, _, planned = self.scenario(committed=["desktop/src/a.ts"], marker="v0.1.1")
        planned.assert_not_called()
        self.assertTrue(any(call[:3] == ("tag", "-a", "v0.1.1") for call in calls))

    def test_pushed_tag_awaiting_publication_does_not_duplicate(self):
        calls, _, planned = self.scenario(committed=["desktop/src/a.ts"], local_tag="v0.1.1", marker="v0.1.1", remote_tag=True)
        planned.assert_not_called()
        self.assertFalse(any(call[0] in {"add", "commit", "tag", "push"} for call in calls))

    def test_empty_first_release_skips(self):
        calls, output, _ = self.scenario(latest=None)
        self.assertEqual(output, "No changes detected. Release skipped.\n")
        self.assertFalse(any(call[0] == "push" for call in calls))

    def test_no_change_skip_does_not_require_incrementable_version(self):
        _, output, _ = self.scenario(latest="v65535.65535.65535")
        self.assertEqual(output, "No changes detected. Release skipped.\n")

    def test_first_release_version_and_dry_run_are_read_only(self):
        with patch.object(release.Path, "write_bytes") as write:
            calls, output, _ = self.scenario(working=["desktop/src/a.ts"], latest=None, dry_run=True, updates={release.VERSION: b'new version'})
            write.assert_not_called()
        self.assertIn('"v0.1.0"', output)
        self.assertFalse(any(call[0] in {"add", "commit", "tag", "push"} for call in calls))

    def test_unrelated_staged_files_stop_before_preparing_versions(self):
        with self.assertRaises(release.ReleaseError):
            self.scenario(working=["desktop/src/a.ts"], status={"desktop/src/a.ts": " M", ".kilo/local.json": "A "})

    def test_dirty_recovery_stops(self):
        with self.assertRaises(release.ReleaseError):
            self.scenario(working=["desktop/src/a.ts"], committed=["desktop/src/b.ts"], local_tag="v0.1.1")


class DevelopmentBuildTests(unittest.TestCase):
    def scenario(self, *, dry_run=False, mode='unsigned-artifact', unrelated=False, dispatch_fails=False):
        calls = []
        source = 'desktop/src/screens/PeersScreen.tsx'
        state = {source: ' M'}
        if unrelated:
            state['.kilo/local.json'] = 'A '

        def fake_git(*args, **kwargs):
            calls.append(('git', *args))
            if args[:2] == ('rev-parse', '--show-toplevel'):
                return str(release.ROOT)
            if args[:2] == ('rev-parse', '--is-shallow-repository'):
                return 'false'
            if args[:2] == ('rev-parse', '--git-path'):
                return str(release.ROOT / '.test-no-active-git-operation' / args[2])
            if args[0] == 'symbolic-ref':
                return 'main'
            if args[0] == 'rev-parse':
                return 'head'
            if args[0] == 'remote':
                return 'https://github.com/example/SmartDNS.git'
            if args[:3] == ('diff', '--cached', '--name-only'):
                return source
            return ''

        def fake_run(*args, **kwargs):
            calls.append(args)
            if dispatch_fails:
                raise release.ReleaseError('Workflow dispatch failed; pushed source remains recoverable.')
            return SimpleNamespace(returncode=0, stdout='')

        with ExitStack() as stack:
            stack.enter_context(patch.object(release, 'git', side_effect=fake_git))
            stack.enter_context(patch.object(release, 'run', side_effect=fake_run))
            stack.enter_context(patch.object(release, 'read_json_version', return_value={'distributionMode': mode}))
            stack.enter_context(patch.object(release, 'check_version'))
            stack.enter_context(patch.object(release, 'remote_state', return_value=({'refs/heads/main': 'head', 'refs/tags/v0.1.0': 'pending-tag'}, None)))
            stack.enter_context(patch.object(release, 'workspace_changes', side_effect=[(state, [source]), (state, [source]), ({}, [])]))
            stack.enter_context(patch.object(release, 'content', return_value=b'source'))
            stack.enter_context(patch.object(release, 'validate_files'))
            stack.enter_context(patch.object(release, 'validate_outgoing'))
            stack.enter_context(patch.object(release.Path, 'write_bytes', side_effect=AssertionError('Must not change version metadata')))
            stack.enter_context(redirect_stdout(io.StringIO()))
            if unrelated or mode != 'unsigned-artifact' or dispatch_fails:
                with self.assertRaises(release.ReleaseError):
                    release.prepare_development(dry_run)
            else:
                release.prepare_development(dry_run)
        return calls

    def test_pending_release_does_not_block_explicit_development_build(self):
        calls = self.scenario()
        self.assertIn(('git', 'add', '--', 'desktop/src/screens/PeersScreen.tsx'), calls)
        self.assertTrue(any(call[:2] == ('git', 'commit') for call in calls))
        self.assertIn(('git', 'push', '--atomic', 'origin', 'HEAD:refs/heads/main'), calls)
        self.assertIn(('gh', 'workflow', 'run', 'release.yml', '--repo', 'example/SmartDNS', '--ref', 'main'), calls)
        self.assertFalse(any(call[:2] == ('git', 'tag') for call in calls))

    def test_dry_run_never_commits_pushes_or_dispatches(self):
        calls = self.scenario(dry_run=True)
        self.assertFalse(any(call[0] == 'gh' or call[:2] in {('git', 'add'), ('git', 'commit'), ('git', 'push'), ('git', 'tag')} for call in calls))

    def test_unrelated_staging_and_signed_mode_stop_before_mutation(self):
        for calls in (self.scenario(unrelated=True), self.scenario(mode='signed')):
            self.assertFalse(any(call[0] == 'gh' or call[:2] in {('git', 'add'), ('git', 'commit'), ('git', 'push')} for call in calls))

    def test_dispatch_failure_does_not_reset_or_retag(self):
        calls = self.scenario(dispatch_fails=True)
        self.assertIn(('git', 'push', '--atomic', 'origin', 'HEAD:refs/heads/main'), calls)
        self.assertFalse(any(call[:2] in {('git', 'reset'), ('git', 'tag')} for call in calls))


class RemoteSafetyTests(unittest.TestCase):
    def test_remote_ahead_or_diverged_stops(self):
        def fake_git(*args):
            if args[0] == "remote":
                return "https://github.com/example/SmartDNS.git"
            return "remote-head\trefs/heads/main"
        with patch.object(release, "git", side_effect=fake_git), patch.object(release, "run", return_value=SimpleNamespace(returncode=0)), patch.object(release, "ancestor", return_value=False), self.assertRaises(release.ReleaseError):
            release.remote_state("local-head")

    def test_unavailable_remote_history_stops(self):
        with patch.object(release, "git", side_effect=["https://github.com/example/SmartDNS.git", "remote-head\trefs/heads/main"]), patch.object(release, "run", return_value=SimpleNamespace(returncode=128)), self.assertRaises(release.ReleaseError):
            release.remote_state("local-head")

    def test_lightweight_tag_cannot_resume(self):
        with patch.object(release, "git", return_value="commit"), self.assertRaises(release.ReleaseError):
            release.validate_tag("v0.1.0", "object", "head")


class AdditionalSafetyTests(unittest.TestCase):
    def test_bundled_static_fonts_are_explicitly_allowed(self):
        release.validate_font_license()
        for path in sorted(release.FONT_PATHS):
            with self.subTest(path=path):
                data = (release.ROOT / path).read_bytes()
                release.validate_secret_content(path, data)
                with self.assertRaises(release.ReleaseError):
                    release.validate_secret_content('desktop/assets/fonts/Unexpected.ttf', data)
                with self.assertRaises(release.ReleaseError):
                    release.validate_secret_content(path, data[:12])

    def test_font_license_is_required(self):
        with patch.object(release, 'content', return_value=None), self.assertRaises(release.ReleaseError):
            release.validate_font_license()

    def test_font_filename_does_not_bypass_binary_or_secret_checks(self):
        path = 'desktop/assets/fonts/Vazirmatn-Bold.ttf'
        for data in (b'MZ' + bytes(50), ('ghp_' + 'A' * 40).encode()):
            with self.assertRaises(release.ReleaseError):
                release.validate_secret_content(path, data)

    def test_git_preparation_does_not_require_a_signing_publisher(self):
        with patch.object(release, 'read_json_version', return_value={'windowsPublisher': '', 'releaseChannel': 'stable', 'distributionMode': 'signed'}):
            release.validate_distribution()

    def test_public_release_rejects_unsigned_or_missing_distribution_mode(self):
        for mode in ('unsigned-artifact', '', None, 'Signed'):
            with self.subTest(mode=mode), patch.object(release, 'read_json_version', return_value={
                'releaseChannel': 'stable', 'distributionMode': mode,
            }), self.assertRaisesRegex(release.ReleaseError, 'Public releases require signed'):
                release.validate_distribution()

    def test_git_preparation_still_requires_stable_channel(self):
        with patch.object(release, 'read_json_version', return_value={'releaseChannel': 'beta'}), self.assertRaises(release.ReleaseError):
            release.validate_distribution()

    def test_explicit_and_major_minor_versions(self):
        self.assertEqual(release.next_tag(None), 'v0.1.0')
        self.assertEqual(release.next_tag('v1.2.9'), 'v1.2.10')
        self.assertEqual(release.next_tag('v1.2.9', 'minor'), 'v1.3.0')
        self.assertEqual(release.next_tag('v1.2.9', 'major'), 'v2.0.0')
        self.assertEqual(release.next_tag('v1.2.9', explicit='2.1.3'), 'v2.1.3')
        for invalid in ('1.2.8', '1.2.9', '2.0.0-beta', '02.0.0'):
            with self.assertRaises(release.ReleaseError):
                release.next_tag('v1.2.9', explicit=invalid)

    def test_content_scanner_never_needs_secret_fixtures(self):
        for data in (('ghp_' + 'A' * 40).encode(), b'A' * 43 + b'='):
            with self.assertRaises(release.ReleaseError):
                release.validate_secret_content('desktop/sample.txt', data)
        release.validate_secret_content('desktop/sample.ts', b"const reference = 'mock-credential-1';")
        with self.assertRaises(release.ReleaseError):
            release.validate_secret_content('desktop/signing.pfx', b'not-even-a-real-certificate')

    def test_outgoing_history_is_inspected(self):
        def fake_git(*args):
            if args[0] == 'rev-list':
                return 'outgoing-commit'
            return '100644 blob fake-blob\tdesktop/sample.ts\0'
        with patch.object(release, 'git', side_effect=fake_git), patch.object(release, 'run', return_value=SimpleNamespace(stdout=('ghp_' + 'B' * 40).encode())), self.assertRaises(release.ReleaseError):
            release.validate_outgoing('local-head', {'refs/heads/main': 'remote-head'})


if __name__ == "__main__":
    unittest.main()
