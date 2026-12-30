import type { HeroRarity, SfxEvent, SoldierKind, TacticalId } from '../core/types';

const MUTE_STORAGE_KEY = 'zhaoyun_sfx_muted_v1';
const MAX_COMBAT_VOICES = 8;
const MAX_ACTIVE_VOICES = 12;

// D major pentatonic frequencies (Hz) for authentic Chinese ink-wash chime feel
const PENTA = {
  D4: 293.66,
  E4: 329.63,
  Fs4: 369.99,
  A4: 440.0,
  B4: 493.88,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
  B5: 987.77,
  D6: 1174.66,
  E6: 1318.51,
} as const;

const MERGE_NOTES = [PENTA.D5, PENTA.E5, PENTA.Fs5, PENTA.A5, PENTA.B5, PENTA.D6];

export class ProceduralSfx {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean = false;
  private activeVoices = 0;
  private lastPlayed = new Map<string, number>();

  constructor() {
    this.muted = this.loadMutePref();
  }

  private loadMutePref(): boolean {
    try {
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveMutePref(muted: boolean): void {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage errors in private/sandboxed environments
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.saveMutePref(muted);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.015);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.playUiClick(true);
    }
    return this.muted;
  }

  /** Must be called on user gesture (pointerdown/keydown/click) to unlock Web Audio */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : 0.72;

        // Gentle limiter/compressor prevents clipping during intense waves
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.12;

        master.connect(comp);
        comp.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
        this.noiseBuffer = this.createNoiseBuffer(ctx);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private canPlay(key: string, cooldownMs: number, priority: 'low' | 'normal' | 'high' = 'normal'): boolean {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
      if (priority === 'low') return false;
    }

    const cap =
      priority === 'high'
        ? MAX_ACTIVE_VOICES + 2
        : priority === 'normal'
          ? MAX_ACTIVE_VOICES
          : MAX_COMBAT_VOICES;
    if (this.activeVoices >= cap) return false;

