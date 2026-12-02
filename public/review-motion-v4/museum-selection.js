// A second activation opens a particle conversation across the whole museum.
export function nextExhibitSelection(current, playerId) {
  if (!playerId) return {playerId:null, phase:'plaster'};
  if (current.playerId !== playerId) return {playerId, phase:'colour'};
  return {playerId, phase:current.phase === 'colour' ? 'particles' : 'colour'};
}
export function exhibitAppearance(selection, playerId) {
  return {colour:playerId && selection.playerId===playerId ? 1 : 0,
    dissolve:selection.phase==='particles' ? 1 : 0};
}
// Alternate the direction within each chronological ring; labels stay outward.
export function exhibitFacing(index, decade) {
  return (index + Math.floor(decade / 10)) % 2 === 0 ? Math.PI : 0;
}
