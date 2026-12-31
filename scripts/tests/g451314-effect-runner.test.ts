import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest } from '../../artifacts/api-server/src/legacy/next-server.ts';
import {
  runWorkflowEffect,
  setWorkflowEffectRunnerForTests,
} from '../../artifacts/api-server/src/legacy/workflowEffects.ts';

const ENV_KEYS = ['NODE_ENV', 'TKD365_G45_TEST_MODE', 'SUPABASE_URL'];
const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function configureEnv(overrides = {}) {
  for (const key of ENV_KEYS) {
    if (Object.hasOwn(overrides, key)) process.env[key] = overrides[key];
    else delete process.env[key];
  }
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
}

const validEnv = {
  NODE_ENV: 'test',
  TKD365_G45_TEST_MODE: '1',
  SUPABASE_URL: 'http://127.0.0.1:54321',
};

test('G45.13.14 effect runner rejects every missing or unsafe opt-in condition', async () => {
  const invalidConfigurations = [
    {},
    { ...validEnv, NODE_ENV: 'development' },
    { ...validEnv, TKD365_G45_TEST_MODE: '0' },
    { ...validEnv, TKD365_G45_TEST_MODE: undefined },
    { ...validEnv, SUPABASE_URL: undefined },
    { ...validEnv, SUPABASE_URL: 'not a URL' },
    { ...validEnv, SUPABASE_URL: 'https://project.supabase.co' },
    { ...validEnv, SUPABASE_URL: 'http://192.168.1.20:54321' },
  ];

  try {
    for (const configuration of invalidConfigurations) {
      configureEnv(configuration);
      assert.throws(
        () => setWorkflowEffectRunnerForTests(async () => new Response('injected')),
        /requires NODE_ENV=test/,
        JSON.stringify(configuration),
      );
    }
  } finally {
    restoreEnv();
  }
});

test('G45.13.14 effect runner accepts loopback and delegates the exact request/effect/body', async () => {
  configureEnv(validEnv);
  const parent = new NextRequest('http://127.0.0.1/api/competition/workflow-transition', { method: 'POST' });
  const body = { competition_id: 'synthetic-competition' };
  const expected = new Response('synthetic-effect', { status: 202 });
  let received;

  try {
    const restore = setWorkflowEffectRunnerForTests(async (...args) => {
      received = args;
      return expected;
    });
    try {
      const response = await runWorkflowEffect(parent, '/email/competition-phase-transition', body);
      assert.equal(response, expected);
      assert.deepEqual(received, [parent, '/email/competition-phase-transition', body]);
    } finally {
      restore();
    }
  } finally {
    restoreEnv();
  }
});

test('G45.13.14 effect runner accepts IPv6 loopback URL syntax', () => {
  configureEnv({ ...validEnv, SUPABASE_URL: 'http://[::1]:54321' });
  try {
    const restore = setWorkflowEffectRunnerForTests(async () => new Response('ok'));
    restore();
  } finally {
    restoreEnv();
  }
});

test('G45.13.14 nested runner restoration returns to the preceding runner', async () => {
  configureEnv(validEnv);
  const parent = new NextRequest('http://127.0.0.1/test');
  const body = {};
  const first = new Response('first');
  const second = new Response('second');

  try {
    const restoreFirst = setWorkflowEffectRunnerForTests(async () => first);
    try {
      const restoreSecond = setWorkflowEffectRunnerForTests(async () => second);
      try {
        assert.equal(await runWorkflowEffect(parent, '/competition/workflow-step-notify', body), second);
      } finally {
        restoreSecond();
      }
      assert.equal(await runWorkflowEffect(parent, '/competition/workflow-step-notify', body), first);
    } finally {
      restoreFirst();
    }
  } finally {
    restoreEnv();
  }
});
