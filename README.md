# Trace

Trace is an in-progress client-side SPA for passive research using publicly
available information. The planned application runs in the browser without a
backend; Node.js is used only for development tooling.

## Development

Requirements: Node.js 20+ and pnpm 9.

```sh
pnpm install
pnpm typecheck
pnpm lint
pnpm test
```

## Architecture and data handling

Collectors make HTTPS requests directly from the browser through the shared
transport. Each collector is restricted to its own allowlisted service hosts;
requests require the source to permit cross-origin access. Trace does not add a
proxy to bypass CORS. Cases, entities, relations, audit entries, and settings
are stored locally in IndexedDB.
API credentials must use `EncryptedSettingsRepository`, which encrypts values
with Web Crypto and a user-supplied passphrase before writing them to IndexedDB.

The initial collectors use Cloudflare DNS-over-HTTPS, selected RDAP registry
hosts for `.com`, `.net`, `.org`, and `.uk`, and crt.sh. These endpoints were
checked from a browser context for HTTPS and cross-origin access. The Internet
Archive Wayback CDX endpoint did not return an `Access-Control-Allow-Origin`
header during browser verification, so Trace does not include a Wayback
collector. Options are to omit Wayback, import records manually, or separately
approve a proxy design; Trace will not add a proxy silently.

## Acceptable use

Use Trace only for lawful security research, journalism, and fact-checking
involving public information. Do not use it to stalk, harass, or target private
individuals; harvest credentials; or exploit or actively probe systems. Respect
applicable laws, source terms of service, robots.txt, and privacy rights. You
are responsible for ensuring that your use is authorized and lawful.
