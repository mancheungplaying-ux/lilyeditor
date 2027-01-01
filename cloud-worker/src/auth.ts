export async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const hashA = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(a)));
  const hashB = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(b)));
  if (hashA.byteLength !== hashB.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < hashA.byteLength; i++) {
    diff |= hashA[i] ^ hashB[i];
  }
  return diff === 0;
}

export async function verifySecretHeader(
  request: Request,
  expectedSecret: string | undefined,
  headerName: string
): Promise<boolean> {
  // If no secret is configured (local dev), allow access
  if (!expectedSecret || expectedSecret.trim() === '') {
    return true;
  }
  const provided =
    request.headers.get(headerName) ||
    request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ||
    '';
  if (!provided) return false;
  return timingSafeEqualStr(provided.trim(), expectedSecret.trim());
}
