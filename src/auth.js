const encode = (text) => new TextEncoder().encode(text);
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const randomHex = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const digest = async (text) => hex(await crypto.subtle.digest('SHA-256', encode(text)));

// PBKDF2 with a salt per user. 100,000 is the most the Workers runtime allows.
export async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encode(salt), iterations: 100_000 }, key, 256));
}

export function samePassword(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
