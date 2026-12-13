const PLAYLIST_THEMES = ThemeRegistry.choices;
const PLAYLIST_SEASONS = ThemeRegistry.seasons;
const THEMES = ThemeRegistry.catalog;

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
      if (decor.className) element.classList.add(decor.className);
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
