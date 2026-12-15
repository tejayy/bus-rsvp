const ROWS = 10;
const COLS = ['A', 'B', 'C', 'D'];
const SEAT_IDS = Array.from({ length: ROWS }, (_, r) => COLS.map((c) => `${r + 1}${c}`)).flat();

const GROUP_COLORS = {
  'Bride Family': '#9b2c2c',
  'Groom Family': '#1d4ed8',
  'Elders / VIP': '#b45309',
  Friends: '#0f766e',
  Family: '#6d28d9',
};

const appState = {
  bus: null,
  hostPin: sessionStorage.getItem('wedding_bus_pin') || '',
  isHost: false,
  selectedSeats: new Set(),
  movingFromSeat: null,
  editingSeats: [],
  editingOverwrite: false,
  filter: 'all',
  search: '',
  pinNoticeDismissed: false,
};

const el = {
  setupBanner: document.getElementById('setupBanner'),
  defaultPinBanner: document.getElementById('defaultPinBanner'),
  dismissPinNotice: document.getElementById('dismissPinNotice'),
  busTitle: document.getElementById('busTitle'),
  busSubtitle: document.getElementById('busSubtitle'),
  metaDateTime: document.getElementById('metaDateTime'),
  metaPickup: document.getElementById('metaPickup'),
  metaContact: document.getElementById('metaContact'),
  statTotal: document.getElementById('statTotal'),
  statEmpty: document.getElementById('statEmpty'),
  statBooked: document.getElementById('statBooked'),
  progressFill: document.getElementById('progressFill'),
  progressText: document.getElementById('progressText'),
  lastUpdated: document.getElementById('lastUpdated'),
  refreshBtn: document.getElementById('refreshBtn'),
  whatsappBtn: document.getElementById('whatsappBtn'),
  hostModeBtn: document.getElementById('hostModeBtn'),
  hostToolbar: document.getElementById('hostToolbar'),
  editMetaBtn: document.getElementById('editMetaBtn'),
  exportBtn: document.getElementById('exportBtn'),
  importInput: document.getElementById('importInput'),
  resetBusBtn: document.getElementById('resetBusBtn'),
  moveBanner: document.getElementById('moveBanner'),
  moveBannerText: document.getElementById('moveBannerText'),
  cancelMoveBtn: document.getElementById('cancelMoveBtn'),
  mapHint: document.getElementById('mapHint'),
  searchInput: document.getElementById('searchInput'),
  seatGrid: document.getElementById('seatGrid'),
  familyList: document.getElementById('familyList'),
  groupCountLabel: document.getElementById('groupCountLabel'),
  selectionBar: document.getElementById('selectionBar'),
  selectionCount: document.getElementById('selectionCount'),
  selectionCodes: document.getElementById('selectionCodes'),
  clearSelectionBtn: document.getElementById('clearSelectionBtn'),
  allotSelectedBtn: document.getElementById('allotSelectedBtn'),
  pinModal: document.getElementById('pinModal'),
  pinForm: document.getElementById('pinForm'),
  pinInput: document.getElementById('pinInput'),
  pinError: document.getElementById('pinError'),
  bookModal: document.getElementById('bookModal'),
  bookModalTitle: document.getElementById('bookModalTitle'),
  bookForm: document.getElementById('bookForm'),
  bookSeatList: document.getElementById('bookSeatList'),
  guestNameInput: document.getElementById('guestNameInput'),
  existingGuests: document.getElementById('existingGuests'),
  groupSelect: document.getElementById('groupSelect'),
  phoneInput: document.getElementById('phoneInput'),
  noteInput: document.getElementById('noteInput'),
  bookError: document.getElementById('bookError'),
  bookSubmitBtn: document.getElementById('bookSubmitBtn'),
  detailModal: document.getElementById('detailModal'),
  detailModalTitle: document.getElementById('detailModalTitle'),
  detailBody: document.getElementById('detailBody'),
  metaModal: document.getElementById('metaModal'),
  metaForm: document.getElementById('metaForm'),
  metaTitleInput: document.getElementById('metaTitleInput'),
  metaSubtitleInput: document.getElementById('metaSubtitleInput'),
  metaDateInput: document.getElementById('metaDateInput'),
  metaPickupInput: document.getElementById('metaPickupInput'),
  metaContactInput: document.getElementById('metaContactInput'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 3000);
}

