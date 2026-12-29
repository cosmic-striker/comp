'use strict';

const WebSocket = require('ws');

const REPLICA1_URL = (process.env.REPLICA1_URL || 'http://localhost:5002').replace(/\/$/, '');
const REPLICA2_URL = (process.env.REPLICA2_URL || 'http://localhost:5102').replace(/\/$/, '');
const ORIGIN = process.env.TEST_ORIGIN || 'http://localhost:3002';
const COMPETITION_ID = process.env.BB_COMPETITION_ID || '839fc6bb-2b4d-4058-b136-37c559fa026d';
const CHALLENGE_ID = process.env.BB_CHALLENGE_ID || '9479e358-7619-4ded-b0b6-d6e9ae5cf2d6';
const FLAG = process.env.BB_FLAG || 'EXOQ{blackbox_test_flag_20261220}';
const NEW_CHALLENGE_ID = process.env.BB_NEW_CHALLENGE_ID || '';
const NEW_FLAG = process.env.BB_NEW_FLAG || '';
const PASSWORD = process.env.BB_PASSWORD || 'BlackboxPass123!';
const JOIN_WAIT_MS = 2000;
const EVENT_WAIT_MS = 5000;
const TARGET_EVENTS = new Set(['competition:solve', 'competition:scoreboard']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function postJson(baseUrl, path, token, body) {
  const headers = { Origin: ORIGIN };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }
  return { status: response.status, data };
}

async function login(baseUrl, username) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: username, password: PASSWORD }),
  });
  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }
  if (!response.ok) {
    throw new Error(`Login failed for ${username}: HTTP ${response.status} ${data?.message || ''}`.trim());
  }
  const setCookies = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') || ''];
  const accessCookie = setCookies
    .map((value) => value.trim())
    .find((value) => value.startsWith('exq_comp_access_token='));
  if (!accessCookie) {
    throw new Error(`Login for ${username} did not return exq_comp_access_token`);
  }
  const valueStart = accessCookie.indexOf('=') + 1;
  const token = accessCookie.slice(valueStart).split(';')[0];
  if (!token) {
    throw new Error(`Login for ${username} returned an empty access token`);
  }
  return token;
}

async function ensureRegistered(baseUrl, token, username) {
  const { status, data } = await postJson(
    baseUrl,
    `/api/competitions/${COMPETITION_ID}/register`,
    token,
  );
  if (status === 200 || status === 409) return;
  throw new Error(`Unable to ensure registration for ${username}: HTTP ${status} ${data?.message || ''}`.trim());
}

async function submitFlag(baseUrl, token, username, challengeId, flag) {
  const { status, data } = await postJson(
    baseUrl,
    `/api/competitions/${COMPETITION_ID}/submit`,
    token,
    { challengeId, flag },
  );
  if (status === 400 && data?.solved) {
    throw new Error(`${username} already solved the challenge; no solve-reset API is available`);
  }
  if (status < 200 || status >= 300 || !data?.correct) {
    throw new Error(`Flag submission for ${username} failed: HTTP ${status} ${data?.message || ''}`.trim());
  }
  return data;
}

class SocketClient {
  constructor(label, replicaUrl, token) {
    this.label = label;
    this.replicaUrl = replicaUrl;
    this.token = token;
    this.ws = null;
    this.events = [];
    this.waiters = [];
  }

  connect() {
    const wsUrl = `${this.replicaUrl.replace(/^http/, 'ws')}/ws`;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl, {
        headers: {
          Origin: ORIGIN,
          Cookie: `exq_comp_access_token=${this.token}`,
        },
        handshakeTimeout: 5000,
      });
      this.ws = ws;
      let settled = false;
      const fail = (error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      };
      ws.on('open', () => {
        settled = true;
        resolve();
      });
      ws.on('message', (raw) => {
        const text = raw.toString();
        let eventName = '';
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed.event === 'string') eventName = parsed.event;
        } catch (_) {
          if (text.startsWith('42')) {
            try {
              const parsed = JSON.parse(text.slice(2));
              if (Array.isArray(parsed) && typeof parsed[0] === 'string') eventName = parsed[0];
            } catch (_) {
              eventName = '';
            }
          }
        }
        if (!eventName) return;
        this.events.push(eventName);
        this.waiters = this.waiters.filter((waiter) => {
          if (!waiter.events.has(eventName)) return true;
          clearTimeout(waiter.timer);
          waiter.resolve(eventName);
          return false;
        });
      });
      ws.on('error', (error) => fail(new Error(`${this.label} WebSocket error: ${error.message}`)));
      ws.on('unexpected-response', (_request, response) => {
        response.resume();
        fail(new Error(`${this.label} WebSocket handshake rejected: HTTP ${response.statusCode}`));
      });
      ws.on('close', (code, reason) => {
        if (!settled) {
          fail(new Error(`${this.label} WebSocket closed before open: ${code} ${reason.toString()}`));
        }
      });
    });
  }

  joinCompetition() {
    this.ws.send(JSON.stringify({ event: 'competition:join', data: COMPETITION_ID }));
  }

  clearEvents() {
    this.events = [];
  }

  waitForEvent(timeoutMs) {
    const existing = this.events.find((eventName) => TARGET_EVENTS.has(eventName));
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
      const waiter = {
        events: TARGET_EVENTS,
        resolve,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((item) => item !== waiter);
          resolve(null);
        }, timeoutMs),
      };
      this.waiters.push(waiter);
    });
  }

  close() {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
        resolve();
        return;
      }
      const done = () => resolve();
      this.ws.once('close', done);
      this.ws.close();
      setTimeout(done, 1000);
    });
  }
}

