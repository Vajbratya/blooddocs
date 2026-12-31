# Security policy

## Reporting a vulnerability

Report vulnerabilities through [GitHub private reporting](https://github.com/Vajbratya/rubric/security/advisories/new). Do not open a public issue.

## Supported versions

Security fixes go into the latest release.

## Security model

- Pasted, imported and received content never executes scripts. Links are limited to `http`, `https`, `mailto`, `tel` and relative URLs.
- Malformed updates are rejected without affecting the page or the server.
- Collaborators with write access are trusted. Updates are not signed, so author ids can be forged by anyone who can write. Use `allow` in `server.js` to restrict access.
