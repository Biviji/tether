"""The git service against real temporary repositories, with a local bare repository as the remote."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from core.errors import AppError
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.git.git_cli import GitCli
from modules.git.service import GitService
from tests.helpers import TempProjectCase

GIT = shutil.which("git")


def isolated_env(home: Path) -> dict[str, str]:
    """No global or system git config: the PC's own settings (signing, hooks, default
    branch, name) must not change what these tests see."""
    empty = home / "gitconfig"
    empty.write_text("")
    return {**os.environ, "GIT_CONFIG_GLOBAL": str(empty), "GIT_CONFIG_NOSYSTEM": "1", "HOME": str(home)}


@unittest.skipUnless(GIT, "git is not installed")
class GitCase(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.home = Path(tempfile.mkdtemp(prefix="tether-git-")).resolve()
        self.addCleanup(shutil.rmtree, self.home, ignore_errors=True)
        self.env = isolated_env(self.home)

    def git(self, cwd: Path, *args: str) -> str:
        done = subprocess.run(["git", *args], cwd=cwd, env=self.env, capture_output=True, text=True)
        if done.returncode:
            raise AssertionError(f"git {' '.join(args)}: {done.stderr}")
        return done.stdout

    def init(self, path: Path, name: str = "Me", email: str = "me@example.com") -> None:
        self.git(path, "init", "-q", "-b", "main")
        self.git(path, "config", "user.name", name)
        self.git(path, "config", "user.email", email)

    def service(self, project: Path | None = None) -> GitService:
        project = project or self.root
        return GitService(GitCli(project, env=self.env), PathValidator(project, self.settings.ignored_dirs))

    def remote(self) -> Path:
        bare = self.home / "remote.git"
        self.git(self.home, "init", "-q", "--bare", "-b", "main", str(bare))
        self.git(self.root, "remote", "add", "origin", str(bare))
        return bare

    def clone(self, bare: Path) -> Path:
        other = self.home / "other"
        self.git(self.home, "clone", "-q", str(bare), str(other))
        self.git(other, "config", "user.name", "Them")
        self.git(other, "config", "user.email", "them@example.com")
        return other

    def assertCode(self, code: str, call, *args, **kwargs) -> AppError:
        with self.assertRaises(AppError) as caught:
            call(*args, **kwargs)
        self.assertEqual(caught.exception.code, code, caught.exception.message)
        return caught.exception


class RepositoryTest(GitCase):
    def test_not_a_repository(self) -> None:
        self.assertCode("not_a_repo", self.service().status)

    def test_git_missing(self) -> None:
        service = self.service()
        service._cli.executable = None
        self.assertCode("no_git", service.status)

    def test_a_new_repository(self) -> None:
        self.init(self.root)
        status = self.service().status()
        self.assertEqual((status.repo, status.branch, status.head, status.upstream, status.remote),
                         (self.root.name, "main", None, None, None))
        self.assertEqual(status.files, [])
        self.assertEqual(self.service().log(), [])


class ChangesTest(GitCase):
    def setUp(self) -> None:
        super().setUp()
        self.init(self.root)
        self.git_ = self.service()

    def test_stage_commit_and_log(self) -> None:
        self.make_file("a.py", "print(1)\n")
        self.make_file(".idea/workspace.xml", "<x/>")         # excluded folders stay out of the list
        self.assertEqual([(c.path, c.unstaged) for c in self.git_.status().files], [("a.py", "untracked")])
        self.assertCode("nothing_to_commit", self.git_.commit, "First")

        staged = self.git_.stage(["a.py"]).files
        self.assertEqual([(c.path, c.staged, c.unstaged) for c in staged], [("a.py", "added", None)])
        unstaged = self.git_.stage(["a.py"], staged=False).files      # before the first commit, too
        self.assertEqual([(c.path, c.unstaged) for c in unstaged], [("a.py", "untracked")])

        self.git_.stage(["a.py"])
        commit = self.git_.commit("  First commit\n")
        self.assertEqual((commit.subject, commit.author, commit.mine, commit.pushed), ("First commit", "Me", True, False))
        self.assertEqual(self.git_.status().head, commit.short)
        self.assertEqual([c.hash for c in self.git_.log()], [commit.hash])

    def test_unstage_after_the_first_commit_and_deletions(self) -> None:
        self.make_file("a.py", "1\n")
        self.make_file("b.py", "2\n")
        self.git_.stage(["a.py", "b.py"])
        self.git_.commit("Start")
        self.make_file("a.py", "1\n2\n")
        (self.root / "b.py").unlink()
        files = self.git_.stage(["a.py", "b.py"]).files
        self.assertEqual([(c.path, c.staged) for c in files], [("a.py", "modified"), ("b.py", "deleted")])
        files = self.git_.stage(["a.py"], staged=False).files
        self.assertEqual([(c.path, c.staged, c.unstaged) for c in files], [("a.py", None, "modified"), ("b.py", "deleted", None)])

    def test_diffs(self) -> None:
        self.make_file("a.py", "one\ntwo\n")
        new = self.git_.diff("a.py")                              # untracked: all of it is new
        self.assertEqual((new.added, new.removed), (2, 0))
        self.assertEqual([ln.text for ln in new.hunks[0].lines], ["one", "two"])

        self.git_.stage(["a.py"])
        self.git_.commit("Start")
        self.make_file("a.py", "one\nTWO\nthree\n")
        work = self.git_.diff("a.py")
        self.assertEqual((work.added, work.removed, work.staged), (2, 1, False))
        self.assertEqual(self.git_.diff("a.py", staged=True).hunks, [])
        self.git_.stage(["a.py"])
        self.assertEqual(self.git_.diff("a.py", staged=True).added, 2)
        self.assertEqual(self.git_.diff("a.py").hunks, [])

    def test_paths_are_checked_and_literal(self) -> None:
        self.assertCode("invalid", self.git_.diff, "../outside.py")
        self.assertCode("invalid", self.git_.stage, [".git/config"])
        self.assertCode("invalid", self.git_.stage, [])
        self.make_file("a.py", "a\n")
        self.make_file("b.py", "b\n")
        # "*.py" is a file name, not a pattern: it must not stage a.py and b.py.
        self.assertCode("conflict", self.git_.stage, ["*.py"])
        self.assertTrue(all(c.staged is None for c in self.git_.status().files))

    def test_commit_needs_a_message_and_a_name(self) -> None:
        self.make_file("a.py", "a\n")
        self.git_.stage(["a.py"])
        self.assertCode("invalid", self.git_.commit, "   ")
        self.git(self.root, "config", "--unset", "user.name")
        self.git(self.root, "config", "--unset", "user.email")
        error = self.assertCode("conflict", self.git_.commit, "x")
        self.assertIn("git config --global user.name", error.message)


class ProjectInsideARepositoryTest(GitCase):
    def test_only_the_projects_changes(self) -> None:
        self.init(self.root)
        project = self.root / "app"
        project.mkdir()
        self.make_file("app/main.py", "x\n")
        self.make_file("notes.txt", "outside\n")
        service = self.service(project)

        status = service.status()
        self.assertEqual(status.repo, self.root.name)
        self.assertEqual([c.path for c in status.files], ["main.py"])
        self.assertEqual(service.diff("main.py").added, 1)

        self.git(self.root, "add", "notes.txt")                   # staged on the PC, outside the project
        service.stage(["main.py"])
        self.assertCode("conflict", service.commit, "x")
        self.git(self.root, "rm", "-q", "--cached", "notes.txt")
        self.assertEqual(service.commit("Only the app").subject, "Only the app")


class BranchesTest(GitCase):
    def setUp(self) -> None:
        super().setUp()
        self.init(self.root)
        self.git_ = self.service()
        self.make_file("a.py", "a\n")
        self.git_.stage(["a.py"])
        self.git_.commit("Start")

    def test_create_switch_and_list(self) -> None:
        self.assertEqual(self.git_.checkout("feature/x", create=True).branch, "feature/x")
        self.assertCode("conflict", self.git_.checkout, "feature/x", create=True)
        self.assertEqual(self.git_.checkout("main").branch, "main")
        branches = self.git_.branches()
        self.assertEqual(branches.current, "main")
        self.assertEqual([b.name for b in branches.branches], ["main", "feature/x"])

    def test_bad_and_unknown_names(self) -> None:
        for name in ("-f", "a..b", "", "with space"):
            with self.subTest(name=name):
                self.assertCode("invalid", self.git_.checkout, name)
        self.assertCode("not_found", self.git_.checkout, "nope")

    def test_switching_would_lose_changes(self) -> None:
        self.git_.checkout("other", create=True)
        self.make_file("a.py", "other\n")
        self.git_.stage(["a.py"])
        self.git_.commit("Other")
        self.git_.checkout("main")
        self.make_file("a.py", "unsaved\n")
        error = self.assertCode("conflict", self.git_.checkout, "other")
        self.assertIn("Commit them first", error.message)


class RemoteTest(GitCase):
    def setUp(self) -> None:
        super().setUp()
        self.init(self.root)
        self.git_ = self.service()
        self.make_file("a.py", "a\n")
        self.git_.stage(["a.py"])
        self.first = self.git_.commit("First")

    def test_push_needs_a_remote(self) -> None:
        self.assertCode("no_remote", self.git_.push)
        self.assertCode("no_remote", self.git_.pull)

    def test_first_push_sets_the_upstream(self) -> None:
        self.remote()
        before = self.git_.status()
        self.assertEqual((before.remote, before.upstream, before.ahead, before.default), ("origin", None, 1, True))

        pushed = self.git_.push()
        self.assertEqual((pushed.remote, pushed.target, pushed.commits, pushed.head.hash, pushed.url),
                         ("origin", "origin/main", 1, self.first.hash, None))   # a local remote has no web page
        self.assertTrue(pushed.head.pushed)
        after = self.git_.status()
        self.assertEqual((after.upstream, after.ahead, after.behind), ("origin/main", 0, 0))
        self.assertEqual(self.git_.push().commits, 0)                          # nothing new: still fine

    def test_rejected_then_pull_then_push(self) -> None:
        bare = self.remote()
        self.git_.push()
        other = self.clone(bare)
        (other / "b.py").write_text("theirs\n")
        self.git(other, "add", "b.py")
        self.git(other, "commit", "-qm", "Theirs")
        self.git(other, "push", "-q")

        self.make_file("a.py", "mine\n")
        self.git_.stage(["a.py"])
        self.git_.commit("Mine")
        self.assertCode("rejected", self.git_.push)

        pulled = self.git_.pull()
        self.assertEqual(pulled.target, "origin/main")
        self.assertEqual(pulled.commits, 2)                    # theirs and the merge
        self.assertTrue((self.root / "b.py").is_file())
        self.assertEqual(self.git_.push().commits, 2)
        log = self.git_.log()
        self.assertTrue(all(c.pushed for c in log))
        self.assertEqual({c.subject: c.mine for c in log if c.subject in ("Theirs", "Mine")}, {"Theirs": False, "Mine": True})

    def test_pull_with_conflicts(self) -> None:
        bare = self.remote()
        self.git_.push()
        other = self.clone(bare)
        (other / "a.py").write_text("theirs\n")
        self.git(other, "commit", "-qam", "Theirs")
        self.git(other, "push", "-q")
        self.make_file("a.py", "mine\n")
        self.git_.stage(["a.py"])
        self.git_.commit("Mine")

        self.assertCode("merge_conflict", self.git_.pull)
        self.assertEqual([(c.path, c.unstaged) for c in self.git_.status().files], [("a.py", "conflicted")])

    def test_pull_brings_new_commits_and_branches(self) -> None:
        bare = self.remote()
        self.git_.push()
        other = self.clone(bare)
        self.git(other, "switch", "-q", "-c", "dev")
        (other / "dev.py").write_text("dev\n")
        self.git(other, "add", "dev.py")
        self.git(other, "commit", "-qm", "Dev")
        self.git(other, "push", "-q", "-u", "origin", "dev")
        self.git(self.root, "fetch", "-q")

        names = [(b.name, b.remote) for b in self.git_.branches().branches]
        self.assertEqual(names, [("main", False), ("origin/dev", True)])
        status = self.git_.checkout("origin/dev")                # makes a local dev that tracks it
        self.assertEqual((status.branch, status.upstream), ("dev", "origin/dev"))
        self.assertEqual(self.git_.pull().commits, 0)


if __name__ == "__main__":
    unittest.main()
