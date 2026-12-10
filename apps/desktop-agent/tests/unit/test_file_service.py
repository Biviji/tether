from __future__ import annotations

import os

from core.errors import ValidationError
from modules.files.exceptions import (
    FileAlreadyExistsError, FileMissingError, FolderAlreadyExistsError, FileTooLargeError, NotATextFileError, SameNameError,
)
from tests.helpers import TempProjectCase


class ListFilesTest(TempProjectCase):
    def test_lists_sorted_relative_paths_and_skips_excluded_hidden_and_large(self) -> None:
        self.make_file("b.py")
        self.make_file("src/a.py")
        self.make_file(".git/config")
        self.make_file(".cache/x")
        self.make_file("node_modules/pkg/index.js")
        self.make_file("big.bin", b"x" * 11)

        listing = self.file_service(max_file_bytes=10).list_files()

        self.assertEqual(listing.root_name, self.root.name)
        self.assertEqual(listing.files, ["b.py", "src/a.py"])
        self.assertEqual(listing.folders, ["src"])

    def test_lists_empty_folders_too(self) -> None:
        self.make_file("a.py")
        (self.root / "empty/inner").mkdir(parents=True)
        (self.root / ".hidden").mkdir()
        self.assertEqual(self.file_service().list_files().folders, ["empty", "empty/inner"])

    def test_stops_at_the_listing_limit(self) -> None:
        for i in range(5):
            self.make_file(f"f{i}.py")
        self.assertEqual(len(self.file_service(max_listed_files=3).list_files().files), 3)


class ReadWriteTest(TempProjectCase):
    def test_phone_sees_lf_and_crlf_is_kept_on_disk(self) -> None:
        self.make_file("win.py", b"a\r\nb\r\n")
        files = self.file_service()

        self.assertEqual(files.read("win.py").text, "a\nb\n")
        files.write("win.py", "a\nb\nc\n")
        self.assertEqual((self.root / "win.py").read_bytes(), b"a\r\nb\r\nc\r\n")

    def test_lf_files_stay_lf(self) -> None:
        self.make_file("unix.py", b"a\n")
        files = self.file_service()
        files.read("unix.py")
        files.write("unix.py", "a\nb\n")
        self.assertEqual((self.root / "unix.py").read_bytes(), b"a\nb\n")

    def test_refuses_files_it_cant_edit(self) -> None:
        self.make_file("bin.dat", b"ab\x00cd")
        self.make_file("latin1.txt", "café".encode("latin-1"))
        self.make_file("big.py", b"x" * 11)
        files = self.file_service(max_file_bytes=10)

        with self.assertRaises(NotATextFileError):
            files.read("bin.dat")
        with self.assertRaises(NotATextFileError):
            files.read("latin1.txt")
        with self.assertRaises(FileTooLargeError):
            files.read("big.py")
        with self.assertRaises(FileTooLargeError):
            files.write("new.py", "x" * 11)
        with self.assertRaises(FileMissingError):
            files.read("missing.py")

    def test_create_if_missing_never_overwrites(self) -> None:
        self.make_file("keep.py", b"content")
        files = self.file_service()
        files.create_if_missing("keep.py")
        files.create_if_missing("deep/new.py")
        self.assertEqual((self.root / "keep.py").read_bytes(), b"content")
        self.assertTrue((self.root / "deep/new.py").is_file())


class RenameTest(TempProjectCase):
    def test_renames_and_moves_into_new_folders(self) -> None:
        self.make_file("a.py", b"x")
        new = self.file_service().rename("a.py", "pkg/sub/b.py")
        self.assertEqual(new, "pkg/sub/b.py")
        self.assertFalse((self.root / "a.py").exists())
        self.assertEqual((self.root / "pkg/sub/b.py").read_bytes(), b"x")

    def test_case_only_rename(self) -> None:
        self.make_file("foo.py", b"x")
        self.assertEqual(self.file_service().rename("foo.py", "Foo.py"), "Foo.py")
        self.assertIn("Foo.py", os.listdir(self.root))

    def test_crlf_style_follows_the_file(self) -> None:
        self.make_file("win.py", b"a\r\n")
        files = self.file_service()
        files.read("win.py")
        files.rename("win.py", "renamed.py")
        files.write("renamed.py", "b\n")
        self.assertEqual((self.root / "renamed.py").read_bytes(), b"b\r\n")

    def test_refusals(self) -> None:
        self.make_file("a.py", b"a")
        self.make_file("b.py", b"b")
        files = self.file_service()

        with self.assertRaises(FileAlreadyExistsError):
            files.rename("a.py", "b.py")
        with self.assertRaises(SameNameError):
            files.rename("a.py", "a.py")
        with self.assertRaises(FileMissingError):
            files.rename("missing.py", "c.py")
        with self.assertRaises(ValidationError):
            files.rename("a.py", "../escape.py")
        with self.assertRaises(ValidationError):
            files.rename("a.py", ".git/a.py")
        self.assertEqual((self.root / "a.py").read_bytes(), b"a")
        self.assertEqual((self.root / "b.py").read_bytes(), b"b")


class MakeFolderTest(TempProjectCase):
    def test_makes_an_empty_folder_with_its_parents(self) -> None:
        self.assertEqual(self.file_service().make_folder("a/b"), "a/b")
        self.assertTrue((self.root / "a/b").is_dir())
        self.assertEqual(list((self.root / "a/b").iterdir()), [])

    def test_refusals(self) -> None:
        self.make_file("pkg/a.py")
        files = self.file_service()

        with self.assertRaises(FolderAlreadyExistsError):
            files.make_folder("pkg")
        with self.assertRaises(FileAlreadyExistsError):
            files.make_folder("pkg/a.py")
        with self.assertRaises(ValidationError):
            files.make_folder("../outside")
        with self.assertRaises(ValidationError):
            files.make_folder("node_modules/x")
        self.assertFalse((self.root.parent / "outside").exists())


class DeleteTest(TempProjectCase):
    def test_deletes_the_file_only(self) -> None:
        self.make_file("pkg/a.py", b"x")
        self.make_file("pkg/b.py", b"y")
        self.assertEqual(self.file_service().delete("pkg/a.py"), "pkg/a.py")
        self.assertFalse((self.root / "pkg/a.py").exists())
        self.assertTrue((self.root / "pkg/b.py").exists())

    def test_refusals(self) -> None:
        self.make_file("pkg/a.py", b"a")
        self.make_file(".git/config", b"c")
        files = self.file_service()

        with self.assertRaises(FileMissingError):
            files.delete("missing.py")
        with self.assertRaises(FileMissingError):
            files.delete("pkg")                     # folders are never deleted
        with self.assertRaises(ValidationError):
            files.delete("../escape.py")
        with self.assertRaises(ValidationError):
            files.delete(".git/config")
        self.assertTrue((self.root / "pkg/a.py").exists())
        self.assertTrue((self.root / ".git/config").exists())
