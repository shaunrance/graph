let cachedKeys;
let cachedUntil = 0;
let cachedIssuer;

function decode(part) {
  return Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}

// Verify Access's signature and claims; a caller-supplied email/header is never trusted.
export async function editorIdentity(request, env) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.EDITOR_EMAILS) return null;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || token.length > 16000) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(decode(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1])));
    const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
    const now = Math.floor(Date.now() / 1000);
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const editors = env.EDITOR_EMAILS.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    if (header.alg !== 'RS256' || !header.kid || claims.iss !== issuer ||
        !audience.includes(env.ACCESS_AUD) || !Number.isFinite(claims.exp) || claims.exp <= now ||
        (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) ||
        typeof claims.email !== 'string' || !editors.includes(claims.email.toLowerCase())) return null;
    if (!cachedKeys || cachedUntil < Date.now() || cachedIssuer !== issuer) {
      const response = await fetch(`${issuer}/cdn-cgi/access/certs`);
      if (!response.ok) return null;
      cachedKeys = (await response.json()).keys;
      cachedIssuer = issuer;
      cachedUntil = Date.now() + 300000;
    }
    const jwk = cachedKeys.find(k => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return valid ? { email: claims.email.toLowerCase() } : null;
  } catch { return null; }
}
