import {
  SKILL_DEFINITIONS,
  SkillsTelemetryData
} from '../../core/evaluator/SkillStrainExtractor.ts';

// Clockwise radar display order matching osu-skillset-analyzer reference:
// 0: snap aim (index 4)
// 1: flow aim (index 2)
// 2: wide angle aim (index 1)
// 3: precision (index 5)
// 4: aim stamina (index 0)
// 5: speed (index 3)
// 6: tapping stamina (index 6)
// 7: finger control (index 7)
// 8: density reading (index 9)
// 9: slider control (index 8)
const RADAR_SKILL_ORDER: readonly number[] = [4, 2, 1, 5, 0, 3, 6, 7, 9, 8];

// Map-wide continuous skills without isolated section coverage percentage
const CONTINUOUS_SKILL_INDICES = new Set<number>([0, 5, 9]); // AimStamina, Precision, DensityReading

export class SkillsetFlyout {
  private triggerBtn: HTMLElement;
  private coverEl: HTMLElement | null;
  private flyoutEl: HTMLElement;
  private flyoutCoverEl: HTMLElement;
  private flyoutContentEl: HTMLElement;
  private isOpen = false;
  private currentSkillsData: SkillsTelemetryData | null = null;

  constructor() {
    this.triggerBtn = document.getElementById('beatmap-meta-btn') as HTMLElement;
    this.coverEl = document.getElementById('beatmap-meta-cover');

    // Create flyout panel container
    this.flyoutEl = document.createElement('div');
    this.flyoutEl.id = 'skillset-flyout';
    this.flyoutEl.className = 'skillset-flyout';

    this.flyoutCoverEl = document.createElement('div');
    this.flyoutCoverEl.className = 'skillset-flyout-cover';
    this.flyoutEl.appendChild(this.flyoutCoverEl);

    this.flyoutContentEl = document.createElement('div');
    this.flyoutContentEl.className = 'skillset-flyout-content';
    this.flyoutEl.appendChild(this.flyoutContentEl);

    document.body.appendChild(this.flyoutEl);

    this.bindEvents();
  }

  private bindEvents(): void {
    if (this.triggerBtn) {
      this.triggerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggle();
      });

