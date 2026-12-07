import { readFile, writeFile, mkdir } from 'node:fs/promises';
const directory = new URL('./',import.meta.url);
const read = name => readFile(new URL(name,directory),'utf8');
const scripts = await Promise.all(['core.mjs','pdf.mjs','renderer.mjs','app.mjs'].map(read));
const code=scripts.map(script=>script.replace(/^import .*;\n/gm,'').replace(/^export /gm,'')).join('\n');
if (code.includes('</script')) throw new Error('脚本包含不可内联的结束标签');
let html=(await read('index.html'))
  .replace('<link rel="stylesheet" href="styles.css">',`<style>${await read('styles.css')}</style>`)
  .replace('<script type="module" src="app.mjs"></script>',`<script type="module">${code}</script>`)
  // dist/ 比源页面多一层目录，返回「即兴两分钟」的相对路径要相应上移
  .replace('<a class="site-switch" href="../"','<a class="site-switch" href="../../"');
const repositoryUrl = process.env.PUBLIC_REPO_URL;
if (repositoryUrl) {
  html = html.replace('href="../../" title="返回「即兴两分钟」练习页"', `href="${repositoryUrl}" title="查看项目源码"`)
    .replace('> 即兴两分钟</a>', '> 项目源码</a>');
}
await mkdir(new URL('dist/',directory),{recursive:true});
await writeFile(new URL('dist/index.html',directory),html);
console.log('已生成 dist/index.html，可直接打开，无需安装依赖或启动服务。');
