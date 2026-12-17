// Build 9: headers that tell the browser to be stricter with our pages.
//
//   Content-Security-Policy  only run scripts that come from this server, as
//                            files. An inline <script> (the usual way injected
//                            HTML attacks a page) is refused.
//   X-Content-Type-Options   trust our content-type; do not guess.
//   Referrer-Policy          do not send our URLs to other sites.
//   X-Frame-Options          no other site may put our pages in a frame.
//
// The API docs page (/docs) loads its viewer from a CDN, so it gets a policy
// that allows that one CDN and nothing else.

const STRICT_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const DOCS_CDN = 'https://cdn.jsdelivr.net';
const DOCS_POLICY = [
  "default-src 'self'",
  `script-src 'self' ${DOCS_CDN}`,
  // The docs viewer adds its styles at run time.
  `style-src 'self' 'unsafe-inline' ${DOCS_CDN}`,
  // ...and its fonts from its own font host.
  `font-src 'self' data: ${DOCS_CDN} https://fonts.scalar.com`,
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const isDocsPage = (pathname) => pathname === '/docs' || pathname === '/docs.html';

export function contentSecurityPolicy(pathname) {
  return isDocsPage(pathname) ? DOCS_POLICY : STRICT_POLICY;
}

export function setSecurityHeaders(response, pathname = '/') {
  response.setHeader('content-security-policy', contentSecurityPolicy(pathname));
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('referrer-policy', 'no-referrer');
  response.setHeader('x-frame-options', 'DENY');
}
