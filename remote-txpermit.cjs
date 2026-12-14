"use strict";

// Pure TX permit check (design §7, §9, §16.2). No state, no I/O. Returns null or the user-facing refusal text.
// The radio fields are reserved: they are constant false in production and only tests set them.

const refuse = text => text;

function txPermit(input) {
  const { radio, groupShared, entry, client, controlHolder, permission, request, groupTx, existingGuards } = input ?? {};

  const validId = value => typeof value === "string" && value.length > 0;
  if (radio?.adminTxEnabled !== true) return refuse("TX no activada por el administrador para este equipo.");

  // Control belongs to one client (one installation), not to the operator, who may have several clients.
  if (client?.active !== true || !validId(client?.id) || !validId(client?.operatorId) || controlHolder !== client.id) {
    return refuse("Hace falta ser el cliente activo con el control.");
  }
  // The entry comes from the connection itself, never from client data; "relay" also needs the administrator's per-operator grant.
  const entryAllowed = entry === "lan" || (entry === "relay" && permission?.transmitRemote === true);
  if (!entryAllowed) return refuse("La TX solo se admite desde la red local o el relé con permiso.");

  if (permission?.transmit !== true) return refuse("Sin permiso para transmitir.");
  const bands = permission?.bands;
  if (!Array.isArray(bands) || !bands.every(band => typeof band === "string") || !bands.includes(request?.band)) return refuse("Banda fuera del permiso.");
  const power = request?.powerW;
  if (!Number.isFinite(power) || power < 0 || !Number.isFinite(permission?.maxPowerW) || power > permission.maxPowerW) {
    // RFPOWER could not be read, so the rated power is counted: say so instead of the generic text.
    if (request?.powerUnknown === true && Number.isFinite(power) && power >= 0 && Number.isFinite(permission?.maxPowerW)) {
      return refuse(`Potencia desconocida: se cuenta la nominal (${power} W), por encima del permiso (${permission.maxPowerW} W).`);
    }
    return refuse("Potencia fuera del permiso.");
  }

  if (groupTx?.ok !== true) return refuse("Recurso del grupo no disponible para transmitir.");

  // Fail closed: only an explicit null means every current guard passed.
  if (existingGuards !== null) {
    // The guard text is never passed through: it could carry ids.
    return refuse(typeof existingGuards === "string" && existingGuards ? "Una protección actual impide transmitir." : "TX no disponible en este modo.");
  }

  const protection = radio?.physicalProtection;
  if (protection?.txTimeLimitOrCutoff !== true) return refuse("Falta la protección física de límite de tiempo o corte.");
  // Fail closed: unless the group is known not to share anything, the physical interlock is required.
  if (groupShared !== false && protection?.groupInterlock !== true) return refuse("Falta el bloqueo físico entre equipos del grupo.");

  if (radio?.noForwardingConfirmed !== true) return refuse("No se ha confirmado que no haya reenvíos a la red local.");

  return null;
}

module.exports = { txPermit };