function openModal(modal) {
  modal.classList.remove('hidden');
}

function closeModal(modal) {
  modal.classList.add('hidden');
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  if (appState.hostPin) {
    headers.set('x-host-pin', appState.hostPin);
  }
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || `Request failed (${response.status})`);
    err.code = data.error;
    err.status = response.status;
    throw err;
  }
  return data;
}

async function loadBusState({ silent = false } = {}) {
  try {
    const data = await apiFetch('/api/bus');
    appState.bus = data;
    el.setupBanner.classList.add('hidden');
    render();
    if (!silent) showToast('Seat map updated');
  } catch (err) {
    if (err.code === 'KV_NOT_BOUND') {
      el.setupBanner.textContent =
        'Setup required: Bind a Cloudflare KV namespace named BUS_KV to your Pages project (Settings -> Functions -> KV namespace bindings), then redeploy.';
      el.setupBanner.classList.remove('hidden');
    } else if (!silent) {
      showToast(err.message);
    }
  }
}

async function verifySavedPin() {
  if (!appState.hostPin) return;
  try {
    await apiFetch('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ pin: appState.hostPin }),
    });
    appState.isHost = true;
  } catch {
    appState.hostPin = '';
    appState.isHost = false;
    sessionStorage.removeItem('wedding_bus_pin');
  }
}

function matchesSearch(seatId, booking) {
  const q = appState.search.trim().toLowerCase();
  if (!q) return true;
  if (seatId.toLowerCase().includes(q)) return true;
  if (!booking) return false;
  return (
    booking.guestName.toLowerCase().includes(q) ||
    booking.group.toLowerCase().includes(q) ||
    (booking.note && booking.note.toLowerCase().includes(q))
  );
}

function matchesFilter(booking) {
  if (appState.filter === 'empty') return !booking;
  if (appState.filter === 'booked') return Boolean(booking);
  return true;
}

function render() {
  const bus = appState.bus;
  if (!bus) return;

  const { meta, stats, groups, seats, updatedAt, usingDefaultPin } = bus;

  el.busTitle.textContent = meta.title;
  el.busSubtitle.textContent = meta.subtitle;
  el.metaDateTime.textContent = meta.dateTime;
  el.metaPickup.textContent = meta.pickupPoint;
  el.metaContact.textContent = meta.contactInfo;

  el.statTotal.textContent = String(stats.total);
  el.statEmpty.textContent = String(stats.empty);
  el.statBooked.textContent = String(stats.booked);
  el.progressFill.style.width = `${stats.percentFull}%`;
  el.progressText.textContent = `${stats.empty} of ${stats.total} seats empty (${stats.percentFull}% full)`;
  el.lastUpdated.textContent = updatedAt ? `Updated ${formatTime(updatedAt)}` : '';

  // Host UI visibility
  el.hostModeBtn.textContent = appState.isHost ? 'Exit Host Mode' : 'Host Mode';
  el.hostToolbar.classList.toggle('hidden', !appState.isHost);
  document.querySelectorAll('.host-only-inline').forEach((node) => {
    node.classList.toggle('hidden', !appState.isHost);
  });

  el.defaultPinBanner.classList.toggle(
    'hidden',
    !(appState.isHost && usingDefaultPin && !appState.pinNoticeDismissed),
  );

  if (appState.movingFromSeat) {
    const movingGuest = seats[appState.movingFromSeat]?.guestName || '';
    el.moveBannerText.textContent = `Moving seat ${appState.movingFromSeat} (${movingGuest}) — tap any empty seat to move, or a booked seat to swap.`;
    el.moveBanner.classList.remove('hidden');
  } else {
    el.moveBanner.classList.add('hidden');
  }

  el.mapHint.textContent = appState.isHost
    ? 'Tap empty seats to select & allot, or tap a full seat to edit/move'
    : 'Tap any seat to check availability or guest details';

  renderSeatGrid(seats);
  renderFamilyList(groups);
  renderSelectionBar();
  renderGuestDatalist(groups);
}

