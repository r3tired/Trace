const DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const EMAIL_LOCAL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i;

function isValidIpv4(value: string): boolean {
  const octets = value.split('.');

  return (
    octets.length === 4 &&
    octets.every(
      (octet) =>
        /^\d{1,3}$/.test(octet) &&
        Number(octet) <= 255 &&
        (octet.length === 1 || !octet.startsWith('0')),
    )
  );
}

function isValidIpv6(value: string): boolean {
  if (!value.includes(':')) {
    return false;
  }

  const zoneSeparator = value.indexOf('%');
  if (zoneSeparator >= 0) {
    const zone = value.slice(zoneSeparator + 1);
    if (
      !/^[\da-z:]+$/i.test(zone) ||
      value.indexOf('%', zoneSeparator + 1) >= 0
    ) {
      return false;
    }
    value = value.slice(0, zoneSeparator);
  }

  const parts = value.split('::');
  if (parts.length > 2) {
    return false;
  }

  const leftGroups = parts[0] ? parts[0].split(':') : [];
  const rightGroups = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const groups = [...leftGroups, ...rightGroups];
  let groupCount = 0;

  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    if (group === undefined) {
      return false;
    }

    if (group.includes('.')) {
      if (
        index !== groups.length - 1 ||
        (parts.length === 2 && index < leftGroups.length) ||
        !isValidIpv4(group)
      ) {
        return false;
      }
      groupCount += 2;
    } else {
      if (!/^[\da-f]{1,4}$/i.test(group)) {
        return false;
      }
      groupCount += 1;
    }
  }

  return parts.length === 2 ? groupCount < 8 : groupCount === 8;
}

function isValidIpValue(value: string): boolean {
  return isValidIpv4(value) || isValidIpv6(value);
}

function isValidDomain(value: string): boolean {
  const labels = value.split('.');

  return (
    value.length > 0 &&
    value.length <= 253 &&
    !isValidIpValue(value) &&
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

  if (!isValidIpValue(ip)) {
    throw new Error('Invalid IP address');
  }

  return ip;
}

export function isValidIp(value: string): boolean {
  return isValidIpValue(value.trim());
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