      this.triggerBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.toggle();
        }
      });
    }

    document.addEventListener('pointerdown', this.onDocPointerDown);
    document.addEventListener('keydown', this.onDocKeyDown);
    window.addEventListener('resize', this.onWindowResize);
  }

  private onDocPointerDown = (e: PointerEvent): void => {
    if (!this.isOpen) return;
    const target = e.target as Node | null;
    if (target && (this.flyoutEl.contains(target) || this.triggerBtn.contains(target))) {
      return;
    }
    this.close();
  };

  private onDocKeyDown = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    if (e.key === 'Escape') {
      this.close();
    }
  };

  private onWindowResize = (): void => {
    if (this.isOpen) {
      this.reposition();
    }
  };

  public setCover(bgUrl: string | null): void {
    const bgVal = bgUrl ? `url("${bgUrl}")` : 'none';
    const opacityVal = bgUrl ? '1' : '0';

    if (this.coverEl) {
      this.coverEl.style.backgroundImage = bgVal;
      this.coverEl.style.opacity = opacityVal;
    }
    if (this.flyoutCoverEl) {
      this.flyoutCoverEl.style.backgroundImage = bgVal;
      this.flyoutCoverEl.style.opacity = opacityVal;
    }
  }

  public setData(skillsData: SkillsTelemetryData | null): void {
    this.currentSkillsData = skillsData;
    if (this.isOpen) {
      this.render();
    }
  }

  public toggle(): void {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  public open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.triggerBtn.classList.add('is-active');

    this.render();
    this.reposition();

    // Force layout flush so entry transition starts cleanly from initial state
    void this.flyoutEl.offsetWidth;
    this.flyoutEl.classList.add('is-open');
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.triggerBtn.classList.remove('is-active');
    this.flyoutEl.classList.remove('is-open');
  }

  private reposition(): void {
    if (!this.triggerBtn) return;
    const rect = this.triggerBtn.getBoundingClientRect();
    const top = Math.round(rect.bottom + 6);
    const left = Math.round(Math.max(14, rect.left));

    this.flyoutEl.style.top = `${top}px`;
    this.flyoutEl.style.left = `${left}px`;
  }

  private render(): void {
    const data = this.currentSkillsData;
    const scores = data?.headerScores ?? new Float32Array(10);
    const covs = data?.coveragePercentages ?? new Float32Array(10);

    // 1. Generate Radar Chart SVG
    const radarSvg = this.generateRadarSvg(scores);

    // 2. Generate Stats Column (Sorted by Score Descending)
    const sortedIndices = Array.from({ length: 10 }, (_, i) => i).sort(
      (a, b) => (scores[b] ?? 0) - (scores[a] ?? 0)
    );

    let statsRowsHtml = '';
    for (const idx of sortedIndices) {
      const def = SKILL_DEFINITIONS[idx];
      const score = Math.round(scores[idx] ?? 0);
      const cov = Math.round(covs[idx] ?? 0);
      const isContinuous = CONTINUOUS_SKILL_INDICES.has(idx);
      const covHtml = !isContinuous && cov > 0 ? `<span class="skillset-cov">${cov}%</span>` : '';
      const barWidth = Math.max(2, Math.min(100, score));

      statsRowsHtml += `
        <div class="skillset-row">
          <div class="skillset-row-title">
            <span class="skillset-name">${def.title}</span>
            ${covHtml}
          </div>
          <div class="skillset-bar-track">
            <div class="skillset-bar-fill" style="width: ${barWidth}%; background-color: var(${def.cssVar}, ${def.accentColor});"></div>
          </div>
          <span class="skillset-score">${score}</span>
        </div>
      `;
    }

    this.flyoutContentEl.innerHTML = `
      <div class="skillset-radar-col">
        ${radarSvg}
      </div>
      <div class="skillset-stats-col">
        ${statsRowsHtml}
      </div>
    `;
  }

  private generateRadarSvg(scores: Float32Array): string {
    const R = 120;
    const n = RADAR_SKILL_ORDER.length; // 10

    // Grid levels (20%, 40%, 60%, 80%, 100%)
    const levels = [0.2, 0.4, 0.6, 0.8, 1.0];
    let gridPolygons = '';

    for (const lvl of levels) {
      const pts: string[] = [];
      for (let i = 0; i < n; i++) {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        const x = (lvl * R * Math.cos(angle)).toFixed(1);
        const y = (lvl * R * Math.sin(angle)).toFixed(1);
        pts.push(`${x},${y}`);
      }
      gridPolygons += `<polygon class="skillset-radar-grid" points="${pts.join(' ')}" />`;
    }

    // Radial spokes
    let spokes = '';
    for (let i = 0; i < n; i++) {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const x = (R * Math.cos(angle)).toFixed(1);
      const y = (R * Math.sin(angle)).toFixed(1);
      spokes += `<line class="skillset-radar-spoke" x1="0" y1="0" x2="${x}" y2="${y}" />`;
    }

    // Data polygon and vertex markers
    const dataPts: string[] = [];
    let dots = '';

    for (let i = 0; i < n; i++) {
      const skillIdx = RADAR_SKILL_ORDER[i];
      const score = Math.max(0, Math.min(100, scores[skillIdx] ?? 0));
      const r = Math.max(6, (score / 100) * R);
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const x = (r * Math.cos(angle)).toFixed(1);
      const y = (r * Math.sin(angle)).toFixed(1);

      dataPts.push(`${x},${y}`);
      dots += `<circle class="skillset-radar-dot" cx="${x}" cy="${y}" r="4" />`;
    }

    const dataPolygon = `<polygon class="skillset-radar-poly" points="${dataPts.join(' ')}" />`;

    // Outer Axis Labels (with generous spacing for long skill names)
    const Rlabel = 138;
    let labels = '';

    for (let i = 0; i < n; i++) {
      const skillIdx = RADAR_SKILL_ORDER[i];
      const def = SKILL_DEFINITIONS[skillIdx];
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const lx = (Rlabel * cosA).toFixed(1);
      const ly = (Rlabel * sinA).toFixed(1);

      let textAnchor = 'middle';
      let dx = 0;
      if (cosA > 0.25) {
        textAnchor = 'start';
        dx = 6;
      } else if (cosA < -0.25) {
        textAnchor = 'end';
        dx = -6;
      }

      let dy = 4;
      if (sinA > 0.8) {
        dy = 16;
      } else if (sinA < -0.8) {
        dy = -8;
      }

      labels += `
        <text class="skillset-radar-label" x="${lx}" y="${ly}" dx="${dx}" dy="${dy}" text-anchor="${textAnchor}">
          ${def.title}
        </text>
      `;
    }

    return `
      <svg class="skillset-radar-svg" viewBox="-245 -175 490 350">
        ${gridPolygons}
        ${spokes}
        ${dataPolygon}
        ${dots}
        ${labels}
      </svg>
    `;
  }

  public destroy(): void {
    document.removeEventListener('pointerdown', this.onDocPointerDown);
    document.removeEventListener('keydown', this.onDocKeyDown);
    window.removeEventListener('resize', this.onWindowResize);
    this.flyoutEl.remove();
  }
}
