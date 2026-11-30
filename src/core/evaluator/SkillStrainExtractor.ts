import { Beatmap } from '../types/beatmap.ts';
import { getAimGeometry } from './AimKinematics.ts';
import { ObjectAimGeometry } from './types.ts';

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
  // Aim Skills (Restrained Steel-Sky Blue --skill-aim)
  {
    type: 'AimStamina',
    title: 'aim stamina',
    cssVar: '--skill-aim',
    accentColor: '#5CA8D6',
    decayBase: 0.50,
    decayWindowMs: 1800,
    refPeakStrain: 2900.0,
    scaleFactor: 100.0,
    powerFactor: 0.78
  },
  {
    type: 'WideAngleAim',
    title: 'wide angle aim',
    cssVar: '--skill-aim',
    accentColor: '#5CA8D6',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 400.0,
    scaleFactor: 100.0,
    powerFactor: 0.84
  },
  {
    type: 'FlowAim',
    title: 'flow aim',
    cssVar: '--skill-aim',
    accentColor: '#5CA8D6',
    decayBase: 0.50,
    decayWindowMs: 180,
    refPeakStrain: 132.0,
    scaleFactor: 100.0,
    powerFactor: 0.85
  },
  // Speed / Tapping Skills (Muted Amethyst Violet --skill-speed)
  {
    type: 'Speed',
    title: 'speed',
    cssVar: '--skill-speed',
    accentColor: '#967AD0',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 760.0,
    scaleFactor: 100.0,
    powerFactor: 0.47
  },
  {
    type: 'SnapAim',
    title: 'snap aim',
    cssVar: '--skill-aim',
    accentColor: '#5CA8D6',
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
    accentColor: '#5CA8D6',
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
    accentColor: '#967AD0',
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
    accentColor: '#967AD0',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 407.0,
    scaleFactor: 100.0,
    powerFactor: 1.09
  },
  // Slider Skill (Muted Ochre Gold --skill-slider)
  {
    type: 'SliderControl',
    title: 'slider control',
    cssVar: '--skill-slider',
    accentColor: '#CFA657',
    decayBase: 0.50,
    decayWindowMs: 400,
    refPeakStrain: 680.0,
    scaleFactor: 100.0,
    powerFactor: 0.46
  },
  // Reading Skill (Muted Sage Green --skill-reading)
  {
    type: 'DensityReading',
    title: 'density reading',
    cssVar: '--skill-reading',
    accentColor: '#64B87E',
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

  /**
   * Coverage percentages indicating percentage of active sections containing the skill
   */
  readonly coveragePercentages?: Float32Array;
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
      peakDemands: new Float32Array(10),
      coveragePercentages: new Float32Array(10)
    };
  }

  const geometries: ObjectAimGeometry[] = new Array(numObjects);
  for (let i = 0; i < numObjects; i++) {
    geometries[i] = getAimGeometry(objects[i]);
  }

  const minTime = Math.min(0, objects[0].time);
  const lastGeo = geometries[numObjects - 1];
  const maxTime = Math.max(minTime + 1000, lastGeo.endTime);
  const numSections = Math.max(1, Math.ceil((maxTime - minTime) / stepMs));

  // 1. Precalculate geometric and temporal kinematic values per object
  const cs = beatmap.difficulty.circleSize;
  const circleRadius = 54.4 - 4.48 * cs;
  const effectiveRadius = Math.max(8.0, circleRadius);

  const ar = beatmap.difficulty.approachRate;
  const rawPreempt = ar < 5 ? 1200 + 120 * (5 - ar) : 1200 - 150 * (ar - 5);
  const preemptMs = rawPreempt / clockRate;

  const travelDts = new Float32Array(numObjects);
  const rhythmDts = new Float32Array(numObjects);
  const jumpDistances = new Float32Array(numObjects);
  const angles = new Float32Array(numObjects);

  for (let i = 0; i < numObjects; i++) {
    const cur = geometries[i];
    const prev = i > 0 ? geometries[i - 1] : null;
    const prev2 = i > 1 ? geometries[i - 2] : null;

    if (!prev) {
      travelDts[i] = 100 / clockRate;
      rhythmDts[i] = 100 / clockRate;
      jumpDistances[i] = 0;
      angles[i] = 0;
      continue;
    }

    const curObj = objects[i];
    const prevObj = objects[i - 1];
    const isSpinner = curObj.objectType === 'spinner' || prevObj.objectType === 'spinner';

    // Rhythm interval: time between consecutive note hit starts
    const rawRhythmDt = Math.max(16, cur.startTime - prev.startTime);
    rhythmDts[i] = rawRhythmDt / clockRate;

    // Check if cur occurs while prev is still ongoing (2B overlap)
    const is2BOverlap = !isSpinner && cur.startTime < prev.endTime;

    let jumpDist = 0;
    let rawTravelDt = 100;
    let v2x = 0;
    let v2y = 0;

    if (isSpinner) {
      jumpDist = 0;
      rawTravelDt = rawRhythmDt;
      v2x = 0;
      v2y = 0;
    } else if (!is2BOverlap) {
      // Normal sequential notes: jump starts at prev end position (slider tail) after slider ends
      v2x = cur.startX - prev.endX;
      v2y = cur.startY - prev.endY;
      jumpDist = Math.hypot(v2x, v2y);
      rawTravelDt = Math.max(20, cur.startTime - prev.endTime);
    } else {
      // 2B overlap: cur occurs while prev is still active!
      // In 2B maps, players exploit slider leniency and do not track to the future tail.
      if (rawRhythmDt <= 25) {
        // Simultaneous / near-simultaneous 2B hit: player hits using hit window leniency
        v2x = cur.startX - prev.startX;
        v2y = cur.startY - prev.startY;
        jumpDist = Math.max(0, Math.hypot(v2x, v2y) - 1.2 * effectiveRadius);
        rawTravelDt = Math.max(75, 200 - 10 * beatmap.difficulty.overallDifficulty);
      } else {
        // Interleaved note during a slider: jump originates from slider head or current position
        const progress = Math.min(1.0, Math.max(0, (cur.startTime - prev.startTime) / Math.max(1, prev.duration)));
        const sliderBallX = prev.startX + (prev.endX - prev.startX) * progress;
        const sliderBallY = prev.startY + (prev.endY - prev.startY) * progress;
        const dxBall = cur.startX - sliderBallX;
        const dyBall = cur.startY - sliderBallY;
        const dxHead = cur.startX - prev.startX;
        const dyHead = cur.startY - prev.startY;
        const distBall = Math.hypot(dxBall, dyBall);
        const distHead = Math.hypot(dxHead, dyHead);

        if (distHead <= distBall) {
          v2x = dxHead;
          v2y = dyHead;
          jumpDist = Math.max(0, distHead - 1.2 * effectiveRadius);
        } else {
          v2x = dxBall;
          v2y = dyBall;
          jumpDist = Math.max(0, distBall - 1.2 * effectiveRadius);
        }
        rawTravelDt = Math.max(45, rawRhythmDt);
      }
    }

    travelDts[i] = rawTravelDt / clockRate;
    jumpDistances[i] = jumpDist;

    // Vector angle of trajectory direction change formed at prev note
    if (prev2 && !isSpinner && objects[i - 2].objectType !== 'spinner') {
      const v1x = prev.startX - prev2.endX;
      const v1y = prev.startY - prev2.endY;
      const dot = v1x * v2x + v1y * v2y;
      const norm1 = Math.hypot(v1x, v1y);
      const norm2 = Math.hypot(v2x, v2y);
      if (norm1 > 1e-3 && norm2 > 1e-3) {
        const cosVal = Math.max(-1.0, Math.min(1.0, dot / (norm1 * norm2)));
        angles[i] = Math.acos(cosVal);
      } else {
        angles[i] = 0;
      }
    } else {
      angles[i] = 0;
    }
  }

  const drainSeconds = Math.max(1.0, (lastGeo.endTime - objects[0].time) / 1000 / clockRate);

  // 2. Compute raw per-object strain for all 10 skills
  const rawObjectStrains = new Float32Array(numSkills * numObjects);
  let streamRun80 = 0;
  let flowCandPrev2 = 0;
  let flowCandPrev1 = 0;
  let streamRun125 = 0;
  let clusterRun = 0;

  for (let i = 0; i < numObjects; i++) {
    const obj = objects[i];
    const curGeo = geometries[i];
    const travelDt = travelDts[i];
    const prevObj = i > 0 ? objects[i - 1] : null;
    const rhythmDt = rhythmDts[i];
    const prevRhythmDt = i > 0 ? rhythmDts[i - 1] : rhythmDt;
    const dist = jumpDistances[i];
    const distR = dist / effectiveRadius;
    const angle = angles[i];
    const isSlider = obj.objectType === 'slider';
    const isSpinner = obj.objectType === 'spinner';

    if (rhythmDt <= 80) {
      streamRun80++;
    } else {
      streamRun80 = 0;
      flowCandPrev2 = 0;
      flowCandPrev1 = 0;
    }

    if (rhythmDt <= 135) {
      streamRun125++;
    } else {
      streamRun125 = 0;
    }

    if (rhythmDt <= 175) {
      clusterRun++;
    } else {
      clusterRun = 0;
    }

    if (isSpinner) {
      // Spinners do not produce standard aim or tapping pattern strains
      flowCandPrev2 = 0;
      flowCandPrev1 = 0;
      continue;
    }

    const rawVel = distR / (travelDt / 1000);
    // Cap jump velocity to human physiological ceiling (~140 radii/sec ≈ 4.5 px/ms)
    // to prevent 2B simultaneous engine anomalies from injecting infinite velocity
    const jumpVel = Math.min(140.0, rawVel);

    // 0: Aim Stamina (sustained cursor velocity + continuous stream aim)
    // Motor control & biomechanics: arm/wrist movements below ~7.0 radii/sec are sustained
    // aerobically by slow-twitch (Type I) motor units without metabolic fatigue.
    // In 2B maps, simultaneous hits (rhythmDt <= 20) are gimmicks, not physical jumps.
    const effectiveAimVel = rhythmDt <= 20 ? 0 : jumpVel;
    const AEROBIC_AIM_THRESHOLD = 7.0; // ~230-260 px/sec depending on CS
    const netAimVel = Math.max(0, effectiveAimVel - AEROBIC_AIM_THRESHOLD);
    
    // Cadence relaxation: when cadence is slow (rhythmDt >= 280ms), agonist muscles relax between strokes
    const cadenceRelaxation = rhythmDt >= 280 ? 0.35 : (rhythmDt >= 200 ? 0.70 : 1.0);
    
    const streamAimBonus = (streamRun125 >= 3 && distR >= 0.5) 
      ? Math.min(25.0, distR * 5.0) 
      : (streamRun125 >= 3 ? 12.0 : 0);
      
    const rawAimStamina = netAimVel > 0 
      ? (Math.pow(netAimVel, 1.10) * cadenceRelaxation + streamAimBonus)
      : (streamAimBonus > 0 ? streamAimBonus : 0);
      
    rawObjectStrains[0 * numObjects + i] = rawAimStamina;

    // 1: Wide Angle Aim (wide angular turns between 60 deg and 135 deg; straight lines = 0)
    if (travelDt >= 80 && distR >= 1.2) {
      // Peaked around 90-110 deg (1.57 - 1.92 rad), zero for straight lines (0 rad) and snaps (pi rad)
      const wideBonus = Math.pow(Math.sin(Math.min(Math.PI, Math.max(0, angle))), 1.15);
      rawObjectStrains[1 * numObjects + i] = Math.pow(jumpVel * wideBonus, 1.05);
    }

    // 2: Flow Aim (STREAM cadence rhythmDt <= 80ms, spaced streams; backfill 2 onset notes once 4+ note stream is confirmed)
    let flowCand = 0;
    if (streamRun80 >= 1 && rhythmDt <= 80 && distR >= 0.4) {
      const curveBonus = 0.85 + 0.35 * Math.sin(Math.min(Math.PI, angle));
      const flowVel = Math.pow(Math.min(3.8, distR), 0.70) / (travelDt / 1000);
      flowCand = Math.pow(flowVel * curveBonus * 1.115, 1.08);
    }
    if (streamRun80 === 1 || streamRun80 === 2) {
      flowCandPrev2 = flowCandPrev1;
      flowCandPrev1 = flowCand;
    } else if (streamRun80 === 3) {
      rawObjectStrains[2 * numObjects + (i - 2)] = flowCandPrev2;
      rawObjectStrains[2 * numObjects + (i - 1)] = flowCandPrev1;
      rawObjectStrains[2 * numObjects + i] = flowCand;
    } else if (streamRun80 > 3) {
      rawObjectStrains[2 * numObjects + i] = flowCand;
    }

    // 3: Speed (cadence dt <= 135ms with stream/jump spacing separation)
    if (rhythmDt <= 135 && streamRun125 >= 2) {
      // Spacing factor prevents high-BPM jump maps from registering as tapping speed
      const streamFactor = Math.max(0.25, 1.0 - 0.22 * Math.max(0, distR - 2.2));
      const speedRaw = Math.max(0, (15000 / rhythmDt - 110) / 1.35);
      rawObjectStrains[3 * numObjects + i] = speedRaw * streamFactor;
    }

    // 4: Snap Aim (jump cadence with spacing >= 1.4r, sharp back-and-forth reversals)
    if (travelDt >= 75 && distR >= 1.4) {
      const sharpBonus = 0.60 + 0.70 * Math.max(0, (angle - 0.75) / (Math.PI - 0.75));
      const slPen = isSlider ? 0.75 : 1.0;
      rawObjectStrains[4 * numObjects + i] = Math.pow(jumpVel * sharpBonus * slPen, 1.05);
    }

    // 5: Precision (small circles CS + cursor movement)
    const csFactor = Math.pow(54.4 / effectiveRadius, 1.25);
    // In 2B maps, simultaneous notes (rhythmDt <= 20) do not require micro-target precision jumps
    const precJumpVel = rhythmDt <= 20 ? 0 : jumpVel;
    const precVel = Math.pow(precJumpVel + (rhythmDt <= 20 ? 0 : 0.2), 0.80);
    rawObjectStrains[5 * numObjects + i] = precVel * csFactor * 1.5;

    // 6: Tapping Stamina (Continuous Dual-Regime: Ballistic Tapping vs. Reciprocal Streaming)
    // Dynamic pattern mode classification:
    // sSpace: 1.0 = tight/overlapping stream, 0.0 = wide cross-screen jumps
    const sSpace = Math.max(0, Math.min(1.0, 1.0 - (distR - 1.8) / 2.0));
    // sTime: 1.0 = rapid stream cadence (<=75ms), 0.0 = discrete jump cadence (>=150ms)
    const sTime = Math.max(0, Math.min(1.0, (150 - rhythmDt) / 75.0));
    // Continuous stream/burst probability sigma in [0.0, 1.0]
    const sigma = sSpace * sTime;

    // Regime A: Discrete Ballistic Tapping (High kinetic energy, single-tap redline proximity)
    // Active when rhythmDt < 175ms (e.g. 170-260+ BPM 1/2 jumps/taps)
    let sBallistic = 0;
    if (rhythmDt < 175) {
      // Near single-tap human physiological wall (110ms), duty cycle approaches 100% and strain spikes
      sBallistic = Math.pow(Math.max(0, (175 - rhythmDt) / 65.0), 1.35) * 48.0;
    }

    // Regime B: Reciprocal Oscillatory Streaming (PCr buffer for short bursts, ischemic compounding for long runs)
    let sReciprocal = 0;
    if (rhythmDt <= 135 && clusterRun >= 2) {
      const baseCadence = Math.max(0, (15000 / rhythmDt - 100) / 1.25);
      // For short bursts (N <= 4), ATP-PCr buffers the effort (lower perceived fatigue)
      // For sustained streams (N > 4), intramuscular ischemia compounds fatigue non-linearly
      const depthFactor = clusterRun <= 4
        ? 0.50 + 0.125 * clusterRun
        : 1.00 + 0.16 * Math.min(2.5, Math.sqrt(clusterRun - 4));
      sReciprocal = baseCadence * depthFactor;
    }

    // Continuous blended strain: seamless transition across jumps, bursts, spaced streams, and deathstreams
    rawObjectStrains[6 * numObjects + i] = (1.0 - sigma) * sBallistic + sigma * sReciprocal;

    // 7: Finger Control (rhythm transitions, swing, polyrhythms, and complex pauses)
    if (i > 0 && prevRhythmDt > 0 && rhythmDt <= 260 && prevRhythmDt <= 360) {
      const ratio = rhythmDt / prevRhythmDt;
      if (ratio < 0.72 || ratio > 1.38) {
        const ratioDev = Math.min(2.5, Math.abs(Math.log(ratio)));
        const cadenceWeight = Math.pow(140 / Math.min(180, rhythmDt), 0.90);
        rawObjectStrains[7 * numObjects + i] = ratioDev * cadenceWeight * 52.0;
      }
    }

    // 8: Slider Control (ONLY applies to sliders, hitcircles are strictly zero)
    if (isSlider) {
      const dur = Math.max(20, (curGeo.duration || 100) / clockRate);
      const len = curGeo.pixelLength || dist;
      const sVel = len / dur;

      const velDemand = Math.max(0, (sVel - 0.44) * 15.0);
      const jumpToSlider = sVel > 0.35 ? Math.max(0, jumpVel - 5.5) * 0.85 : 0;
      const kickDemand = dur < 160 && sVel > 0.40 ? Math.max(0, (160 - dur) / 160) * Math.max(0, sVel - 0.35) * 22.0 : 0;
      const repeats = Math.max(0, (curGeo.repeatCount || 1) - 1);
      const repeatDemand = Math.min(4, repeats) * Math.max(0, sVel - 0.35) * 8.0;

      // 2B slider bonus: check if another slider is active concurrently
      let activeSliders2B = 0;
      for (let j = Math.max(0, i - 12); j < i; j++) {
        if (geometries[j].isSlider && geometries[j].endTime > curGeo.startTime + 10) {
          activeSliders2B++;
        }
      }
      const concurrent2BBonus = activeSliders2B * 24.0;
      // Slider stream detection: consecutive sliders in stream/burst cadence (e.g. kick slider streams)
      let sliderStreamBonus = 0;
      if (prevObj?.objectType === 'slider' && rhythmDt <= 135) {
        sliderStreamBonus = Math.max(0, (15000 / rhythmDt - 95) / 10.0) * 1.5;
      }

      const raw = velDemand + jumpToSlider + kickDemand + repeatDemand + concurrent2BBonus + sliderStreamBonus;
      rawObjectStrains[8 * numObjects + i] = Math.pow(raw, 0.88);
    } else {
      rawObjectStrains[8 * numObjects + i] = 0;
    }

    // 9: Density Reading (2B, Low AR, and Global Screen Clutter)
    const curTime = obj.time;
    let activeCount = 0;
    let directOverlapClutter = 0;
    let approachOverlapClutter = 0;
    let bonus2B = 0;

    // Check prior objects that are STILL active on screen (e.g. 2B long sliders)
    const lookbackLimit = Math.max(0, i - 24);
    for (let j = i - 1; j >= lookbackLimit; j--) {
      const prevGeo = geometries[j];
      if (prevGeo.endTime > curTime + 5) {
        activeCount++;
        bonus2B += 15.0; // Concurrent active slider / 2B hold bonus
        const distToPrev = Math.hypot(curGeo.startX - prevGeo.endX, curGeo.startY - prevGeo.endY);
        if (distToPrev <= 2.6 * effectiveRadius) {
          directOverlapClutter += 2.5 * (1.0 - distToPrev / (2.6 * effectiveRadius));
        }
      }
    }

    // Check future objects visible within the approach preempt window
    const lookaheadLimit = Math.min(numObjects, i + 32);
    for (let j = i + 1; j < lookaheadLimit; j++) {
      const futObj = objects[j];
      const deltaT = (futObj.time - curTime) / clockRate;
      if (deltaT > preemptMs) break;

      activeCount++;
      const futGeo = geometries[j];
      const distToFut = Math.hypot(futGeo.startX - curGeo.startX, futGeo.startY - curGeo.startY);

      // True 2B simultaneous hit (objects at same timestamp)
      if (deltaT <= 16) {
        bonus2B += 20.0;
      }

      // Direct physical circle overlap
      if (distToFut <= 2.6 * effectiveRadius) {
        directOverlapClutter += 2.5 * (1.0 - distToFut / (2.6 * effectiveRadius));
      }

      // Approach circle visual interference
      if (distToFut <= 6.0 * effectiveRadius) {
        approachOverlapClutter += 1.0 * (1.0 - distToFut / (6.0 * effectiveRadius)) * (1.0 - deltaT / preemptMs);
      }
    }

    // Low AR factor: notes lingering on screen increases mental processing load
    const arFactor = Math.pow(preemptMs / 600, 1.25);
    const screenClutter = activeCount * 0.5;

    // Stream attenuation: sustained streams have predictable flow lines and known rhythm,
    // reducing cognitive reading difficulty compared to scattered or disjoint patterns.
    let streamReadingMultiplier = 1.0;
    if (streamRun125 >= 3 && distR <= 3.2 && rhythmDt <= 135) {
      const streamDepth = Math.min(6, streamRun125 - 2);
      // Smoothly discounts reading strain by up to ~30% during streams
      streamReadingMultiplier = Math.max(0.70, 1.0 - 0.05 * streamDepth);
    }

    const rawReading = ((directOverlapClutter * 1.5 + approachOverlapClutter + screenClutter + Math.pow(activeCount, 1.30)) * streamReadingMultiplier) * arFactor * 1.6 + bonus2B;
    rawObjectStrains[9 * numObjects + i] = rawReading;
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

    // Top sustained peak demand: weighted exponential average of top sections (no arbitrary 4-section clamp!)
    const sortedStrains = Float32Array.from(sectionPeakStrains.subarray(k * numSections, (k + 1) * numSections)).sort();
    let weightedSum = 0;
    let weightTotal = 0;
    let currentWeight = 1.0;
    const weightDecay = 0.90;

    for (let i = sortedStrains.length - 1; i >= 0; i--) {
      const val = sortedStrains[i];
      if (val <= 1e-4) break;
      weightedSum += val * currentWeight;
      weightTotal += currentWeight;
      currentWeight *= weightDecay;
    }

    let peakDemand = weightTotal > 0 ? weightedSum / weightTotal : 0;

    // Length scaling for stamina tracks (aerobic capacity curve: dampened exponent 0.18)
    if (k === 0) {
      peakDemand *= Math.pow(drainSeconds / 220, 0.18);
    } else if (k === 6) {
      peakDemand *= Math.pow(drainSeconds / 180, 0.18);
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

  // Calculate coverage percentage for pattern/burst skills: percentage of active playable sections
  const coveragePercentages = new Float32Array(numSkills);
  let playableSections = 0;
  for (let s = 0; s < numSections; s++) {
    let hasStrain = false;
    for (let k = 0; k < numSkills; k++) {
      if (heatmapMatrix[k * numSections + s] > 0.05) {
        hasStrain = true;
        break;
      }
    }
    if (hasStrain) playableSections++;
  }
  const totalPlaySections = Math.max(1, playableSections);

  for (let k = 0; k < numSkills; k++) {
    let activeCount = 0;
    for (let s = 0; s < numSections; s++) {
      if (heatmapMatrix[k * numSections + s] > 0.15) {
        activeCount++;
      }
    }
    coveragePercentages[k] = Math.max(0, Math.min(100, Math.round((activeCount / totalPlaySections) * 100)));
  }

  // 4. Option A: Modulate pattern/burst skills by active coverage percentage
  // Peak sets the ceiling, coverage determines how much of that peak is retained.
  // Isolated spikes (e.g. 5-15% coverage) are discounted,
  // while consistent skillset expressions (40-80%+ coverage) retain 88-100% of peak.
  const PATTERN_SKILLS = new Set([1, 2, 3, 4, 7, 8]); // WideAngle, FlowAim, Speed, SnapAim, FingerControl, SliderControl

  for (let k = 0; k < numSkills; k++) {
    if (PATTERN_SKILLS.has(k)) {
      const cov = coveragePercentages[k];
      if (cov <= 0) {
        headerScores[k] = 0;
      } else {
        const coverageFactor = 0.60 + 0.40 * Math.sqrt(cov / 100);
        headerScores[k] = Math.max(0, Math.min(100, Math.round(headerScores[k] * coverageFactor * 10) / 10));
      }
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
    peakDemands,
    coveragePercentages
  };
}
