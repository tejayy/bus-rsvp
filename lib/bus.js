export const ROWS = 10;
export const COLS = ['A', 'B', 'C', 'D'];
export const SEAT_IDS = Array.from({ length: ROWS }, (_, rowIdx) =>
  COLS.map((col) => `${rowIdx + 1}${col}`),
).flat();
export const TOTAL_SEATS = SEAT_IDS.length; // 40

const DEFAULT_META = {
  title: 'Wedding Family Bus',
  subtitle: 'Private Chartered Coach (40 Seats)',
  dateTime: 'Date & Departure Time — Tap Edit in Host Mode',
  pickupPoint: 'Pickup Location — Tap Edit in Host Mode',
  contactInfo: 'Coordinator Phone — Optional',
};

/**
 * Create a fresh 40-seat bus state.
 * @returns {object}
 */
export function createInitialState() {
  const seats = {};
  for (const id of SEAT_IDS) {
    seats[id] = null;
  }
  return {
    version: 1,
    meta: { ...DEFAULT_META },
    seats,
    updatedAt: new Date().toISOString(),
  };
}

function cleanText(value, maxLen = 80) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/**
 * Normalize an arbitrary persisted or imported state into a valid 40-seat object.
 * @param {unknown} raw
 * @returns {object}
 */
export function normalizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object') return base;

  const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  base.meta = {
    title: cleanText(meta.title, 80) || DEFAULT_META.title,
    subtitle: cleanText(meta.subtitle, 100) || DEFAULT_META.subtitle,
    dateTime: cleanText(meta.dateTime, 100) || DEFAULT_META.dateTime,
    pickupPoint: cleanText(meta.pickupPoint, 120) || DEFAULT_META.pickupPoint,
    contactInfo: cleanText(meta.contactInfo, 80) || DEFAULT_META.contactInfo,
  };

  const rawSeats = raw.seats && typeof raw.seats === 'object' ? raw.seats : {};
  for (const id of SEAT_IDS) {
    const entry = rawSeats[id];
    if (entry && typeof entry === 'object') {
      const guestName = cleanText(entry.guestName, 60);
      if (guestName) {
        base.seats[id] = {
          guestName,
          group: cleanText(entry.group, 40) || 'Family',
          phone: cleanText(entry.phone, 30),
          note: cleanText(entry.note, 120),
          bookedAt:
            typeof entry.bookedAt === 'string' && entry.bookedAt
              ? entry.bookedAt
              : new Date().toISOString(),
        };
      }
    }
  }

  base.updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt
      ? raw.updatedAt
      : new Date().toISOString();

  return base;
}

/**
 * Compute seat availability counters.
 * @param {object} state
 */
export function computeStats(state) {
  let booked = 0;
  for (const id of SEAT_IDS) {
    if (state.seats[id]) booked += 1;
  }
  const empty = TOTAL_SEATS - booked;
  return {
    total: TOTAL_SEATS,
    booked,
    empty,
    percentFull: Math.round((booked / TOTAL_SEATS) * 100),
  };
}

/**
 * Group booked seats by guest/family name + group tag for easy scanning.
 * @param {object} state
 */
export function groupBookings(state) {
  const map = new Map();
  for (const id of SEAT_IDS) {
    const booking = state.seats[id];
    if (!booking) continue;
    const key = `${booking.guestName.toLowerCase()}::${booking.group.toLowerCase()}`;
    if (!map.has(key)) {
      map.set(key, {
        guestName: booking.guestName,
        group: booking.group,
        phone: booking.phone,
        note: booking.note,
        seatIds: [],
      });
    }
    const item = map.get(key);
    item.seatIds.push(id);
    if (!item.phone && booking.phone) item.phone = booking.phone;
    if (!item.note && booking.note) item.note = booking.note;
  }
  return Array.from(map.values());
}

/**
 * Validate and allot one or more seats to a guest or family.
 */
export function bookSeats(state, payload) {
  const { seatIds, guestName, group, phone, note, allowOverwrite = false } = payload || {};
  if (!Array.isArray(seatIds) || seatIds.length === 0) {
    throw new Error('Select at least one seat.');
  }

  const cleanName = cleanText(guestName, 60);
  if (!cleanName) {
    throw new Error('Guest or family name is required.');
  }

  const uniqueSeatIds = [...new Set(seatIds)];
  for (const id of uniqueSeatIds) {
    if (!SEAT_IDS.includes(id)) {
      throw new Error(`Invalid seat ID: ${id}`);
    }
    if (!allowOverwrite && state.seats[id]) {
      throw new Error(`Seat ${id} is already booked for ${state.seats[id].guestName}.`);
    }
  }

  const next = normalizeState(state);
  const now = new Date().toISOString();
  const booking = {
    guestName: cleanName,
    group: cleanText(group, 40) || 'Family',
    phone: cleanText(phone, 30),
    note: cleanText(note, 120),
    bookedAt: now,
  };

  for (const id of uniqueSeatIds) {
    next.seats[id] = { ...booking };
  }
  next.updatedAt = now;
  return next;
}

/**
 * Release (unbook) one or more seats.
 */
export function releaseSeats(state, payload) {
  const { seatIds } = payload || {};
  if (!Array.isArray(seatIds) || seatIds.length === 0) {
    throw new Error('Select at least one seat to release.');
  }
  const next = normalizeState(state);
  for (const id of seatIds) {
    if (!SEAT_IDS.includes(id)) {
      throw new Error(`Invalid seat ID: ${id}`);
    }
    next.seats[id] = null;
  }
  next.updatedAt = new Date().toISOString();
  return next;
}

/**
 * Move a booking to an empty seat, or swap two booked seats.
 */
export function moveSeat(state, payload) {
  const { fromSeatId, toSeatId } = payload || {};
  if (!SEAT_IDS.includes(fromSeatId) || !SEAT_IDS.includes(toSeatId)) {
    throw new Error('Both source and destination seats must be valid.');
  }
  if (fromSeatId === toSeatId) {
    throw new Error('Source and destination seats must be different.');
  }
  if (!state.seats[fromSeatId]) {
    throw new Error(`Seat ${fromSeatId} is currently empty.`);
  }

  const next = normalizeState(state);
  const sourceBooking = next.seats[fromSeatId];
  const targetBooking = next.seats[toSeatId];
  next.seats[toSeatId] = sourceBooking;
  next.seats[fromSeatId] = targetBooking || null;
  next.updatedAt = new Date().toISOString();
  return next;
}

/**
 * Update bus trip metadata.
 */
export function updateMeta(state, patch) {
  const next = normalizeState(state);
  const metaPatch = patch && typeof patch === 'object' ? patch : {};
  const merged = {
    ...next.meta,
    ...metaPatch,
  };
  return normalizeState({
    ...next,
    meta: merged,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Build the public API payload from a bus state.
 */
export function buildResponsePayload(state, usingDefaultPin = false) {
  const normalized = normalizeState(state);
  return {
    ...normalized,
    stats: computeStats(normalized),
    groups: groupBookings(normalized),
    usingDefaultPin,
  };
}
