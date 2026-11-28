from __future__ import annotations

import unittest

from modules.git.parse import BRANCH_FORMAT, SEP, commit_url, parse_branches, parse_diff, parse_log, parse_status

OID = "a" * 40


def porcelain(*records: str) -> str:
    return "\0".join(records) + "\0"


def keep_all(_: str) -> bool:
    return True


class StatusTest(unittest.TestCase):
    def test_header(self) -> None:
        head, files = parse_status(porcelain(
            f"# branch.oid {OID}", "# branch.head main", "# branch.upstream origin/main", "# branch.ab +2 -3",
        ), "", keep_all)
        self.assertEqual((head.oid, head.branch, head.upstream, head.ahead, head.behind), (OID, "main", "origin/main", 2, 3))
        self.assertEqual(files, [])

    def test_before_the_first_commit_and_detached(self) -> None:
        head, _ = parse_status(porcelain("# branch.oid (initial)", "# branch.head (detached)"), "", keep_all)
        self.assertIsNone(head.oid)
        self.assertIsNone(head.branch)
        self.assertIsNone(head.upstream)

    def test_kinds_staged_and_unstaged(self) -> None:
        _, files = parse_status(porcelain(
            f"1 M. N... 100644 100644 100644 {OID} {OID} staged.py",
            f"1 .M N... 100644 100644 100644 {OID} {OID} changed.py",
            f"1 AD N... 000000 100644 000000 {OID} {OID} added then deleted.py",
            f"1 .T N... 100644 120000 120000 {OID} {OID} link.py",
            f"2 R. N... 100644 100644 100644 {OID} {OID} R100 new name.py", "old name.py",
            f"u UU N... 100644 100644 100644 100644 {OID} {OID} {OID} both.py",
            "? new.py",
            "! ignored.pyc",
        ), "", keep_all)
        by_path = {c.path: (c.staged, c.unstaged, c.from_path) for c in files}
        self.assertEqual(by_path, {
            "staged.py": ("modified", None, None),
            "changed.py": (None, "modified", None),
            "added then deleted.py": ("added", "deleted", None),
            "link.py": (None, "modified", None),
            "new name.py": ("renamed", None, "old name.py"),
            "both.py": (None, "conflicted", None),
            "new.py": (None, "untracked", None),
        })
        self.assertEqual([c.path for c in files], sorted(by_path))

    def test_only_the_project_inside_a_bigger_repository(self) -> None:
        _, files = parse_status(porcelain(
            f"1 .M N... 100644 100644 100644 {OID} {OID} app/main.py",
            f"1 .M N... 100644 100644 100644 {OID} {OID} other/x.py",
            f"2 R. N... 100644 100644 100644 {OID} {OID} R90 app/moved.py", "other/was.py",
            "? app/.idea/workspace.xml",
        ), "app/", lambda rel: not rel.startswith(".idea/"))
        self.assertEqual([(c.path, c.from_path) for c in files], [("main.py", None), ("moved.py", None)])


class DiffTest(unittest.TestCase):
    DIFF = "\n".join([
        "diff --git a/a.py b/a.py",
        "index 1111111..2222222 100644",
        "--- a/a.py",
        "+++ b/a.py",
        "@@ -12,3 +12,4 @@ async def ws_endpoint",
        "     await ws.accept()\r",
        "-    data = msg['text']\r",
        "+    data = msg['text'].strip()\r",
        "+    log.info('saved')\r",
        "     path.write_text(data)\r",
        "@@ -30,1 +31,1 @@ def main",
        "-x",
        "+y",
        "\\ No newline at end of file",
        "",
    ])

    def test_line_numbers_counts_and_crlf(self) -> None:
        diff = parse_diff(self.DIFF, max_lines=100)
        self.assertEqual((diff.added, diff.removed, diff.binary, diff.truncated), (3, 2, False, False))
        self.assertEqual([h.header for h in diff.hunks], ["@@ -12,3 +12,4 @@ async def ws_endpoint", "@@ -30,1 +31,1 @@ def main"])
        rows = [(ln.kind, ln.old, ln.new, ln.text) for ln in diff.hunks[0].lines]
        self.assertEqual(rows, [
            (" ", 12, 12, "    await ws.accept()"),
            ("-", 13, None, "    data = msg['text']"),
            ("+", None, 13, "    data = msg['text'].strip()"),
            ("+", None, 14, "    log.info('saved')"),
            (" ", 14, 15, "    path.write_text(data)"),
        ])
        self.assertEqual(len(diff.hunks[1].lines), 2)          # the "\ No newline" marker isn't a line

    def test_long_diffs_are_cut_but_counted(self) -> None:
        diff = parse_diff(self.DIFF, max_lines=3)
        self.assertTrue(diff.truncated)
        self.assertEqual(sum(len(h.lines) for h in diff.hunks), 3)
        self.assertEqual((diff.added, diff.removed), (3, 2))

    def test_binary_and_empty(self) -> None:
        binary = parse_diff("diff --git a/i.png b/i.png\nindex 1..2 100644\nBinary files a/i.png and b/i.png differ\n", 100)
        self.assertTrue(binary.binary)
        self.assertEqual(binary.hunks, [])
        self.assertEqual(parse_diff("", 100).hunks, [])