async function openPair(first, second) {
  const a = new SocketClient(first.label, first.replicaUrl, first.token);
  const b = new SocketClient(second.label, second.replicaUrl, second.token);
  await Promise.all([a.connect(), b.connect()]);
  a.joinCompetition();
  b.joinCompetition();
  await sleep(JOIN_WAIT_MS);
  return { a, b };
}

async function runScenario(name, first, second, submitter, submitReplicaUrl, challengeId, flag) {
  const { a, b } = await openPair(first, second);
  a.clearEvents();
  b.clearEvents();
  let submitResult = null;
  let submitError = null;
  let listenerAEvent = null;
  let listenerBEvent = null;
  try {
    try {
      submitResult = await submitFlag(submitReplicaUrl, submitter.token, submitter.username, challengeId, flag);
    } catch (error) {
      submitError = error.message;
    }
    if (!submitError) {
      [listenerAEvent, listenerBEvent] = await Promise.all([
        a.waitForEvent(EVENT_WAIT_MS),
        b.waitForEvent(EVENT_WAIT_MS),
      ]);
    }
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
  return {
    scenario: name,
    challengeId,
    submitter: submitter.username,
    submitReplica: submitReplicaUrl,
    submitAccepted: submitResult?.correct === true,
    submissionError: submitError,
    listenerA: { label: a.label, event: listenerAEvent, events: [...new Set(a.events)] },
    listenerB: { label: b.label, event: listenerBEvent, events: [...new Set(b.events)] },
  };
}

async function main() {
  if (!NEW_CHALLENGE_ID || !NEW_FLAG) {
    throw new Error('BB_NEW_CHALLENGE_ID and BB_NEW_FLAG are required');
  }

  const captainToken = await login(REPLICA1_URL, 'bb_captain');
  const memberTokenReplica2 = await login(REPLICA2_URL, 'bb_member');
  await ensureRegistered(REPLICA1_URL, captainToken, 'bb_captain');
  await ensureRegistered(REPLICA1_URL, memberTokenReplica2, 'bb_member');

  const cross = await runScenario(
    'cross-replica-direction-1',
    { label: 'A:bb_captain@replica1', replicaUrl: REPLICA1_URL, token: captainToken },
    { label: 'B:bb_member@replica2', replicaUrl: REPLICA2_URL, token: memberTokenReplica2 },
    { token: captainToken, username: 'bb_captain' },
    REPLICA1_URL,
    CHALLENGE_ID,
    FLAG,
  );

  const reverse = await runScenario(
    'cross-replica-direction-2',
    { label: 'A:bb_captain@replica1', replicaUrl: REPLICA1_URL, token: captainToken },
    { label: 'B:bb_member@replica2', replicaUrl: REPLICA2_URL, token: memberTokenReplica2 },
    { token: memberTokenReplica2, username: 'bb_member' },
    REPLICA2_URL,
    NEW_CHALLENGE_ID,
    NEW_FLAG,
  );

  const control = await runScenario(
    'same-replica-control',
    { label: 'A:bb_captain@replica1', replicaUrl: REPLICA1_URL, token: captainToken },
    { label: 'B:bb_member@replica1', replicaUrl: REPLICA1_URL, token: memberTokenReplica2 },
    { token: captainToken, username: 'bb_captain' },
    REPLICA1_URL,
    NEW_CHALLENGE_ID,
    NEW_FLAG,
  );

  const direction1Passed = cross.submitAccepted && cross.listenerB.event !== null;
  const direction2Passed = reverse.submitAccepted && reverse.listenerA.event !== null;
  const controlPassed = control.submitAccepted
    && control.listenerA.event !== null
    && control.listenerB.event !== null;
  const result = {
    cross,
    reverse,
    control,
    direction1Passed,
    direction2Passed,
    controlPassed,
    status: controlPassed && direction2Passed
      ? (direction1Passed ? 'PASS' : 'PARTIAL_DIRECTION_1_BLOCKED')
      : 'FAIL',
  };
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = controlPassed && direction2Passed ? 0 : 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
