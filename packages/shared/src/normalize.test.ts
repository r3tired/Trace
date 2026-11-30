import { describe, expect, it } from 'vitest';
import {
  isValidEmail,
  isValidIp,
  normalizeDomain,
  normalizeEmail,
  normalizeIp,
} from './normalize.js';
import { EntitySchema, RelationSchema } from './schemas.js';

describe('normalizeDomain', () => {
  it('trims whitespace, lowercases, and removes a trailing dot', () => {
    expect(normalizeDomain(' Example.COM. ')).toBe('example.com');
  });

  it.each(['', 'localhost', '127.0.0.1', '-bad.example', 'bad..example'])(
    'rejects invalid domain %s',
    (value) => {
      expect(() => normalizeDomain(value)).toThrow('Invalid domain');
    },
  );
});

describe('IP normalization', () => {
  it('validates and normalizes IPv4 and IPv6 values', () => {
    expect(normalizeIp(' 2001:DB8::1 ')).toBe('2001:db8::1');
    expect(isValidIp('192.0.2.1')).toBe(true);
    expect(isValidIp('2001:db8:0:0:0:0:0:1')).toBe(true);
    expect(isValidIp('::ffff:192.0.2.1')).toBe(true);
    expect(isValidIp('not-an-ip')).toBe(false);
  });

  it.each([
    '999.0.0.1',
    '192.0.2',
    '01.2.3.4',
    '2001::db8::1',
    '1:2:3:4:5:6:7:8:9',
    '2001:db8:::1',
    '192.0.2.1::',
  ])('rejects invalid address %s', (value) => {
    expect(isValidIp(value)).toBe(false);
    expect(() => normalizeIp(value)).toThrow('Invalid IP address');
  });

  it('accepts scoped IPv6 addresses', () => {
    expect(isValidIp('fe80::1%eth0')).toBe(true);
  });
});

describe('email normalization', () => {
  it('trims and lowercases valid email addresses', () => {
    expect(normalizeEmail(' Alice@Example.COM ')).toBe('alice@example.com');
    expect(isValidEmail('alice@example.com')).toBe(true);
  });

  it.each(['alice', 'alice@', '.alice@example.com', 'alice@example..com'])(
    'rejects invalid email %s',
    (value) => {
      expect(isValidEmail(value)).toBe(false);
      expect(() => normalizeEmail(value)).toThrow('Invalid');
    },
  );
});

describe('domain schemas', () => {
  it('validates entities and confidence bounds', () => {
    expect(
      EntitySchema.safeParse({
        id: 'entity-1',
        type: 'domain',
        value: 'example.com',
      }).success,
    ).toBe(true);
    expect(
      RelationSchema.safeParse({
        from: 'entity-1',
        to: 'entity-2',
        kind: 'resolves_to',
        source: 'dns',
        confidence: 1.1,
      }).success,
    ).toBe(false);
  });
});
