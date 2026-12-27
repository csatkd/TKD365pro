---
name: SheetJS vulnerability status
description: Project decision and verification notes for the xlsx dependency security advisories.
---

Keep the official SheetJS CDN `xlsx` release at 0.20.3 unless a newer advisory range or release warrants changing it. Do not replace the library solely because advisories list no patched npm-registry version.

**Why:** The project uses the official CDN tarball at 0.20.3. SheetJS's advisories identify CVE-2023-30533 as affecting releases through 0.19.2 and CVE-2024-22363 as affecting releases before 0.20.2. The user confirmed keeping 0.20.3, and current app usage generates spreadsheets rather than parsing uploaded workbooks.

**Why the alert recurs:** The OSV records for these advisories carry no `fixed` event (no patched npm-registry release exists), so range-only scanners can flag 0.20.3. The real upper bounds are in `database_specific.last_known_affected_version_range`.

**How to apply:** When a future dependency alert appears, verify the package source and advisory version ranges, run the package manager's audit, and check whether the app parses untrusted workbook files before considering replacement.
