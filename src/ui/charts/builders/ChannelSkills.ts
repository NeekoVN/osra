import uPlot from 'uplot';
import {
  SkillsTelemetryData,
  SKILL_DEFINITIONS
} from '../../../core/evaluator/SkillStrainExtractor.ts';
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

  // 1. Create left sidebar container inside chartBody (aligned with 50px left gutter)
  const sidebarEl = document.createElement('div');
  sidebarEl.className = 'skills-left-sidebar';

  const rowEls: HTMLElement[] = [];

  SKILL_DEFINITIONS.forEach((def, idx) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'skill-header-row';
    rowEl.dataset.skillIndex = String(idx);
    rowEl.title = `${def.title} (${skillsData.headerScores[idx].toFixed(0)}) — Click to toggle playfield theme`;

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
    scoreEl.textContent = skillsData.headerScores[idx].toFixed(0);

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
        '<span style="color:var(--skill-aim, #66CCFF);">● Aim</span> &nbsp;•&nbsp; <span style="color:var(--skill-speed, #8C66FF);">● Speed</span> &nbsp;•&nbsp; <span style="color:var(--skill-slider, #FFD966);">● Slider</span> &nbsp;•&nbsp; <span style="color:var(--skill-reading, #66FF73);">● Reading</span>';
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

  // Helper RGB hex parser for fast canvas rendering with CSS variable resolution
  const parsedAccents = SKILL_DEFINITIONS.map(d => {
    let colorStr = d.accentColor;
    if (typeof window !== 'undefined' && d.cssVar) {
      const computed = getComputedStyle(document.documentElement).getPropertyValue(d.cssVar).trim();
      if (computed) colorStr = computed;
    }
    const hex = colorStr.replace('#', '');
    const fullHex = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
    const num = parseInt(fullHex, 16);
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  });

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

            const gap = 2;
            const laneH = 15;
            const totalTracksH = numSkills * laneH + (numSkills - 1) * gap;
            const padY = Math.max(0, Math.floor((h - totalTracksH) / 2));

            // Dynamically sync sidebar drawer position & height to exact canvas track bounds
            const targetTop = `${top + padY}px`;
            const targetH = `${totalTracksH}px`;
            if (sidebarEl.style.top !== targetTop) sidebarEl.style.top = targetTop;
            if (sidebarEl.style.height !== targetH) sidebarEl.style.height = targetH;

            const xMin = u.scales.x.min ?? minTime;
            const xMax = u.scales.x.max ?? maxTime;

            const startSec = Math.max(0, Math.floor((xMin - baseMin) / stepMs));
            const endSec = Math.min(numSections, Math.ceil((xMax - baseMin) / stepMs) + 1);

            for (let k = 0; k < numSkills; k++) {
              const laneY = top + padY + k * (laneH + gap);
              const rgb = parsedAccents[k];
              const isActive = k === activeSkillIndex;

              // Clip each track lane to authentic pill shape (radius: laneH / 2)
              ctx.save();
              ctx.beginPath();
              ctx.roundRect(left, laneY, w, laneH, laneH / 2);
              ctx.clip();

              // Dark subtle track background (brighter surface when active, zero outlines)
              ctx.fillStyle = isActive
                ? 'rgba(255, 255, 255, 0.10)'
                : 'rgba(255, 255, 255, 0.035)';
              ctx.fillRect(left, laneY, w, laneH);

              if (isActive) {
                // Subtle solid accent surface wash (no outline stroke)
                ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`;
                ctx.fillRect(left, laneY, w, laneH);
              }

              // Render smooth continuous gradient heatmap between sections
              for (let s = startSec; s < endSec; s++) {
                const t1 = baseMin + s * stepMs;
                const t2 = t1 + stepMs;

                const x1 = Math.max(left, u.valToPos(t1, 'x', true));
                const x2 = Math.min(left + w, u.valToPos(t2, 'x', true));
                if (x2 <= x1) continue;

                const intensity1 = skillsData.heatmapMatrix[k * numSections + s];
                const nextS = Math.min(numSections - 1, s + 1);
                const intensity2 = skillsData.heatmapMatrix[k * numSections + nextS];

                // Map intensity to alpha. Empty break sections (<= 0.005) stay pure dark
                const alpha1 = intensity1 <= 0.005 ? 0 : Math.min(0.85, 0.16 + 0.68 * Math.pow(intensity1, 0.80));
                const alpha2 = intensity2 <= 0.005 ? 0 : Math.min(0.85, 0.16 + 0.68 * Math.pow(intensity2, 0.80));

                if (alpha1 <= 0.001 && alpha2 <= 0.001) continue;

                const grad = ctx.createLinearGradient(x1, 0, x2, 0);
                grad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha1.toFixed(3)})`);
                grad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha2.toFixed(3)})`);

                ctx.fillStyle = grad;
                ctx.fillRect(x1, laneY, x2 - x1 + 0.5, laneH);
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
