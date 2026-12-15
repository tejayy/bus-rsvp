import { getExpectedPin, isAuthorized, json, parseJsonBody } from '../../lib/http.js';

export async function onRequestPost(context) {
  const body = await parseJsonBody(context.request);
  if (!body || typeof body !== 'object') {
    return json({ error: 'INVALID_JSON', message: 'Invalid JSON request body.' }, 400);
  }

  if (!isAuthorized(context.request, context.env, body.pin)) {
    return json({ error: 'UNAUTHORIZED', message: 'Incorrect Host PIN.' }, 401);
  }

  const { usingDefaultPin } = getExpectedPin(context.env);
  return json({ ok: true, usingDefaultPin });
}
