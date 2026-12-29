// Socket.IO preserves order. Each new connection starts with a full snapshot.
export function applyRoomPatch(current, { changedPlayers, newLog, ...fields }) {
  const next = { ...current, ...fields };
  if (changedPlayers) {
    next.players = current.players.map(p => changedPlayers.find(update => update.id === p.id) || p);
  }
  if (newLog) next.log = current.log.concat(newLog).slice(-40);
  return next;
}
