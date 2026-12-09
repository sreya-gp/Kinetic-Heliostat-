(() => {
  "use strict";

  const levels = [
    {
      id: 1,
      title: "Basic Alignment",
      description: "One mirror. One moving receiver. Hold the alignment and bring the observatory online.",
      objective: "Keep the moving collector illuminated for 3 seconds.",
      requiredIllumination: 3,
      mechanics: {
        angleMin: -80,
        angleMax: 80,
        inertia: 2.4,
        damping: 1.15,
        maxAngularSpeed: 1.7,
        controlStiffness: 7,
        controlDamping: 3.2,
        maxControlTorque: 7,
        crankAcceleration: 8,
        crankDamping: 2.8,
        crankMaxSpeed: 7,
        crankImpulse: 1.8,
        crankCoupling: 0.55,
        maxCrankTorque: 3.2,
        wind: {
          direction: 1,
          baseStrength: 0.16,
          transitionSpeed: 1.8,
          gust: { probability: 0.025, duration: 2.5, strength: 0.48, direction: -1 },
          lull: { probability: 0.02, duration: 3.5, strength: 0.025, direction: -0.25 },
          calm: { probability: 0.01, duration: 2.5, strength: 0.05, direction: -0.55 }
        }
      },
      sources: [{ x: 0.06, y: 0.45 }],
      mirrors: [{ x: 0.42, y: 0.56, angle: 0.4 }],
      receivers: [{
        x: 0.82,
        y: 0.27,
        label: "RECEIVER 01",
        width: 62,
        height: 54,
        movement: {
          axis: "x",
          direction: 1,
          speed: 8, // Canvas units per second.
          min: 0.79,
          max: 0.86
        }
      }]
    },
    {
      id: 2,
      title: "Dual Light Challenge",
      description: "Two heliostats, two receivers. Align both beams to complete the array.",
      objective: "Light both receivers at the same time.",
      mechanics: {
        angleMin: -80,
        angleMax: 80,
        inertia: 2.4,
        damping: 1.15,
        maxAngularSpeed: 1.7,
        controlStiffness: 7,
        controlDamping: 3.2,
        maxControlTorque: 7,
        crankAcceleration: 8,
        crankDamping: 2.8,
        crankMaxSpeed: 7,
        crankImpulse: 1.8,
        crankCoupling: 0.55,
        maxCrankTorque: 3.2,
        wind: {
          direction: -1,
          baseStrength: 0.12,
          transitionSpeed: 1.5,
          gust: { probability: 0.045, duration: 3, strength: 0.42, direction: 1 },
          lull: { probability: 0.035, duration: 4, strength: 0.02, direction: 0.25 },
          calm: { probability: 0.02, duration: 2.75, strength: 0.04, direction: 0.55 }
        }
      },
      sources: [{ x: 0.06, y: 0.17 }, { x: 0.06, y: 0.77 }],
      mirrors: [
        { x: 0.37, y: 0.33, angle: 0.46 },
        { x: 0.37, y: 0.67, angle: -0.48 }
      ],
      receivers: [
        { x: 0.81, y: 0.16, label: "RECEIVER 01", width: 62, height: 54 },
        { x: 0.81, y: 0.78, label: "RECEIVER 02", width: 62, height: 54 }
      ]
    }
  ];

  window.KineticLevels = Object.freeze(levels);
})();