(() => {
  "use strict";

  function normalize(vector) {
    const length = Math.hypot(vector.x, vector.y);
    if (length === 0) return { x: 1, y: 0 };
    return { x: vector.x / length, y: vector.y / length };
  }

  function reflect(direction, mirrorAngle) {
    const incoming = normalize(direction);
    const outgoingAngle = 2 * mirrorAngle - Math.atan2(incoming.y, incoming.x);
    return { x: Math.cos(outgoingAngle), y: Math.sin(outgoingAngle) };
  }

  function requiredMirrorAngle(source, mirror, receiver) {
    const incoming = Math.atan2(mirror.y - source.y, mirror.x - source.x);
    const outgoing = Math.atan2(receiver.y - mirror.y, receiver.x - mirror.x);
    return (incoming + outgoing) / 2;
  }

  function rayHitsCircle(origin, direction, center, radius, maxDistance) {
    const ray = normalize(direction);
    const offset = { x: center.x - origin.x, y: center.y - origin.y };
    const along = offset.x * ray.x + offset.y * ray.y;
    if (along < 0 || along > maxDistance) return false;
    const closestX = origin.x + ray.x * along;
    const closestY = origin.y + ray.y * along;
    return Math.hypot(center.x - closestX, center.y - closestY) <= radius;
  }

  window.KineticPhysics = Object.freeze({ normalize, reflect, requiredMirrorAngle, rayHitsCircle });
})();