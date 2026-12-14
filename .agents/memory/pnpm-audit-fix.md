---
name: pnpm audit fix side effects
description: Workspace-file changes to review after running pnpm audit --fix.
---

`pnpm audit --fix` can rewrite `pnpm-workspace.yaml`, normalize and reorder keys, and remove comments while adding a package override.

**Why:** This creates broad unrelated diffs and can erase useful documentation from workspace security settings.

**How to apply:** Run the audit fix from the workspace root, then review the workspace YAML diff and restore unrelated comments or formatting before regenerating and checking the lockfile.
