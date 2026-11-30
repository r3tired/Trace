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
proxy to bypass CORS. Case storage is designed to remain local to the browser.

## Acceptable use

Use Trace only for lawful security research, journalism, and fact-checking
involving public information. Do not use it to stalk, harass, or target private
individuals; harvest credentials; or exploit or actively probe systems. Respect
applicable laws, source terms of service, robots.txt, and privacy rights. You
are responsible for ensuring that your use is authorized and lawful.
