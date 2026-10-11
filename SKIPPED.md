# SKIPPED.md

List of providers and features explicitly skipped or deferred according to legal boundaries and runtime environment constraints:

1. **MovieBox** (`src/providers/moviebox.rs` in Rust repo):
   - **Reason**: Closed network requiring HMAC-MD5 dynamic sign tokens and authentication bypass. Bypassing auth/DRM is explicitly out of scope.

2. **DhakaFlix** (`src/providers/dhakaflix.rs` in Rust repo):
   - **Reason**: Relies on private IP ranges (`172.16.50.7`, `.14`, `.12`, `.9`) which are unreachable from Cloudflare Workers and standard public internet edge runtimes.
