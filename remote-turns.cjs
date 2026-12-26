"use strict";
// Turns and reservations (AG-08). They only decide who may ask for the control first: the control itself is always
// given by remote-control.cjs, which needs a confirmed reception. Nobody who holds a radio is ever cut by this module.
const crypto = require("node:crypto");

const OFFER_MS = 60_000; // time the first in the queue has to take the control
const ABSENT_MS = 30_000; // a queued client that stops asking loses its place
const MAX_QUEUE = 16;
const MIN_RESERVATION_MS = 10 * 60_000;
const MAX_RESERVATION_MS = 4 * 3_600_000;
const HORIZON_MS = 14 * 86_400_000;
const MAX_PER_OPERATOR = 5;
const MAX_RESERVATIONS = 500;

const isReservation = item => item !== null && typeof item === "object" && typeof item.id === "string" && typeof item.radioId === "string" &&
  typeof item.operatorId === "string" && Number.isSafeInteger(item.start) && Number.isSafeInteger(item.end) && item.end > item.start;

// `radioState(radioId)` = { free, receiving }: free means nobody holds it. `wall` dates the reservations, `mono` times the offers.
function createTurns({ load = () => [], save = () => {}, log = () => {}, radioState, wall = Date.now, mono = () => performance.now() }) {
  const stored = load();
  let reservations = (Array.isArray(stored) ? stored : []).filter(isReservation).slice(0, MAX_RESERVATIONS);
  const queues = new Map(); // radioId -> [{ clientId, operatorId, seenAt, offeredAt }]

  const prune = () => { reservations = reservations.filter(item => item.end > wall()); };
  const activeOf = radioId => reservations.find(item => item.radioId === radioId && item.start <= wall() && item.end > wall()) ?? null;

  // Evaluated on every question, so there are no timers. Absent clients and expired offers leave the queue here.
  function settle(radioId) {
    const { free, receiving } = radioState(radioId);
    let queue = (queues.get(radioId) ?? []).filter(item => mono() - item.seenAt < ABSENT_MS);
    if (!free) for (const item of queue) item.offeredAt = null;
    else if (receiving) {
      if (queue[0]?.offeredAt != null && mono() - queue[0].offeredAt >= OFFER_MS) {
        log({ action: "turn-expired", radioId, clientId: queue[0].clientId, operatorId: queue[0].operatorId });
        queue = queue.slice(1);
      }
      if (queue[0] && queue[0].offeredAt === null) {
        queue[0].offeredAt = mono();
        log({ action: "turn-offered", radioId, clientId: queue[0].clientId, operatorId: queue[0].operatorId });
      }
    }
    if (queue.length) queues.set(radioId, queue); else queues.delete(radioId);
    return queue;
  }

  // null = may ask for the control; otherwise why not. The caller never asks for the client that already holds the radio.
  function refusal(radioId, { clientId, operatorId }) {
    const active = activeOf(radioId);
    if (active) return active.operatorId === operatorId ? null : "reserved";
    const queue = settle(radioId);
    return queue.length && queue[0].clientId !== clientId ? "turn" : null;
  }

  function taken(radioId, clientId) {
    const queue = (queues.get(radioId) ?? []).filter(item => item.clientId !== clientId);
    if (queue.length) queues.set(radioId, queue); else queues.delete(radioId);
  }

  function seen(clientId) {
    for (const queue of queues.values()) for (const item of queue) if (item.clientId === clientId) item.seenAt = mono();
  }

  function join(radioId, { clientId, operatorId }) {
    const queue = settle(radioId);
    if (queue.some(item => item.clientId === clientId)) return { ok: true };
    if (radioState(radioId).free && !queue.length) return { ok: false, reason: "free" };
    if (queue.length >= MAX_QUEUE) return { ok: false, reason: "full" };
    queues.set(radioId, [...queue, { clientId, operatorId, seenAt: mono(), offeredAt: null }]);
    log({ action: "turn-join", radioId, clientId, operatorId });
    return { ok: true };
  }

  function leave(radioId, { clientId, operatorId }) {
    if ((queues.get(radioId) ?? []).some(item => item.clientId === clientId)) log({ action: "turn-leave", radioId, clientId, operatorId });
    taken(radioId, clientId);
    return { ok: true };
  }

  function commit(next, entry) {
    save(next); // throws before anything changes in memory
    reservations = next;
    log(entry);
  }

  function reserve(radioId, { clientId, operatorId, start, end }) {
    prune();
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < wall() - 60_000 || start > wall() + HORIZON_MS ||
      end - start < MIN_RESERVATION_MS || end - start > MAX_RESERVATION_MS) return { ok: false, reason: "time" };
    if (reservations.some(item => item.radioId === radioId && start < item.end && end > item.start)) return { ok: false, reason: "overlap" };
    if (reservations.length >= MAX_RESERVATIONS || reservations.filter(item => item.operatorId === operatorId).length >= MAX_PER_OPERATOR) return { ok: false, reason: "limit" };
    const item = { id: crypto.randomBytes(8).toString("hex"), radioId, operatorId, start, end };
    commit([...reservations, item].sort((a, b) => a.start - b.start), { action: "reserve", radioId, clientId, operatorId, id: item.id, start, end });
    return { ok: true, id: item.id };
  }

  // `operatorId` null = the administrator, who may remove any reservation.
  function cancel(radioId, { id, clientId = null, operatorId = null }) {
    const item = reservations.find(entry => entry.id === id && entry.radioId === radioId && (operatorId === null || entry.operatorId === operatorId));
    if (!item) return { ok: false, reason: "unknown" };
    commit(reservations.filter(entry => entry !== item), { action: "cancel", radioId, clientId, operatorId, id });
    return { ok: true };
  }

  // What one client sees of a radio: never who the others are.
  function view(radioId, { clientId, operatorId }) {
    prune();
    const queue = settle(radioId);
    const position = queue.findIndex(item => item.clientId === clientId);
    const offered = position === 0 && queue[0].offeredAt !== null && radioState(radioId).free;
    return {
      waiting: queue.length, position: position + 1,
      offerMs: offered ? Math.max(0, Math.round(OFFER_MS - (mono() - queue[0].offeredAt))) : null,
      reservations: reservations.filter(item => item.radioId === radioId).map(({ id, start, end, operatorId: owner }) => (owner === operatorId ? { id, start, end, mine: true } : { start, end, mine: false }))
    };
  }

  const list = () => { prune(); return structuredClone(reservations); };
  return { refusal, taken, seen, join, leave, reserve, cancel, view, list };
}

module.exports = { createTurns, OFFER_MS, ABSENT_MS };
