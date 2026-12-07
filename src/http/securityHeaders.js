export function securityHeaders() {
  return Object.freeze({
    "content-security-policy":
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
      "connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
  });
}

export function applySecurityHeaders(response) {
  for (const [name, value] of Object.entries(securityHeaders())) {
    response.setHeader(name, value);
  }
  return response;
}
