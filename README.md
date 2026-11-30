# Trace

Trace is a client-side SPA for collecting, normalizing, and correlating publicly
available information into entity graphs and reports. It is intended for
security research, journalism, and fact-checking. It has no backend; case data
is stored locally in the browser.

## Development

Requirements: Node.js 20+ and pnpm 9.

```sh
pnpm install
pnpm typecheck
pnpm lint
pnpm test
```

Node.js is used for development tooling only. The application and its collectors
run in the browser.

## Acceptable use

Use Trace only for lawful security research, journalism, and fact-checking
involving public information. Do not use it to stalk or harass private
individuals, harvest credentials, or exploit systems. Respect source terms of
service, robots.txt, applicable laws, and privacy rights. Trace is passive-only;
do not use it to actively probe systems.