// QR создаётся локально; персональная ссылка не отправляется внешним сервисам.
// uqr 0.1.3, MIT: https://github.com/unjs/uqr (лицензия рядом с модулем).
import { renderSVG } from './uqr.js';

export function initializeQr(config,language){
 const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx=".5"/><rect x="15" y="3" width="6" height="6" rx=".5"/><rect x="3" y="15" width="6" height="6" rx=".5"/><path d="M15 15h3v3h3v3h-6v-3m6-6v3M3 12h3m6-9v3m0 3v6m-3-3h6m-3 6v3"/></svg>';
 const links=new Map();let queued=false,dialog;
 const label=(ru,en)=>language()==='ru'?ru:en;
 function subscriptionUrl(){
  const key=window.subpageThemeBoot?.subscriptionKey;if(!key)return '';
  const url=new URL(location.href);url.search='';url.hash='';url.username='';url.password='';
  const parts=url.pathname.split('/').filter(Boolean);
  if(parts.at(-1)!==key){parts.pop();parts.push(key);url.pathname='/'+parts.join('/');}
  return url.href;
 }
 function open(button,data){
  const value=data.type==='subscriptionLink'?subscriptionUrl():data.link;if(!value)return;
  let svg;try{svg=renderSVG(value,{ecc:'M',border:4,whiteColor:'#ffffff',blackColor:'#101820'});}catch{return;}
  dialog?.close();dialog?.remove();
  dialog=document.createElement('dialog');dialog.className='subpage-qr-dialog';dialog.setAttribute('aria-labelledby','subpage-qr-title');dialog.setAttribute('aria-describedby','subpage-qr-description');
  const header=document.createElement('div');header.className='subpage-qr-heading';
  const title=document.createElement('h2');title.id='subpage-qr-title';title.textContent=data.title;
  const close=document.createElement('button');close.type='button';close.className='subpage-qr-close mantine-ActionIcon-root';close.setAttribute('aria-label',label('Закрыть','Close'));close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>';close.addEventListener('click',()=>dialog.close());header.append(title,close);
  const img=document.createElement('img');img.className='subpage-qr-image';img.width=256;img.height=256;img.alt=label('QR-код: ','QR code: ')+data.title;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  const description=document.createElement('p');description.id='subpage-qr-description';description.textContent=data.type==='subscriptionLink'?label('Сканируйте код в VPN-приложении, чтобы добавить подписку.','Scan in your VPN app to add the subscription.'):label('Сканируйте камерой телефона, чтобы открыть ссылку на приложение.','Scan with your phone camera to open the app link.');
  dialog.append(header,img,description);document.body.append(dialog);
  dialog.addEventListener('click',event=>{const r=dialog.getBoundingClientRect();if(event.target===dialog&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))dialog.close();});
  const current=dialog;current.addEventListener('close',()=>{current.remove();if(button.isConnected)button.focus({preventScroll:true});},{once:true});
  dialog.showModal();
 }
 function refresh(){
  const active=new Set();
  for(const select of document.querySelectorAll('select.mantine-NativeSelect-input')){
   const card=select.closest('.mantine-Card-root'),platform=config.platforms?.[select.value];if(!card||!platform)continue;
   const name=card.querySelector('[class*="appButtonActive"] [class*="appName"]')?.textContent.trim();
   const app=platform.apps?.find(item=>item.name===name);if(!app)continue;
   const definitions=app.blocks?.flatMap(block=>block.buttons||[])||[];
   const buttons=[...card.querySelectorAll('button.mantine-Button-root')];
   if(buttons.length!==definitions.length)continue;
   buttons.forEach((button,index)=>{
    const data=definitions[index],title=button.textContent.trim();
    if(!Object.values(data.text||{}).includes(title))return;
    if(data.type!=='subscriptionLink'&&(data.type!=='external'||!/^https?:\/\//i.test(data.link||'')))return;
    if(data.type==='subscriptionLink'&&!subscriptionUrl())return;
    active.add(button);let state=links.get(button);
    if(!state){
     const qr=document.createElement('button');qr.type='button';qr.className='subpage-guide-qr mantine-ActionIcon-root';qr.innerHTML=icon;qr.setAttribute('aria-haspopup','dialog');
     state={qr,data:null};links.set(button,state);qr.addEventListener('click',()=>open(qr,state.data));
    }
    state.data={...data,title};state.qr.title=label('Показать QR-код: ','Show QR code: ')+title;state.qr.setAttribute('aria-label',state.qr.title);
    button.classList.add('subpage-has-qr');button.parentElement.classList.add('subpage-qr-actions');
    // Не переносим React-кнопку: переключение ОС сохраняет её штатный обработчик.
    if(button.nextElementSibling!==state.qr)button.after(state.qr);
   });
  }
  for(const [button,state] of links)if(!active.has(button)){state.qr.remove();button.classList.remove('subpage-has-qr');links.delete(button);}
  for(const group of document.querySelectorAll('.subpage-qr-actions'))if(!group.querySelector('.subpage-has-qr'))group.classList.remove('subpage-qr-actions');
 }
 new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;refresh();});}).observe(document.body,{childList:true,subtree:true,characterData:true});
 refresh();
}
