// Poster theme configurations
// Each theme defines its visual style, decorations, and optional filters

// Theme definitions for the theme picker UI
const PLAYLIST_THEMES = [
  {id: 'basic', name: '基础款', caption: '极简拼贴'},
  {id: 'chroma', name: '色谱', caption: '取色与弥散'},
  {id: 'gallery', name: '封面画廊', caption: '经典画廊风格'},
  {id: 'editorial', name: '出版物', caption: '杂志编辑风格'},
  {id: 'seasonal', name: '季节主题', caption: '春夏秋冬'},
  {id: 'vinyl', name: '黑胶目录', caption: '唱片店精选'},
  {id: 'swiss', name: '瑞士网格', caption: '国际主义排版'},
  {id: 'annual', name: 'Kitschfork', caption: '年度乐评特刊'}
];

// Seasons shown under the seasonal theme picker, in display order.
const PLAYLIST_SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// Detailed theme configurations including decorations
const THEMES = {
  basic: {name:'基础款', kicker:'', decorations:[]},
  chroma: {name:'色谱', kicker:'', decorations:[]},
  annual: {
    name: '年度特刊',
    kicker: 'THE YEAR IN MUSIC',
    decorations: []
  },
  gallery: {
    name: '封面画廊',
    kicker: 'A GALLERY OF SOUND',
    description: '经典画廊风格，适合展示专辑封面',
    background: '#f5f1e8',
    foreground: '#2a2a2a',

    decorations: [],

    availableFilters: ['vintage', 'grain', 'halftone']
  },

  vinyl: {
    name: '黑胶目录', kicker: 'RECORD CLUB    /    STEREO',
    artwork: {rankInCaption:true, layers:[{className:'vinyl-disc',parent:'slot'}]},
    decorations: []
  },
  swiss: {
    name: '瑞士网格', kicker: 'MUSIK   /   INDEX',
    artwork: {rankInCaption:true},
    decorations: []
  },

  editorial: {
    name: '出版物',
    kicker: 'EDITORIAL SELECTION',
    description: '杂志编辑风格，强调排版',
    // Editorial theme uses CSS variables set by design.js, don't override
    background: null,
    foreground: null,

    decorations: [],
    availableFilters: ['vintage', 'grain']
  },

  // Seasonal themes may declare `artwork`: material images rendered as real
  // <img>/<span> nodes by design.js (not CSS backgrounds) so the exporter embeds
  // them in Safari, mobile and Edge exports.
  //   background: poster-wide image
  //   frame(rank) / ornament(rank): per-card images inside the cover; return ''
  //     to leave a card bare
  //   layers: empty styled spans, each appended to the `card`, cover `slot` or `frame`
  //   rankInCaption: move the rank from the cover into the caption
  spring: {
    name: '春日标本册',
    kicker: 'HERBARIUM OF SOUND',
    description: '标本纸、卡纸衬底与打字机标签',
    background: '#f6f2e6',
    foreground: '#2b3327',
    artwork: {
      // A pressed flower on a few card corners only, so the covers stay clean.
      ornament: rank => (rank % 6 === 1 ? `materials/spring-head-${[1, 3][((rank - 1) / 6) % 2]}.png` : ''),
      rankInCaption: true
    },
    // The corner plants are sized by the poster's own custom properties, so
    // each ratio can give them room.
    decorations: [
      {
        type: 'image',
        src: 'materials/spring-branch.png',
        style: {top: 'var(--branch-top)', right: 'var(--branch-right)', width: 'var(--branch-w)', height: 'auto', transform: 'rotate(var(--branch-turn))', filter: 'drop-shadow(0 .3cqw .45cqw #2b33272e)', pointerEvents: 'none'}
      },
      {
        type: 'image',
        src: 'materials/spring-head-2.png',
        style: {left: 'var(--bloom-left)', bottom: 'var(--bloom-bottom)', width: 'var(--bloom-w)', height: 'auto', transform: 'rotate(var(--bloom-turn))', filter: 'drop-shadow(0 .3cqw .45cqw #2b33272e)', pointerEvents: 'none'}
      }
    ],

    availableFilters: ['vintage', 'grain']
  },

  summer: {
    name: '海边来信',
    kicker: 'POSTCARD FROM THE SEA',
    description: '海蓝信纸、灯塔邮票与航空邮戳',
    artwork: {rankInCaption: true},
    decorations: [
      {type: 'image', src: 'materials/summer-post.svg'}
    ],
    availableFilters: ['cool', 'clarity']
  },

  autumn: {
    name: '秋日暗房',
    kicker: 'AUTUMN  /  CONTACT SHEET',
    description: '枫叶、交替的底片和边缘漏光',
    artwork: {rankInCaption: true, filmRows: true},
    decorations: [
      {type: 'image', src: 'materials/autumn-maple.png'}
    ],
    availableFilters: ['vintage', 'grain']
  },

  winter: {
    name: '冬夜星图',
    kicker: 'WINTER NIGHT  /  STAR ATLAS',
    description: '月相、星座与雪山下的松林',
    artwork: {rankInCaption: true},
    decorations: [
      {type: 'image', src: 'materials/winter-sky.svg', style: {top: 0, right: 0, width: 'var(--sky-width)'}},
      {type: 'image', src: 'materials/winter-pines.svg', style: {bottom: 0, left: 0, width: '100%', height: 'var(--ridge-height)'}}
    ],
    availableFilters: ['cool', 'clarity']
  }
};

