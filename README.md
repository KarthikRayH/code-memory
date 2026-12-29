# Code Memory

Before changing a Python function, locate its definition, find possible callers,
and inspect the last three commits touching its file. Everything runs locally
using Python’s standard library. No API keys or model downloads.

## Try it in a minute

Use Python 3.10+ and optionally Git. Extract the release archive and open a
terminal in the extracted folder, or clone the published repository with
`git clone https://github.com/KarthikRayH/code-memory.git` and run `cd code-memory`.

```sh
python3 code_memory.py subtotal example
```

Expected output

```text
Showing 1 of 1 matches

subtotal  billing.py:1-3
  Add item prices before tax.
  Possible call: invoice  billing.py:7
```

Try changing the example function name without updating the caller.
Search for the new name again. The old call will no longer be listed.
Run your project's tests before relying on a rename.

## Search a project

```sh
python3 code_memory.py "prices tax" example --json
python3 code_memory.py Index.visit_Call . --limit 1 --history
python3 code_memory.py subtotal . --exclude-dir vendor --exclude-dir generated
python3 code_memory.py --help
```

Replace the directory with a path to your own Python checkout. The default is
the current directory. Use --history only in trusted Git checkouts. Archives
lack Git metadata. The log describes the entire file, including unrelated changes.

Repeat `--exclude-dir NAME` to skip additional directories at any depth.
Names match exactly: `--exclude-dir vendor` skips `vendor` and `src/vendor`
but still searches `src/vendor_tools`. The default exclusions still apply.

Each query parses Python files without importing them. The search requires
all words to occur across the qualified name, first docstring line or path.
Exact names rank first. The default limit is five definitions. JSON includes
the full match count, returned matches and parse warnings.

## Limits

Calls match by final name. For example, a search for `save` finds
`Disk.save` and `Memory.save` with separate definition ranges. If the code
calls `Disk().save()` and `Memory().save()`, both calls appear under
`possible_calls` for each definition. Check the receiver at each call site
before deciding which method runs.

Aliases and dynamic calls can be missed. Hidden paths, common build and virtual
environment directories and symbolic links are skipped. Git ignore rules are
not applied. Use trusted, reasonably sized trees. Each query rescans the tree.
This version provides static search only. Semantic retrieval and AI answers
are future work.

## Help improve the results

Try one function you know well. If a caller is missing, share a small synthetic
example in an issue with the expected and actual results. See
[CONTRIBUTING.md](CONTRIBUTING.md) for tests and starter tasks.

[MIT license](LICENSE)