    const nowMs = performance.now();
    const prev = this.lastPlayed.get(key) ?? -Infinity;
    if (nowMs - prev < cooldownMs) return false;
    this.lastPlayed.set(key, nowMs);
    return true;
  }

  private trackVoice(node: AudioScheduledSourceNode): void {
    this.activeVoices++;
    node.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  private playTone(opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    duration: number;
    delay?: number;
    gain: number;
    attack?: number;
    filterFreq?: number;
    filterType?: BiquadFilterType;
  }): void {
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out) return;

    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const dur = Math.max(0.015, opts.duration);
    const atk = Math.min(opts.attack ?? 0.005, dur * 0.45);

    const osc = ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.freqStart), t0);
    if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), t0 + dur);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    if (opts.filterFreq) {
      const filt = ctx.createBiquadFilter();
      filt.type = opts.filterType ?? 'lowpass';
      filt.frequency.setValueAtTime(opts.filterFreq, t0);
      osc.connect(filt);
      filt.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(out);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private playNoise(opts: {
    duration: number;
    delay?: number;
    gain: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    attack?: number;
  }): void {
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out || !this.noiseBuffer) return;

    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const dur = Math.max(0.015, opts.duration);
    const atk = Math.min(opts.attack ?? 0.003, dur * 0.4);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filt = ctx.createBiquadFilter();
    filt.type = opts.filterType;
    filt.Q.value = opts.q ?? 1.2;
    filt.frequency.setValueAtTime(Math.max(40, opts.freqStart), t0);
    if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t0 + dur);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filt);
    filt.connect(env);
    env.connect(out);

    this.trackVoice(src);
    src.start(t0, Math.random() * 0.25, dur + 0.02);
  }

  /** Subtle crisp tick for utility UI buttons (pause, speed, mute) */
  public playUiClick(high = false): void {
    if (!this.canPlay('uiClick', 35, 'normal')) return;
    this.playTone({
      type: 'triangle',
      freqStart: high ? 620 : 480,
      freqEnd: high ? 820 : 360,
      duration: 0.038,
      gain: 0.14,
      attack: 0.002,
    });
  }

  /** Crisp wooden tile lift */
  public playPickup(): void {
    if (!this.canPlay('pickup', 35, 'normal')) return;
    this.playTone({
      type: 'triangle',
      freqStart: 270,
      freqEnd: 460,
      duration: 0.052,
      gain: 0.22,
      attack: 0.003,
      filterFreq: 1600,
    });
    this.playNoise({
      duration: 0.026,
      gain: 0.08,
      filterType: 'bandpass',
      freqStart: 1500,
      q: 2.0,
    });
  }

  /** Crisp dry wooden tile clack on board placement */
  public playDrop(): void {
    if (!this.canPlay('drop', 35, 'normal')) return;
    this.playTone({
      type: 'triangle',
      freqStart: 360,
      freqEnd: 155,
      duration: 0.068,
      gain: 0.28,
      attack: 0.002,
      filterFreq: 1400,
    });
    this.playNoise({
      duration: 0.035,
      gain: 0.14,
      filterType: 'bandpass',
      freqStart: 1150,
      freqEnd: 700,
      q: 2.2,
    });
  }

  /** Double wooden tap when swapping two tiles */
  public playSwap(): void {
    if (!this.canPlay('swap', 45, 'normal')) return;
    this.playTone({
      type: 'triangle',
      freqStart: 310,
      freqEnd: 210,
      duration: 0.05,
      gain: 0.2,
      attack: 0.002,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 420,
      freqEnd: 290,
      duration: 0.058,
      delay: 0.042,
      gain: 0.24,
      attack: 0.002,
    });
    this.playNoise({
      duration: 0.028,
      delay: 0.042,
      gain: 0.1,
      filterType: 'bandpass',
      freqStart: 1250,
      q: 2.0,
    });
  }

  /** Muted low wooden thud when action is invalid or insufficient buns */
  public playInvalid(): void {
    if (!this.canPlay('invalid', 90, 'normal')) return;
    this.playTone({
      type: 'sine',
      freqStart: 165,
      freqEnd: 105,
      duration: 0.095,
      gain: 0.22,
      attack: 0.004,
    });
  }

  /** Ascending pentatonic jade/guzheng chime on soldier merge (scales Lv.2..5) */
  public playMerge(level: number): void {
    if (!this.canPlay('merge', 45, 'high')) return;
    const idx = Math.max(0, Math.min(MERGE_NOTES.length - 2, Math.floor(level) - 2));
    const root = MERGE_NOTES[idx];
    const next = MERGE_NOTES[idx + 1];

    // Wooden impact base
    this.playTone({
      type: 'triangle',
      freqStart: 300,
      freqEnd: 170,
      duration: 0.05,
      gain: 0.18,
      attack: 0.002,
    });

    // Two-note plucked pentatonic chime
    this.playTone({
      type: 'triangle',
      freqStart: root,
      duration: 0.22,
      gain: 0.24,
      attack: 0.004,
      filterFreq: 3200,
    });
    this.playTone({
      type: 'sine',
      freqStart: root * 2,
      duration: 0.15,
      gain: 0.08,
      attack: 0.003,
    });

    this.playTone({
      type: 'triangle',
      freqStart: next,
      duration: 0.3,
      delay: 0.058,
      gain: 0.26,
      attack: 0.004,
      filterFreq: 3800,
    });
    this.playTone({
      type: 'sine',
      freqStart: next * 2,
      duration: 0.22,
      delay: 0.058,
      gain: 0.09,
      attack: 0.003,
    });

    // Extra celebratory sparkle at Lv.4 & Lv.5
    if (level >= 4) {
      this.playTone({
        type: 'sine',
        freqStart: PENTA.D6,
        duration: 0.34,
        delay: 0.115,
        gain: 0.16,
        attack: 0.005,
      });
    }
  }

  /** Epic war drum + brass gong on 2x1 hero fusion */
  public playHeroFuse(rarity: HeroRarity = 'gold'): void {
    if (!this.canPlay('heroFuse', 80, 'high')) return;
    const isGold = rarity === 'gold';

    // Deep Chinese war drum (战鼓)
    this.playTone({
      type: 'sine',
      freqStart: 122,
      freqEnd: 42,
      duration: 0.36,
      gain: 0.44,
      attack: 0.004,
    });
    this.playNoise({
      duration: 0.075,
      gain: 0.2,
      filterType: 'lowpass',
      freqStart: 620,
      freqEnd: 180,
    });

    // Gong / bell shimmer
    const gongPartials = isGold ? [PENTA.D5, PENTA.A5, PENTA.D6, 1510] : [PENTA.D5, PENTA.Fs5, PENTA.A5];
    gongPartials.forEach((freq, i) => {
      this.playTone({
        type: i === gongPartials.length - 1 ? 'triangle' : 'sine',
        freqStart: freq,
        duration: isGold ? 0.62 - i * 0.08 : 0.45 - i * 0.06,
        delay: 0.03 + i * 0.04,
        gain: (isGold ? 0.18 : 0.15) / (1 + i * 0.28),
        attack: 0.006,
      });
    });

    if (isGold) {
      this.playNoise({
        duration: 0.28,
        delay: 0.02,
        gain: 0.1,
        filterType: 'bandpass',
        freqStart: 3200,
        freqEnd: 1800,
        q: 3.5,
      });
    }
  }

  /** Uplifting pentatonic flourish on hero level-up */
  public playHeroLevelUp(level = 2): void {
    if (!this.canPlay('heroLevelUp', 90, 'high')) return;
    const notes = level >= 3 ? [PENTA.Fs5, PENTA.A5, PENTA.D6] : [PENTA.D5, PENTA.Fs5, PENTA.A5];
    this.playTone({
      type: 'sine',
      freqStart: 110,
      freqEnd: 52,
      duration: 0.2,
      gain: 0.28,
      attack: 0.004,
    });
    notes.forEach((f, idx) => {
      this.playTone({
        type: 'triangle',
        freqStart: f,
        duration: 0.28,
        delay: idx * 0.06,
        gain: 0.2,
        attack: 0.004,
        filterFreq: 3800,
      });
    });
  }

  /** Crisp bamboo/wooden tile cascade on 征兵 refresh */
  public playRecruit(): void {
    if (!this.canPlay('recruit', 70, 'high')) return;
    const freqs = [320, 390, 460, 540];
    freqs.forEach((f, i) => {
      const delay = i * 0.032;
      this.playTone({
        type: 'triangle',
        freqStart: f,
        freqEnd: f * 0.72,
        duration: 0.044,
        delay,
        gain: 0.16 + i * 0.02,
        attack: 0.002,
        filterFreq: 1800,
      });
      this.playNoise({
        duration: 0.022,
        delay,
        gain: 0.08,
        filterType: 'bandpass',
        freqStart: 1300 + i * 160,
        q: 2.2,
      });
    });
  }

  /** Earthy soil crunch + metallic spade scrape on shovel unlock */
  public playShovelDig(): void {
    if (!this.canPlay('shovelDig', 75, 'high')) return;
    // First spade bite
    this.playNoise({
      duration: 0.085,
      gain: 0.22,
      filterType: 'bandpass',
      freqStart: 880,
      freqEnd: 420,
      q: 1.4,
    });
    // Soil toss crunch
    this.playNoise({
      duration: 0.11,
      delay: 0.07,
      gain: 0.2,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 680,
      q: 1.2,
    });
    // Subtle steel spade ring
    this.playTone({
      type: 'triangle',
      freqStart: 1950,
      freqEnd: 1450,
      duration: 0.07,
      delay: 0.015,
      gain: 0.06,
      attack: 0.002,
    });
    // Ground thump
    this.playTone({
      type: 'sine',
      freqStart: 140,
      freqEnd: 64,
      duration: 0.09,
      gain: 0.2,
      attack: 0.003,
    });
  }

  /** Distinct light combat hit per soldier kind (~-14dB below UI, throttled & gentle) */
  public playAttack(kind: SoldierKind): void {
    const key = `atk_${kind}`;
    const cooldown = kind === '骑' ? 80 : 65;
    if (!this.canPlay(key, cooldown, 'low')) return;
    const jitter = 0.94 + Math.random() * 0.12;

    if (kind === '刀') {
      // Crisp ink blade slash
      this.playNoise({
        duration: 0.052,
        gain: 0.062,
        filterType: 'highpass',
        freqStart: 2250 * jitter,
        freqEnd: 950,
      });
      this.playTone({
        type: 'triangle',
        freqStart: 780 * jitter,
        freqEnd: 290,
        duration: 0.042,
        gain: 0.045,
        attack: 0.002,
      });
    } else if (kind === '弓') {
      // Taut bowstring twang
      this.playTone({
        type: 'triangle',
        freqStart: 270 * jitter,
        freqEnd: 178 * jitter,
        duration: 0.064,
        gain: 0.068,
        attack: 0.002,
        filterFreq: 1350,
      });
      this.playNoise({
        duration: 0.028,
        gain: 0.032,
        filterType: 'bandpass',
        freqStart: 2650 * jitter,
        q: 2.4,
      });
    } else if (kind === '枪') {
      // Sharp spear thrust zip + steel tip
      this.playNoise({
        duration: 0.048,
        gain: 0.058,
        filterType: 'bandpass',
        freqStart: 2550 * jitter,
        freqEnd: 1120,
        q: 1.9,
      });
      this.playTone({
        type: 'sine',
        freqStart: 1400 * jitter,
        freqEnd: 630,
        duration: 0.042,
        gain: 0.042,
        attack: 0.002,
      });
    } else {
      // 骑: broad 360° cavalry sweep whoosh
      this.playNoise({
        duration: 0.09,
        gain: 0.075,
        filterType: 'bandpass',
        freqStart: 620 * jitter,
        freqEnd: 1380 * jitter,
        q: 1.35,
      });
      this.playTone({
        type: 'triangle',
        freqStart: 215 * jitter,
        freqEnd: 115,
        duration: 0.075,
        gain: 0.055,
        attack: 0.004,
      });
    }
  }

  /** Distinct hero signature skill burst across all 12 Three Kingdoms generals */
  public playHeroSkill(skillId?: string): void {
    if (!this.canPlay('heroSkill', 105, 'normal')) return;
    const id = (skillId ?? '').toLowerCase();

    if (id === 'machao' || id.includes('thunder') || id.includes('lightning')) {
      // 马超 锦骑突袭: crackling azure thunder spear
      this.playNoise({
        duration: 0.15,
        gain: 0.17,
        filterType: 'bandpass',
        freqStart: 3200,
        freqEnd: 620,
        q: 1.6,
      });
      this.playTone({
        type: 'sawtooth',
        freqStart: 430,
        freqEnd: 115,
        duration: 0.14,
        gain: 0.085,
        filterFreq: 1600,
      });
    } else if (id === 'huangzhong' || id === 'huanggai' || id.includes('fire') || id.includes('flame')) {
      // 黄忠 烈焰箭雨 / 黄盖 苦肉火攻: fiery volley / blaze burst
      this.playNoise({
        duration: 0.17,
        gain: 0.15,
        filterType: 'bandpass',
        freqStart: 880,
        freqEnd: 2450,
        q: 1.1,
      });
      this.playTone({
        type: 'triangle',
        freqStart: 340,
        freqEnd: 520,
        duration: 0.11,
        gain: 0.085,
      });
    } else if (id === 'zhangfei' || id.includes('roar') || id.includes('sonic')) {
      // 张飞 当阳大喝: thunderous shockwave boom
      this.playTone({
        type: 'sine',
        freqStart: 152,
        freqEnd: 46,
        duration: 0.24,
        gain: 0.25,
        attack: 0.004,
      });
      this.playNoise({
        duration: 0.14,
        gain: 0.13,
        filterType: 'lowpass',
        freqStart: 950,
        freqEnd: 260,
      });
    } else if (id === 'liubei' || id.includes('aura') || id.includes('haste')) {
      // 刘备 仁德圣剑: warm benevolent pentatonic chord + crisp sword chime
      this.playTone({ type: 'sine', freqStart: PENTA.D5, duration: 0.25, gain: 0.12, attack: 0.01 });
      this.playTone({ type: 'sine', freqStart: PENTA.A5, duration: 0.27, delay: 0.03, gain: 0.1, attack: 0.01 });
      this.playTone({ type: 'triangle', freqStart: PENTA.D6, duration: 0.2, delay: 0.06, gain: 0.08, attack: 0.004 });
    } else if (id === 'zhaoyun' || id === 'zhangbao' || id === 'guanxing') {
      // 赵云 七进七出 / 张苞 蛇矛贯穿 / 关兴 疾风刺: swift silver-spear sweeps
      const count = id === 'zhaoyun' ? 3 : 2;
      for (let i = 0; i < count; i++) {
        this.playNoise({
          duration: 0.065,
          delay: i * 0.045,
          gain: 0.11,
          filterType: 'bandpass',
          freqStart: 2700 + i * 250,
          freqEnd: 1100,
          q: 2.0,
        });
      }
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.A5,
        freqEnd: PENTA.D5,
        duration: 0.13,
        gain: 0.1,
      });
    } else if (id === 'huangzu') {
      // 黄祖 江夏乱箭: rapid 3-twang arrow volley
      for (let i = 0; i < 3; i++) {
        this.playTone({
          type: 'triangle',
          freqStart: 280 + i * 28,
          freqEnd: 175,
          duration: 0.058,
          delay: i * 0.036,
          gain: 0.09,
          attack: 0.002,
          filterFreq: 1500,
        });
      }
    } else {
      // 关羽 青龙斩 / 关平 三尖刀气 / 张翼 稳阵跳劈: sweeping crescent blade wave
      this.playNoise({
        duration: 0.13,
        gain: 0.14,
        filterType: 'bandpass',
        freqStart: 2150,
        freqEnd: 640,
        q: 1.5,
      });
      this.playTone({
        type: 'triangle',
        freqStart: id === 'guanyu' ? 460 : 530,
        freqEnd: 175,
        duration: 0.14,
        gain: 0.12,
      });
      if (id === 'guanyu' || id === 'zhangyi') {
        this.playTone({
          type: 'sine',
          freqStart: 135,
          freqEnd: 58,
          duration: 0.14,
          gain: 0.15,
        });
      }
    }
  }

  /** Soft ink-pop + subtle bun clink on enemy kill */
  public playEnemyKill(isBoss = false): void {
    if (isBoss) {
      if (!this.canPlay('bossKill', 120, 'high')) return;
      this.playTone({
        type: 'sine',
        freqStart: 135,
        freqEnd: 48,
        duration: 0.3,
        gain: 0.35,
        attack: 0.004,
      });
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.A5,
        duration: 0.26,
        delay: 0.04,
        gain: 0.18,
      });
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.D6,
        duration: 0.34,
        delay: 0.1,
        gain: 0.18,
      });
      return;
    }

    if (!this.canPlay('enemyKill', 50, 'low')) return;
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone({
      type: 'sine',
      freqStart: 740 * jitter,
      freqEnd: 1080 * jitter,
      duration: 0.052,
      gain: 0.07,
      attack: 0.003,
    });
  }

  /** Soft warm wooden/ceramic pop chime when 农 harvests a steamed bun (player-only, rate-limited) */
  public playBunHarvest(level = 1): void {
    if (!this.canPlay('bunHarvest', 220, 'low')) return;
    const notes = [PENTA.D5, PENTA.E5, PENTA.Fs5, PENTA.A5, PENTA.D6];
    const base = notes[Math.max(0, Math.min(notes.length - 1, Math.floor(level) - 1))];
    this.playTone({
      type: 'sine',
      freqStart: base * 0.85,
      freqEnd: base,
      duration: 0.085,
      gain: 0.085,
      attack: 0.004,
    });
    this.playTone({
      type: 'triangle',
      freqStart: base * 1.5,
      duration: 0.11,
      delay: 0.025,
      gain: 0.05,
      attack: 0.003,
      filterFreq: 3200,
    });
  }

  /** Soft, tense wooden-clapper & low-drum double-tap when enemies pass 危 near Adou */
  public playDangerPulse(): void {
    if (!this.canPlay('dangerPulse', 1650, 'low')) return;
    // First muted drum + wooden clapper (梆子) beat
    this.playTone({
      type: 'sine',
      freqStart: 94,
      freqEnd: 56,
      duration: 0.11,
      gain: 0.14,
      attack: 0.004,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 690,
      freqEnd: 460,
      duration: 0.032,
      gain: 0.075,
      attack: 0.002,
      filterFreq: 1800,
    });
    this.playNoise({
      duration: 0.022,
      gain: 0.045,
      filterType: 'bandpass',
      freqStart: 1450,
      q: 2.6,
    });

    // Second softer heartbeat echo
    this.playTone({
      type: 'sine',
      freqStart: 88,
      freqEnd: 52,
      duration: 0.12,
      delay: 0.16,
      gain: 0.11,
      attack: 0.004,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 640,
      freqEnd: 420,
      duration: 0.03,
      delay: 0.16,
      gain: 0.06,
      attack: 0.002,
      filterFreq: 1600,
    });
  }

  /** Urgent alert when Adou takes damage and loses a heart */
  public playAdouHit(isOpponent = false): void {
    if (!this.canPlay(isOpponent ? 'adouHitOpp' : 'adouHit', 140, isOpponent ? 'normal' : 'high')) {
      return;
    }
    if (isOpponent) {
      // Subtle upbeat chime when opponent's Adou loses a heart
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.E5,
        freqEnd: PENTA.A5,
        duration: 0.12,
        gain: 0.11,
        attack: 0.004,
      });
      return;
    }
    this.playTone({
      type: 'sine',
      freqStart: 130,
      freqEnd: 58,
      duration: 0.2,
      gain: 0.34,
      attack: 0.003,
    });
    this.playNoise({
      duration: 0.035,
      gain: 0.14,
      filterType: 'bandpass',
      freqStart: 1500,
      q: 2.2,
    });
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.A4,
      freqEnd: PENTA.Fs4,
      duration: 0.14,
      gain: 0.24,
      attack: 0.004,
    });
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.E4,
      freqEnd: PENTA.D4 * 0.92,
      duration: 0.22,
      delay: 0.11,
      gain: 0.24,
      attack: 0.004,
    });
  }

  /** Low brass war horn + war drum when a Boss enters the battlefield */
  public playBossSpawn(): void {
    if (!this.canPlay('bossSpawn', 350, 'high')) return;
    // Deep war drum
    this.playTone({
      type: 'sine',
      freqStart: 112,
      freqEnd: 42,
      duration: 0.34,
      gain: 0.32,
      attack: 0.005,
    });
    // Resonant low war horn (D3 -> A3)
    this.playTone({
      type: 'sawtooth',
      freqStart: 146.83,
      freqEnd: 149.0,
      duration: 0.42,
      delay: 0.04,
      gain: 0.12,
      attack: 0.055,
      filterFreq: 520,
      filterType: 'lowpass',
    });
    this.playTone({
      type: 'triangle',
      freqStart: 220.0,
      freqEnd: 215.0,
      duration: 0.48,
      delay: 0.14,
      gain: 0.14,
      attack: 0.06,
      filterFreq: 680,
      filterType: 'lowpass',
    });
  }

  /** Crisp traditional war-drum double-beat + subtle pentatonic fifth on wave start */
  public playWaveStart(wave = 1): void {
    if (!this.canPlay('waveStart', 500, 'high')) return;
    const isBossWave = wave > 0 && wave % 5 === 0;
    // War-drum double-beat (softened slightly on boss wave to complement bossSpawn horn)
    this.playTone({
      type: 'sine',
      freqStart: 112,
      freqEnd: 46,
      duration: 0.22,
      gain: isBossWave ? 0.16 : 0.22,
      attack: 0.005,
    });
    this.playTone({
      type: 'sine',
      freqStart: 124,
      freqEnd: 44,
      duration: 0.28,
      delay: 0.14,
      gain: isBossWave ? 0.2 : 0.26,
      attack: 0.005,
    });
    this.playNoise({
      duration: 0.065,
      delay: 0.14,
      gain: 0.09,
      filterType: 'lowpass',
      freqStart: 680,
      freqEnd: 200,
    });

    if (!isBossWave) {
      // Subtle pentatonic horn/flute fifth (D5 -> A5)
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.D5,
        duration: 0.2,
        delay: 0.06,
        gain: 0.11,
        attack: 0.015,
        filterFreq: 1800,
      });
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.A5,
        duration: 0.28,
        delay: 0.15,
        gain: 0.12,
        attack: 0.015,
        filterFreq: 2200,
      });
    }
  }

  /** Triumphant Chinese pentatonic victory fanfare */
  public playWin(): void {
    if (!this.canPlay('win', 400, 'high')) return;
    // War drum
    this.playTone({
      type: 'sine',
      freqStart: 120,
      freqEnd: 44,
      duration: 0.38,
      gain: 0.38,
      attack: 0.005,
    });
    const fanfare = [PENTA.D5, PENTA.Fs5, PENTA.A5, PENTA.D6];
    fanfare.forEach((f, i) => {
      this.playTone({
        type: 'triangle',
        freqStart: f,
        duration: i === fanfare.length - 1 ? 0.65 : 0.24,
        delay: i * 0.095,
        gain: 0.22,
        attack: 0.005,
        filterFreq: 4200,
      });
      this.playTone({
        type: 'sine',
        freqStart: f * 0.5,
        duration: i === fanfare.length - 1 ? 0.6 : 0.2,
        delay: i * 0.095,
        gain: 0.1,
        attack: 0.005,
      });
    });
  }

  /** Solemn descending gong & drum on defeat */
  public playLose(): void {
    if (!this.canPlay('lose', 400, 'high')) return;
    this.playTone({
      type: 'sine',
      freqStart: 96,
      freqEnd: 38,
      duration: 0.5,
      gain: 0.36,
      attack: 0.006,
    });
    const notes = [PENTA.A4, PENTA.Fs4, PENTA.E4, PENTA.D4];
    notes.forEach((f, i) => {
      this.playTone({
        type: 'triangle',
        freqStart: f,
        freqEnd: f * 0.985,
        duration: i === notes.length - 1 ? 0.65 : 0.25,
        delay: i * 0.13,
        gain: 0.2,
        attack: 0.008,
        filterFreq: 2000,
      });
    });
  }

  /** Crisp ink-brush calligraphy swoosh + jade chime when using 改字笔 */
  public playBrushUse(): void {
    if (!this.canPlay('brushUse', 80, 'high')) return;
    // Wet calligraphy brush swoosh across paper
    this.playNoise({
      duration: 0.14,
      gain: 0.2,
      filterType: 'bandpass',
      freqStart: 950,
      freqEnd: 2650,
      q: 1.9,
      attack: 0.008,
    });
    // Bright two-note pentatonic jade chime
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.A5,
      duration: 0.22,
      delay: 0.03,
      gain: 0.22,
      attack: 0.004,
      filterFreq: 4200,
    });
    this.playTone({
      type: 'sine',
      freqStart: PENTA.D6,
      duration: 0.3,
      delay: 0.085,
      gain: 0.18,
      attack: 0.004,
    });
  }

  /** Resonant golden bell + ascending pentatonic shimmer when using 神兵符 */
  public playTalismanUse(): void {
    if (!this.canPlay('talismanUse', 80, 'high')) return;
    // Resonant golden temple bell fundamental + harmonic
    this.playTone({
      type: 'sine',
      freqStart: PENTA.D5,
      duration: 0.52,
      gain: 0.24,
      attack: 0.004,
    });
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.A5 * 1.5,
      duration: 0.36,
      gain: 0.09,
      attack: 0.003,
    });
    // Ascending golden chime flourish
    const notes = [PENTA.Fs5, PENTA.A5, PENTA.D6];
    notes.forEach((f, i) => {
      this.playTone({
        type: 'triangle',
        freqStart: f,
        duration: 0.32,
        delay: 0.045 + i * 0.055,
        gain: 0.2,
        attack: 0.004,
        filterFreq: 4600,
      });
    });
  }

  /** Deep war-drum resonance + ominous brass chime when a Boss triggers its trait ability */
  public playBossSkill(): void {
    if (!this.canPlay('bossSkill', 260, 'high')) return;
    // Deep war-drum thump
    this.playTone({
      type: 'sine',
      freqStart: 108,
      freqEnd: 40,
      duration: 0.36,
      gain: 0.32,
      attack: 0.005,
    });
    this.playNoise({
      duration: 0.09,
      gain: 0.14,
      filterType: 'lowpass',
      freqStart: 640,
      freqEnd: 180,
    });
    // Ominous low brass / bronze bell chime
    this.playTone({
      type: 'sawtooth',
      freqStart: 196,
      freqEnd: 174,
      duration: 0.32,
      delay: 0.03,
      gain: 0.11,
      attack: 0.02,
      filterFreq: 760,
      filterType: 'lowpass',
    });
    this.playTone({
      type: 'triangle',
      freqStart: 392,
      freqEnd: 349,
      duration: 0.38,
      delay: 0.06,
      gain: 0.13,
      attack: 0.008,
      filterFreq: 1800,
    });
  }

  /** Distinct procedural SFX for PvP tactical tray abilities (练兵符 / 攻速符 / 金铲 / 陷阱 / 砚台) */
  public playTacticalUse(id: TacticalId): void {
    if (!this.canPlay(`tactical_${id}`, 100, 'high')) return;
    if (id === 'drill') {
      // 练兵符: brisk double war-drum cadence + uplifting pentatonic seal-chime
      for (const delay of [0, 0.085]) {
        this.playTone({
          type: 'sine',
          freqStart: 120,
          freqEnd: 46,
          duration: 0.22,
          delay,
          gain: 0.3,
          attack: 0.004,
        });
      }
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.D5,
        duration: 0.22,
        delay: 0.04,
        gain: 0.16,
        attack: 0.005,
        filterFreq: 3600,
      });
    } else if (id === 'haste') {
      // 攻速符: rushing golden wind whoosh + ascending airy pentatonic chime
      this.playNoise({
        duration: 0.18,
        gain: 0.16,
        filterType: 'bandpass',
        freqStart: 950,
        freqEnd: 2900,
        q: 2.0,
        attack: 0.006,
      });
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.A5,
        freqEnd: PENTA.D6,
        duration: 0.2,
        delay: 0.02,
        gain: 0.18,
        attack: 0.004,
        filterFreq: 4600,
      });
      this.playTone({
        type: 'sine',
        freqStart: PENTA.E6,
        duration: 0.24,
        delay: 0.075,
        gain: 0.14,
        attack: 0.004,
      });
    } else if (id === 'goldShovel') {
      // 金铲: crisp metallic-golden spade ring + earthy thud + ascending golden sparkle
      this.playNoise({
        duration: 0.095,
        gain: 0.22,
        filterType: 'bandpass',
        freqStart: 1050,
        freqEnd: 460,
        q: 1.5,
      });
      this.playTone({
        type: 'sine',
        freqStart: 145,
        freqEnd: 58,
        duration: 0.14,
        gain: 0.26,
        attack: 0.003,
      });
      this.playTone({
        type: 'triangle',
        freqStart: 1680,
        freqEnd: 1280,
        duration: 0.11,
        delay: 0.015,
        gain: 0.12,
        attack: 0.002,
      });
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.A5,
        duration: 0.22,
        delay: 0.04,
        gain: 0.18,
        attack: 0.004,
        filterFreq: 4400,
      });
      this.playTone({
        type: 'sine',
        freqStart: PENTA.D6,
        duration: 0.28,
        delay: 0.095,
        gain: 0.16,
        attack: 0.004,
      });
    } else if (id === 'trap') {
      // 陷阱: crisp woody snap + hollow pitfall thud
      this.playNoise({
        duration: 0.065,
        gain: 0.22,
        filterType: 'bandpass',
        freqStart: 1800,
        freqEnd: 650,
        q: 1.8,
      });
      this.playTone({
        type: 'triangle',
        freqStart: 320,
        freqEnd: 130,
        duration: 0.09,
        gain: 0.24,
        attack: 0.002,
      });
      this.playTone({
        type: 'sine',
        freqStart: 148,
        freqEnd: 54,
        duration: 0.18,
        delay: 0.035,
        gain: 0.28,
        attack: 0.004,
      });
    } else {
      // 砚台 (inkSpill): dramatic wet ink-splash low-pass swoosh + ink droplet pops
      this.playNoise({
        duration: 0.22,
        gain: 0.24,
        filterType: 'bandpass',
        freqStart: 1350,
        freqEnd: 260,
        q: 1.1,
        attack: 0.008,
      });
      this.playTone({
        type: 'sine',
        freqStart: 420,
        freqEnd: 190,
        duration: 0.12,
        delay: 0.03,
        gain: 0.16,
        attack: 0.004,
      });
      this.playTone({
        type: 'sine',
        freqStart: 580,
        freqEnd: 280,
        duration: 0.1,
        delay: 0.085,
        gain: 0.13,
        attack: 0.004,
      });
    }
  }

  /** 龙胆亮银枪：天降飞枪破空声 + 清脆银枪落地 */
  public playFlyingSpear(): void {
    if (!this.canPlay('fx_flying_spear', 160, 'normal')) return;
    this.playNoise({
      duration: 0.11,
      gain: 0.13,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 1200,
      q: 2.2,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 1960,
      freqEnd: 880,
      duration: 0.13,
      gain: 0.13,
      attack: 0.003,
      filterFreq: 4200,
    });
    this.playTone({
      type: 'sine',
      freqStart: PENTA.E6,
      freqEnd: PENTA.A5,
      duration: 0.14,
      delay: 0.045,
      gain: 0.09,
      attack: 0.003,
    });
  }

  /** 青龙偃月刀：击杀触发青龙刀气横扫 */
  public playBladeCleave(): void {
    if (!this.canPlay('fx_blade_cleave', 150, 'normal')) return;
    this.playNoise({
      duration: 0.13,
      gain: 0.16,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 520,
      q: 1.5,
    });
    this.playTone({
      type: 'sawtooth',
      freqStart: 420,
      freqEnd: 185,
      duration: 0.14,
      gain: 0.11,
      attack: 0.003,
      filterFreq: 1800,
    });
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.A5,
      freqEnd: PENTA.D5,
      duration: 0.16,
      delay: 0.02,
      gain: 0.1,
      attack: 0.003,
    });
  }

  /** 倚天剑：圣剑金光眩晕震波 */
  public playHolySwordStun(): void {
    if (!this.canPlay('fx_holy_sword', 170, 'normal')) return;
    this.playTone({
      type: 'sine',
      freqStart: PENTA.D6,
      duration: 0.24,
      gain: 0.13,
      attack: 0.004,
    });
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.A5,
      duration: 0.22,
      delay: 0.025,
      gain: 0.12,
      attack: 0.004,
      filterFreq: 4200,
    });
    this.playTone({
      type: 'sine',
      freqStart: 165,
      freqEnd: 68,
      duration: 0.14,
      gain: 0.16,
      attack: 0.003,
    });
  }

  /** 三尖刀气：宽幅白墨月牙波 */
  public playCrescentWave(): void {
    if (!this.canPlay('fx_crescent_wave', 170, 'normal')) return;
    this.playNoise({
      duration: 0.15,
      gain: 0.15,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 680,
      q: 1.6,
    });
    this.playTone({
      type: 'triangle',
      freqStart: 680,
      freqEnd: 290,
      duration: 0.16,
      gain: 0.12,
      attack: 0.004,
      filterFreq: 3200,
    });
  }

  /** 练兵符印章结果：升星成功金声 vs 未成闷印 */
  public playDrillResult(success: boolean): void {
    if (!this.canPlay('fx_drill_result', 120, 'high')) return;
    if (success) {
      this.playTone({
        type: 'triangle',
        freqStart: PENTA.A5,
        duration: 0.2,
        gain: 0.18,
        attack: 0.004,
        filterFreq: 4400,
      });
      this.playTone({
        type: 'sine',
        freqStart: PENTA.D6,
        duration: 0.28,
        delay: 0.075,
        gain: 0.17,
        attack: 0.004,
      });
    } else {
      this.playTone({
        type: 'triangle',
        freqStart: 240,
        freqEnd: 155,
        duration: 0.16,
        gain: 0.17,
        attack: 0.005,
        filterFreq: 900,
      });
    }
  }

  /** 张角妖术加速波：诡异青金符箓波动 */
  public playMysticHaste(): void {
    if (!this.canPlay('fx_mystic_haste', 240, 'normal')) return;
    this.playTone({
      type: 'sine',
      freqStart: 520,
      freqEnd: 780,
      duration: 0.22,
      gain: 0.11,
      attack: 0.015,
    });
    this.playNoise({
      duration: 0.16,
      gain: 0.09,
      filterType: 'bandpass',
      freqStart: 1400,
      freqEnd: 2600,
      q: 2.8,
    });
  }

  /** 遣散单位返包子：干脆收兵 + 清脆包子进账 */
  public playSellUnit(): void {
    if (!this.canPlay('fx_sell_unit', 80, 'high')) return;
    this.playNoise({
      duration: 0.06,
      gain: 0.14,
      filterType: 'bandpass',
      freqStart: 1200,
      freqEnd: 520,
      q: 1.4,
    });
    this.playTone({
      type: 'sine',
      freqStart: PENTA.A5,
      duration: 0.13,
      delay: 0.02,
      gain: 0.16,
      attack: 0.003,
    });
    this.playTone({
      type: 'triangle',
      freqStart: PENTA.D6,
      duration: 0.18,
      delay: 0.075,
      gain: 0.14,
      attack: 0.003,
      filterFreq: 4200,
    });
  }

  /** 丈八蛇矛灵蛇噬咬（轻声节流，避免多蛇狂暴刷屏） */
  public playSnakeBite(enraged: boolean): void {
    if (!this.canPlay('fx_snake_bite', 210, 'low')) return;
    this.playNoise({
      duration: 0.065,
      gain: enraged ? 0.1 : 0.075,
      filterType: 'bandpass',
      freqStart: enraged ? 3200 : 2500,
      freqEnd: 1100,
      q: 2.6,
    });
    this.playTone({
      type: 'triangle',
      freqStart: enraged ? 620 : 460,
      freqEnd: 220,
      duration: 0.075,
      gain: enraged ? 0.09 : 0.07,
      attack: 0.002,
    });
  }

  /** Dispatch a single simulation SfxEvent (filters out opponent UI/combat clutter cleanly) */
  public playEvent(ev: SfxEvent): void {
    const isOpponent = ev.side === 'top';
    switch (ev.kind) {
      case 'recruit':
        if (!isOpponent) this.playRecruit();
        break;
      case 'recruitFail':
        if (!isOpponent) this.playInvalid();
        break;
      case 'drop':
        if (!isOpponent) this.playDrop();
        break;
      case 'swap':
        if (!isOpponent) this.playSwap();
        break;
      case 'merge':
        if (!isOpponent) this.playMerge(ev.level ?? 2);
        break;
      case 'heroFuse':
        if (!isOpponent) this.playHeroFuse(ev.rarity ?? 'gold');
        break;
      case 'heroLevelUp':
        if (!isOpponent) this.playHeroLevelUp(ev.level ?? 2);
        break;
      case 'shovelDig':
        if (!isOpponent) this.playShovelDig();
        break;
      case 'brushUse':
        if (!isOpponent) this.playBrushUse();
        break;
      case 'talismanUse':
        if (!isOpponent) this.playTalismanUse();
        break;
      case 'tacticalUse':
        if (!isOpponent || ev.tacticalId === 'inkSpill') {
          this.playTacticalUse(ev.tacticalId ?? 'drill');
        }
        break;
      case 'attack':
        if (!isOpponent) this.playAttack(ev.soldierKind ?? '刀');
        break;
      case 'heroSkill':
        if (!isOpponent) this.playHeroSkill(ev.skillId);
        break;
      case 'enemyKill':
        if (!isOpponent) this.playEnemyKill(Boolean(ev.isBoss));
        break;
      case 'bunHarvest':
        if (!isOpponent) this.playBunHarvest(ev.level ?? 1);
        break;
      case 'bossSpawn':
        this.playBossSpawn();
        break;
      case 'waveStart':
        this.playWaveStart(ev.level ?? 1);
        break;
      case 'bossSkill':
        this.playBossSkill();
        break;
      case 'adouHit':
        this.playAdouHit(isOpponent);
        break;
      case 'win':
        this.playWin();
        break;
      case 'lose':
        this.playLose();
        break;
    }
  }

  /** Dispatch a batch of drained simulation SfxEvents */
  public playEvents(events: readonly SfxEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      this.playEvent(events[i]);
    }
  }
}

export const sfx = new ProceduralSfx();
