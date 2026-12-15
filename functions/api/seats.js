import {
  bookSeats,
  createInitialState,
  moveSeat,
  normalizeState,
  releaseSeats,
} from '../../lib/bus.js';
import { json, readState, requireHostAndKV, writeState } from '../../lib/http.js';

export async function onRequestPost(context) {
  const { errorResponse, body } = await requireHostAndKV(context);
  if (errorResponse) return errorResponse;

  const current = await readState(context.env);

  try {
    let nextState;
    switch (body.action) {
      case 'book':
        nextState = bookSeats(current, body);
        break;
      case 'release':
        nextState = releaseSeats(current, body);
        break;
      case 'move':
        nextState = moveSeat(current, body);
        break;
      case 'reset':
        nextState = { ...createInitialState(), meta: current.meta };
        break;
      case 'import':
        nextState = normalizeState(body.state);
        nextState.updatedAt = new Date().toISOString();
        break;
      default:
        return json({ error: 'INVALID_ACTION', message: 'Unsupported seat action.' }, 400);
    }

    const payload = await writeState(context.env, nextState);
    return json(payload);
  } catch (err) {
    return json({ error: 'VALIDATION_ERROR', message: err.message || 'Invalid request.' }, 400);
  }
}
