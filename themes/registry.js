// Only bundled code registers renderers. Projects contain selections, never code.
const ThemeRegistry = (() => {
  const choices = [], catalog = Object.create(null);
  const seasons = ['spring','summer','autumn','winter'];
  function validateIds(entries) {
    const ids = entries.map(entry => entry.id);
    if (!ids.length || new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(id) || id in Object.prototype)) {
      throw new Error('主题标识缺失、重复或无效');
    }
  }
  function register(theme) {
    validateIds([...Object.keys(catalog).map(id => ({id})), theme]);
    if (theme.families) {
      validateIds(theme.families);
      validateIds(theme.palettes);
      for (const family of theme.families) {
        validateIds(family.variants);
        for (const variant of family.variants) {
          if (variant.palettes) validateIds(variant.palettes);
          if (!(variant.palettes || theme.palettes).some(p => p.id === variant.palette)) throw new Error('缺少版式配色');
          if (variant.sequence && (!Number.isSafeInteger(variant.sequence.size) || variant.sequence.size < 1 ||
              typeof variant.sequence.includeFront !== 'boolean' || typeof theme.composeSheet !== 'function')) {
            throw new Error('连续海报需要有效的每页数量、封面规则和内页排版');
          }
        }
      }
      const methods=theme.pages ? ['pages','compose'] : ['frontLayout','composeFront','template','headline'];
      for (const name of methods) {
        if (typeof theme[name] !== 'function') throw new Error('特刊缺少 ' + name);
      }
    }
    catalog[theme.id] = {decorations:[], ...theme};
    if (!seasons.includes(theme.id)) choices.push(catalog[theme.id]);
  }
  const isIssue = id => Boolean(catalog[id]?.families);
  function selection(state) {
    const series = catalog[isIssue(state.theme) ? state.theme : 'annual'];
    const saved = state.issueChoices?.[series.id];
    const family = series.families.find(f => f.id === saved?.family) || series.families[0];
    const id = series.id === 'annual' && family === series.families[0]
      ? state.issueTheme : saved?.variants?.[family.id];
    const variant = family.variants.find(v => v.id === id) || family.variants[0];
    const key = [series.id,family.id,variant.id].join('.');
    return {series, family, variant, key};
  }
  function choose(state, family, variant) {
    const saved = state.issueChoices?.[state.theme];
    const variants = {...saved?.variants};
    if (variant) variants[family] = variant;
    state.issueChoices = {...state.issueChoices,[state.theme]:{family,variants}};
    // Preserve the public field used in v1.2 projects.
    if (state.theme === 'annual' && family === catalog.annual.families[0].id && variant) state.issueTheme = variant;
  }
  function normalize(state) {
    const legacy = catalog.annual.families[0];
    if (!legacy.variants.some(v => v.id === state.issueTheme)) state.issueTheme = legacy.variants[0].id;
    const colors = {...state.issueColors};
    if (state.issuePalette) colors['01'] ??= state.issuePalette;
    for (const variant of legacy.variants) {
      const key = 'annual.' + legacy.id + '.' + variant.id;
      if (colors[variant.id]) colors[key] ??= colors[variant.id];
      delete colors[variant.id];
      const old = 'issue:headline:' + variant.id;
      for (const edits of Object.values(state.textEdits || {})) {
        if (!edits || typeof edits !== 'object' || !Object.hasOwn(edits,old)) continue;
        edits['issue:headline:' + key] ??= edits[old];
        delete edits[old];
      }
    }
    state.issueColors = colors;
    state.issueChoices = {...state.issueChoices};
    // The original single player lived in Studio. Move just that selection
    // and leave unrelated Studio paper, titles and saved chart order alone.
    if (state.issueChoices.studio?.family==='flow') {
      if(state.theme==='studio') state.theme='playback';
      state.issueChoices.studio={...state.issueChoices.studio,family:'gallery'};
      state.issueChoices.playback ??= {family:'flow',variants:{flow:'01'}};
    }
    state.publications = Object.fromEntries(choices.filter(t => t.families && t.id !== 'annual').map(t => {
      const p = state.publications?.[t.id];
      return [t.id, {
        issueFixed:t.id!=='playback' && p?.issueFixed === true,
        continuous:p?.continuous !== false,
        issueName:typeof p?.issueName === 'string' ? p.issueName.slice(0,28) : '',
        issueLogo:typeof p?.issueLogo === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(p.issueLogo) ? p.issueLogo : null
      }];
    }));
  }
  const publication = (state,id = state.theme) => state.publications?.[id] || state;
  // Preview, welcome proofs and SVG exports must use the same cascade.
  function posterCSS() {
    return [...document.querySelectorAll('#poster-style,[data-poster-style]')].flatMap(link => {
      if (!link.sheet) throw new Error('海报样式加载失败，请刷新后重试');
      return [...link.sheet.cssRules].map(rule => rule.cssText);
    }).join('\n');
  }
  return {register, choices, catalog, seasons, isIssue, selection, choose, normalize, publication, posterCSS};
})();