function renderSeatGrid(seats) {
  el.seatGrid.replaceChildren();
  const hasSearch = appState.search.trim().length > 0;

  for (let r = 1; r <= ROWS; r += 1) {
    const rowEl = document.createElement('div');
    rowEl.className = 'seat-row';

    const leftSeats = [`${r}A`, `${r}B`];
    const rightSeats = [`${r}C`, `${r}D`];

    for (const id of leftSeats) {
      rowEl.appendChild(createSeatButton(id, seats[id], hasSearch));
    }

    const rowNum = document.createElement('div');
    rowNum.className = 'row-num';
    rowNum.textContent = String(r);
    rowEl.appendChild(rowNum);

    for (const id of rightSeats) {
      rowEl.appendChild(createSeatButton(id, seats[id], hasSearch));
    }

    el.seatGrid.appendChild(rowEl);
  }
}

function createSeatButton(seatId, booking, hasSearch) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.seatId = seatId;

  const isSelected = appState.selectedSeats.has(seatId);
  const isMoving = appState.movingFromSeat === seatId;
  const searchMatch = matchesSearch(seatId, booking);
  const filterMatch = matchesFilter(booking);
  const visibleMatch = searchMatch && filterMatch;

  const classes = ['seat-btn', booking ? 'seat-booked' : 'seat-empty'];
  if (isSelected) classes.push('seat-selected');
  if (isMoving) classes.push('seat-moving');
  if (hasSearch && visibleMatch) classes.push('seat-match');
  if (!visibleMatch) classes.push('seat-dimmed');
  btn.className = classes.join(' ');

  btn.setAttribute(
    'aria-label',
    booking ? `Seat ${seatId}, booked for ${booking.guestName}` : `Seat ${seatId}, empty`,
  );

  if (booking) {
    const dot = document.createElement('span');
    dot.className = 'seat-group-dot';
    dot.style.backgroundColor = GROUP_COLORS[booking.group] || '#8f2232';
    btn.appendChild(dot);
  }

  const codeEl = document.createElement('span');
  codeEl.className = 'seat-code';
  codeEl.textContent = seatId;

  const subEl = document.createElement('span');
  subEl.className = 'seat-sub';
  subEl.textContent = isSelected ? 'Selected' : booking ? booking.guestName : 'Empty';

  btn.append(codeEl, subEl);
  btn.addEventListener('click', () => handleSeatClick(seatId));
  return btn;
}

