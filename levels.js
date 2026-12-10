(() => {
  "use strict";

  const levels = [
    {
      id: 1,
      title: "Basic Alignment",
      description: "One mirror. One moving receiver. Hold the alignment and bring the observatory online.",
      objective: "Keep the moving collector illuminated for 3 seconds.",
      requiredIllumination: 3,
      ratingTargets: {
        gold: { timeSeconds: 60, moves: 5 },
        silver: { timeSeconds: 120, moves: 9 }
      },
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
      ratingTargets: {
        gold: { timeSeconds: 75, moves: 6 },
        silver: { timeSeconds: 150, moves: 12 }
      },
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
    },
    {
      id: 3,
      title: "Moving Crosswind",
      description: "Track a vertically moving receiver while crosswinds build and fade.",
      objective: "Keep the moving collector illuminated for 3.5 seconds.",
      requiredIllumination: 3.5,
      ratingTargets: {
        gold: { timeSeconds: 100, moves: 6 },
        silver: { timeSeconds: 180, moves: 12 }
      },
      mechanics: {
        angleMin: -80,
        angleMax: 80,
        inertia: 2.6,
        damping: 1.2,
        maxAngularSpeed: 1.65,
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
          baseStrength: 0.13,
          transitionSpeed: 1.6,
          gust: { probability: 0.035, duration: 3, strength: 0.4, direction: 1 },
          lull: { probability: 0.025, duration: 3.5, strength: 0.02, direction: 0.2 },
          calm: { probability: 0.015, duration: 2.5, strength: 0.04, direction: 0.55 }
        }
      },
      sources: [{ x: 0.06, y: 0.22 }],
      mirrors: [{ x: 0.35, y: 0.47, angle: -0.12 }],
      receivers: [{
        x: 0.84,
        y: 0.43,
        label: "RECEIVER 01",
        width: 64,
        height: 56,
        movement: {
          axis: "y",
          direction: -1,
          speed: 6,
          min: 0.37,
          max: 0.5
        }
      }]
    },
    {
      id: 4,
      title: "Crossed Array",
      description: "Two beams cross the field. Hold both receivers at once through stronger wind.",
      objective: "Keep both crossing beams on their receivers for 2 seconds.",
      objectiveMode: "simultaneousHold",
      requiredIllumination: 2,
      ratingTargets: {
        gold: { timeSeconds: 120, moves: 8 },
        silver: { timeSeconds: 240, moves: 15 }
      },
      mechanics: {
        angleMin: -80,
        angleMax: 80,
        inertia: 2.8,
        damping: 1.25,
        maxAngularSpeed: 1.55,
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
          baseStrength: 0.19,
          transitionSpeed: 1.4,
          gust: { probability: 0.055, duration: 3.5, strength: 0.5, direction: -1 },
          lull: { probability: 0.03, duration: 3, strength: 0.025, direction: -0.2 },
          calm: { probability: 0.02, duration: 2.5, strength: 0.045, direction: -0.6 }
        }
      },
      sources: [{ x: 0.06, y: 0.12 }, { x: 0.06, y: 0.88 }],
      mirrors: [
        { x: 0.38, y: 0.34, angle: -0.25 },
        { x: 0.38, y: 0.66, angle: 0.25 }
      ],
      receivers: [
        { x: 0.84, y: 0.62, label: "RECEIVER 01", width: 62, height: 54 },
        { x: 0.84, y: 0.38, label: "RECEIVER 02", width: 62, height: 54 }
      ]
    },
    {
      id: 5,
      title: "Gust Intercept",
      description: "Hold a moving target through a gust; the wind is part of the timing challenge.",
      objective: "Keep the collector illuminated for 2.5 seconds during a GUST.",
      objectiveMode: "singleHold",
      objectiveCondition: "GUST",
      requiredIllumination: 2.5,
      ratingTargets: {
        gold: { timeSeconds: 150, moves: 6 },
        silver: { timeSeconds: 300, moves: 12 }
      },
      mechanics: {
        angleMin: -80,
        angleMax: 80,
        inertia: 2.8,
        damping: 1.3,
        maxAngularSpeed: 1.5,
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
          baseStrength: 0.1,
          transitionSpeed: 1.5,
          gust: { probability: 0.16, duration: 6, strength: 0.38, direction: 1 },
          lull: { probability: 0.015, duration: 2.5, strength: 0.02, direction: -0.2 },
          calm: { probability: 0.01, duration: 2, strength: 0.035, direction: 0.45 }
        }
      },
      sources: [{ x: 0.06, y: 0.78 }],
      mirrors: [{ x: 0.38, y: 0.6, angle: -0.2 }],
      receivers: [{
        x: 0.83,
        y: 0.28,
        label: "RECEIVER 01",
        width: 72,
        height: 60,
        movement: {
          axis: "x",
          direction: 1,
          speed: 3,
          min: 0.81,
          max: 0.87
        }
      }]
    }
  ];

  window.KineticLevels = Object.freeze(levels);
  const challengeWind = (strength, direction) => ({
    direction,
    baseStrength: 0.08,
    transitionSpeed: 1.5,
    gust: { probability: 0, duration: 180, strength, direction },
    lull: { probability: 0, duration: 180, strength: 0.015, direction: -direction },
    calm: { probability: 0, duration: 180, strength: 0.03, direction }
  });
  const stillWind = {
    direction: 1,
    baseStrength: 0,
    transitionSpeed: 2,
    gust: { probability: 0, duration: 180, strength: 0, direction: 1 },
    lull: { probability: 0, duration: 180, strength: 0, direction: 1 },
    calm: { probability: 0, duration: 180, strength: 0, direction: 1 }
  };

  window.KineticChallenges = Object.freeze([
    {
      id: "solar-sprint-easy",
      title: "Solar Sprint",
      type: "time",
      difficulty: "EASY",
      levelId: 2,
      timeLimitSeconds: 60,
      moveLimit: null,
      description: "Light both receivers before the 60-second clock runs out.",
      medalTargets: { gold: { timeSeconds: 20, moves: 2 }, silver: { timeSeconds: 40, moves: 4 } }
    },
    {
      id: "solar-sprint",
      title: "Solar Sprint",
      type: "time",
      difficulty: "MEDIUM",
      levelId: 2,
      timeLimitSeconds: 45,
      moveLimit: null,
      description: "Light both receivers before the 45-second clock runs out.",
      medalTargets: { gold: { timeSeconds: 15, moves: 2 }, silver: { timeSeconds: 30, moves: 4 } }
    },
    {
      id: "solar-sprint-hard",
      title: "Solar Sprint",
      type: "time",
      difficulty: "HARD",
      levelId: 2,
      timeLimitSeconds: 30,
      moveLimit: null,
      description: "Light both receivers before the 30-second clock runs out.",
      medalTargets: { gold: { timeSeconds: 12, moves: 2 }, silver: { timeSeconds: 22, moves: 3 } }
    },
    {
      id: "precision-array-easy",
      title: "Precision Array",
      type: "moves",
      difficulty: "EASY",
      levelId: 2,
      timeLimitSeconds: null,
      moveLimit: 4,
      description: "Synchronize both receivers using no more than 4 mirror adjustments.",
      medalTargets: { gold: { timeSeconds: 20, moves: 2 }, silver: { timeSeconds: 40, moves: 3 } }
    },
    {
      id: "precision-array",
      title: "Precision Array",
      type: "moves",
      difficulty: "MEDIUM",
      levelId: 2,
      timeLimitSeconds: null,
      moveLimit: 3,
      description: "Synchronize both receivers using no more than 3 mirror adjustments.",
      medalTargets: { gold: { timeSeconds: 25, moves: 2 }, silver: { timeSeconds: 45, moves: 3 } }
    },
    {
      id: "precision-array-hard",
      title: "Precision Array",
      type: "moves",
      difficulty: "HARD",
      levelId: 2,
      timeLimitSeconds: null,
      moveLimit: 2,
      description: "Synchronize both receivers using only 2 mirror adjustments.",
      medalTargets: { gold: { timeSeconds: 30, moves: 2 }, silver: { timeSeconds: 60, moves: 2 } }
    },
    {
      id: "gustline-control-easy",
      title: "Gustline Control",
      type: "wind",
      difficulty: "EASY",
      levelId: 2,
      timeLimitSeconds: 90,
      moveLimit: null,
      windCondition: "GUST",
      windConfiguration: challengeWind(0.14, 1),
      holdSeconds: 1.5,
      description: "Hold both receivers in the light through a gentle gust for 1.5 seconds.",
      medalTargets: { gold: { timeSeconds: 30, moves: 3 }, silver: { timeSeconds: 55, moves: 4 } }
    },
    {
      id: "gustline-control",
      title: "Gustline Control",
      type: "wind",
      difficulty: "MEDIUM",
      levelId: 2,
      timeLimitSeconds: 105,
      moveLimit: null,
      windCondition: "GUST",
      windConfiguration: challengeWind(0.22, -1),
      holdSeconds: 2.5,
      description: "Counter a crosswind gust and keep both receivers lit for 2.5 seconds.",
      medalTargets: { gold: { timeSeconds: 40, moves: 3 }, silver: { timeSeconds: 70, moves: 4 } }
    },
    {
      id: "gustline-control-hard",
      title: "Gustline Control",
      type: "wind",
      difficulty: "HARD",
      levelId: 2,
      timeLimitSeconds: 120,
      moveLimit: null,
      windCondition: "GUST",
      windConfiguration: challengeWind(0.3, 1),
      holdSeconds: 3.5,
      description: "Steady both heliostats against a strong gust for 3.5 seconds.",
      medalTargets: { gold: { timeSeconds: 50, moves: 3 }, silver: { timeSeconds: 85, moves: 4 } }
    },
    {
      id: "precision-alignment-easy",
      title: "Precision Alignment",
      type: "precision",
      difficulty: "EASY",
      levelId: 2,
      timeLimitSeconds: 90,
      moveLimit: null,
      alignmentToleranceDegrees: 12,
      holdSeconds: 1,
      windConfiguration: stillWind,
      description: "Keep both reflected beams within 12° of their receivers for 1 second.",
      medalTargets: { gold: { timeSeconds: 30, moves: 3 }, silver: { timeSeconds: 55, moves: 4 } }
    },
    {
      id: "precision-alignment",
      title: "Precision Alignment",
      type: "precision",
      difficulty: "MEDIUM",
      levelId: 2,
      timeLimitSeconds: 120,
      moveLimit: null,
      alignmentToleranceDegrees: 6,
      holdSeconds: 1.5,
      windConfiguration: stillWind,
      description: "Fine-tune both reflections to within 6° and hold for 1.5 seconds.",
      medalTargets: { gold: { timeSeconds: 40, moves: 3 }, silver: { timeSeconds: 75, moves: 4 } }
    },
    {
      id: "precision-alignment-hard",
      title: "Precision Alignment",
      type: "precision",
      difficulty: "HARD",
      levelId: 2,
      timeLimitSeconds: 150,
      moveLimit: null,
      alignmentToleranceDegrees: 3,
      holdSeconds: 2,
      windConfiguration: stillWind,
      description: "Align both reflections within 3° and maintain the aim for 2 seconds.",
      medalTargets: { gold: { timeSeconds: 55, moves: 3 }, silver: { timeSeconds: 100, moves: 4 } }
    }
  ]);
})();