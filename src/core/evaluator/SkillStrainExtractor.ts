import { Beatmap } from '../types/beatmap.ts';

export type SkillType =
  | 'AimStamina'
  | 'WideAngleAim'
  | 'FlowAim'
  | 'Speed'
  | 'SnapAim'
  | 'Precision'
  | 'TappingStamina'
  | 'FingerControl'
  | 'SliderControl'
  | 'DensityReading';

export interface SkillDefinition {
  type: SkillType;
  title: string;
  cssVar: string;
  accentColor: string;
  decayBase: number;
  decayWindowMs: number;
  refPeakStrain: number; // Global strain level corresponding to peak difficulty
  scaleFactor: number;
  powerFactor: number;
}

export const SKILL_DEFINITIONS: readonly SkillDefinition[] = [
  // Aim Skills (Cohesive Sky Blue --skill-aim)
  {
    type: 'AimStamina',
    title: 'aim stamina',
    cssVar: '--skill-aim',
    accentColor: '#66CCFF',
    decayBase: 0.50,
    decayWindowMs: 1800,
    refPeakStrain: 2291.0,
    scaleFactor: 100.0,
    powerFactor: 0.79
  },
  {
    type: 'WideAngleAim',
    title: 'wide angle aim',
    cssVar: '--skill-aim',
    accentColor: '#66CCFF',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 150.0,
    scaleFactor: 100.0,
    powerFactor: 0.98
  },
  {
    type: 'FlowAim',
    title: 'flow aim',
    cssVar: '--skill-aim',
    accentColor: '#66CCFF',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 467.0,
    scaleFactor: 100.0,
    powerFactor: 0.49
  },
  // Speed / Tapping Skills (Neon Purple / Violet --skill-speed)
  {
    type: 'Speed',
    title: 'speed',
    cssVar: '--skill-speed',
    accentColor: '#8C66FF',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 1300.0,
    scaleFactor: 100.0,
    powerFactor: 0.47
  },
  {
    type: 'SnapAim',
    title: 'snap aim',
    cssVar: '--skill-aim',
    accentColor: '#66CCFF',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 1050.0,
    scaleFactor: 100.0,
    powerFactor: 0.55
  },
  {
    type: 'Precision',
    title: 'precision',
    cssVar: '--skill-aim',
    accentColor: '#66CCFF',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 654.0,
    scaleFactor: 100.0,
    powerFactor: 0.77
  },
  {
    type: 'TappingStamina',
    title: 'tapping stamina',
    cssVar: '--skill-speed',
    accentColor: '#8C66FF',
    decayBase: 0.50,
    decayWindowMs: 2500,
    refPeakStrain: 7637.0,
    scaleFactor: 100.0,
    powerFactor: 0.45
  },
  {
    type: 'FingerControl',
    title: 'finger control',
    cssVar: '--skill-speed',
    accentColor: '#8C66FF',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 407.0,
    scaleFactor: 100.0,
    powerFactor: 1.09
  },
  // Slider Skill (Warm Gold --skill-slider)
  {
    type: 'SliderControl',
    title: 'slider control',
    cssVar: '--skill-slider',
    accentColor: '#FFD966',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 780.0,
    scaleFactor: 100.0,
    powerFactor: 0.46
  },
  // Reading Skill (Spring Green --skill-reading)
  {
    type: 'DensityReading',
    title: 'density reading',
    cssVar: '--skill-reading',
    accentColor: '#66FF73',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 580.0,
    scaleFactor: 100.0,
    powerFactor: 1.15
  }
] as const;

export interface SkillsTelemetryData {
  readonly numSkills: 10;
  readonly stepMs: number;
  readonly minTime: number;
  readonly maxTime: number;
  readonly numSections: number;
  readonly numObjects: number;

  /**
   * Heatmap matrix flattened: [skillIndex * numSections + sectionIndex]
   * Normalized values in [0.0, 1.0] relative to global reference strain
   */
  readonly heatmapMatrix: Float32Array;

  /**
   * Per-object strain matrix flattened: [skillIndex * numObjects + objectIndex]
   * Normalized values in [0.0, 1.0] for dynamic playfield coloring
   */
  readonly objectStrainMatrix: Float32Array;

  /**
   * Aggregated 0-100 overall scores per skill (length: 10)
   */
  readonly headerScores: Float32Array;

  /**
   * Peak demand raw values per skill (length: 10)
   */
  readonly peakDemands: Float32Array;
}

/**
 * Calculates raw per-object strain and aggregated telemetry curves for all 10 skill tracks.
 */
