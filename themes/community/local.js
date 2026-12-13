// A local file supplies values only. It cannot add templates, functions or URLs.
const LocalTheme = (() => {
  const fields = ['version','name','author','base','kicker','paper','ink','accent','font'];
  function validate(input) {
    if (!input || input.version !== 1 || Object.keys(input).some(k => !fields.includes(k))) {
      throw new Error('主题版本或字段无效，请参照示例 JSON');
    }
    for (const field of ['name','author','kicker']) {
      const value = input[field];
      if (typeof value !== 'string' || !value.trim() || value.length > (field==='kicker' ? 48 : 24) || /[\r\n]/.test(value)) {
        throw new Error('主题的 ' + field + ' 需填写单行短文本');
      }
    }
    if (!['swiss','vinyl','editorial'].includes(input.base) ||
        !['default','serif','sans','mono'].includes(input.font)) throw new Error('不支持该版式或字体');
    for (const field of ['paper','ink','accent']) {
      if (typeof input[field] !== 'string' || !/^#[\da-f]{6}$/i.test(input[field])) throw new Error('颜色请使用 #RRGGBB 格式');
    }
    return {...input};
  }
  async function read(file) {
    if (file.size > 16384 || !/\.json$/i.test(file.name)) throw new Error('请选择不超过 16 KB 的 JSON 文件');
    let input;
    try { input = JSON.parse(await file.text()); }
    catch { throw new Error('无法读取主题，请检查 JSON 格式'); }
    return validate(input);
  }
  function sync(theme) {
    const choice = document.querySelector('[data-theme="local"]');
    choice.hidden = !theme;
    if (!theme) return;
    choice.querySelector('strong').textContent = theme.name;
    choice.querySelector('small').textContent = theme.author + ' · ' + ThemeRegistry.catalog[theme.base].name;
    for (const [key,value] of Object.entries({paper:theme.paper,ink:theme.ink,cover:theme.ink,'cover-2':theme.accent,'cover-3':theme.ink})) {
      choice.style.setProperty('--sw-'+key,value);
    }
  }
  return {validate,read,sync};
})();
ThemeRegistry.register({id:'local',name:'本地主题',caption:'从 JSON 导入'});
