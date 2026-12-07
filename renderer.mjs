import { scheduleRows, summarizeAgenda, formatClock } from './core.mjs';
const W = 595.28, H = 841.89;
const C = {wine:'#922c41',line:'#a84c5d',ink:'#202027',gray:'#e4e3e3',muted:'#777279'};
const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';

function font(ctx,size,bold=false){ ctx.font=`${bold?'600':'400'} ${size}px ${FONT}`; }
export function wrapText(ctx,text,width,size=8,bold=false){
  font(ctx,size,bold);
  const lines=[];
  for(const paragraph of String(text).split('\n')){
    let line='';
    for(const char of paragraph){
      if(line && ctx.measureText(line+char).width>width){
        const characters=[...line];
        const last=characters.at(-1);
        if(characters.length>1 && (/[。，、；：！？）》」』】”’]/.test(char) || /[（《「『【“‘]/.test(last))){
          lines.push(characters.slice(0,-1).join(''));line=last+char;
        }else{lines.push(line);line=char;}
      }else line+=char;
    }
    lines.push(line);
  }
  return lines;
}
function text(ctx,value,x,y,width,{size=8,bold=false,align='left',color=C.ink,lineHeight=size*1.4}={}){
  const lines=wrapText(ctx,value,width,size,bold);
  ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='top';
  lines.forEach((line,i)=>ctx.fillText(line,align==='center'?x+width/2:x,y+i*lineHeight));
  return lines.length*lineHeight;
}
function rect(ctx,x,y,w,h,fill,stroke=C.line){
  if(fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.45;ctx.strokeRect(x,y,w,h);}
}
async function loadImage(source){
  if(!source) return null;
  return await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('图片无法解码，请重新上传'));img.src=source;});
}
function imageIn(ctx,image,x,y,w,h){
  const ratio=Math.min(w/image.width,h/image.height);
  const iw=image.width*ratio,ih=image.height*ratio;
  ctx.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
}
function placeholder(ctx,x,y,w,h,label){
  rect(ctx,x,y,w,h,'#faf8f7','#d8d1ce');
  ctx.save();ctx.setLineDash([2,2]);ctx.strokeStyle='#c8bdb6';ctx.strokeRect(x+5,y+5,w-10,h-10);ctx.restore();
  text(ctx,label,x+5,y+h/2-4,w-10,{size:6.5,align:'center',color:'#a1958d'});
}
function rowHeight(ctx,row){
  if(row.kind==='section') return Math.max(18,wrapText(ctx,row.title,166,8,true).length*11.2+8);
  const title=wrapText(ctx,row.title,168,8).length*11.2;
  const detail=row.detail?wrapText(ctx,row.detail,168,6.5).length*9.1+2:0;
  const speaker=wrapText(ctx,row.speaker,100,7.5).length*10.5;
  return Math.max(18,title+detail+6,speaker+7);
}
function groupMinutes(rows,index){
  let value=0;
  for(let i=index+1;i<rows.length&&rows[i].kind!=='section';i++)value+=rows[i].duration;
  return value;
}
function header(ctx,agenda,images,page,total){
  const x=22,w=551;
  rect(ctx,x,22,w,91,'#fff',C.ink);
  if(images.logo)imageIn(ctx,images.logo,26,26,64,58);
  else{
    ctx.beginPath();ctx.arc(53,49,20,0,Math.PI*2);ctx.strokeStyle=C.wine;ctx.lineWidth=1;ctx.stroke();
    text(ctx,'S·M',33,38,40,{size:17,bold:true,align:'center',color:C.wine});
    text(ctx,'SPEAK · GROW',29,61,48,{size:4.4,align:'center',color:C.wine});
  }
  const fitted=(value,x,y,width,height,size,min,label,options={})=>{
    let fit=size;
    while(wrapText(ctx,value,width,fit,true).length*fit*1.4>height && fit>min)fit-=.25;
    if(wrapText(ctx,value,width,fit,true).length*fit*1.4>height)throw new Error(`${label}文字过长，请精简后再导出`);
    text(ctx,value,x,y,width,{size:fit,bold:true,align:'center',...options});
  };
  fitted(agenda.clubName,85,27,480,29,21,8,'俱乐部英文名',{color:C.wine});
  const summary=summarizeAgenda(agenda);
  const date=agenda.date.replaceAll('-','.');
  fitted(`${agenda.clubChinese}  第 ${agenda.meetingNumber} 次会议  |  ${date}  ${summary.start}–${summary.end}`,85,58,480,12,8.5,6,'俱乐部中文名或期数');
  fitted(`参会地址：${agenda.venue}`,30,73,535,12,7,6,'参会地址',{bold:false});
  fitted(`主题：${agenda.theme}   ·   今日一词：${agenda.word}`,30,87,535,12,8,6,'会议主题或今日一词',{color:C.wine});
  fitted(`会议经理：${agenda.manager}${total>1?`   |   ${page+1} / ${total}`:''}`,30,101,535,10,7,6,'会议经理',{bold:false});
  const cols=[22,100,276,328,436,573];
  const labels=['时间','项目','时长 / 分钟','角色负责人','关于我们'];
  cols.slice(0,-1).forEach((col,i)=>{rect(ctx,col,113,cols[i+1]-col,20,C.wine,C.wine);text(ctx,labels[i],col,119,cols[i+1]-col,{size:8,bold:true,align:'center',color:'#fff'});});
}
function drawRows(ctx,rows,allRows,heights,bottom){
  let y=133;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],h=heights[i];
    if(row.kind==='section'){
      rect(ctx,22,y,414,h,C.gray);
      text(ctx,row.title,103,y+4,166,{size:8,bold:true});
      text(ctx,String(groupMinutes(allRows,allRows.indexOf(row))),276,y+4,52,{size:8,bold:true,align:'center'});
    }else{
      const cols=[22,100,276,328,436];
      cols.slice(0,-1).forEach((x,j)=>rect(ctx,x,y,cols[j+1]-x,h,'#fff'));
      text(ctx,formatClock(row.start),25,y+(h-10)/2,72,{size:7,align:'center'});
      const titleH=text(ctx,row.title,104,y+4,168,{size:8});
      if(row.detail)text(ctx,row.detail,104,y+4+titleH,168,{size:6.5,color:'#686069'});
      text(ctx,String(row.duration),276,y+(h-10)/2,52,{size:7.5,align:'center'});
      const sh=wrapText(ctx,row.speaker,100,7.5).length*10.5;
      text(ctx,row.speaker,332,y+(h-sh)/2,100,{size:7.5,align:'center'});
    }
    y+=h;
  }
  if(y<bottom)rect(ctx,22,y,414,bottom-y,'#fff');
}
function drawSidebar(ctx,a,images,bottom){
  const x=436,w=137,top=133;
  rect(ctx,x,top,w,bottom-top,'#fff');
  const left=x+10,inner=w-20;
  const measure=s=>[
    wrapText(ctx,a.about,inner,6.8*s).length*9.4*s,
    wrapText(ctx,a.officers,inner,6.5*s).length*8.8*s,
    wrapText(ctx,a.slogan,inner,7.2*s,true).length*10*s+14,
    ...['扫码添加会员副主席','扫码投票'].map(()=>8*s+4+56*s+9),
    wrapText(ctx,a.sidebarTitle,inner-16,7.8*s,true).length*10.5*s+12,
    wrapText(ctx,a.sidebarText,inner-16,6.8*s).length*9.4*s+12,
    wrapText(ctx,a.tipsTitle,inner-16,7.8*s,true).length*10.5*s+12,
    wrapText(ctx,a.tipsText,inner-16,6.8*s).length*9.4*s
  ].reduce((sum,height)=>sum+height,0)+28;
  const available=bottom-top-18;
  let scale=1;
  while(measure(scale)>available&&scale>.62)scale-=.03;
  if(measure(scale)>available)throw new Error('俱乐部介绍文字过多，请精简后再导出');

  let y=top+10;
  y+=text(ctx,a.about,left,y,inner,{size:6.8*scale,lineHeight:9.4*scale});
  y+=5;
  y+=text(ctx,a.officers,left,y,inner,{size:6.5*scale,lineHeight:8.8*scale});
  y+=7;
  ctx.fillStyle='#a84c5d';ctx.fillRect(left,y,2,Math.max(10,wrapText(ctx,a.slogan,inner-18,7.2*scale,true).length*10*scale+8));
  const sloganHeight=text(ctx,a.slogan,left+8,y+4,inner-12,{size:7.2*scale,bold:true,lineHeight:10*scale,color:C.wine});
  y+=sloganHeight+12;

  for(const [image,label] of [[images.memberQr,'扫码添加会员副主席'],[images.voteQr,'扫码投票']]){
    const cardHeight=72*scale;
    rect(ctx,x+6,y,w-12,cardHeight,'#fbf9f8','#eee7e5');
    text(ctx,label,x+10,y+5,w-20,{size:6.2*scale,bold:true,align:'center',color:C.muted});
    if(image)imageIn(ctx,image,x+(w-56*scale)/2,y+14*scale,56*scale,56*scale);
    else placeholder(ctx,x+(w-56*scale)/2,y+14*scale,56*scale,56*scale,'上传二维码');
    y+=cardHeight+5*scale;
  }

  y+=2;
  rect(ctx,left,y,inner,.45,'#e7dfe0',null);y+=7;
  y+=text(ctx,a.sidebarTitle,left,y,inner,{size:7.8*scale,bold:true,lineHeight:10.5*scale,color:C.wine});
  y+=3;
  y+=text(ctx,a.sidebarText,left,y,inner,{size:6.8*scale,lineHeight:9.4*scale});
  y+=8;
  rect(ctx,left,y,inner,.45,'#e7dfe0',null);y+=7;
  y+=text(ctx,a.tipsTitle,left,y,inner,{size:7.8*scale,bold:true,lineHeight:10.5*scale,color:C.wine});
  y+=3;
  text(ctx,a.tipsText,left,y,inner,{size:6.8*scale,lineHeight:9.4*scale});
}
function footer(ctx,a,bottom){
  const cols=[22,100,276,373,436,573];
  const fills=['#fff','#98c65a','#f5d957','#f5d957','#e54d53'];
  const names=['Timing Rules','Green','Yellow','时间到','Red'];
  for(let i=0;i<5;i++){rect(ctx,cols[i],bottom,cols[i+1]-cols[i],13,fills[i]);text(ctx,names[i],cols[i],bottom+3,cols[i+1]-cols[i],{size:6.7,bold:true,align:'center'});}
  [['发言 > 3 分钟','剩 2 分钟','剩 1 分钟','时间到','超时 30 秒'],['发言 ≤ 3 分钟','剩 1 分钟','剩 30 秒','时间到','超时 15 秒']].forEach((line,r)=>line.forEach((v,i)=>{rect(ctx,cols[i],bottom+13+r*12,cols[i+1]-cols[i],12,'#fff');text(ctx,v,cols[i],bottom+16+r*12,cols[i+1]-cols[i],{size:6.4,align:'center'});}));
  let missionSize=7;
  const missionY=bottom+46, missionHeight=H-30-missionY;
  while(wrapText(ctx,a.mission,530,missionSize,true).length*missionSize*1.4>missionHeight && missionSize>6)missionSize-=.25;
  if(wrapText(ctx,a.mission,530,missionSize,true).length*missionSize*1.4>missionHeight)throw new Error('俱乐部使命文字过多，请精简后再导出');
  rect(ctx,22,bottom+37,551,H-bottom-59,'#fff',C.ink);
  text(ctx,a.mission,32,missionY,530,{size:missionSize,bold:true});
  ctx.strokeStyle=C.ink;ctx.lineWidth=.8;ctx.strokeRect(22,22,551,H-44);
}
export async function renderAgenda(agenda,{scale=3}={}){
  const images=Object.fromEntries(await Promise.all(['logo','memberQr','voteQr'].map(async key=>[key,await loadImage(agenda[key])])));
  const measure=document.createElement('canvas').getContext('2d');
  const rows=scheduleRows(agenda);
  const bottom=742,maxHeight=bottom-133;
  const chunks=[];let current=[],heights=[],height=0;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],h=rowHeight(measure,row);
    const next=rows[i+1];
    const reserve=row.kind==='section'&&next?rowHeight(measure,next):0;
    if(height+h+reserve>maxHeight&&current.length){chunks.push({rows:current,heights});current=[];heights=[];height=0;}
    if(h>maxHeight)throw new Error('单个议程文字过长，请拆分为多个项目');
    current.push(row);heights.push(h);height+=h;
  }
  if(current.length||!chunks.length)chunks.push({rows:current,heights});
  return chunks.map((chunk,page)=>{
    const canvas=document.createElement('canvas');canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
    canvas.className='agenda-page';canvas.setAttribute('role','img');canvas.setAttribute('aria-label',`${agenda.theme}，议程第 ${page+1} 页，共 ${chunks.length} 页`);
    const ctx=canvas.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
    header(ctx,agenda,images,page,chunks.length);drawRows(ctx,chunk.rows,rows,chunk.heights,bottom);drawSidebar(ctx,agenda,images,bottom);footer(ctx,agenda,bottom);
    return canvas;
  });
}
