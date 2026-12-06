import test from 'node:test';
import assert from 'node:assert/strict';
import { extractNumericErrorCode, formatNumberCodedError } from './errorCodes.ts';

test('extractNumericErrorCode parses Gemini 429 RESOURCE_EXHAUSTED JSON payloads into 429', () => {
  const rawGeminiJson = JSON.stringify({
    error: {
      code: 429,
      message:
        'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits.',
      status: 'RESOURCE_EXHAUSTED',
    },
  });

  assert.equal(extractNumericErrorCode(rawGeminiJson, 500), 429);
  assert.equal(formatNumberCodedError(rawGeminiJson, 500), 'Error 429');
  assert.equal(formatNumberCodedError(new Error(rawGeminiJson), 500), 'Error 429');
});

test('formatNumberCodedError handles SDK error objects, HTTP statuses, timeouts, and network errors', () => {
  assert.equal(formatNumberCodedError({ status: 429, message: 'Quota exceeded' }, 500), 'Error 429');
  assert.equal(formatNumberCodedError('<html>502 Bad Gateway</html>', 502), 'Error 502');
  assert.equal(formatNumberCodedError('HTTP 404 Not Found', 500), 'Error 404');
  assert.equal(
    formatNumberCodedError(new DOMException('Request timed out', 'TimeoutError'), 408),
    'Error 408',
  );
  assert.equal(formatNumberCodedError(new TypeError('Failed to fetch'), 503), 'Error 503');
  assert.equal(formatNumberCodedError({ error: { status: 'PERMISSION_DENIED' } }, 500), 'Error 403');
  assert.equal(formatNumberCodedError({ code: 'permission-denied', message: 'Denied' }, 500), 'Error 403');
  assert.equal(formatNumberCodedError({ code: 'auth/popup-blocked' }, 401), 'Error 403');
  assert.equal(formatNumberCodedError({ error: {}, message: 'Rate limit exceeded' }, 500), 'Error 429');
  assert.equal(formatNumberCodedError('unknown failure', 500), 'Error 500');
});
