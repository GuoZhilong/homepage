/**
 * Hand-drawn ink-wash SVG icons for all 8 mechanical weapons (`WeaponId`)
 * and all 12 heroes' signature weapons (`skillId`).
 */
export function renderWeaponSvg(id: string): string {
  switch (id) {
    case 'guanping':
    case 'sanjian_blade':
      // 三尖刀 (3-pronged white blade + tan collar + blue-grey shaft)
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="29.5" y="34" width="5" height="23" rx="1.5" fill="#6b7888" stroke="#181614" stroke-width="2.2"/>
        <rect x="28" y="54" width="8" height="4" rx="1.2" fill="#d3a356" stroke="#181614" stroke-width="2"/>
        <rect x="27" y="30" width="10" height="5" rx="1" fill="#d3a356" stroke="#181614" stroke-width="2"/>
        <path d="M27 30 L22 10 L28 15 L32 6 L36 15 L42 10 L37 30 Z" fill="#faf9f4" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'zhaoyun':
    case 'machao':
    case 'liangyin_spear':
      // 龙胆亮银枪 / 虎头湛金枪
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="26" width="4" height="31" rx="1.5" fill="${id === 'machao' ? '#b88b3a' : '#7b8794'}" stroke="#181614" stroke-width="2"/>
        <path d="M28 26 Q23 31 25 36 Q29 33 30 27 Z" fill="#d94436" stroke="#181614" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M36 26 Q41 31 39 36 Q35 33 34 27 Z" fill="#d94436" stroke="#181614" stroke-width="1.4" stroke-linejoin="round"/>
        <rect x="28" y="22.5" width="8" height="4.2" rx="1" fill="#d9a646" stroke="#181614" stroke-width="1.8"/>
        <path d="M32 5 L39 20.5 L32 24.5 L25 20.5 Z" fill="#f0f9ff" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="32" y1="8.5" x2="32" y2="22" stroke="#93c5fd" stroke-width="1.4" stroke-linecap="round"/>
      </svg>`;
    case 'diangang_spear':
      // 点钢枪 (tempered steel double-fluted spear with crimson tassel)
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="27" width="4" height="30" rx="1.5" fill="#4b5563" stroke="#181614" stroke-width="2"/>
        <path d="M26 27 C22 33 24 40 28 38 C29 34 30 30 30 27 Z" fill="#b91c1c" stroke="#181614" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M38 27 C42 33 40 40 36 38 C35 34 34 30 34 27 Z" fill="#b91c1c" stroke="#181614" stroke-width="1.6" stroke-linejoin="round"/>
        <rect x="27.5" y="23" width="9" height="4.5" rx="1" fill="#cbd5e1" stroke="#181614" stroke-width="1.8"/>
        <path d="M32 4 L38 16 L35.5 23 L28.5 23 L26 16 Z" fill="#e2e8f0" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="32" y1="7" x2="32" y2="21.5" stroke="#181614" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="32" cy="17" r="1.6" fill="#dc2626"/>
      </svg>`;
    case 'guanyu':
    case 'guanxing':
    case 'zhangyi':
    case 'qinglong_blade':
      // 青龙偃月刀 / 冷艳锯 / 斩马刀
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="32" width="4.5" height="25" rx="1.5" fill="#7c5638" stroke="#181614" stroke-width="2"/>
        <rect x="27.5" y="30" width="9.5" height="4" rx="1" fill="#d9a646" stroke="#181614" stroke-width="1.8"/>
        <path d="M29 31 Q23 15 33 5 Q43 13 39 28 L34 31 Z" fill="${id === 'guanyu' || id === 'qinglong_blade' ? '#a7f3d0' : '#faf9f4'}" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M34 10 Q38 16 36 25" fill="none" stroke="${id === 'guanyu' || id === 'qinglong_blade' ? '#047857' : '#94a3b8'}" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;
    case 'guding_blade':
      // 古锭刀 (ancient bronze-gold broadsaber with ring pommel)
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M26 39 C22 25 25 12 36 7 C43 13 43 26 37 39 Z" fill="#fef3c7" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M35 12 C38 17 38 25 34 35" fill="none" stroke="#d97706" stroke-width="1.8" stroke-linecap="round"/>
        <rect x="23" y="38.5" width="18" height="4.5" rx="1.4" fill="#d99b26" stroke="#181614" stroke-width="2"/>
        <rect x="29.5" y="43" width="5" height="9" rx="1.2" fill="#7c4a21" stroke="#181614" stroke-width="2"/>
        <circle cx="32" cy="55.5" r="3.6" fill="none" stroke="#d99b26" stroke-width="2.6"/>
        <circle cx="32" cy="55.5" r="3.6" fill="none" stroke="#181614" stroke-width="1"/>
      </svg>`;
    case 'zhangfei':
    case 'zhangbao':
    case 'zhangba_spear':
      // 丈八蛇矛 / 丈八点钢矛
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="32" width="4" height="25" rx="1.5" fill="#4f4d4b" stroke="#181614" stroke-width="2"/>
        <rect x="27.5" y="30" width="9" height="4" rx="1" fill="#9333ea" stroke="#181614" stroke-width="1.8"/>
        <path d="M32 30 C25 25 39 20 28 13 L32 5 L36 13 C26 19 39 25 32 30 Z" fill="#f5f3ff" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'huangzhong':
    case 'huangzu':
    case 'baodiao_bow':
      // 落日弓 / 雕翎弓
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M22 9 Q48 32 22 55" fill="none" stroke="#181614" stroke-width="6.4" stroke-linecap="round"/>
        <path d="M22 9 Q48 32 22 55" fill="none" stroke="${id === 'huangzu' ? '#7b589c' : '#ea580c'}" stroke-width="2.8" stroke-linecap="round"/>
        <line x1="22" y1="9" x2="22" y2="55" stroke="#181614" stroke-width="1.8"/>
        <line x1="15" y1="32" x2="49" y2="32" stroke="#181614" stroke-width="2.2"/>
        <path d="M53 32 L43 26.5 L45.5 32 L43 37.5 Z" fill="#f59e0b" stroke="#181614" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`;
    case 'liubei':
    case 'shuanggu_sword':
      // 倚天剑 (radiant golden-hilted holy longsword)
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 5 L38 14 L36.5 40 L27.5 40 L26 14 Z" fill="#fef9c3" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="32" y1="9" x2="32" y2="38" stroke="#eab308" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M21 40 L43 40 L40 44.5 L24 44.5 Z" fill="#f5b82e" stroke="#181614" stroke-width="2" stroke-linejoin="round"/>
        <rect x="29.5" y="44.5" width="5" height="9.5" rx="1.2" fill="#4c7355" stroke="#181614" stroke-width="1.8"/>
        <circle cx="32" cy="56" r="3" fill="#facc15" stroke="#181614" stroke-width="1.8"/>
      </svg>`;
    default:
      // 黄盖 铁鞭 (and any unknown fallback)
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="29" y="10" width="6" height="32" rx="2" fill="#6b7075" stroke="#181614" stroke-width="2.2"/>
        <line x1="29" y1="18" x2="35" y2="18" stroke="#181614" stroke-width="1.8"/>
        <line x1="29" y1="26" x2="35" y2="26" stroke="#181614" stroke-width="1.8"/>
        <line x1="29" y1="34" x2="35" y2="34" stroke="#181614" stroke-width="1.8"/>
        <rect x="26" y="42" width="12" height="3.5" fill="#c8923e" stroke="#181614" stroke-width="1.8"/>
        <rect x="30" y="45.5" width="4" height="11" fill="#6e4b2e" stroke="#181614" stroke-width="1.8"/>
      </svg>`;
  }
}
