# Security Policy

## Reporting a vulnerability

If you discover a security issue in Predixor, please **do not** open a public
GitHub issue. Instead, report it privately so the maintainers can investigate
and ship a fix before details become public.

Use **GitHub's private vulnerability disclosure**:
<https://github.com/roselis-lab/predixor/security/advisories/new>

Please include:

- Affected version (commit hash or release tag)
- Reproduction steps or proof-of-concept
- Impact assessment (what an attacker can do)
- Suggested mitigation if you have one

You can expect:

- Acknowledgement within **3 business days**
- An initial assessment and severity within **7 business days**
- A fix or mitigation plan agreed with you before any public disclosure
- Credit in release notes if you would like it

## Supported versions

Predixor is pre-1.0 software; only the latest minor version receives security
fixes. Older releases will not be patched — upgrade to the current release if
you are running an affected version.

## Threat model of the default deployment

The default `docker compose up` stack is **explicitly designed for trusted
local networks**:

- No authentication on the API, UI, or MCP endpoints
- Database credentials default to known values from `.env.example`
- All ports bind to `0.0.0.0` for convenience

Exposing any of these ports to the public internet without:

1. A reverse proxy with authentication (and TLS), and
2. Custom credentials in `.env`,

is a misconfiguration, not a vulnerability. Reports of "the API has no auth"
on the default stack will be closed with a link to this paragraph.

Genuine vulnerabilities — auth bypass when auth IS configured, SQL injection,
RCE, traversal, leakage of secrets through logs, etc. — are in scope and
welcome.
