import { createDefaultAgenda, validateAgenda, scheduleRows, summarizeAgenda, updateRow, moveRow, removeRow, addRow } from './core.mjs';
import { renderAgenda } from './renderer.mjs';
import { buildPdf } from './pdf.mjs';
const $ = selector => document.querySelector(selector);
const STORAGE = 'toastmasters-agenda-studio-v1';
let agenda = createDefaultAgenda();
let panel = 'meeting', zoom = 1, revision = 0, timer, noticeTimer;
let exportBusy = false, previewValid = false;
function notice(message,error=false){
  const node=$('#notice');node.textContent=message;node.classList.toggle('error',error);node.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>node.hidden=true,5000);
}
try{const stored=localStorage.getItem(STORAGE);if(stored)agenda=validateAgenda(JSON.parse(stored));}
catch{notice('本地草稿未能读取，已打开示例。可导入备份恢复。',true);}
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function field(key,label,{type='text',hint='',lines=false,max=240}={}){
  const attributes=`data-field="${key}" id="field-${key}" maxlength="${max}"`;
  return `<label class="field" for="field-${key}"><span>${label}</span>${lines?`<textarea ${attributes}>${escape(agenda[key])}</textarea>`:`<input ${attributes} type="${type}" value="${escape(agenda[key])}">`}${hint?`<small>${hint}</small>`:''}</label>`;
}
function meetingPanel(){
  return `<div class="panel-heading"><h2>今晚，什么主题？</h2><span class="label">MEETING DETAILS</span></div><p class="section-note">填好基本信息，右侧即刻生成会议时间表。</p>
  ${field('clubName','俱乐部英文名',{max:120})}${field('clubChinese','俱乐部中文名',{max:120})}
  <div class="field-pair">${field('meetingNumber','会议期数',{max:40})}${field('date','会议日期',{type:'date'})}</div>
  <div class="field-separator"></div>
  ${field('theme','会议主题')}
  <div class="field-pair">${field('word','今日一词')}${field('manager','会议经理',{max:120})}</div>
  <div class="field-pair">${field('startTime','起始时间',{type:'time'})}<div class="field"><span>结束时间 · 自动计算</span><input id="end-time" aria-label="结束时间" readonly value="${escape(summarizeAgenda(agenda).end)}"></div></div>
  ${field('venue','参会地址')}
  <div class="soft-note">起始时间包含签到与接待。每个环节的开始时间根据「时长 + 过场」自动顺延；在「议程安排」中调整。</div>`;
}
function rowCard(row,index,total){
  const section=row.kind==='section';
  return `<article class="row-card ${section?'section':''}" data-row="${escape(row.id)}">
   <div class="row-head"><span class="${section?'row-index':'row-time'}" data-clock="${escape(row.id)}">${section?'分组':escape(row.displayTime)}</span><input class="row-title" data-row-field="title" aria-label="${section?'分组名称':'环节名称'} ${index+1}" value="${escape(row.title)}" maxlength="240"><div class="row-actions"><button class="icon-button" data-action="up" aria-label="上移 ${index+1}" ${index===0?'disabled':''}>↑</button><button class="icon-button" data-action="down" aria-label="下移 ${index+1}" ${index===total-1?'disabled':''}>↓</button><button class="icon-button" data-action="remove" aria-label="删除 ${index+1}">×</button></div></div>
   ${section?'':`<div class="row-body"><label class="field"><span>角色负责人</span><input data-row-field="speaker" aria-label="负责人 ${index+1}" value="${escape(row.speaker)}" maxlength="160"></label><label class="field"><span>时长 / 分</span><input data-row-field="duration" aria-label="时长 ${index+1}" type="number" min="0" max="180" step="1" value="${row.duration}"></label><label class="field"><span>过场 / 分</span><input data-row-field="buffer" aria-label="过场 ${index+1}" type="number" min="0" max="30" step="1" value="${row.buffer}"></label><label class="field row-detail"><span>演讲路径或补充说明（可选）</span><input data-row-field="detail" aria-label="补充说明 ${index+1}" value="${escape(row.detail)}" maxlength="500" placeholder="例如：DL 动态领导力 · Level 1-3"></label></div>`}
   </article>`;
}
function agendaPanel(){
  const rows=scheduleRows(agenda);
  return `<div class="panel-heading"><h2>为每个声音留出时间</h2><span class="label">RUN OF SHOW</span></div><p class="section-note">时长含发言时间；过场用于掌声、上下台。用 ↑ ↓ 调整顺序。</p><div class="agenda-tools"><button class="button" id="add-item">＋ 添加环节</button><button class="button" id="add-section">＋ 添加分组</button></div><div id="row-list">${rows.length?rows.map((row,i)=>rowCard(row,i,rows.length)).join(''):'<div class="empty">还没有议程。<br>添加第一个环节，开始安排今晚的会议。</div>'}</div>`;
}
function upload(key,label){
  return `<div class="upload-card"><div class="upload-slot">${agenda[key]?`<img src="${agenda[key]}" alt="${label}">`:'＋'}</div><div>${label}</div><label for="upload-${key}">选择图片<input id="upload-${key}" data-upload="${key}" type="file" accept="image/png,image/jpeg,image/webp"></label>${agenda[key]?`<button class="text-button" data-clear-image="${key}">移除图片</button>`:''}</div>`;
}
function clubPanel(){
  return `<div class="panel-heading"><h2>让大家认识你们</h2><span class="label">CLUB & ASSETS</span></div><p class="section-note">这些内容会显示在议程右栏与页脚。留空的二维码显示上传占位框。</p><div class="upload-grid">${upload('logo','俱乐部 Logo')}${upload('memberQr','会员二维码')}${upload('voteQr','投票二维码')}</div><div class="soft-note">支持 PNG / JPG / WebP，单张不超过 5 MB。二维码会保留清晰度，导出前请用手机试扫。</div><div class="field-separator"></div>
  ${field('about','俱乐部简介',{lines:true,max:2400})}${field('officers','干事团队（每行一个角色）',{lines:true,max:2000})}${field('slogan','俱乐部口号',{max:300})}
  <div class="field-separator"></div>${field('sidebarTitle','右栏文章标题',{max:120})}${field('sidebarText','右栏文章内容',{lines:true,max:2400})}${field('tipsTitle','小贴士标题',{max:120})}${field('tipsText','小贴士内容',{lines:true,max:2400})}${field('mission','页脚 · 俱乐部使命',{lines:true,max:1400})}`;
}
function renderEditor({bottom=false}={}){
  const container=$('#editor-content');const scroll=container.scrollTop;
  container.innerHTML=panel==='meeting'?meetingPanel():panel==='agenda'?agendaPanel():clubPanel();
  container.scrollTop=bottom?container.scrollHeight:scroll;
}
function save(){
  try{localStorage.setItem(STORAGE,JSON.stringify(agenda));$('#save-status').textContent='草稿已保存';}
  catch{$('#save-status').textContent='保存失败，请备份';notice('浏览器存储空间不足，请点击「备份」保存文件。',true);}
}
function updateClocks(){
  const rows=scheduleRows(agenda);
  for(const el of document.querySelectorAll('[data-clock]')){
    const row=rows.find(r=>r.id===el.dataset.clock);if(row&&row.kind==='item')el.textContent=row.displayTime;
  }
  const s=summarizeAgenda(agenda);
  $('#summary').innerHTML=`<span><strong>${escape(s.start)} — ${escape(s.end)}</strong></span><span><strong>${s.itemCount}</strong>个环节</span><span class="duration"><strong>${s.minutes}</strong>分钟</span>`;
  if($('#end-time'))$('#end-time').value=s.end;
}
function applyZoom(){
  const available=$('#preview-scroll').clientWidth-50;
  for(const canvas of $('#pages').children){canvas.style.width=`${Math.max(200,available)*zoom}px`;canvas.style.maxWidth=zoom>1?'none':'100%';}
  $('#zoom-label').textContent=zoom===1?'自适应':`${Math.round(zoom*100)}%`;
}
async function preview(){
  const token=++revision;previewValid=false;$('#export').disabled=true;
  try{
    const canvases=await renderAgenda(agenda,{scale:2});
    if(token!==revision)return;
    $('#pages').replaceChildren(...canvases);$('#page-count').textContent=`${canvases.length} 页 · A4`;
    previewValid=true;$('#export').disabled=exportBusy;applyZoom();
  }catch(error){if(token===revision){$('#page-count').textContent='预览未更新，请精简内容';notice(error.message,true);}}
}
function changed(){save();updateClocks();clearTimeout(timer);timer=setTimeout(preview,180);}
$('#editor-content').addEventListener('input',event=>{
  const target=event.target;
  try{
    if(target.dataset.field){agenda=validateAgenda({...agenda,[target.dataset.field]:target.value});changed();}
    if(target.dataset.rowField){
      const key=target.dataset.rowField;
      if(target.type==='number'&&!target.value)return;
      agenda=updateRow(agenda,target.closest('[data-row]').dataset.row,{[key]:target.type==='number'?Number(target.value):target.value});changed();
    }
    target.removeAttribute('aria-invalid');
  }catch(error){target.setAttribute('aria-invalid','true');notice(error.message,true);}
});
$('#editor-content').addEventListener('change',event=>{
  const target=event.target;
  if(target.hasAttribute('aria-invalid')||target.type==='number'&&!target.value){
    if(target.dataset.field)target.value=agenda[target.dataset.field];
    if(target.dataset.rowField)target.value=agenda.rows.find(r=>r.id===target.closest('[data-row]').dataset.row)[target.dataset.rowField];
    target.removeAttribute('aria-invalid');
  }
  if(target.dataset.upload)uploadImage(target);
});
$('#editor-content').addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  try{
    if(button.id==='add-item'||button.id==='add-section'){
      agenda=addRow(agenda,button.id==='add-item'?'item':'section');renderEditor({bottom:true});changed();
      const added=$('#row-list').lastElementChild;added.querySelector('.row-title').focus();return;
    }
    if(button.dataset.action){
      const id=button.closest('[data-row]').dataset.row;
      agenda=button.dataset.action==='remove'?removeRow(agenda,id):moveRow(agenda,id,button.dataset.action);
      renderEditor();changed();
    }
    if(button.dataset.clearImage){agenda={...agenda,[button.dataset.clearImage]:''};renderEditor();changed();}
  }catch(error){notice(error.message,true);}
});
for(const button of document.querySelectorAll('[data-panel]'))button.addEventListener('click',()=>{
  panel=button.dataset.panel;
  for(const tab of document.querySelectorAll('[data-panel]')){const active=tab===button;tab.classList.toggle('active',active);tab.setAttribute('aria-pressed',String(active));}
  $('#editor-content').scrollTop=0;renderEditor();
});
async function uploadImage(input){
  const file=input.files[0];if(!file)return;
  try{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('请选择 PNG、JPG 或 WebP 图片');
    if(file.size>5*1024*1024)throw new Error('图片超过 5 MB，请缩小后上传');
    const source=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('图片读取失败'));reader.readAsDataURL(file);});
    const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('图片无法解码'));img.src=source;});
    const canvas=document.createElement('canvas');const ratio=Math.min(1,1000/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    agenda=validateAgenda({...agenda,[input.dataset.upload]:canvas.toDataURL('image/png')});renderEditor();changed();notice('图片已添加到议程');
  }catch(error){input.value='';notice(error.message,true);}
}
function download(blob,name){
  const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
const filename=(extension,value=agenda)=>`${value.date}-第${value.meetingNumber}期-${value.theme}`.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,140)+extension;
$('#backup').addEventListener('click',()=>{download(new Blob([JSON.stringify(agenda,null,2)],{type:'application/json'}),filename('.json'));notice('已导出可再次导入的议程备份');});
$('#import').addEventListener('click',()=>$('#json-file').click());
$('#json-file').addEventListener('change',async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    if(file.size>15*1024*1024)throw new Error('备份文件过大，最多支持 15 MB');
    const imported=validateAgenda(JSON.parse(await file.text()));await renderAgenda(imported,{scale:1});
    agenda=imported;renderEditor();changed();notice('议程已导入');
  }catch(error){notice(`导入失败：${error.message}`,true);}finally{event.target.value='';}
});
$('#export').addEventListener('click',async()=>{
  const button=$('#export');if(exportBusy)return;exportBusy=true;button.disabled=true;button.textContent='正在生成…';
  try{
    const snapshot=validateAgenda(agenda);const outputName=filename('.pdf',snapshot);
    const canvases=await renderAgenda(snapshot,{scale:3});
    const pages=await Promise.all(canvases.map(async canvas=>{
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.98));
      if(!blob)throw new Error('PDF 图像生成失败');
      return {bytes:new Uint8Array(await blob.arrayBuffer()),width:canvas.width,height:canvas.height};
    }));
    download(new Blob([buildPdf(pages)],{type:'application/pdf'}),outputName);notice(`已生成 ${pages.length} 页 A4 PDF`);
  }catch(error){notice(`导出失败：${error.message}`,true);}finally{exportBusy=false;button.disabled=!previewValid;button.innerHTML='<span aria-hidden="true">↓</span> 下载 PDF';}
});
$('#zoom-in').addEventListener('click',()=>{zoom=Math.min(2,Math.round((zoom+.25)*100)/100);applyZoom();});
$('#zoom-out').addEventListener('click',()=>{zoom=Math.max(.5,Math.round((zoom-.25)*100)/100);applyZoom();});
window.addEventListener('resize',applyZoom);
$('#reset').addEventListener('click',()=>$('#confirm-dialog').showModal());
$('#cancel-reset').addEventListener('click',()=>$('#confirm-dialog').close());
$('#confirm-reset').addEventListener('click',()=>{agenda=createDefaultAgenda();$('#confirm-dialog').close();renderEditor();changed();notice('已恢复示例议程');});
renderEditor();updateClocks();preview();
