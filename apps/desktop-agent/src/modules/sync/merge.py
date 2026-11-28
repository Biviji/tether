"""
Three-way merge of text, line by line (diff3). Pure functions, no I/O.

Lines only one side changed are taken from that side. Lines both sides changed
differently are kept from both, between conflict markers. Nothing is ever dropped
that a side added.
"""
from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Iterator

PHONE_MARK = "<<<<<<< phone"
MIDDLE_MARK = "======="
PC_MARK = ">>>>>>> PC"

Lines = list[str]


@dataclass(frozen=True)
class MergeResult:
    text: str
    conflicts: int


def merge(base: str | None, phone: str, pc: str) -> MergeResult:
    """Merge two versions of `base`. Without a base (None), differing lines are all kept."""
    if phone == pc:
        return MergeResult(phone, 0)
    a, b = phone.split("\n"), pc.split("\n")
    if base is None:
        chunks = _two_way(a, b)
    else:
        if phone == base:
            return MergeResult(pc, 0)
        if pc == base:
            return MergeResult(phone, 0)
        chunks = _three_way(base.split("\n"), a, b)

    out: Lines = []
    conflicts = 0
    for chunk in chunks:
        if isinstance(chunk, list):
            out += chunk
        else:
            lines, conflicted = _conflict(*chunk)
            out += lines
            conflicts += conflicted
    return MergeResult("\n".join(out), conflicts)


def _matches(x: Lines, y: Lines) -> list[tuple[int, int, int]]:
    # autojunk would ignore frequent lines (blank, "}") in files over 200 lines
    return list(SequenceMatcher(None, x, y, autojunk=False).get_matching_blocks())[:-1]


def _in_sync(base: Lines, a: Lines, b: Lines) -> Iterator[tuple[int, int, int, int]]:
    """Runs of base lines both sides still have: (base start, a start, b start, length)."""
    in_a, in_b = _matches(base, a), _matches(base, b)
    i = j = 0
    while i < len(in_a) and j < len(in_b):
        (base_a, pos_a, len_a), (base_b, pos_b, len_b) = in_a[i], in_b[j]
        start, end = max(base_a, base_b), min(base_a + len_a, base_b + len_b)
        if start < end:
            yield start, pos_a + start - base_a, pos_b + start - base_b, end - start
        if base_a + len_a < base_b + len_b:
            i += 1
        else:
            j += 1
    yield len(base), len(a), len(b), 0


def _three_way(base: Lines, a: Lines, b: Lines) -> Iterator[Lines | tuple[Lines, Lines]]:
    at_base = at_a = at_b = 0
    for start, start_a, start_b, length in _in_sync(base, a, b):
        was, mine, theirs = base[at_base:start], a[at_a:start_a], b[at_b:start_b]
        if mine == theirs or theirs == was:
            yield mine
        elif mine == was:
            yield theirs
        else:
            yield mine, theirs
        yield a[start_a:start_a + length]
        at_base, at_a, at_b = start + length, start_a + length, start_b + length


def _two_way(a: Lines, b: Lines) -> Iterator[Lines | tuple[Lines, Lines]]:
    for op, a1, a2, b1, b2 in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "replace":
            yield a[a1:a2], b[b1:b2]
        else:
            yield a[a1:a2] or b[b1:b2]          # on one side only: added or deleted? keep it


def _conflict(a: Lines, b: Lines) -> tuple[Lines, int]:
    """Both versions between markers, with the lines they share at either end outside."""
    head = 0
    while head < min(len(a), len(b)) and a[head] == b[head]:
        head += 1
    tail = 0
    while tail < min(len(a), len(b)) - head and a[-1 - tail] == b[-1 - tail]:
        tail += 1
    mine, theirs = a[head:len(a) - tail], b[head:len(b) - tail]
    marked = [PHONE_MARK, *mine, MIDDLE_MARK, *theirs, PC_MARK]
    return a[:head] + marked + a[len(a) - tail:], 1
