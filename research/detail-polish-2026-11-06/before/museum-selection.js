// One exhibit can be active. A second activation opens its particle conversation.
export function nextExhibitSelection(current, playerId) {
  if (!playerId) return {playerId:null, phase:'plaster'};
  if (current.playerId !== playerId) return {playerId, phase:'colour'};
  return {playerId, phase:current.phase === 'colour' ? 'particles' : 'colour'};
}
