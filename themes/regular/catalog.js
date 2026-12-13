(() => {
const choices = [
  {id: 'basic', name: '基础款', caption: '极简拼贴'},
  {id: 'chroma', name: '色谱', caption: '取色与弥散'},
  {id: 'gallery', name: '封面画廊', caption: '经典画廊风格'},
  {id: 'editorial', name: '出版物', caption: '杂志编辑风格'},
  {id: 'seasonal', name: '季节主题', caption: '春夏秋冬'},
  {id: 'vinyl', name: '黑胶目录', caption: '唱片店精选'},
  {id: 'swiss', name: '瑞士网格', caption: '国际主义排版'},
];
const designs = {
  basic: {name:'基础款', kicker:'', decorations:[]},
  chroma: {name:'色谱', kicker:'', decorations:[]},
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
    description: '散落的枫叶、连续胶片和边缘漏光',
    artwork: {rankInCaption: true, filmRows: true},
    decorations: ['branch', 'drift', 'edge', 'fallen'].map(name => ({
      type: 'image', src: 'materials/autumn-maple.webp', className: 'maple-' + name
    })),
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

for (const option of choices) ThemeRegistry.register({...designs[option.id], ...option});
for (const id of ThemeRegistry.seasons) ThemeRegistry.register({id,...designs[id]});
})();
