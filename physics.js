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

  function angularAcceleration(torque, inertia) {
    if (!Number.isFinite(torque) || !Number.isFinite(inertia) || inertia <= EPSILON) return 0;
    return torque / inertia;
  }

  function calculateCrankTorque(crankAngularVelocity, coupling, maximumTorque) {
    if (!Number.isFinite(crankAngularVelocity) || !Number.isFinite(coupling) || maximumTorque <= 0) return 0;
    const torque = crankAngularVelocity * coupling;
    return Math.max(-maximumTorque, Math.min(maximumTorque, torque));
  }

  function calculateWindTorque(direction, strength) {
    if (!Number.isFinite(direction) || !Number.isFinite(strength) || strength <= 0) return 0;
    return Math.max(-1, Math.min(1, direction)) * strength;
  }

  function createWindState(configuration) {
    return {
      condition: "NORMAL",
      remaining: 0,
      strength: configuration.baseStrength,
      direction: configuration.direction,
      targetStrength: configuration.baseStrength,
      targetDirection: configuration.direction
    };
  }

  function setWindCondition(wind, configuration, condition) {
    const key = condition.toLowerCase();
    const preset = key === "normal"
      ? { strength: configuration.baseStrength, direction: configuration.direction, duration: 0 }
      : configuration[key];
    if (!preset) return wind;

    wind.condition = condition;
    wind.remaining = Math.max(0, preset.duration || 0);
    wind.targetStrength = Math.max(0, preset.strength);
    wind.targetDirection = Math.max(-1, Math.min(1, preset.direction));
    return wind;
  }

  function updateWindState(wind, configuration, deltaSeconds, random = Math.random) {
    const delta = Math.max(0, Number.isFinite(deltaSeconds) ? deltaSeconds : 0);
    // Probabilities are hazard rates per second, keeping event chances frame-rate independent.
    const rates = [
      { condition: "GUST", probability: configuration.gust.probability },
      { condition: "LULL", probability: configuration.lull.probability },
      { condition: "CALM", probability: configuration.calm.probability }
    ];

    if (wind.condition === "NORMAL") {
      const totalRate = rates.reduce((sum, event) => sum + Math.max(0, event.probability), 0);
      if (totalRate > 0 && random() < 1 - Math.exp(-totalRate * delta)) {
        let selection = random() * totalRate;
        const event = rates.find((entry) => {
          selection -= Math.max(0, entry.probability);
          return selection < 0;
        });
        if (event) setWindCondition(wind, configuration, event.condition);
      }
    } else {
      wind.remaining = Math.max(0, wind.remaining - delta);
      if (wind.remaining === 0) setWindCondition(wind, configuration, "NORMAL");
    }

    const response = 1 - Math.exp(-Math.max(0, configuration.transitionSpeed) * delta);
    wind.strength += (wind.targetStrength - wind.strength) * response;
    wind.direction += (wind.targetDirection - wind.direction) * response;
    return wind;
  }

  function updateAngularVelocity(velocity, torque, inertia, deltaSeconds, maximumSpeed = Infinity) {
    if (!Number.isFinite(velocity) || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return velocity || 0;
    const safeMaximum = Math.max(0, maximumSpeed);
    const nextVelocity = velocity + angularAcceleration(torque, inertia) * deltaSeconds;
    return Math.max(-safeMaximum, Math.min(safeMaximum, nextVelocity));
  }

  function applyAngularDamping(velocity, damping, deltaSeconds) {
    if (!Number.isFinite(velocity) || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return velocity || 0;
    return velocity * Math.exp(-Math.max(0, damping) * deltaSeconds);
  }

  function updateAngularPosition(angle, velocity, deltaSeconds, minimum, maximum) {
    const lower = Math.min(minimum, maximum);
    const upper = Math.max(minimum, maximum);
    const nextAngle = angle + velocity * Math.max(0, deltaSeconds);
    if (nextAngle < lower) return { angle: lower, velocity: Math.max(0, velocity) };
    if (nextAngle > upper) return { angle: upper, velocity: Math.min(0, velocity) };
    return { angle: nextAngle, velocity };
  }

  function wrappedAngleDifference(fromAngle, toAngle) {
    return Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle));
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
    angularAcceleration,
    calculateCrankTorque,
    calculateWindTorque,
    createWindState,
    setWindCondition,
    updateWindState,
    updateAngularVelocity,
    applyAngularDamping,
    updateAngularPosition,
    wrappedAngleDifference,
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