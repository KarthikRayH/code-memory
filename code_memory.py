"""Find Python symbols, likely call sites and recent file history locally."""
import argparse
import ast
import json
import os
from pathlib import Path
import re
import subprocess
import tokenize

VERSION = "0.1.0"
SKIP = {".git", "node_modules", "venv", "build", "dist", "__pycache__", "site-packages"}


class Index(ast.NodeVisitor):
    def __init__(self, path, results, calls):
        self.path = path
        self.results = results
        self.calls = calls
        self.scope = []

    def definition(self, node):
        self.scope.append(node.name)
        self.results.append(dict(path=self.path, line=node.lineno, end=node.end_lineno,
                                 name=".".join(self.scope), kind=type(node).__name__,
                                 summary=(ast.get_docstring(node) or "").partition("\n")[0]))
        self.generic_visit(node)
        self.scope.pop()

    visit_FunctionDef = visit_AsyncFunctionDef = visit_ClassDef = definition

    def visit_Call(self, node):
        target = node.func
        if isinstance(target, (ast.Name, ast.Attribute)):
            name = target.id if isinstance(target, ast.Name) else target.attr
            self.calls.setdefault(name, []).append(dict(path=self.path, line=node.lineno,
                                                        caller=".".join(self.scope) or "<module>"))
        self.generic_visit(node)


def scan(root, exclude_dirs=()):
    symbols, calls, warnings = [], {}, []
    skip = SKIP.union(exclude_dirs)

    def warn(err):
        warnings.append(str(err))

    for folder, dirs, files in os.walk(root, onerror=warn):
        dirs[:] = sorted(d for d in dirs if d not in skip and not d.startswith("."))
        for file in sorted(files):
            path = Path(folder) / file
            if not file.endswith(".py") or file.startswith(".") or path.is_symlink():
                continue
            rel = path.relative_to(root).as_posix()
            try:
                with tokenize.open(path) as source:
                    tree = ast.parse(source.read(), filename=rel)
                Index(rel, symbols, calls).visit(tree)
            except (SyntaxError, ValueError, OSError, RecursionError) as exc:
                warnings.append(f"{rel}: {exc}")
    return symbols, calls, warnings


def history(root, path):
    try:
        result = subprocess.run(
            ["git", "--no-pager", "--literal-pathspecs", "log", "-3",
             "--format=%h %cs %s", "--", path], cwd=root, check=True,
            capture_output=True, timeout=5, encoding="utf8", errors="replace")
        return result.stdout.splitlines()
    except (OSError, subprocess.SubprocessError):
        return []


def search(root, query, limit=5, include_history=False, exclude_dirs=()):
    symbols, calls, warnings = scan(root, exclude_dirs)
    query = query.strip().casefold()
    words = re.findall(r"\w+", query.replace("_", " "))
    if not words:
        raise ValueError("Enter a symbol or keywords")
    ranked = []
    for item in symbols:
        name = item["name"].casefold()
        context = " ".join([name, item["summary"], item["path"]]).replace("_", " ").casefold()
        if all(word in context for word in words):
            score = (name == query, name.split(".")[-1] == query, query in name,
                     sum(word in name for word in words))
            ranked.append((score, item))
    matches, logs = [], {}
    for _, item in sorted(ranked, key=lambda pair: pair[0], reverse=True)[:limit]:
        item["possible_calls"] = calls.get(item["name"].split(".")[-1], [])
        if include_history:
            path = item["path"]
            if path not in logs:
                logs[path] = history(root, path)
            item["file_history"] = logs[path]
        matches.append(item)
    return dict(matches=matches, total=len(ranked), warnings=warnings)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query")
    parser.add_argument("root", type=Path, nargs="?", default=Path.cwd())
    parser.add_argument("--limit", type=int, default=5)
    parser.add_argument("--exclude-dir", metavar="NAME", action="append", default=[],
                        help="Skip directories with this exact name at any depth (repeatable)")
    parser.add_argument("--history", action="store_true", help="Show Git log for trusted repositories")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--version", action="version", version=VERSION)
    args = parser.parse_args()
    if not args.root.is_dir() or args.limit < 1:
        parser.error("Provide an existing directory and a positive limit")
    try:
        data = search(args.root.resolve(), args.query, args.limit, args.history, args.exclude_dir)
    except ValueError as exc:
        parser.error(str(exc))
    if args.json:
        print(json.dumps(data, indent=2))
        return
    for warning in data["warnings"]:
        print("Skipped:", ascii(warning))
    print(f"Showing {len(data['matches'])} of {data['total']} matches")
    for hit in data["matches"]:
        print(f"\n{hit['name']}  {hit['path']}:{hit['line']}-{hit['end']}")
        if hit["summary"]:
            print(" ", hit["summary"])
        for call in hit["possible_calls"]:
            print(f"  Possible call: {call['caller']}  {call['path']}:{call['line']}")
        if args.history:
            for line in hit["file_history"] or ["No Git history available"]:
                print("  ", line)


if __name__ == "__main__":
    main()
