import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const worker = readFileSync(new URL('../bot/src/worker.js', import.meta.url), 'utf8');

test('both Worker exception paths log bounded details with newline and credential redaction', () => {
  const routeCatch = worker.slice(worker.indexOf('event: "worker_request_failed"') - 600, worker.indexOf('event: "worker_request_failed"'));
  const outerCatch = worker.slice(worker.indexOf('event: "worker_response_failed"') - 600, worker.indexOf('event: "worker_response_failed"'));
  for (const block of [routeCatch, outerCatch]) {
    assert.match(block, /replace\(\/\[\\r\\n\\t\]\+\/g, " "\)/);
    assert.match(block, /replace\(\/\\b\\d\{8,\}:\[A-Za-z0-9_-\]\{20,\}\\b\/g, "\[redacted\]"\)/);
    assert.match(block, /\.slice\(0, (240|300)\)/);
  }
});
