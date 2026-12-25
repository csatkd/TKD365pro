---
name: Client address behind the Replit proxy
description: Which X-Forwarded-For entry identifies the visitor when rate limiting.
---
In the development proxy, caller-supplied X-Forwarded-For values are discarded; the first entry is the visitor and the last is 127.0.0.1.

**Why:** keying a limit on the last entry would put every visitor in one shared bucket.

**How to apply:** use the first entry, and never rely on the address alone (the published proxy chain has not been probed).