export function extractSkillTelemetry(
  beatmap: Beatmap,
  clockRate: number = 1.0,
  stepMs: number = 400
): SkillsTelemetryData {
  const objects = beatmap.hitObjects;
  const numObjects = objects.length;
  const numSkills = SKILL_DEFINITIONS.length;

  if (numObjects === 0) {
    return {
      numSkills: 10,
      stepMs,
      minTime: 0,
      maxTime: 1000,
      numSections: 1,
      numObjects: 0,
      heatmapMatrix: new Float32Array(10),
      objectStrainMatrix: new Float32Array(0),
      headerScores: new Float32Array(10),
      peakDemands: new Float32Array(10)
    };
  }

  const minTime = Math.min(0, objects[0].time);
  const lastObj = objects[numObjects - 1];
  const maxTime = Math.max(minTime + 1000, (lastObj as any).endTime ?? lastObj.time);
  const numSections = Math.max(1, Math.ceil((maxTime - minTime) / stepMs));

  // 1. Precalculate geometric and temporal kinematic values per object
  const cs = beatmap.difficulty.circleSize;
  const circleRadius = 54.4 - 4.48 * cs;
  const effectiveRadius = Math.max(8.0, circleRadius);

  const ar = beatmap.difficulty.approachRate;
  const preemptMs = ar < 5 ? 1200 + 120 * (5 - ar) : 1200 - 150 * (ar - 5);

  const dts = new Float32Array(numObjects);
  const distances = new Float32Array(numObjects);
  const angles = new Float32Array(numObjects);

  for (let i = 0; i < numObjects; i++) {
    const cur = objects[i];
    const prev = i > 0 ? objects[i - 1] : null;
    const prev2 = i > 1 ? objects[i - 2] : null;

    const curX = cur.stackedX ?? cur.x;
    const curY = cur.stackedY ?? cur.y;
    const prevX = prev ? (prev.stackedX ?? prev.x) : curX;
    const prevY = prev ? (prev.stackedY ?? prev.y) : curY;

    const rawDt = prev ? Math.max(16, cur.time - prev.time) : 100;
    dts[i] = rawDt / clockRate;

    const dx = curX - prevX;
    const dy = curY - prevY;
    distances[i] = Math.hypot(dx, dy);

    if (prev && prev2) {
      const prev2X = prev2.stackedX ?? prev2.x;
      const prev2Y = prev2.stackedY ?? prev2.y;
      const v1x = prevX - prev2X;
      const v1y = prevY - prev2Y;
      const v2x = curX - prevX;
      const v2y = curY - prevY;
      const dot = v1x * v2x + v1y * v2y;
      const norm1 = Math.hypot(v1x, v1y);
      const norm2 = Math.hypot(v2x, v2y);
      if (norm1 > 1e-4 && norm2 > 1e-4) {
        const cosVal = Math.max(-1.0, Math.min(1.0, dot / (norm1 * norm2)));
        angles[i] = Math.acos(cosVal);
      } else {
        angles[i] = Math.PI;
      }
    } else {
      angles[i] = Math.PI;
    }
  }

  const drainSeconds = Math.max(1.0, (lastObj.time - objects[0].time) / 1000 / clockRate);

  // 2. Compute raw per-object strain for all 10 skills
  const rawObjectStrains = new Float32Array(numSkills * numObjects);
  let streamRun80 = 0;
  let streamRun125 = 0;

  for (let i = 0; i < numObjects; i++) {
    const obj = objects[i];
    const dt = dts[i];
    const prevDt = i > 0 ? dts[i - 1] : dt;
    const dist = distances[i];
    const distR = dist / effectiveRadius;
    const angle = angles[i];
    const curX = obj.stackedX ?? obj.x;
    const curY = obj.stackedY ?? obj.y;
    const isSlider = obj.objectType === 'slider';

    if (dt <= 80) {
      streamRun80++;
    } else {
      streamRun80 = 0;
    }

    if (dt <= 125) {
      streamRun125++;
    } else {
      streamRun125 = 0;
    }

    // 0: Aim Stamina (sustained aim velocity + continuous stream aim)
    const aimVel = distR / (dt / 1000);
    rawObjectStrains[0 * numObjects + i] = Math.pow(aimVel, 1.05) + (streamRun125 >= 3 ? 15.0 : 0);

    // 1: Wide Angle Aim (jumps moving in similar direction / wide vertex angle >= 60 deg)
    if (dt >= 115 && distR >= 1.5) {
      const wideFactor = Math.max(0, (2.40 - angle) / 2.40);
      const vel = distR / (dt / 1000);
      rawObjectStrains[1 * numObjects + i] = Math.pow(vel * Math.pow(wideFactor, 1.1), 1.05);
    }

    // 2: Flow Aim (STREAM cadence dt <= 80ms, spaced streams 0.4r to 3.8r)
    if (dt <= 80 && streamRun80 >= 3 && distR >= 0.4 && distR <= 3.8) {
      const flowVel = Math.pow(distR, 0.70) / (dt / 1000);
      const curveBonus = 0.85 + 0.35 * Math.sin(Math.min(Math.PI, angle));
      rawObjectStrains[2 * numObjects + i] = Math.pow(flowVel * curveBonus, 1.08);
    }

    // 3: Speed (cadence dt <= 125ms)
    if (dt <= 125 && streamRun125 >= 2) {
      rawObjectStrains[3 * numObjects + i] = Math.max(0, (15000 / dt - 120) / 1.35);
    }

    // 4: Snap Aim (jump cadence dt >= 75ms with spacing >= 1.4r, sharp back-and-forth reversals)
    if (dt >= 75 && distR >= 1.4) {
      const snapVel = distR / (dt / 1000);
      const sharpBonus = 0.65 + 0.65 * Math.max(0, (angle - 0.9) / (Math.PI - 0.9));
      const slPen = isSlider ? 0.7 : 1.0;
      rawObjectStrains[4 * numObjects + i] = Math.pow(snapVel * sharpBonus * slPen, 1.05);
    }

    // 5: Precision (small circles CS + velocity)
    const csFactor = Math.pow(54.4 / effectiveRadius, 1.25);
    const vel = distR / (dt / 1000);
    rawObjectStrains[5 * numObjects + i] = Math.pow(vel + 2.0, 0.78) * csFactor * 1.5;

    // 6: Tapping Stamina (streams count most, fast jump rhythms a little)
    if (dt <= 125 && streamRun125 >= 2) {
      rawObjectStrains[6 * numObjects + i] = Math.max(0, (15000 / dt - 110) / 1.35);
    } else if (dt <= 175) {
      rawObjectStrains[6 * numObjects + i] = Math.max(0, (15000 / dt - 75) / 5.0);
    }

    // 7: Finger Control (rhythm transitions during fast cadence)
    if (i > 0 && prevDt > 0 && dt <= 130 && prevDt <= 260) {
      const ratio = dt / prevDt;
      if (ratio < 0.68 || ratio > 1.45) {
        const ratioDev = Math.min(2.5, Math.abs(Math.log(ratio)));
        rawObjectStrains[7 * numObjects + i] = ratioDev * Math.pow(120 / Math.min(150, dt), 0.95) * 55;
      }
    }

    // 8: Slider Control (ONLY applies to sliders, hitcircles are strictly zero)
    if (isSlider) {
      const dur = Math.max(20, ((obj as any).duration ?? ((obj as any).endTime ? (obj as any).endTime - obj.time : 100)) / clockRate);
      const len = (obj as any).pixelLength ?? dist;
      const sVel = len / dur;

      const velDemand = Math.max(0, (sVel - 0.44) * 15.0);
      const jumpVel = distR / (dt / 1000);
      const jumpToSlider = sVel > 0.35 ? Math.max(0, jumpVel - 6.0) * 0.85 : 0;
      const kickDemand = dur < 160 && sVel > 0.40 ? Math.max(0, (160 - dur) / 160) * Math.max(0, sVel - 0.35) * 20.0 : 0;
      const repeats = Math.max(0, ((obj as any).repeatCount ?? 1) - 1);
      const repeatDemand = Math.min(4, repeats) * Math.max(0, sVel - 0.35) * 8.0;

      const raw = velDemand + jumpToSlider + kickDemand + repeatDemand;
      rawObjectStrains[8 * numObjects + i] = Math.pow(raw, 0.88);
    } else {
      rawObjectStrains[8 * numObjects + i] = 0;
    }

    // 9: Density Reading (approach preempt clutter)
    let clutter = 0;
    const searchLimit = Math.min(numObjects, i + 24);
    for (let j = i + 1; j < searchLimit; j++) {
      const futureObj = objects[j];
      const deltaT = (futureObj.time - obj.time) / clockRate;
      if (deltaT > preemptMs) break;
      const fX = futureObj.stackedX ?? futureObj.x;
      const fY = futureObj.stackedY ?? futureObj.y;
      const spatialDist = Math.hypot(fX - curX, fY - curY);
      clutter += (1.0 - deltaT / preemptMs) * Math.exp(-spatialDist / (3.0 * effectiveRadius));
    }
    rawObjectStrains[9 * numObjects + i] = clutter * (1000 / preemptMs) * 12.0;
  }

  // 3. Continuous Exponential Decay & Section Heatmap Accumulation
  const sectionPeakStrains = new Float32Array(numSkills * numSections);
  const heatmapMatrix = new Float32Array(numSkills * numSections);
  const objectStrainMatrix = new Float32Array(numSkills * numObjects);
  const headerScores = new Float32Array(numSkills);
  const peakDemands = new Float32Array(numSkills);

  for (let k = 0; k < numSkills; k++) {
    const def = SKILL_DEFINITIONS[k];
    const decayBase = def.decayBase;
    const decayWindow = def.decayWindowMs;

    let currentStrain = 0;
    let prevTime = minTime;
    let objIdx = 0;

    // Decay over sections and calculate peak per section
    for (let s = 0; s < numSections; s++) {
      const sectionStart = minTime + s * stepMs;
      const sectionEnd = sectionStart + stepMs;
      let peakInSection = 0;

      while (objIdx < numObjects && objects[objIdx].time < sectionEnd) {
        const objTime = objects[objIdx].time;
        const deltaT = Math.max(0, objTime - prevTime) / clockRate;
        currentStrain = currentStrain * Math.pow(decayBase, deltaT / decayWindow);

        const raw = rawObjectStrains[k * numObjects + objIdx];
        const isSlider = objects[objIdx].objectType === 'slider';

        if (k === 8) {
          // Slider control only applies to sliders
          if (isSlider) {
            currentStrain += raw;
            if (currentStrain > peakInSection) {
              peakInSection = currentStrain;
            }
          }
          // Strict zero for hitcircles in playfield object strain matrix
          objectStrainMatrix[8 * numObjects + objIdx] = isSlider ? currentStrain : 0;
        } else {
          currentStrain += raw;
          if (currentStrain > peakInSection) {
            peakInSection = currentStrain;
          }
          objectStrainMatrix[k * numObjects + objIdx] = currentStrain;
        }

        prevTime = objTime;
        objIdx++;
      }

      // Also decay to end of section if no notes
      const tailDeltaT = Math.max(0, sectionEnd - prevTime) / clockRate;
      currentStrain = currentStrain * Math.pow(decayBase, tailDeltaT / decayWindow);
      prevTime = sectionEnd;

      sectionPeakStrains[k * numSections + s] = peakInSection;
    }

    // Top sustained peak demand (top 2% or top 3-4 sections)
    const sortedStrains = Float32Array.from(sectionPeakStrains.subarray(k * numSections, (k + 1) * numSections)).sort();
    const topK = Math.max(1, Math.min(4, Math.floor(sortedStrains.length * 0.02)));
    let peakSum = 0;
    for (let i = sortedStrains.length - 1; i >= sortedStrains.length - topK; i--) {
      peakSum += sortedStrains[i];
    }
    let peakDemand = peakSum / topK;

    // Length scaling for stamina tracks
    if (k === 0) {
      peakDemand *= Math.pow(drainSeconds / 220, 0.42);
    } else if (k === 6) {
      peakDemand *= Math.pow(drainSeconds / 180, 0.28);
    }
    peakDemands[k] = peakDemand;

    // Mapped score using calibrated power function to 0-100 benchmarked against osu! database
    const rawScore = 100 * Math.pow(Math.max(0, peakDemand) / def.refPeakStrain, def.powerFactor);
    const score = Math.max(0, Math.min(100, Math.round(rawScore * 10) / 10));
    headerScores[k] = score;

    // Heatmap normalization: store local relative intensity [0.0, 1.0] directly across timeline
    let mapSectionPeak = 0;
    for (let s = 0; s < numSections; s++) {
      const val = sectionPeakStrains[k * numSections + s];
      if (val > mapSectionPeak) mapSectionPeak = val;
    }
    for (let s = 0; s < numSections; s++) {
      const val = sectionPeakStrains[k * numSections + s];
      heatmapMatrix[k * numSections + s] = mapSectionPeak > 0 ? Math.max(0, Math.min(1.0, val / mapSectionPeak)) : 0;
    }

    // Object strain normalization for playfield coloring: local object strain relative to max [0.0, 1.0]
    let mapObjPeak = 0;
    for (let i = 0; i < numObjects; i++) {
      const val = objectStrainMatrix[k * numObjects + i];
      if (val > mapObjPeak) mapObjPeak = val;
    }
    for (let i = 0; i < numObjects; i++) {
      const isSlider = objects[i].objectType === 'slider';
      if (k === 8 && !isSlider) {
        objectStrainMatrix[8 * numObjects + i] = 0;
        continue;
      }
      const val = objectStrainMatrix[k * numObjects + i];
      const localNorm = mapObjPeak > 0 ? val / mapObjPeak : 0;
      objectStrainMatrix[k * numObjects + i] = Math.max(0, Math.min(1.0, localNorm));
    }
  }

  return {
    numSkills: 10,
    stepMs,
    minTime,
    maxTime,
    numSections,
    numObjects,
    heatmapMatrix,
    objectStrainMatrix,
    headerScores,
    peakDemands
  };
}
