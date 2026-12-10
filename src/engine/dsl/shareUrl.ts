const HASH_PREFIX = 'scene=';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64Url: string): Uint8Array | null {
  if (!b64Url || !/^[A-Za-z0-9\-_]+$/.test(b64Url)) return null;
  let b64 = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4;
  if (pad === 1) return null;
  if (pad > 0) b64 += '='.repeat(4 - pad);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeSceneToHash(dsl: string): string {
  const bytes = new TextEncoder().encode(dsl);
  return `#${HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeSceneFromHash(hash: string): string | null {
  if (!hash) return null;
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmed.startsWith(HASH_PREFIX)) return null;
  const payload = trimmed.slice(HASH_PREFIX.length);
  try {
    const bytes = base64UrlToBytes(payload);
    if (!bytes) return null;
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
