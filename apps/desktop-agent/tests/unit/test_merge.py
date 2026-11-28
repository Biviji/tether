from __future__ import annotations

import random
import unittest

from modules.sync.merge import MIDDLE_MARK, PC_MARK, PHONE_MARK, merge


class MergeTest(unittest.TestCase):
    def check(self, base: str | None, phone: str, pc: str, text: str, conflicts: int = 0) -> None:
        result = merge(base, phone, pc)
        self.assertEqual((result.text, result.conflicts), (text, conflicts))

    def test_one_side_changed(self) -> None:
        self.check("a\nb\n", "a\nX\n", "a\nb\n", "a\nX\n")
        self.check("a\nb\n", "a\nb\n", "a\nX\n", "a\nX\n")

    def test_same_change_on_both_sides(self) -> None:
        self.check("a\n", "b\n", "b\n", "b\n")

    def test_different_lines(self) -> None:
        self.check("a\nb\nc\n", "A\nb\nc\n", "a\nb\nC\n", "A\nb\nC\n")

    def test_insertion_and_deletion_apart(self) -> None:
        self.check("a\nb\nc\nd\n", "new\na\nb\nc\nd\n", "a\nb\nd\n", "new\na\nb\nd\n")

    def test_same_line_keeps_both(self) -> None:
        self.check("a\nb\nc", "a\nphone\nc", "a\npc\nc",
                   "\n".join(["a", PHONE_MARK, "phone", MIDDLE_MARK, "pc", PC_MARK, "c"]), 1)

    def test_deleted_on_one_side_changed_on_the_other_keeps_the_change(self) -> None:
        self.assertIn("changed", merge("a\nb\nc", "a\nc", "a\nchanged\nc").text)

    def test_both_append(self) -> None:
        result = merge("a", "a\nphone", "a\npc")
        self.assertIn("phone", result.text)
        self.assertIn("pc", result.text)

    def test_without_a_base_every_line_survives(self) -> None:
        result = merge(None, "a\nphone\nc\nextra", "a\npc\nc")
        for line in ("a", "phone", "pc", "c", "extra"):
            self.assertIn(line, result.text.split("\n"))

    def test_no_added_line_is_ever_lost(self) -> None:
        rng = random.Random(7)
        for _ in range(300):
            base = [rng.choice(["", "x", "}", f"line{i}"]) for i in range(rng.randint(0, 25))]

            def edited(tag: str) -> tuple[list[str], list[str]]:
                lines, added = list(base), []
                for n in range(rng.randint(0, 5)):
                    at = rng.randint(0, len(lines))
                    if lines and rng.random() < 0.3:
                        lines.pop(min(at, len(lines) - 1))
                    else:
                        added.append(f"{tag}{n}")
                        lines.insert(at, added[-1])
                return lines, [a for a in added if a in lines]

            (phone, phone_added), (pc, pc_added) = edited("phone"), edited("pc")
            for start in ("\n".join(base), None):
                merged = merge(start, "\n".join(phone), "\n".join(pc)).text.split("\n")
                for line in phone_added + pc_added:
                    self.assertIn(line, merged)