function renderFamilyList(groups) {
  el.familyList.replaceChildren();
  const q = appState.search.trim().toLowerCase();

  const filtered = q
    ? groups.filter(
        (g) =>
          g.guestName.toLowerCase().includes(q) ||
          g.group.toLowerCase().includes(q) ||
          g.seatIds.some((id) => id.toLowerCase().includes(q)),
      )
    : groups;

  el.groupCountLabel.textContent = `${groups.length} ${groups.length === 1 ? 'family / booking' : 'families / bookings'}`;

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent =
      groups.length === 0
        ? 'All 40 seats are currently empty. Switch to Host Mode to start allotting seats.'
        : 'No matching guests or seat numbers found.';
    el.familyList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement('div');
    card.className = 'family-card';
    card.addEventListener('click', () => {
      el.searchInput.value = item.guestName;
      appState.search = item.guestName;
      render();
      const firstSeatBtn = el.seatGrid.querySelector(`[data-seat-id="${item.seatIds[0]}"]`);
      firstSeatBtn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const top = document.createElement('div');
    top.className = 'family-card-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'family-name';
    nameEl.textContent = `${item.guestName} (${item.seatIds.length})`;

    const tagEl = document.createElement('span');
    tagEl.className = 'group-tag';
    tagEl.textContent = item.group;
    tagEl.style.borderColor = GROUP_COLORS[item.group] || 'var(--border)';

    top.append(nameEl, tagEl);
    card.appendChild(top);

    const chips = document.createElement('div');
    chips.className = 'seat-chips';
    for (const id of item.seatIds) {
      const chip = document.createElement('span');
      chip.className = 'seat-chip';
      chip.textContent = id;
      chips.appendChild(chip);
    }
    card.appendChild(chips);

    if (item.note || item.phone) {
      const noteEl = document.createElement('p');
      noteEl.className = 'family-note';
      noteEl.textContent = [item.note, item.phone].filter(Boolean).join(' • ');
      card.appendChild(noteEl);
    }

    el.familyList.appendChild(card);
  }
}

function renderSelectionBar() {
  const count = appState.selectedSeats.size;
  if (!appState.isHost || count === 0) {
    el.selectionBar.classList.add('hidden');
    return;
  }
  const sorted = sortSeatIds([...appState.selectedSeats]);
  el.selectionCount.textContent = `${count} ${count === 1 ? 'seat' : 'seats'} selected`;
  el.selectionCodes.textContent = sorted.join(', ');
  el.selectionBar.classList.remove('hidden');
}

function renderGuestDatalist(groups) {
  el.existingGuests.replaceChildren();
  for (const item of groups) {
    const opt = document.createElement('option');
    opt.value = item.guestName;
    el.existingGuests.appendChild(opt);
  }
}

function sortSeatIds(ids) {
  return [...ids].sort((a, b) => SEAT_IDS.indexOf(a) - SEAT_IDS.indexOf(b));
}

async function handleSeatClick(seatId) {
  const booking = appState.bus.seats[seatId];

  if (appState.isHost && appState.movingFromSeat) {
    if (seatId === appState.movingFromSeat) {
      appState.movingFromSeat = null;
      render();
      return;
    }
    try {
      const updated = await apiFetch('/api/seats', {
        method: 'POST',
        body: JSON.stringify({
          action: 'move',
          fromSeatId: appState.movingFromSeat,
          toSeatId: seatId,
        }),
      });
      const from = appState.movingFromSeat;
      appState.movingFromSeat = null;
      appState.bus = updated;
      render();
      showToast(booking ? `Swapped ${from} and ${seatId}` : `Moved ${from} to ${seatId}`);
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  if (appState.isHost && !booking) {
    if (appState.selectedSeats.has(seatId)) {
      appState.selectedSeats.delete(seatId);
    } else {
      appState.selectedSeats.add(seatId);
    }
    render();
    return;
  }

  openSeatDetailModal(seatId, booking);
}

function openBookModal(seatIds, existingBooking = null, overwrite = false) {
  const sorted = sortSeatIds(seatIds);
  appState.editingSeats = sorted;
  appState.editingOverwrite = overwrite;

  el.bookModalTitle.textContent = existingBooking ? `Edit Seat ${sorted.join(', ')}` : 'Allot Seats';
  el.bookSeatList.textContent = `Seats (${sorted.length}): ${sorted.join(', ')}`;
  el.guestNameInput.value = existingBooking ? existingBooking.guestName : '';
  el.groupSelect.value = existingBooking ? existingBooking.group : 'Bride Family';
  el.phoneInput.value = existingBooking ? existingBooking.phone || '' : '';
  el.noteInput.value = existingBooking ? existingBooking.note || '' : '';
  el.bookSubmitBtn.textContent = existingBooking ? 'Save Changes' : 'Confirm Allotment';
  el.bookError.classList.add('hidden');

  openModal(el.bookModal);
  el.guestNameInput.focus();
}

function openSeatDetailModal(seatId, booking) {
  el.detailModalTitle.textContent = `Seat ${seatId}`;
  el.detailBody.replaceChildren();

  if (!booking) {
    const p = document.createElement('p');
    p.textContent = `Seat ${seatId} is currently empty and available.`;
    el.detailBody.appendChild(p);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-ghost';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => closeModal(el.detailModal));
    footer.appendChild(closeBtn);
    el.detailBody.appendChild(footer);
    openModal(el.detailModal);
    return;
  }

  const sameFamilySeats = SEAT_IDS.filter((id) => {
    const s = appState.bus.seats[id];
    return s && s.guestName.toLowerCase() === booking.guestName.toLowerCase();
  });

  const list = document.createElement('div');
  list.className = 'detail-list';

  const rows = [
    ['Status', 'Full (Booked)'],
    ['Allotted To', booking.guestName],
    ['Group / Side', booking.group],
    ['Family Seats', sameFamilySeats.join(', ')],
  ];
  if (booking.phone) rows.push(['Phone', booking.phone]);
  if (booking.note) rows.push(['Note', booking.note]);

  for (const [label, value] of rows) {
    const row = document.createElement('div');
    row.className = 'detail-row';
    const k = document.createElement('span');
    k.textContent = label;
    const v = document.createElement('strong');
    v.textContent = value;
    row.append(k, v);
    list.appendChild(row);
  }
  el.detailBody.appendChild(list);

  const footer = document.createElement('div');
  footer.className = 'modal-footer';

  if (appState.isHost) {
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost';
    editBtn.textContent = 'Edit Seat';
    editBtn.addEventListener('click', () => {
      closeModal(el.detailModal);
      openBookModal([seatId], booking, true);
    });

    const moveBtn = document.createElement('button');
    moveBtn.type = 'button';
    moveBtn.className = 'btn btn-secondary';
    moveBtn.textContent = 'Move / Swap';
    moveBtn.addEventListener('click', () => {
      closeModal(el.detailModal);
      appState.selectedSeats.clear();
      appState.movingFromSeat = seatId;
      render();
    });

    const releaseBtn = document.createElement('button');
    releaseBtn.type = 'button';
    releaseBtn.className = 'btn btn-danger-ghost';
    releaseBtn.textContent = `Release ${seatId}`;
    releaseBtn.addEventListener('click', () => releaseSeatIds([seatId]));

    footer.append(editBtn, moveBtn, releaseBtn);

    if (sameFamilySeats.length > 1) {
      const releaseAllBtn = document.createElement('button');
      releaseAllBtn.type = 'button';
      releaseAllBtn.className = 'btn btn-danger';
      releaseAllBtn.textContent = `Release All (${sameFamilySeats.length})`;
      releaseAllBtn.addEventListener('click', () => releaseSeatIds(sameFamilySeats));
      footer.appendChild(releaseAllBtn);
    }
  } else {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-primary';
    closeBtn.textContent = 'Done';
    closeBtn.addEventListener('click', () => closeModal(el.detailModal));
    footer.appendChild(closeBtn);
  }

  el.detailBody.appendChild(footer);
  openModal(el.detailModal);
}

async function releaseSeatIds(seatIds) {
  try {
    const updated = await apiFetch('/api/seats', {
      method: 'POST',
      body: JSON.stringify({ action: 'release', seatIds }),
    });
    appState.bus = updated;
    closeModal(el.detailModal);
    render();
    showToast(`Released ${seatIds.join(', ')}`);
  } catch (err) {
    showToast(err.message);
  }
}

async function copyWhatsAppSummary() {
  if (!appState.bus) return;
  const { meta, stats, seats } = appState.bus;
  const emptyList = SEAT_IDS.filter((id) => !seats[id]);
  const lines = [
    `*${meta.title}*`,
    meta.dateTime,
    `Pickup: ${meta.pickupPoint}`,
    '',
    `Total Seats: ${stats.total}`,
    `Full (Booked): ${stats.booked}`,
    `Empty (Available): ${stats.empty}`,
    emptyList.length > 0 ? `Available Seats: ${emptyList.join(', ')}` : 'Bus is completely full!',
    '',
    `Live seat map: ${window.location.origin}`,
  ];
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    showToast('WhatsApp summary copied!');
  } catch {
    showToast('Could not copy automatically — please copy the page URL.');
  }
}

// Event Wiring
el.refreshBtn.addEventListener('click', () => loadBusState());
el.whatsappBtn.addEventListener('click', copyWhatsAppSummary);

el.dismissPinNotice.addEventListener('click', () => {
  appState.pinNoticeDismissed = true;
  render();
});

el.hostModeBtn.addEventListener('click', () => {
  if (appState.isHost) {
    appState.isHost = false;
    appState.hostPin = '';
    appState.selectedSeats.clear();
    appState.movingFromSeat = null;
    sessionStorage.removeItem('wedding_bus_pin');
    render();
    showToast('Switched to Family View');
    return;
  }
  el.pinInput.value = '';
  el.pinError.classList.add('hidden');
  openModal(el.pinModal);
  el.pinInput.focus();
});

el.pinForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const pin = el.pinInput.value.trim();
  if (!pin) return;
  try {
    await apiFetch('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
    appState.hostPin = pin;
    appState.isHost = true;
    sessionStorage.setItem('wedding_bus_pin', pin);
    closeModal(el.pinModal);
    await loadBusState({ silent: true });
    showToast('Host Mode unlocked');
  } catch (err) {
    el.pinError.textContent = err.message || 'Incorrect Host PIN';
    el.pinError.classList.remove('hidden');
  }
});

el.clearSelectionBtn.addEventListener('click', () => {
  appState.selectedSeats.clear();
  render();
});

el.allotSelectedBtn.addEventListener('click', () => {
  if (appState.selectedSeats.size === 0) return;
  openBookModal([...appState.selectedSeats], null, false);
});

el.bookForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  el.bookError.classList.add('hidden');

  try {
    const updated = await apiFetch('/api/seats', {
      method: 'POST',
      body: JSON.stringify({
        action: 'book',
        seatIds: appState.editingSeats,
        guestName: el.guestNameInput.value.trim(),
        group: el.groupSelect.value,
        phone: el.phoneInput.value.trim(),
        note: el.noteInput.value.trim(),
        allowOverwrite: appState.editingOverwrite,
      }),
    });
    appState.bus = updated;
    appState.selectedSeats.clear();
    closeModal(el.bookModal);
    render();
    showToast(`Saved ${appState.editingSeats.length} ${appState.editingSeats.length === 1 ? 'seat' : 'seats'}`);
  } catch (err) {
    el.bookError.textContent = err.message;
    el.bookError.classList.remove('hidden');
  }
});