// Global filter effects that can be applied to any theme
const FILTER_EFFECTS = {
  vintage: {
    name: '复古',
    css: 'sepia(0.3) contrast(0.9) saturate(0.85)',
    description: '模拟老照片效果'
  },
  grain: {
    name: '颗粒',
    css: '',
    useCustom: true, // 需要用 SVG filter
    svg: `<svg style="position:absolute;width:0;height:0"><defs>
      <filter id="grain-filter">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="4" result="noise"/>
        <feColorMatrix in="noise" type="saturate" values="0"/>
        <feBlend in="SourceGraphic" in2="noise" mode="multiply" result="blend"/>
        <feComposite in="blend" in2="SourceGraphic" operator="in"/>
      </filter>
    </defs></svg>`,
    apply: (element) => element.style.filter = 'url(#grain-filter)'
  },
  halftone: {
    name: '网点',
    css: '',
    useCustom: true,
    svg: `<svg style="position:absolute;width:0;height:0"><defs>
      <filter id="halftone-filter">
        <feTurbulence type="fractalNoise" baseFrequency="2" numOctaves="1" result="noise"/>
        <feColorMatrix in="noise" type="saturate" values="0"/>
        <feComponentTransfer>
          <feFuncA type="discrete" tableValues="0 1"/>
        </feComponentTransfer>
        <feBlend in="SourceGraphic" mode="multiply"/>
      </filter>
    </defs></svg>`,
    apply: (element) => element.style.filter = 'url(#halftone-filter)'
  },
  'soft-glow': {
    name: '柔光',
    css: 'brightness(1.05) blur(0.3px)',
    description: '轻微发光效果'
  },
  bloom: {
    name: '光晕',
    css: 'brightness(1.1) contrast(0.95) saturate(1.2)',
    description: '梦幻光晕'
  },
  vibrant: {
    name: '鲜艳',
    css: 'saturate(1.3) contrast(1.1)',
    description: '提升饱和度'
  },
  warm: {
    name: '暖调',
    css: 'sepia(0.15) saturate(1.1)',
    description: '增加暖色'
  },
  cool: {
    name: '冷调',
    css: 'hue-rotate(10deg) saturate(0.9)',
    description: '冷色调'
  },
  sepia: {
    name: '棕褐',
    css: 'sepia(0.6)',
    description: '棕褐色调'
  },
  clarity: {
    name: '清晰',
    css: 'contrast(1.15) saturate(1.05)',
    description: '提升清晰度'
  }
};

// Apply theme to poster element
function applyTheme(posterElement, themeKey, filters = []) {
  const theme = THEMES[themeKey];
  if (!theme) {
    console.warn(`Theme "${themeKey}" not found`);
    return;
  }

  // Remove old decorations
  posterElement.querySelectorAll('.theme-decoration').forEach(el => el.remove());

  // Apply background/foreground - support CSS variables
  if (theme.background && !theme.background.startsWith('var(')) {
    posterElement.style.backgroundColor = theme.background;
  }
  if (theme.foreground && !theme.foreground.startsWith('var(')) {
    posterElement.style.color = theme.foreground;
  }

  // Add decorations
  theme.decorations.forEach((decor, index) => {
    let element;

    if (decor.type === 'image') {
      element = document.createElement('img');
      element.src = decor.src;
      element.alt = '';
      element.className = 'theme-decoration';
      element.draggable = false;
      Object.assign(element.style, decor.style || {});
    } else {
      element = document.createElement('div');
      element.className = 'theme-decoration';
      element.dataset.decorationType = decor.type;
      element.dataset.decorationIndex = index;

      if (decor.type === 'line') {
        Object.assign(element.style, {
          position: 'absolute',
          ...decor.style
        });
      } else if (decor.type === 'svg') {
        element.innerHTML = decor.svg;
        element.style.position = 'absolute';
        element.style.inset = '0';
        element.style.pointerEvents = 'none';
      } else if (decor.type === 'pattern') {
        if (decor.svg) {
          element.innerHTML = decor.svg;
        }
        Object.assign(element.style, decor.style || {});
      } else if (decor.type === 'text') {
        element.textContent = decor.content;
        Object.assign(element.style, decor.style || {});
      }
    }

    posterElement.appendChild(element);
  });

  // Apply filters (temporarily disabled - will be redesigned)
  // applyFilters(posterElement, filters);
}

function applyFilters(posterElement, filterKeys = []) {
  const cssFilters = [];

  // Remove old custom filter SVGs
  posterElement.querySelectorAll('.filter-svg').forEach(el => el.remove());

  filterKeys.forEach(key => {
    const filter = FILTER_EFFECTS[key];
    if (!filter) return;

    if (filter.useCustom && filter.svg) {
      const svgEl = document.createElement('div');
      svgEl.className = 'filter-svg';
      svgEl.innerHTML = filter.svg;
      posterElement.appendChild(svgEl);
      if (filter.apply) {
        filter.apply(posterElement);
      }
    } else if (filter.css) {
      cssFilters.push(filter.css);
    }
  });

  if (cssFilters.length > 0 && !filterKeys.some(k => FILTER_EFFECTS[k]?.useCustom)) {
    posterElement.style.filter = cssFilters.join(' ');
  }
}

// Export for use in design.js
if (typeof window !== 'undefined') {
  window.PLAYLIST_THEMES = PLAYLIST_THEMES;
  window.PLAYLIST_SEASONS = PLAYLIST_SEASONS;
  window.THEMES = THEMES;
  window.FILTER_EFFECTS = FILTER_EFFECTS;
  window.applyTheme = applyTheme;
  window.applyFilters = applyFilters;
}
