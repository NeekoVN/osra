import uPlot from 'uplot';
import {
  SkillsTelemetryData,
  SKILL_DEFINITIONS
} from '../../../core/evaluator/SkillStrainExtractor.ts';
import {
  getSkillGradientRgba,
  resolveCssHexToRgb
} from '../../../core/math/SkillColorHelper.ts';
import { TimeBus } from '../../TimeBus.ts';

export interface ChannelSkillsConfig {
  skillsData: SkillsTelemetryData;
  width: number;
  minTime: number;
  maxTime: number;
  syncKey: string;
  timeBus: TimeBus;
  chartBody: HTMLElement;
  headerChipEl?: HTMLElement;
  headerSubtitleEl?: HTMLElement;
  onActiveSkillChange?: (skillIndex: number | null) => void;
}

export interface ChannelSkillsResult {
  chart: uPlot;
  setActiveSkill: (skillIndex: number | null) => void;
  getActiveSkill: () => number | null;
  destroy: () => void;
}

function toLutIndex(rawIntensity: number): number {
  return Math.max(0, Math.min(255, Math.round(rawIntensity * 255)));
}

export function buildSkillsChannel(config: ChannelSkillsConfig): ChannelSkillsResult {
  const {
    skillsData,
    width,
    minTime,
    maxTime,
    syncKey,
    timeBus: _timeBus,
    chartBody,
    headerChipEl,
    headerSubtitleEl,
    onActiveSkillChange
  } = config;

  const sync = uPlot.sync(syncKey);
  let activeSkillIndex: number | null = null;

  // Precompute shared alpha curve LUT and per-category gradient LUTs (shared across skills in the same group)
  const heatAlphaLut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    heatAlphaLut[i] = getSkillGradientRgba(i / 255, { r: 0, g: 0, b: 0 }).a;
  }

  const parsedAccents = SKILL_DEFINITIONS.map(d => resolveCssHexToRgb(d.cssVar, d.accentColor));
  const categoryCssLuts = new Map<string, string[]>();
  const skillCssLuts = SKILL_DEFINITIONS.map((d, idx) => {
    const key = d.cssVar || d.accentColor;
    let lut = categoryCssLuts.get(key);
    if (!lut) {
      const rgb = parsedAccents[idx];
      lut = new Array<string>(256);
      for (let i = 0; i < 256; i++) {
        const c = getSkillGradientRgba(i / 255, rgb);
        lut[i] = `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a.toFixed(3)})`;
      }
      categoryCssLuts.set(key, lut);
    }
    return lut;
  });

  // 1. Create left sidebar container inside chartBody (aligned with 50px left gutter)
  const sidebarEl = document.createElement('div');
  sidebarEl.className = 'skills-left-sidebar';

  const rowEls: HTMLElement[] = [];

  SKILL_DEFINITIONS.forEach((def, idx) => {
    const score = skillsData.headerScores[idx];
    const rowEl = document.createElement('div');
    rowEl.className = 'skill-header-row';
    rowEl.dataset.skillIndex = String(idx);
    rowEl.title = `${def.title} (${score.toFixed(0)}) — Click to toggle playfield theme`;

    const leftGroup = document.createElement('div');
    leftGroup.className = 'skill-row-left';

    const dotEl = document.createElement('span');
    dotEl.className = 'skill-dot';
    dotEl.style.backgroundColor = `var(${def.cssVar}, ${def.accentColor})`;
    dotEl.style.color = `var(${def.cssVar}, ${def.accentColor})`;

    const labelEl = document.createElement('span');
    labelEl.className = 'skill-title-label';
    labelEl.textContent = def.title.toLowerCase();

    leftGroup.appendChild(dotEl);
    leftGroup.appendChild(labelEl);

    const scoreEl = document.createElement('span');
    scoreEl.className = 'skill-score-badge';
    scoreEl.textContent = score.toFixed(0);

    rowEl.appendChild(leftGroup);
    rowEl.appendChild(scoreEl);

    rowEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextIndex = activeSkillIndex === idx ? null : idx;
      setActiveSkill(nextIndex);
    });

    sidebarEl.appendChild(rowEl);
    rowEls.push(rowEl);
  });

  chartBody.style.position = 'relative';
  chartBody.appendChild(sidebarEl);

  const updateHeaderSubtitle = () => {
    if (headerChipEl) {
      if (activeSkillIndex === null) {
        headerChipEl.innerHTML = '<span class="skill-chip-dot"></span><span>Default Combos</span>';
        headerChipEl.classList.remove('is-active');
        headerChipEl.style.removeProperty('--chip-accent');
      } else {
        const def = SKILL_DEFINITIONS[activeSkillIndex];
        const score = skillsData.headerScores[activeSkillIndex].toFixed(0);
        headerChipEl.innerHTML = `<span class="skill-chip-dot"></span><span>${def.title} (${score})</span>`;
        headerChipEl.classList.add('is-active');
        headerChipEl.style.setProperty('--chip-accent', `var(${def.cssVar}, ${def.accentColor})`);
      }
    }

    if (headerSubtitleEl) {
      headerSubtitleEl.innerHTML =
        '<span style="color:var(--skill-aim, #5CA8D6);">● Aim</span> &nbsp;•&nbsp; <span style="color:var(--skill-speed, #967AD0);">● Speed</span> &nbsp;•&nbsp; <span style="color:var(--skill-slider, #CFA657);">● Slider</span> &nbsp;•&nbsp; <span style="color:var(--skill-reading, #64B87E);">● Reading</span>';
    }
  };

  if (headerChipEl) {
    headerChipEl.title = 'Click to toggle playfield theme / reset to default';
    headerChipEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeSkillIndex !== null) {
        setActiveSkill(null);
      }
    });
  }

  updateHeaderSubtitle();

  const setActiveSkill = (nextIndex: number | null) => {
    activeSkillIndex = nextIndex;
    rowEls.forEach((el, idx) => {
      if (idx === activeSkillIndex) {
        el.classList.add('is-active');
        el.style.setProperty('--accent', `var(${SKILL_DEFINITIONS[idx].cssVar}, ${SKILL_DEFINITIONS[idx].accentColor})`);
      } else {
        el.classList.remove('is-active');
        el.style.removeProperty('--accent');
      }
    });
    updateHeaderSubtitle();
    if (onActiveSkillChange) {
      onActiveSkillChange(activeSkillIndex);
    }
    chart.redraw(false);
  };

  // 2. Setup uPlot chart with custom canvas draw hook
  const dummyData = new Float64Array(2);
  const dummyTime = new Float64Array([minTime, maxTime]);
  const chartData: uPlot.AlignedData = [dummyTime, dummyData];

  const chart = new uPlot(
    {
      width,
      height: 180,
      legend: { show: false },
      padding: [6, 0, 6, 0],
      cursor: {
        sync: { key: sync.key, setSeries: true }
      },
      scales: {
        x: { time: false, min: minTime, max: maxTime },
        y: { range: [0, 10] }
      },
      axes: [
        { show: false },
        {
          size: 80,
          show: true,
          stroke: 'transparent',
          grid: { show: false },
          ticks: { show: false },
          values: () => []
        }
      ],
      series: [
        {},
        {
          label: 'Skills',
          stroke: 'transparent',
          points: { show: false }
        }
      ],
      hooks: {
        draw: [
          (u) => {
            const left = u.bbox.left;
            const top = u.bbox.top;
            const w = u.bbox.width;
            const h = u.bbox.height;

            if (w <= 0 || h <= 0) return;

            const ctx = u.ctx;
            ctx.save();
            ctx.beginPath();
            ctx.rect(left, top, w, h);
            ctx.clip();

            const numSkills = skillsData.numSkills;
            const numSections = skillsData.numSections;
            const stepMs = skillsData.stepMs;
            const baseMin = skillsData.minTime;

            const dpr = uPlot.pxRatio || window.devicePixelRatio || 1;
            const cssGap = 2;
            const cssLaneH = 15;
            const cssTotalTracksH = numSkills * cssLaneH + (numSkills - 1) * cssGap;
            const cssTop = top / dpr;
            const cssH = h / dpr;
            const cssPadY = Math.max(0, Math.floor((cssH - cssTotalTracksH) / 2));

            const gap = cssGap * dpr;
            const laneH = cssLaneH * dpr;
            const padY = cssPadY * dpr;

            // Dynamically sync sidebar drawer position & height to exact canvas track bounds (CSS px)
            const targetTop = `${cssTop + cssPadY}px`;
            const targetH = `${cssTotalTracksH}px`;
            if (sidebarEl.style.top !== targetTop) sidebarEl.style.top = targetTop;
            if (sidebarEl.style.height !== targetH) sidebarEl.style.height = targetH;

            const xMin = u.scales.x.min ?? minTime;
            const xMax = u.scales.x.max ?? maxTime;

            const visStartSec = Math.max(0, Math.floor((xMin - baseMin) / stepMs));
            const visEndSec = Math.min(numSections - 1, Math.ceil((xMax - baseMin) / stepMs));
            const secSpan = visEndSec - visStartSec;
            const visX1 = u.valToPos(baseMin + visStartSec * stepMs, 'x', true);
            const visX2 = u.valToPos(baseMin + visEndSec * stepMs, 'x', true);

            for (let k = 0; k < numSkills; k++) {
              const laneY = top + padY + k * (laneH + gap);
              const rgb = parsedAccents[k];
              const heatCssLut = skillCssLuts[k];
              const isActive = k === activeSkillIndex;
              const rowOffset = k * numSections;

              // Clip each track lane to authentic pill shape (radius: laneH / 2)
              ctx.save();
              ctx.beginPath();
              ctx.roundRect(left, laneY, w, laneH, laneH / 2);
              ctx.clip();

              // Dark subtle track background (brighter surface when active, zero outlines)
              ctx.fillStyle = isActive
                ? 'rgba(255, 255, 255, 0.08)'
                : 'rgba(255, 255, 255, 0.025)';
              ctx.fillRect(left, laneY, w, laneH);

              if (isActive) {
                // Subtle solid accent surface wash (no outline stroke)
                ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`;
                ctx.fillRect(left, laneY, w, laneH);
              }

              if (numSections > 0 && visStartSec <= visEndSec) {
                if (secSpan === 0 || visX2 <= visX1) {
                  const lutIdx = toLutIndex(skillsData.heatmapMatrix[rowOffset + visStartSec]);
                  if (heatAlphaLut[lutIdx] > 0.001) {
                    ctx.fillStyle = heatCssLut[lutIdx];
                    ctx.fillRect(left, laneY, w, laneH);
                  }
                } else {
                  let hasVisibleHeat = false;
                  for (let s = visStartSec; s <= visEndSec; s++) {
                    if (heatAlphaLut[toLutIndex(skillsData.heatmapMatrix[rowOffset + s])] > 0.001) {
                      hasVisibleHeat = true;
                      break;
                    }
                  }

                  if (hasVisibleHeat) {
                    const grad = ctx.createLinearGradient(visX1, 0, visX2, 0);
                    let prevAlpha = 0;

                    for (let s = visStartSec; s <= visEndSec; s++) {
                      const lutIdx = toLutIndex(skillsData.heatmapMatrix[rowOffset + s]);
                      const alpha = heatAlphaLut[lutIdx];
                      const nextAlpha = s < visEndSec
                        ? heatAlphaLut[toLutIndex(skillsData.heatmapMatrix[rowOffset + s + 1])]
                        : 0;

                      const isBoundary = s === visStartSec || s === visEndSec;
                      if (isBoundary || alpha > 0.001 || prevAlpha > 0.001 || nextAlpha > 0.001) {
                        const stop = Math.max(0, Math.min(1, (s - visStartSec) / secSpan));
                        grad.addColorStop(stop, heatCssLut[lutIdx]);
                      }
                      prevAlpha = alpha;
                    }

                    ctx.fillStyle = grad;
                    ctx.fillRect(left, laneY, w, laneH);
                  }
                }
              }

              ctx.restore();
            }

            ctx.restore();
          }
        ]
      }
    },
    chartData,
    chartBody
  );

  return {
    chart,
    setActiveSkill,
    getActiveSkill: () => activeSkillIndex,
    destroy: () => {
      sidebarEl.remove();
      chart.destroy();
    }
  };
}
