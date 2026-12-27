---
name: Isolated Supabase lifecycle tests
description: Safety rules for database integration tests that create lifecycle fixtures and run application RPCs.
---

Supabase integration tests that write lifecycle fixtures must connect through a dedicated test-only URL and require a database marker before they run. Never fall back to development or production URLs. Use synthetic accounts and records, suppress unrelated fixture triggers during setup, and clean test-tagged data on both failure and success.

**Why:** Lifecycle RPCs and database triggers can write audit or notification records and acquire row locks; running them against a shared database can affect real users or interfere with normal operations.

**How to apply:** Add a test-specific connection variable and a pre-existing test-database marker. Keep the full RPC/trigger behavior enabled while exercising the lifecycle, and scope setup and cleanup to test-owned fixture tags.
