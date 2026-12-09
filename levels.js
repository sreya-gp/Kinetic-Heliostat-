(() => {
  "use strict";

  const levels = [
    {
      id: 1,
      title: "Basic Alignment",
      description: "One mirror. One moving receiver. Hold the alignment and bring the observatory online.",
      objective: "Keep the moving collector illuminated for 3 seconds.",
      requiredIllumination: 3,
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