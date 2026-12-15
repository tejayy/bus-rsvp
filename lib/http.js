import { buildResponsePayload, createInitialState, normalizeState } from './bus.js';

export const KV_KEY = 'wedding-bus-state-v1';

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function getExpectedPin(env) {
  const configured = typeof env?.HOST_PIN === 'string' ? env.HOST_PIN.trim() : '';
  return {
    pin: configured || '1234',
    usingDefaultPin: !configured,
  };
}

export function isAuthorized(request, env, bodyPin = null) {
  const { pin: expected } = getExpectedPin(env);
  const headerPin = request.headers.get('x-host-pin');
  const provided = typeof headerPin === 'string' && headerPin ? headerPin : bodyPin;
  return typeof provided === 'string' && provided === expected;
}

export function requireKV(env) {
  if (!env?.BUS_KV) {
    return json(
      {
        error: 'KV_NOT_BOUND',
        message:
          'Cloudflare KV namespace "BUS_KV" is not bound yet. Bind a KV namespace named BUS_KV in Cloudflare Pages Settings -> Functions.',
      },
      503,
    );
  }
  return null;
}

export async function readState(env) {
  const raw = await env.BUS_KV.get(KV_KEY, 'json');
  if (!raw) {
    return createInitialState();
  }
  return normalizeState(raw);
}

export async function writeState(env, state) {
  const normalized = normalizeState(state);
  await env.BUS_KV.put(KV_KEY, JSON.stringify(normalized));
  const { usingDefaultPin } = getExpectedPin(env);
  return buildResponsePayload(normalized, usingDefaultPin);
}

export async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function requireHostAndKV(context) {
  const kvError = requireKV(context.env);
  if (kvError) return { errorResponse: kvError };

  const body = await parseJsonBody(context.request);
  if (!body || typeof body !== 'object') {
    return { errorResponse: json({ error: 'INVALID_JSON', message: 'Invalid JSON request body.' }, 400) };
  }

  if (!isAuthorized(context.request, context.env, body.pin)) {
    return { errorResponse: json({ error: 'UNAUTHORIZED', message: 'Invalid Host PIN.' }, 401) };
  }

  return { body };
}
