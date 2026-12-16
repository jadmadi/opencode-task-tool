# Changelog

Notable changes to opencode-task-tool. Versions use CalVer (YYYY.MM.MICRO).

## 2026.12.0

- Serialize task tool calls per session so concurrent adds do not lose updates
  or duplicate ids.
- Add a Tear model test for concurrent task tree operations.
- Verified against OpenCode 2.5.1.

## 2026.10.1

- Verified against OpenCode 2.1.4. No behavior change.

## 2026.10.0

- Use `Plugin.define` from the host `@opencode/plugin` module.
- Test against OpenCode 2.1.3.

## 2026.9.0

- Adopted CalVer. Supersedes the 0.1.2 release.

