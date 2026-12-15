import { updateMeta } from '../../lib/bus.js';
import { json, readState, requireHostAndKV, writeState } from '../../lib/http.js';

export async function onRequestPut(context) {
  const { errorResponse, body } = await requireHostAndKV(context);
  if (errorResponse) return errorResponse;

  const current = await readState(context.env);
  const nextState = updateMeta(current, body.meta || body);
  const payload = await writeState(context.env, nextState);
  return json(payload);
}
