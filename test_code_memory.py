import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from code_memory import search


class TestSearch(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "demo.py").write_text(
            'raise RuntimeError()\nclass Store:\n    async def checkout(self):\n'
            '        """Calculate order amount."""\n        return total()\n'
            'def total(): return 2\n', encoding="utf8")

    def test_call(self):
        hit = search(self.root, "total")["matches"][0]
        self.assertEqual(hit["line"], 6)
        self.assertEqual(hit["possible_calls"], [
            dict(path="demo.py", line=5, caller="Store.checkout")])

    def test_same_method_name_shares_possible_calls_but_not_ranges(self):
        (self.root / "stores.py").write_text(
            "class Disk:\n"
            "    def save(self):\n"
            "        pass\n"
            "class Memory:\n"
            "    def save(self):\n"
            "        pass\n"
            "Disk().save()\n"
            "Memory().save()\n", encoding="utf8")
        hits = search(self.root, "save")["matches"]
        self.assertCountEqual(
            [(hit["name"], hit["line"], hit["end"]) for hit in hits],
            [("Disk.save", 2, 3), ("Memory.save", 5, 6)])
        for hit in hits:
            self.assertCountEqual(hit["possible_calls"], [
                dict(path="stores.py", line=7, caller="<module>"),
                dict(path="stores.py", line=8, caller="<module>")])

    def test_docs(self):
        self.assertEqual(search(self.root, "order amount")["matches"][0]["name"], "Store.checkout")

    def test_skip(self):
        (self.root / "bad.py").write_text("def (")
        (self.root / ".cache").mkdir()
        (self.root / ".cache/other.py").write_text("def total(): pass")
        data = search(self.root, "total")
        self.assertEqual(data["total"], 1)
        self.assertEqual(len(data["warnings"]), 1)

    def test_exclude_dir_matches_exact_names_at_any_depth(self):
        for folder in ("vendor", "src/vendor", "src/vendor_tools", "build"):
            path = self.root / folder
            path.mkdir(parents=True)
            (path / "worker.py").write_text("def work(): pass")
        self.assertEqual(search(self.root, "work")["total"], 3)
        data = search(self.root, "work", exclude_dirs=["vendor"])
        self.assertEqual([hit["path"] for hit in data["matches"]], ["src/vendor_tools/worker.py"])
        self.assertEqual(search(self.root, "work")["total"], 3)

    def test_cli_repeated_exclusions_skip_calls_and_parse_warnings(self):
        (self.root / "generated").mkdir()
        (self.root / "generated/caller.py").write_text("total()")
        (self.root / "fixtures").mkdir()
        (self.root / "fixtures/bad.py").write_text("def (")
        raw = subprocess.check_output([sys.executable, str(Path(__file__).with_name("code_memory.py")),
                                       "total", str(self.root), "--exclude-dir", "generated",
                                       "--exclude-dir", "fixtures", "--json"])
        data = json.loads(raw)
        self.assertEqual(data["warnings"], [])
        self.assertEqual([call["path"] for call in data["matches"][0]["possible_calls"]], ["demo.py"])

    def test_ranking(self):
        (self.root / "a.py").write_text("def subtotal(): pass")
        data = search(self.root, "total", limit=1)
        self.assertEqual(data["total"], 2)
        self.assertEqual(data["matches"][0]["name"], "total")

    def test_empty(self):
        with self.assertRaises(ValueError):
            search(self.root, " ")

    def test_cli(self):
        raw = subprocess.check_output([sys.executable, str(Path(__file__).with_name("code_memory.py")),
                                       "missing", str(self.root), "--json"])
        self.assertEqual(json.loads(raw)["matches"], [])

    @unittest.skipUnless(shutil.which("git"), "Git unavailable")
    def test_history(self):
        for args in [["init", "-q"], ["add", "demo.py"],
                     ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                      "commit", "-qm", "Add checkout"]]:
            subprocess.run(["git", *args], cwd=self.root, check=True)
        hit = search(self.root, "checkout", include_history=True)["matches"][0]
        self.assertIn("Add checkout", hit["file_history"][0])