class BranchesTest(unittest.TestCase):
    @staticmethod
    def row(ref: str, short: str, upstream: str = "", track: str = "", date: str = "2026-01-01T00:00:00+00:00", head: str = " ") -> str:
        return SEP.join((ref, short, upstream, track, date, head))

    def test_format_has_one_field_per_column(self) -> None:
        self.assertEqual(BRANCH_FORMAT.count(SEP), 5)

    def test_current_first_then_newest_then_remote_only(self) -> None:
        out = "\n".join([
            self.row("refs/heads/old", "old", date="2026-01-01T00:00:00+00:00"),
            self.row("refs/heads/new", "new", "origin/new", "ahead 3, behind 1", date="2026-03-01T00:00:00+00:00"),
            self.row("refs/heads/main", "main", "origin/main", "", date="2026-02-01T00:00:00+00:00", head="*"),
            self.row("refs/remotes/origin/HEAD", "origin"),
            self.row("refs/remotes/origin/main", "origin/main"),
            self.row("refs/remotes/origin/new", "origin/new"),
            self.row("refs/remotes/origin/old", "origin/old"),            # same name as a local branch
            self.row("refs/remotes/origin/dev", "origin/dev"),
        ]) + "\n"
        branches = parse_branches(out)
        self.assertEqual([(b.name, b.current, b.remote) for b in branches],
                         [("main", True, False), ("new", False, False), ("old", False, False), ("origin/dev", False, True)])
        new = branches[1]
        self.assertEqual((new.upstream, new.ahead, new.behind), ("origin/new", 3, 1))
        self.assertEqual((branches[2].upstream, branches[2].ahead), (None, 0))

    def test_gone_upstream(self) -> None:
        [branch] = parse_branches(self.row("refs/heads/x", "x", "origin/x", "gone"))
        self.assertEqual((branch.ahead, branch.behind), (0, 0))


class LogTest(unittest.TestCase):
    def test_records(self) -> None:
        out = f"{OID}{SEP}aaaaaaa{SEP}Fix: a | b{SEP}Me{SEP}me@x{SEP}2026-01-01T00:00:00+00:00\x1e\n"
        [entry] = parse_log(out)
        self.assertEqual((entry.short, entry.subject, entry.email), ("aaaaaaa", "Fix: a | b", "me@x"))
        self.assertEqual(parse_log(""), [])


class CommitUrlTest(unittest.TestCase):
    def test_hosts_and_url_styles(self) -> None:
        cases = {
            "https://github.com/me/tether.git": "https://github.com/me/tether/commit/abc",
            "git@github.com:me/tether.git": "https://github.com/me/tether/commit/abc",
            "ssh://git@github.com:22/me/tether": "https://github.com/me/tether/commit/abc",
            "https://gitlab.com/group/sub/proj.git": "https://gitlab.com/group/sub/proj/-/commit/abc",
            "git@bitbucket.org:team/repo.git": "https://bitbucket.org/team/repo/commits/abc",
        }
        for remote, link in cases.items():
            with self.subTest(remote=remote):
                self.assertEqual(commit_url(remote, "abc"), link)

    def test_never_carries_a_login(self) -> None:
        link = commit_url("https://me:ghp_secret@github.com/me/tether.git", "abc")
        self.assertEqual(link, "https://github.com/me/tether/commit/abc")

    def test_unknown_hosts_and_local_remotes(self) -> None:
        for remote in ("https://git.example.com/me/x.git", r"C:\repos\x.git", "/srv/git/x.git", "../x.git",
                       "file:///srv/x.git", "https://github.com/onlyowner"):
            with self.subTest(remote=remote):
                self.assertIsNone(commit_url(remote, "abc"))


if __name__ == "__main__":
    unittest.main()
