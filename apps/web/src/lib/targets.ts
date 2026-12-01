import {
  normalizeDomain,
  normalizeEmail,
  normalizeIp,
  type Entity,
  type EntityType,
} from '@trace/shared';

export function createSeedEntity(type: EntityType, input: string): Entity {
  const trimmedInput = input.trim();
  if (trimmedInput.length === 0) {
    throw new Error('Enter a target to investigate.');
  }

  let value: string;
  switch (type) {
    case 'domain':
      value = normalizeDomain(trimmedInput);
      break;
    case 'ip':
      value = normalizeIp(trimmedInput);
      break;
    case 'email':
      value = normalizeEmail(trimmedInput);
      break;
    case 'url': {
      const url = new URL(trimmedInput);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('URLs must use HTTP or HTTPS.');
      }
      value = url.toString();
      break;
    }
    case 'org':
    case 'username':
      value = trimmedInput;
      break;
  }

  return { id: crypto.randomUUID(), type, value };
}
