# Contributing

Run `python3 -m unittest -v` from the repository root. Use a feature branch
on your fork. Include a regression test, a short description of the behavior
change and the test output in your pull request. Keep private source, tokens
and local paths out of reports. Contributions use the MIT license.

## Starter tasks

- Add a test for two classes that define the same method. Confirm both hits
  explain the ambiguity in the documentation and preserve the two line ranges.
- Add an option to exclude a named directory. Test an excluded nested folder
  and verify that the default behavior stays unchanged.

Check existing issues and pull requests first. Describe your approach on the
issue so others can coordinate.

## Maintainer workflow

Reproduce reports locally, confirm scope with the reporter, and link the fix
to the issue. Review changed behavior, tests and compatibility before merging.
For each useful set of changes, update VERSION and CHANGELOG.md, run the tests
and README examples from a clean checkout, then tag the version and publish
release notes linking the relevant issues, reviews and contributors.
