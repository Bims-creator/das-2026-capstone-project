// Renders /openapi.json as interactive docs with Scalar (loaded from the CDN by
// docs.html). Build 9 moved this out of an inline <script>, because the
// Content-Security-Policy refuses inline scripts.
Scalar.createApiReference('#app', {
  url: '/openapi.json',
  // Pre-select the bearer token so "Test Request" works once you paste a token.
  authentication: { preferredSecurityScheme: 'BearerAuth' },
});
