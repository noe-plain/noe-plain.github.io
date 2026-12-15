"""Local native proof. The pinned LibreOffice pattern file is not bundled."""
from ctypes import CDLL, POINTER, byref, c_char, c_char_p, c_int, c_void_p, create_string_buffer
from pathlib import Path
import json
import sys

file = Path(sys.argv[1]).resolve(strict=True)
native = CDLL("libhyphen.so.0")
native.hnj_hyphen_load.argtypes = [c_char_p]
native.hnj_hyphen_load.restype = c_void_p
native.hnj_hyphen_free.argtypes = [c_void_p]
native.hnj_hyphen_hyphenate2.argtypes = [
    c_void_p, c_char_p, c_int, POINTER(c_char), c_void_p,
    POINTER(POINTER(c_void_p)), POINTER(POINTER(c_int)), POINTER(POINTER(c_int)),
]
native.hnj_hyphen_hyphenate2.restype = c_int
libc = CDLL(None)
libc.free.argtypes = [c_void_p]
dictionary = native.hnj_hyphen_load(bytes(file))
assert dictionary, "Dictionary failed to load"

def positions(word, left=3, right=3, min_word=7):
    if len(word) < min_word or not word.isalpha():
        return []
    try:
        raw = word.lower().encode("iso-8859-1")
    except UnicodeEncodeError:
        return []
    if len(raw) != len(word) or len(raw) > 160:
        return []
    weights = create_string_buffer(len(raw) + 5)
    replacement, displacement, cut = POINTER(c_void_p)(), POINTER(c_int)(), POINTER(c_int)()
    try:
        status = native.hnj_hyphen_hyphenate2(dictionary, raw, len(raw), weights, None,
                                            byref(replacement), byref(displacement), byref(cut))
        assert status == 0, "Hyphenation failed"
        return [i for i in range(left, len(word) - right + 1)
                if (weights.raw[i-1] - ord("0")) % 2 == 1 and
                not (replacement and replacement[i-1])]
    finally:
        if replacement:
            for i in range(len(raw)):
                if replacement[i]:
                    libc.free(replacement[i])
        for pointer in (replacement, displacement, cut):
            if pointer:
                libc.free(pointer)

def discretionary(word, indices):
    return "".join(("­" if i in indices else "") + char for i, char in enumerate(word))

words = ["Musikvermittlung", "Konzertveranstaltung", "Schifffahrt",
         "Auswertungsgespräch", "Strassenmusik", "Anschlussförderung", "Sponsoringdossier"]
try:
    found = {word: positions(word) for word in words}
    assert all(found.values()), found
    assert positions("CHF") == positions("MKW") == positions("example.org") == []
    assert positions("a" * 161) == []
    for word, indices in found.items():
        assert all(3 <= i <= len(word) - 3 for i in indices)
        assert discretionary(word, indices).replace("­", "") == word
    print(json.dumps(found, ensure_ascii=False, indent=2))
finally:
    native.hnj_hyphen_free(dictionary)
