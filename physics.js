(() => {
  "use strict";

  const EPSILON = 1e-9;

  function add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y };
  }

  function subtract(a, b) {
    return { x: a.x - b.x, y: a.y - b.y };
  }

  function scale(vector, amount) {
    return { x: vector.x * amount, y: vector.y * amount };
  }

  function magnitude(vector) {
    return Math.hypot(vector.x, vector.y);
  }

  function normalize(vector) {
    const length = magnitude(vector);
    if (length <= EPSILON) return { x: 0, y: 0 };
    return { x: vector.x / length, y: vector.y / length };
  }

  function dot(a, b) {
    return a.x * b.x + a.y * b.y;
  }

  function distance(a, b) {
    return magnitude(subtract(a, b));
  }

  function advanceWithinBounds(position, direction, distanceToTravel, minimum, maximum) {
    const lower = Math.min(minimum, maximum);
    const upper = Math.max(minimum, maximum);
    const span = upper - lower;
    if (span <= EPSILON) return { position: lower, direction: 0 };

    const boundedPosition = Math.max(lower, Math.min(upper, position));
    const normalizedDirection = direction < 0 ? -1 : 1;
    const cycleLength = span * 2;
    // Unfold the back-and-forth path into a wrapped cycle to preserve overshoot.
    const phase = normalizedDirection > 0
      ? boundedPosition - lower
      : cycleLength - (boundedPosition - lower);
    const nextPhase = ((phase + Math.max(0, distanceToTravel)) % cycleLength + cycleLength) % cycleLength;

    if (nextPhase < span) return { position: lower + nextPhase, direction: 1 };
    return { position: upper - (nextPhase - span), direction: -1 };
  }

  function degreesToRadians(degrees) {
    return degrees * Math.PI / 180;
  }

  function radiansToDegrees(radians) {
    return radians * 180 / Math.PI;
  }

  function mirrorNormalFromAngle(mirrorAngle) {
    return { x: -Math.sin(mirrorAngle), y: Math.cos(mirrorAngle) };
  }

  function reflect(direction, normal) {
    const incoming = normalize(direction);
    const unitNormal = normalize(normal);
    if (magnitude(incoming) <= EPSILON) return { x: 0, y: 0 };
    if (magnitude(unitNormal) <= EPSILON) return incoming;

    // Reflect the incident vector about the mirror plane's normal.
    const reflected = subtract(incoming, scale(unitNormal, 2 * dot(incoming, unitNormal)));
    return normalize(reflected);
  }

  function mirrorEndpoints(center, mirrorAngle, halfLength) {
    const tangent = { x: Math.cos(mirrorAngle), y: Math.sin(mirrorAngle) };
    const halfVector = scale(tangent, Math.max(0, halfLength));
    return {
      start: subtract(center, halfVector),
      end: add(center, halfVector)
    };
  }

  function cross(a, b) {
    return a.x * b.y - a.y * b.x;
  }

  function raySegmentIntersection(origin, direction, segmentStart, segmentEnd) {
    const ray = normalize(direction);
    const segment = subtract(segmentEnd, segmentStart);
    if (magnitude(ray) <= EPSILON) return null;

    if (magnitude(segment) <= EPSILON) {
      const along = dot(subtract(segmentStart, origin), ray);
      const closest = add(origin, scale(ray, along));
      if (along < -EPSILON || distance(closest, segmentStart) > EPSILON) return null;
      const rayDistance = Math.max(0, along);
      return { point: add(origin, scale(ray, rayDistance)), distance: rayDistance, segmentPosition: 0 };
    }

    const offset = subtract(segmentStart, origin);
    const denominator = cross(ray, segment);
    if (Math.abs(denominator) <= EPSILON) return null;

    // Cross products produce the ray distance and segment fraction for their intersection.
    const rayDistance = cross(offset, segment) / denominator;
    const segmentPosition = cross(offset, ray) / denominator;
    if (rayDistance < -EPSILON || segmentPosition < -EPSILON || segmentPosition > 1 + EPSILON) return null;

    const boundedDistance = Math.max(0, rayDistance);
    return {
      point: add(origin, scale(ray, boundedDistance)),
      distance: boundedDistance,
      segmentPosition: Math.max(0, Math.min(1, segmentPosition))
    };
  }

  function rayMirrorIntersection(origin, direction, center, mirrorAngle, halfLength) {
    const endpoints = mirrorEndpoints(center, mirrorAngle, halfLength);
    const intersection = raySegmentIntersection(origin, direction, endpoints.start, endpoints.end);
    return intersection ? { ...intersection, endpoints } : null;
  }

  function segmentIntersection(a, b, c, d) {
    const first = subtract(b, a);
    const second = subtract(d, c);
    const offset = subtract(c, a);
    const denominator = cross(first, second);

    if (Math.abs(denominator) <= EPSILON) {
      if (Math.abs(cross(offset, first)) > EPSILON) return null;
      const firstLengthSquared = dot(first, first);
      if (firstLengthSquared <= EPSILON) {
        const secondLengthSquared = dot(second, second);
        if (secondLengthSquared <= EPSILON) {
          return distance(a, c) <= EPSILON ? { point: a, firstPosition: 0, secondPosition: 0 } : null;
        }
        const secondPosition = dot(subtract(a, c), second) / secondLengthSquared;
        const closest = add(c, scale(second, secondPosition));
        if (secondPosition < -EPSILON || secondPosition > 1 + EPSILON ||
          distance(a, closest) > EPSILON) return null;
        return {
          point: a,
          firstPosition: 0,
          secondPosition: Math.max(0, Math.min(1, secondPosition))
        };
      }
      const firstProjection = dot(offset, first) / firstLengthSquared;
      const secondProjection = firstProjection + dot(second, first) / firstLengthSquared;
      const start = Math.max(0, Math.min(firstProjection, secondProjection));
      const end = Math.min(1, Math.max(firstProjection, secondProjection));
      if (start > end + EPSILON) return null;
      const point = add(a, scale(first, start));
      const secondLengthSquared = dot(second, second);
      const secondPosition = secondLengthSquared <= EPSILON ? 0 : dot(subtract(point, c), second) / secondLengthSquared;
      return { point, firstPosition: start, secondPosition };
    }

    const firstPosition = cross(offset, second) / denominator;
    const secondPosition = cross(offset, first) / denominator;
    if (firstPosition < -EPSILON || firstPosition > 1 + EPSILON ||
      secondPosition < -EPSILON || secondPosition > 1 + EPSILON) return null;
    return {
      point: add(a, scale(first, Math.max(0, Math.min(1, firstPosition)))),
      firstPosition: Math.max(0, Math.min(1, firstPosition)),
      secondPosition: Math.max(0, Math.min(1, secondPosition))
    };
  }

  function pointToSegmentDistance(point, start, end) {
    const segment = subtract(end, start);
    const lengthSquared = dot(segment, segment);
    if (lengthSquared <= EPSILON) return distance(point, start);
    const position = Math.max(0, Math.min(1, dot(subtract(point, start), segment) / lengthSquared));
    return distance(point, add(start, scale(segment, position)));
  }

  function rayCircleIntersection(origin, direction, center, radius, maxDistance = Infinity) {
    const ray = normalize(direction);
    const safeRadius = Math.max(0, radius);
    if (magnitude(ray) <= EPSILON || maxDistance < 0) return null;

    const offset = subtract(center, origin);
    const offsetLength = magnitude(offset);
    if (offsetLength <= safeRadius) return { point: origin, distance: 0 };

    // Project the circle center onto the ray, then measure the perpendicular distance.
    const projection = dot(offset, ray);
    if (projection < 0) return null;
    const perpendicularSquared = Math.max(0, dot(offset, offset) - projection * projection);
    const radiusSquared = safeRadius * safeRadius;
    if (perpendicularSquared > radiusSquared + EPSILON) return null;

    const distanceToHit = projection - Math.sqrt(Math.max(0, radiusSquared - perpendicularSquared));
    if (distanceToHit < -EPSILON || distanceToHit > maxDistance + EPSILON) return null;
    const boundedDistance = Math.max(0, distanceToHit);
    return { point: add(origin, scale(ray, boundedDistance)), distance: boundedDistance };
  }

  function rayRectangleIntersection(origin, direction, rectangle, maxDistance = Infinity) {
    const ray = normalize(direction);
    if (magnitude(ray) <= EPSILON || maxDistance < 0) return null;

    const minX = Math.min(rectangle.x, rectangle.x + rectangle.width);
    const maxX = Math.max(rectangle.x, rectangle.x + rectangle.width);
    const minY = Math.min(rectangle.y, rectangle.y + rectangle.height);
    const maxY = Math.max(rectangle.y, rectangle.y + rectangle.height);
    const inside = origin.x >= minX && origin.x <= maxX && origin.y >= minY && origin.y <= maxY;
    if (inside) return { point: origin, distance: 0 };

    // Intersect the ray's valid distance interval against the rectangle's x and y slabs.
    let entry = 0;
    let exit = maxDistance;
    for (const axis of ["x", "y"]) {
      const minimum = axis === "x" ? minX : minY;
      const maximum = axis === "x" ? maxX : maxY;
      if (Math.abs(ray[axis]) <= EPSILON) {
        if (origin[axis] < minimum || origin[axis] > maximum) return null;
        continue;
      }

      let near = (minimum - origin[axis]) / ray[axis];
      let far = (maximum - origin[axis]) / ray[axis];
      if (near > far) [near, far] = [far, near];
      entry = Math.max(entry, near);
      exit = Math.min(exit, far);
      if (entry > exit + EPSILON) return null;
    }

    if (exit < 0 || entry > maxDistance) return null;
    const hitDistance = Math.max(0, entry);
    return { point: add(origin, scale(ray, hitDistance)), distance: hitDistance };
  }

  function requiredMirrorAngle(source, mirror, receiver) {
    const incoming = Math.atan2(mirror.y - source.y, mirror.x - source.x);
    const outgoing = Math.atan2(receiver.y - mirror.y, receiver.x - mirror.x);
    return (incoming + outgoing) / 2;
  }

  function rayHitsCircle(origin, direction, center, radius, maxDistance = Infinity) {
    return rayCircleIntersection(origin, direction, center, radius, maxDistance) !== null;
  }

  window.KineticPhysics = Object.freeze({
    add,
    subtract,
    scale,
    magnitude,
    normalize,
    dot,
    distance,
    advanceWithinBounds,
    degreesToRadians,
    radiansToDegrees,
    mirrorNormalFromAngle,
    reflect,
    mirrorEndpoints,
    raySegmentIntersection,
    rayMirrorIntersection,
    segmentIntersection,
    pointToSegmentDistance,
    rayCircleIntersection,
    rayRectangleIntersection,
    requiredMirrorAngle,
    rayHitsCircle
  });
})();