import { isIP } from 'node:net';

const DOMAIN_LABEL_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const EMAIL_LOCAL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i;

function isValidDomain(value: string): boolean {
  const labels = value.split('.');

  return (
    value.length > 0 &&
    value.length <= 253 &&
    isIP(value) === 0 &&
    labels.length > 1 &&
    labels.every((label) => DOMAIN_LABEL_PATTERN.test(label))
  );
}

export function normalizeDomain(value: string): string {
  const domain = value.trim().toLowerCase().replace(/\.$/, '');

  if (!isValidDomain(domain)) {
    throw new Error('Invalid domain');
  }

  return domain;
}

export function normalizeIp(value: string): string {
  const ip = value.trim().toLowerCase();

  if (isIP(ip) === 0) {
    throw new Error('Invalid IP address');
  }

  return ip;
}

export function isValidIp(value: string): boolean {
  return isIP(value.trim()) !== 0;
}

export function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (!isValidEmail(email)) {
    throw new Error('Invalid email address');
  }

  return email;
}

export function isValidEmail(value: string): boolean {
  const email = value.trim().toLowerCase();
  const separator = email.lastIndexOf('@');

  if (separator <= 0 || separator === email.length - 1) {
    return false;
  }

  const localPart = email.slice(0, separator);
  const domainPart = email.slice(separator + 1);

  return (
    localPart.length <= 64 &&
    email.length <= 254 &&
    EMAIL_LOCAL_PATTERN.test(localPart) &&
    !localPart.startsWith('.') &&
    !localPart.endsWith('.') &&
    !localPart.includes('..') &&
    isValidDomain(domainPart)
  );
}
