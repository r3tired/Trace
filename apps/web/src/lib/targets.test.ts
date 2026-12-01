import { describe, expect, it } from 'vitest';
import { createSeedEntity } from './targets.js';

describe('createSeedEntity', () => {
  it('normalizes domain, IP, and email targets', () => {
    expect(createSeedEntity('domain', ' Example.COM. ').value).toBe(
      'example.com',
    );
    expect(createSeedEntity('ip', ' 192.0.2.1 ').value).toBe('192.0.2.1');
    expect(createSeedEntity('email', ' Analyst@Example.com ').value).toBe(
      'analyst@example.com',
    );
  });

  it('rejects malformed targets and non-web URL protocols', () => {
    expect(() => createSeedEntity('domain', 'localhost')).toThrow(
      'Invalid domain',
    );
    expect(() => createSeedEntity('url', 'javascript:alert(1)')).toThrow(
      'URLs must use HTTP or HTTPS.',
    );
  });
});
