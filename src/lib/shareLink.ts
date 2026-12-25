import type { SharePayload } from './types';

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64: string): string {
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(norm);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeShareLink(payload: SharePayload): string {
  const json = JSON.stringify(payload);
  const token = utf8ToBase64Url(json);
  const base = window.location.origin + window.location.pathname;
  return `${base}#viewer=${token}`;
}

export function decodeShareLinkFromHash(): SharePayload | null {
  try {
    const hash = window.location.hash;
    if (!hash.startsWith('#viewer=')) return null;
    const token = hash.slice('#viewer='.length);
    const parsed = JSON.parse(base64UrlToUtf8(token)) as SharePayload;
    if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.sets)) return null;
    return parsed;
  } catch {
    return null;
  }
}