el.editMetaBtn.addEventListener('click', () => {
  if (!appState.bus) return;
  const { meta } = appState.bus;
  el.metaTitleInput.value = meta.title;
  el.metaSubtitleInput.value = meta.subtitle;
  el.metaDateInput.value = meta.dateTime;
  el.metaPickupInput.value = meta.pickupPoint;
  el.metaContactInput.value = meta.contactInfo;
  openModal(el.metaModal);
});

el.metaForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const updated = await apiFetch('/api/meta', {
      method: 'PUT',
      body: JSON.stringify({
        title: el.metaTitleInput.value.trim(),
        subtitle: el.metaSubtitleInput.value.trim(),
        dateTime: el.metaDateInput.value.trim(),
        pickupPoint: el.metaPickupInput.value.trim(),
        contactInfo: el.metaContactInput.value.trim(),
      }),
    });
    appState.bus = updated;
    closeModal(el.metaModal);
    render();
    showToast('Wedding bus details updated');
  } catch (err) {
    showToast(err.message);
  }
});

el.exportBtn.addEventListener('click', () => {
  if (!appState.bus) return;
  const blob = new Blob([JSON.stringify(appState.bus, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wedding-bus-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

el.importInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const updated = await apiFetch('/api/seats', {
      method: 'POST',
      body: JSON.stringify({ action: 'import', state: parsed }),
    });
    appState.bus = updated;
    appState.selectedSeats.clear();
    render();
    showToast('Backup restored');
  } catch (err) {
    showToast(err.message || 'Invalid backup file');
  }
});

el.resetBusBtn.addEventListener('click', async () => {
  if (!window.confirm('Clear all 40 seat bookings? Bus title and pickup info will be kept.')) {
    return;
  }
  try {
    const updated = await apiFetch('/api/seats', {
      method: 'POST',
      body: JSON.stringify({ action: 'reset' }),
    });
    appState.bus = updated;
    appState.selectedSeats.clear();
    appState.movingFromSeat = null;
    render();
    showToast('All 40 seats cleared');
  } catch (err) {
    showToast(err.message);
  }
});

el.cancelMoveBtn.addEventListener('click', () => {
  appState.movingFromSeat = null;
  render();
});

el.searchInput.addEventListener('input', (event) => {
  appState.search = event.target.value;
  render();
});

document.querySelectorAll('.pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    appState.filter = btn.dataset.filter || 'all';
    render();
  });
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = document.getElementById(btn.dataset.close);
    if (target) closeModal(target);
  });
});

document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeModal(backdrop);
  });
});

// Auto-refresh every 30s in Family View when tab is active
setInterval(() => {
  if (document.hidden || appState.isHost) return;
  loadBusState({ silent: true });
}, 30000);

// Boot
(async function init() {
  await verifySavedPin();
  await loadBusState({ silent: true });
})();
