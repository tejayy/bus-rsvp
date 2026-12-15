import { buildResponsePayload } from '../../lib/bus.js';
import { getExpectedPin, json, readState, requireKV } from '../../lib/http.js';

export async function onRequestGet(context) {
  const kvError = requireKV(context.env);
  if (kvError) return kvError;

  const state = await readState(context.env);
  const { usingDefaultPin } = getExpectedPin(context.env);
  return json(buildResponsePayload(state, usingDefaultPin));
}
