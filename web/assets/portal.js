// Дополнение темы: секрет ссылки используется только в Authorization своего API.
import { collapsibleCard, connectionKeysCard } from './panels.js';
function element(tag,cls,text){const node=document.createElement(tag);node.className=cls;if(text!==undefined)node.textContent=text;return node;}
const icons={guide:'<path d="M4 3h12l4 4v14H4Zm12 0v5h4M8 12h8M8 16h6"/>',user:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',check:'<path d="m5 12 4 4L19 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',sortAsc:'<path d="M4 4v16m-3-3 3 3 3-3M11 5h3M11 10h5M11 15h7M11 20h10"/>',sortDesc:'<path d="M4 4v16m-3-3 3 3 3-3M11 5h10M11 10h7M11 15h5M11 20h3"/>',chevron:'<path d="m6 9 6 6 6-6"/>',sort:'<path d="M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',hosts:'<rect x="3" y="3" width="18" height="7" rx="1"/><rect x="3" y="14" width="18" height="7" rx="1"/><path d="M7 6h.01M7 17h.01M11 6h6M11 17h6"/>',devices:'<rect x="2" y="3" width="15" height="12" rx="1"/><path d="M6 20h7m-3-5v5"/><rect x="16" y="11" width="6" height="10" rx="1"/>',refresh:'<path d="M20 4v6h-6M20 10a8 8 0 1 0 .1 4"/>',remove:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>'};
function icon(name){const span=element('span','subpage-portal-icon');span.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';return span;}
function button(text,action,name){const node=element('button','subpage-portal-button',text);node.type='button';if(name)node.prepend(icon(name));node.addEventListener('click',action);return node;}
function countryName(name){const match=name.match(/^\s*([\u{1f1e6}-\u{1f1ff}]{2})\ufe0f?\s*/u);if(match)return {code:[...match[1]].map(c=>String.fromCharCode(c.codePointAt(0)-127397)).join('').toLowerCase(),name:name.slice(match[0].length)};return {code:null,name};}

export async function measure(servers,signal,fallbackProbe){
 const result=new Map(),targets=[...new Set(servers.filter(s=>s.state!=='unavailable'&&s.probe_url).map(s=>s.probe_url))];let next=0;
 await Promise.all(Array.from({length:Math.min(4,targets.length)},async()=>{
  while(next<targets.length){signal.throwIfAborted();const target=targets[next++],controller=new AbortController(),abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,5000);
   try {const base=new URL(target);if(base.protocol!=='https:'||base.username||base.password)throw Error();const samples=[];
    for(let i=0;i<2;i++){const url=new URL(base);url.searchParams.set('_subpage_probe',`${Date.now()}-${Math.random()}`);const start=performance.now();await fetch(url,{method:'HEAD',mode:'no-cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});samples.push(performance.now()-start);}
    result.set(target,Math.max(1,Math.round(Math.min(...samples))));
   }catch{result.set(target,null);}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
  }
 }));signal.throwIfAborted();const failed=servers.filter(s=>s.state!=='unavailable'&&s.probe_url&&!Number.isFinite(result.get(s.probe_url))),fallbacks=new Map();
 if(failed.length&&typeof fallbackProbe==='function')try{const ids=[...new Set(failed.map(s=>s.id))];for(let offset=0;offset<ids.length;offset+=24){const data=await fallbackProbe(ids.slice(offset,offset+24),signal);if(Array.isArray(data?.servers))for(const server of data.servers)if(typeof server?.id==='string')fallbacks.set(server.id,server);}}catch{}
 signal.throwIfAborted();return servers.map(s=>{const serverPing=s.latency_source==='bs_icmp'&&Number.isFinite(s.latency_ms),browserPing=Number.isFinite(result.get(s.probe_url)),fallback=fallbacks.get(s.id),fallbackPing=fallback?.latency_source==='bs_icmp'&&Number.isFinite(fallback.latency_ms),latency=serverPing?Math.max(1,Math.round(s.latency_ms)):browserPing?Math.max(1,Math.round(result.get(s.probe_url))):fallbackPing?Math.max(1,Math.round(fallback.latency_ms)):null;return {...s,estimated:serverPing||browserPing||fallbackPing,latency_source:serverPing?'bs_icmp':browserPing?'browser_https':fallback?.latency_source||s.latency_source||null,latency_ms:latency,state:s.state==='unavailable'?'unavailable':serverPing||browserPing||fallbackPing?'ok':!s.probe_url?'online':s.state==='online'?'online':'unavailable'};});
}

// В браузере остаются только настройки вида, без ссылок и данных подписки.
function panelPreferences(){
 const storageKey='subpage-subscription-panels-v1';let raw={};
 try{const value=JSON.parse(localStorage.getItem(storageKey)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))raw=value;}catch{}
 const countries=value=>Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&id.length>0&&id.length<=64))].slice(0,100):[];
 const values={panel:['hosts','keys','none'].includes(raw.panel)?raw.panel:'hosts',summary:typeof raw.summary==='boolean'?raw.summary:null,hostCountries:countries(raw.hostCountries),keyCountries:countries(raw.keyCountries).slice(0,1)};
 return {values,save(patch){Object.assign(values,patch);try{localStorage.setItem(storageKey,JSON.stringify(values));}catch{}}};
}

export function initializePortal(getLanguage,config={}){
 const key=window.subpageThemeBoot?.subscriptionKey;
 if(!/^[A-Za-z0-9_-]{8,128}$/.test(key||''))return;
 const preferences=panelPreferences(),saved=preferences.values;
 const root=element('section','subpage-subscription-portal');root.id='subpage-subscription-portal';
 const hostPanel=collapsibleCard('subpage-hosts-card',icon('hosts'),open=>{if(typeof open==='boolean'){if(open)keysPanel?.setExpanded(false);preferences.save({panel:open?'hosts':'none'});}queueLayout();},saved.panel==='hosts'),hosts=hostPanel.card,hostBody=hostPanel.body;
 const hostRefresh=button('',()=>refresh(true),'refresh');hostRefresh.classList.add('subpage-host-refresh');hostRefresh.dataset.focus='refresh';hostPanel.heading.append(hostRefresh);
 const serverColumn=element('div','subpage-server-column');serverColumn.append(hosts);
 const keysPanel=config.baseSettings?.showConnectionKeys===true?connectionKeysCard(getLanguage,open=>{if(typeof open==='boolean'){if(open)hostPanel.setExpanded(false);preferences.save({panel:open?'keys':'none'});}queueLayout();},icon('hosts'),{
  countryName,hostLabel,icon,initiallyExpanded:saved.panel==='keys',expandedCountries:saved.keyCountries,onCountriesChange:ids=>preferences.save({keyCountries:ids}),
  onAvailability:available=>{
   hostPanel.setCollapsible(available);
   hostPanel.setExpanded(!available||saved.panel==='hosts');keysPanel?.setExpanded(available&&saved.panel==='keys');
  }
 }):null;if(keysPanel)serverColumn.append(keysPanel.card);
 const devices=element('section','subpage-portal-card subpage-devices-card');const summary=element('section','subpage-portal-card subpage-custom-summary');summary.hidden=true;const account=element('div','subpage-account-column');account.append(summary,devices);root.append(account,serverColumn);
 let hostsData=null,devicesData=null,hostsError='',devicesError='',unlinkError='',deletingHwid='',controller=null,timer=0,stopped=false,deleting=false,language='',portalRequest=0,summaryData=null,clockOffset=0,hostsLoading=false,hostsRendered=false,sortBy=null,sortDirection=1,summaryExpanded=saved.summary??!matchMedia('(max-width:760px)').matches;
 let resolveReady;const ready=new Promise(resolve=>resolveReady=resolve),initialPending=new Set(['portal']);
 function initialDone(part){initialPending.delete(part);if(!initialPending.size){queueLayout();requestAnimationFrame(()=>requestAnimationFrame(resolveReady));}}
 const expandedCountries=new Set(saved.hostCountries),hostOrders=new Map();let countryOrder=[];
 const text=(ru,en)=>getLanguage()==='ru'?ru:en;
 const mobileQuery=matchMedia('(max-width:760px)'),tabs=element('nav','subpage-mobile-sections');
 tabs.setAttribute('role','tablist');root.append(tabs);
 let mobileSection=0,mobileGuide=null,mobileAnimation=null;
 function mobilePanels(){return [mobileGuide,devices,serverColumn];}
 function selectSection(index,focus=false){
  const previous=mobileSection;mobileSection=index;syncSections();queueLayout();
  if(focus)tabs.children[index]?.focus({preventScroll:true});
  if(previous===index||!mobileQuery.matches||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  mobileAnimation?.cancel();
  const panel=mobilePanels()[index];
  if(panel)mobileAnimation=panel.animate([{opacity:0,transform:`translateX(${index>previous?18:-18}px)`},{opacity:1,transform:'translateX(0)'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
 }
 function renderSections(){
  tabs.setAttribute('aria-label',text('Разделы подписки','Subscription sections'));tabs.replaceChildren();
  [text('Инструкция','Instructions'),text('Устройства','Devices'),text('Сервера','Servers')].forEach((label,index)=>{
   const tab=button(label,()=>selectSection(index),['guide','devices','hosts'][index]);tab.className='subpage-mobile-section';tab.id='subpage-section-tab-'+index;tab.setAttribute('role','tab');
   tab.addEventListener('keydown',event=>{let next;if(event.key==='ArrowRight')next=(index+1)%3;else if(event.key==='ArrowLeft')next=(index+2)%3;else if(event.key==='Home')next=0;else if(event.key==='End')next=2;else return;event.preventDefault();selectSection(next,true);});tabs.append(tab);
  });syncSections();
 }
 function syncSections(){
  tabs.style.setProperty('--subpage-section',mobileSection);
  mobilePanels().forEach((panel,index)=>{
   const tab=tabs.children[index];if(!panel||!tab)return;
   panel.classList.add('subpage-mobile-panel');panel.classList.toggle('subpage-mobile-active',index===mobileSection);
   if(!panel.id)panel.id='subpage-section-panel-'+index;
   tab.setAttribute('aria-controls',panel.id);tab.setAttribute('aria-selected',String(index===mobileSection));tab.tabIndex=index===mobileSection?0:-1;
   panel.inert=mobileQuery.matches&&index!==mobileSection;
   if(mobileQuery.matches){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);}
   else{panel.removeAttribute('role');panel.removeAttribute('aria-labelledby');}
  });
 }
 mobileQuery.addEventListener('change',()=>{mobileAnimation?.cancel();syncSections();queueLayout();});
 function title(target,label,name,refresh){const head=element('div','subpage-portal-heading'),h=element('h2','',label);h.prepend(icon(name));head.append(h);if(!refresh){target.append(head);return;}const b=button('',refresh,'refresh');b.classList.add('subpage-host-refresh');b.title=text('Обновить','Refresh');b.setAttribute('aria-label',b.title);b.disabled=hostsLoading;head.append(b);target.append(head);}
 function notice(target,message,error=false){const node=element('p','subpage-portal-note'+(error?' subpage-portal-error':''),message);node.setAttribute('role',error?'status':'note');target.append(node);}
 function timeLeft(){if(!summaryData)return;const nodes=summary.querySelectorAll('.subpage-expiry-left');if(!nodes.length)return;const expires=Date.parse(summaryData.expires_at),now=Date.now()+clockOffset;
  if(!Number.isFinite(expires)||new Date(expires).getFullYear()>=2099){nodes.forEach(node=>node.textContent=text('Без ограничения срока','No expiration'));return;}
  const total=Math.max(0,Math.floor((expires-now)/60000)),days=Math.floor(total/1440),hours=Math.floor(total%1440/60),minutes=total%60;
  const label=expires<=now?text('Срок истёк','Expired'):text(`${days}дн. ${hours}ч. ${minutes}мин.`,`${days} d ${hours} h ${minutes} min`);nodes.forEach(node=>node.textContent=node.classList.contains('subpage-mobile-expiry')&&expires>now?text(`${days}д ${hours}ч ${minutes}м`,`${days}d ${hours}h ${minutes}m`):label);
 }
 function trafficText(used,limit){const unit=limit>=1000*1024**3?1000*1024**3:1024**3,label=unit===1024**3?text('ГБ','GB'):text('ТБ','TB');const format=n=>new Intl.NumberFormat(getLanguage(),{maximumFractionDigits:2}).format(Math.max(0,Number(n)||0)/unit);return text('Осталось ','Remaining ')+format(Math.max(0,limit-used))+' '+label;}
 function renderSummary(){if(!summaryData)return;const hadFocus=summary.contains(document.activeElement);summary.replaceChildren();summary.hidden=false;document.querySelector('main.subpage-portal-main')?.classList.add('subpage-has-summary');
  const body=element('div','subpage-summary-body'),tariff=element('div','subpage-plan-passport');
  const expires=Date.parse(summaryData.expires_at),expired=Number.isFinite(expires)&&expires<=Date.now()+clockOffset,status=expired&&summaryData.status==='ACTIVE'?'EXPIRED':summaryData.status;
  const names={ACTIVE:text('Включен','Enabled'),DISABLED:text('Выключено','Disabled'),EXPIRED:text('Истёк','Expired'),LIMITED:text('Трафик исчерпан','Traffic exhausted'),DELETED:text('Выключено','Disabled')};
  const badge=element('span','subpage-plan-badge '+(status==='ACTIVE'?'is-active':'is-inactive'),names[status]||text('Не активен','Inactive'));
  let dateLabel=text('Без ограничения срока','No expiration');
  if(Number.isFinite(expires)&&new Date(expires).getFullYear()<2099){const parts=new Intl.DateTimeFormat(getLanguage(),{day:'2-digit',month:'long',year:'numeric'}).formatToParts(new Date(expires));const part=type=>parts.find(p=>p.type===type)?.value||'';dateLabel=text('до ','until ')+part('day')+' '+part('month')+', '+part('year');}
  function row(label,value,cls=''){const line=element('div','subpage-passport-row '+cls);line.append(element('span','subpage-passport-label',label),value);tariff.append(line);}
  const plan=element('span','subpage-plan-value');plan.append(element('h2','',summaryData.plan_name),badge);row(text('Тариф:','Plan:'),plan);
  row(text('Срок действия:','Valid until:'),element('strong','subpage-paid-date',dateLabel));
  const meters=element('div','subpage-summary-meters');
  for(const [field,label] of [['primary',text('Общий трафик','General traffic')],['secondary',text('LTE трафик','LTE traffic')]]){const value=summaryData[field];if(!value)continue;const meter=element('div','subpage-traffic-meter'),limit=Number(value.limit_bytes),used=Math.max(0,Number(value.used_bytes)||0),unlimited=!(limit>0),copy=unlimited?text('Безлимит','Unlimited'):trafficText(used,limit),line=element('div','subpage-traffic-label');line.append(element('span','',label),element('strong','',copy));
   const track=element('div','subpage-traffic-track'),fill=element('span','subpage-traffic-fill');const percent=unlimited?100:Math.max(0,Math.min(100,(limit-used)/limit*100));fill.style.width=percent+'%';track.append(fill,line);track.setAttribute('role','progressbar');track.setAttribute('aria-label',label);track.setAttribute('aria-valuetext',unlimited?copy:trafficText(used,limit));track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow',String(Math.round(percent)));if(!unlimited&&percent<=5)track.classList.add('is-near-limit');meter.append(track);meters.append(meter);}
  const toggle=button('',()=>{summaryExpanded=!summaryExpanded;preferences.save({summary:summaryExpanded});toggle.setAttribute('aria-expanded',String(summaryExpanded));summary.classList.toggle('is-expanded',summaryExpanded);body.inert=!summaryExpanded;});toggle.className='subpage-summary-toggle';toggle.setAttribute('aria-expanded',String(summaryExpanded));toggle.setAttribute('aria-controls','subpage-summary-details');toggle.setAttribute('aria-label',text('Подробности подписки','Subscription details'));
  const identity=element('span','subpage-summary-identity'),name=element('strong','subpage-summary-name',summaryData.username);name.title=summaryData.username;identity.append(icon('user'),name);
  const compactTime=element('span','subpage-mobile-summary-time');compactTime.append(icon('clock'),element('strong','subpage-expiry-left subpage-mobile-expiry'));compactTime.setAttribute('aria-label',text('Осталось','Time left'));
  const value=summaryData.secondary||summaryData.primary,label=summaryData.secondary?text('LTE трафик','LTE traffic'):text('Общий трафик','General traffic'),limit=Number(value.limit_bytes),used=Math.max(0,Number(value.used_bytes)||0),percent=limit>0?Math.max(0,Math.min(100,(limit-used)/limit*100)):100;
  const quota=element('span','subpage-mobile-summary-quota'),track=element('span','subpage-mobile-quota-track'),fill=element('span','subpage-traffic-fill');fill.style.width=percent+'%';track.append(fill);track.setAttribute('role','progressbar');track.setAttribute('aria-label',label);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow',String(Math.round(percent)));track.classList.toggle('is-near-limit',limit>0&&percent<=5);
  const copy=limit>0?trafficText(used,limit):text('Безлимит','Unlimited');track.setAttribute('aria-valuetext',copy);const quotaLine=element('span','subpage-compact-quota-line');quotaLine.append(element('span','',label),track,element('strong','',copy));quota.append(quotaLine);
  toggle.append(identity,compactTime,icon('chevron'),quota);summary.append(toggle);
  body.id='subpage-summary-details';body.inert=!summaryExpanded;body.append(tariff,meters);const collapse=element('div','subpage-summary-collapse');collapse.append(body);summary.append(collapse);summary.classList.toggle('is-expanded',summaryExpanded);timeLeft();if(hadFocus)toggle.focus({preventScroll:true});
 }
 function latencyCell(server){
  const ping=!hostsLoading&&server.state==='ok'?server.latency_ms:null,level=ping?(ping<=110?'good':ping<=150?'fair':ping<=250?'slow':'poor'):'offline';
  const latency=element('span','subpage-host-latency subpage-latency-'+level),bars=element('span','subpage-signal');bars.setAttribute('aria-hidden','true');const count={good:5,fair:3,slow:2,poor:1,offline:0}[level];
  for(let i=1;i<=5;i++){const bar=element('i',i<=count?'active':'');bar.style.height=(3+i*2)+'px';bars.append(bar);}
  const value=element('span','subpage-latency-value'),unit=element('span','subpage-latency-unit',ping?text('мс','ms'):'');
  if(hostsLoading){const spinner=element('span','subpage-latency-spinner');spinner.setAttribute('role','status');spinner.setAttribute('aria-label',text('Измерение задержки','Measuring latency'));value.append(spinner);}else value.textContent=ping?String(ping):'N/A';
  if(server.latency_source==='bs_icmp')latency.title=text('ICMP-пинг с сервера страницы; задержка от вашего устройства может отличаться','ICMP ping from the subscription page server; latency from your device may differ');else if(server.estimated)latency.title=text('Оценка по HTTPS-задержке сервера','Estimate based on server HTTPS latency');latency.append(bars,value,unit);return latency;
 }
 function hostLabel(name,code){const label=element('span','subpage-host-name');if(code&&/^[a-z]{2}$/.test(code)){const flag=element('img','subpage-host-flag');flag.src='/theme/flags/'+code+'.svg';flag.alt='';flag.width=22;flag.height=16;flag.onerror=()=>flag.replaceWith(icon('globe'));label.append(flag);}else label.append(icon('globe'));label.append(element('span','',name));return label;}
 // Порядок вычисляется по нажатию. Обновления меняют значения, но не переставляют строки.
 function hostGroups(){
  const groups=new Map(),regions=new Intl.DisplayNames([getLanguage()],{type:'region'});
  for(const server of hostsData||[]){const country=countryName(server.name),numbered=/\s+\d+\s*$/.test(country.name),key=country.code&&numbered?country.code:'host-'+server.id;
   if(!groups.has(key))groups.set(key,{id:key,name:country.code?regions.of(country.code.toUpperCase()):country.name,code:country.code,servers:[]});groups.get(key).servers.push(server);
  }
  for(const group of groups.values()){const available=group.servers.filter(s=>s.state==='ok'&&Number.isFinite(s.latency_ms)),best=available.reduce((current,next)=>!current||next.latency_ms<current.latency_ms?next:current,null);group.latency_ms=best?.latency_ms??null;group.latency_source=best?.latency_source||null;group.state=available.length?'ok':'unavailable';group.estimated=available.length>0;if(group.servers.length===1)group.name=countryName(group.servers[0].name).name;}
  return [...groups.values()];
 }
 function inSavedOrder(items,order){const byId=new Map(items.map(item=>[item.id,item])),result=[];for(const id of order){if(byId.has(id)){result.push(byId.get(id));byId.delete(id);}}return result.concat([...byId.values()]);}
 function sortHosts(key){
  sortDirection=sortBy===key?-sortDirection:1;sortBy=key;const collator=new Intl.Collator(getLanguage(),{numeric:true,sensitivity:'base'});
  const compare=(a,b)=>{if(key==='latency'){const ap=a.state==='ok'?a.latency_ms:null,bp=b.state==='ok'?b.latency_ms:null;if(ap===null&&bp!==null)return 1;if(bp===null&&ap!==null)return -1;if(ap!==null&&bp!==null&&ap!==bp)return(ap-bp)*sortDirection;}return collator.compare(a.name,b.name)*(key==='name'?sortDirection:1);};
  const groups=hostGroups();countryOrder=groups.sort(compare).map(g=>g.id);for(const group of groups)hostOrders.set(group.id,group.servers.sort(compare).map(s=>s.id));renderHosts();
 }
 function expandAll(open,persist=true){for(const node of hosts.querySelectorAll('.subpage-country-group')){const id=node.dataset.group;if(open)expandedCountries.add(id);else expandedCountries.delete(id);node.classList.toggle('is-open',open);node.querySelector('.subpage-country-toggle').setAttribute('aria-expanded',String(open));node.querySelector('.subpage-country-collapse').inert=!open;}if(persist)preferences.save({hostCountries:[...expandedCountries]});}
 function renderHosts(){
  const scroll=hosts.querySelector('.subpage-host-list')?.scrollTop||0,focusKey=hosts.contains(document.activeElement)?document.activeElement.dataset.focus:null;
  hostBody.replaceChildren();hostPanel.setTitle(text('Доступные сервера','Available servers'));hostRefresh.title=text('Обновить','Refresh');hostRefresh.setAttribute('aria-label',hostRefresh.title);hostRefresh.disabled=hostsLoading;
  if(hostsData===null){if(!hostsError)notice(hostBody,text('Загрузка хостов…','Loading hosts…'));return;}
  const legend=element('div','subpage-host-legend'),toggles=element('span','subpage-host-expansion');
  for(const [open,label,name] of [[true,text('Развернуть все','Expand all'),'plus'],[false,text('Свернуть все','Collapse all'),'minus']]){const b=button('',()=>expandAll(open),name);b.className='subpage-expand-all';b.title=label;b.setAttribute('aria-label',label);b.dataset.focus=name;toggles.append(b);}
  for(const [key,label] of [['name',text('Сервер','Server')],['latency',text('Задержка','Latency')]]){const ascending=sortBy!==key||sortDirection===-1,sort=button(label,()=>sortHosts(key),ascending?'sortAsc':'sortDesc');sort.className='subpage-sort subpage-sort-'+key;sort.dataset.focus='sort-'+key;sort.dataset.direction=sortBy===key?(sortDirection===1?'asc':'desc'):'none';sort.setAttribute('aria-label',label+text(': сортировать ',': sort ')+(ascending?text('по возрастанию','ascending'):text('по убыванию','descending')));sort.title=sort.getAttribute('aria-label');legend.append(sort);if(key==='name')legend.append(toggles);}hostBody.append(legend);
  const list=element('ul','subpage-portal-list subpage-host-list'+(!hostsRendered&&!document.documentElement.hasAttribute('data-subpage-theme-pending')?' subpage-list-enter':'')),groups=inSavedOrder(hostGroups(),countryOrder);countryOrder=groups.map(g=>g.id);
  for(const group of groups){
   group.servers=inSavedOrder(group.servers,hostOrders.get(group.id)||[]);hostOrders.set(group.id,group.servers.map(s=>s.id));
   if(group.servers.length===1){const server=group.servers[0],row=element('li','subpage-host-row subpage-host-single');row.dataset.host=server.id;row.append(hostLabel(group.name,group.code),latencyCell(server));list.append(row);continue;}

   const item=element('li','subpage-country-group');item.dataset.group=group.id;const toggle=button('',()=>{const open=!expandedCountries.has(group.id);if(open){expandAll(false,false);expandedCountries.add(group.id);}else expandedCountries.delete(group.id);item.classList.toggle('is-open',open);toggle.setAttribute('aria-expanded',String(open));wrap.inert=!open;preferences.save({hostCountries:[...expandedCountries]});});toggle.className='subpage-country-toggle subpage-host-row';toggle.dataset.focus='country-'+group.id;toggle.setAttribute('aria-expanded',String(expandedCountries.has(group.id)));toggle.setAttribute('aria-label',group.name+text(': раскрыть или свернуть хосты',': expand or collapse hosts'));
   const label=hostLabel(group.name,group.code);label.append(element('span','subpage-country-count',String(group.servers.length)),icon('chevron'));toggle.append(label,latencyCell(group));
   const wrap=element('div','subpage-country-collapse'),inner=element('div','subpage-country-inner'),children=element('ul','subpage-country-hosts');wrap.id='subpage-country-'+group.id.replace(/[^a-z0-9_-]/gi,'');toggle.setAttribute('aria-controls',wrap.id);
   for(const server of group.servers){const row=element('li','subpage-host-row');row.dataset.host=server.id;row.append(hostLabel(countryName(server.name).name,countryName(server.name).code),latencyCell(server));children.append(row);}
   inner.append(children);wrap.append(inner);wrap.inert=!expandedCountries.has(group.id);item.classList.toggle('is-open',expandedCountries.has(group.id));item.append(toggle,wrap);list.append(item);
  }
  if(!hostsData.length)notice(hostBody,text('В подписке нет доступных хостов','No hosts available in this subscription'));hostBody.append(list);if(!hostsRendered&&!document.documentElement.hasAttribute('data-subpage-theme-pending')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){list.animate([{height:'0px',opacity:0},{height:list.getBoundingClientRect().height+'px',opacity:1}],{duration:280,easing:'ease-out'});}list.scrollTop=scroll;hostsRendered=true;
  if(focusKey)[...hosts.querySelectorAll('[data-focus]')].find(n=>n.dataset.focus===focusKey)?.focus({preventScroll:true});
 }
 function renderDevices(){const scroll=devices.querySelector('.subpage-portal-list')?.scrollTop||0;devices.replaceChildren();title(devices,text('Мои устройства','My devices'),'devices',null);
  const toolbar=element('div','subpage-device-toolbar'),count=element('strong','subpage-device-count'),limit=Number(devicesData?.limit);
  toolbar.append(element('span','',text('Подключено устройств ','Connected devices ')),count);
  count.textContent=devicesData?devicesData.devices.length+text(' из ',' of ')+(limit>0?limit:'∞'):'—';devices.append(toolbar);
  // Сетевой сбой не стирает подтверждённый список и не показывает техническую плашку.
  if(!devicesData){if(!devicesError)notice(devices,text('Загрузка устройств…','Loading devices…'));return;}
  const list=element('ul','subpage-portal-list subpage-device-list');
  for(const device of devicesData.devices){const row=element('li','subpage-device-row'),info=element('div','subpage-device-info');const name=device.device_model||device.platform||text('Устройство','Device');const field=(label,value)=>{const line=element('span','subpage-device-meta');line.append(element('span','subpage-device-label',label+' '),element('span','',value));info.append(line);};
   field(text('Название:','Name:'),name);field(text('Система:','System:'),[device.platform,device.os_version].filter(Boolean).join(' · ')||'—');field(text('Приложение:','Application:'),device.application||text('Не определено','Unknown'));
   const date=new Date(device.created_at);field(text('Добавлено:','Added:'),device.created_at&&!Number.isNaN(date.getTime())?date.toLocaleDateString(getLanguage()):'—');
   row.append(info);
   const remove=button(text('Отвязать','Unlink'),()=>unlink(device),'remove');remove.classList.add('subpage-unlink');remove.disabled=deleting;if(deletingHwid===device.hwid){const spinner=element('span','subpage-unlink-spinner');spinner.setAttribute('role','status');spinner.setAttribute('aria-label',text('Отвязка устройства','Unlinking device'));remove.replaceChildren(spinner);remove.classList.add('is-unlinking');remove.setAttribute('aria-busy','true');}remove.setAttribute('aria-label',text('Отвязать ','Unlink ')+name);remove.dataset.device=device.hwid;row.append(remove);list.append(row);
  }
  if(!devicesData.devices.length)notice(devices,text('Пока нет привязанных устройств','No registered devices yet'));devices.append(list);list.scrollTop=scroll;
 }
 let writeBase;
 async function writeEndpoint(){
  if(writeBase===undefined){const response=await fetch('/subscription-api/transport',{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)});if(!response.ok)throw Error(text('Не удалось связаться с сервером. Повторите позже','Unable to reach server. Try again later'));const data=await response.json();
   if(!data||typeof data!=='object'||(data.write_api!==undefined&&typeof data.write_api!=='string')||(data.write_origin!==undefined&&typeof data.write_origin!=='string'))throw Error();const base=data.write_api||((data.write_origin||'')+'/subscription-api');if(base!=='/subscription-api'){const url=new URL(base);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!['/api/subpage','/subscription-api'].includes(url.pathname))throw Error();}writeBase=base;
  }return writeBase;
 }
 async function api(path,body,signal){const base=body?await writeEndpoint():'/subscription-api',response=await fetch(base+'/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:signal||AbortSignal.timeout(28000)});if(!response.ok)throw Error(response.status===429?text('Слишком много запросов. Повторите через минуту','Too many requests. Try again in a minute'):response.status===401||response.status===404?text('Подписка недоступна. Обновите страницу','Subscription unavailable. Reload the page'):response.status===409?text('Устройство подключилось снова. Отключите VPN на нём и повторите отвязку','Device reconnected. Disconnect its VPN and try again'):text('Не удалось выполнить запрос. Повторите позже','Request failed. Try again later'));return response.json();}
 async function unlink(device){if(deleting)return;++portalRequest;controller?.abort();deleting=true;deletingHwid=device.hwid;unlinkError='';renderDevices();
  try{const data=await api('devices/delete',{hwid:device.hwid});if(!data.ok||!Array.isArray(data.devices))throw Error();devicesData={...devicesData,devices:data.devices};}
  catch(e){unlinkError=e.name==='TimeoutError'||e.name==='AbortError'||e instanceof TypeError?text('Сервер отвязки не ответил. Попробуйте ещё раз.','The unlink server did not respond. Please try again.'):e.message||text('Не удалось отвязать устройство. Попробуйте ещё раз','Unable to unlink device. Try again');}
  finally{deleting=false;deletingHwid='';if(!stopped){renderDevices();devices.querySelector('button')?.focus({preventScroll:true});}}
 }
 async function refresh(manual=false){clearTimeout(timer);if(stopped||document.hidden)return;if(controller){if(manual){hostsLoading=true;renderHosts();}return;}if(deleting){timer=setTimeout(()=>refresh(),30000);return;}const activeController=new AbortController();controller=activeController;const signal=activeController.signal,version=++portalRequest;hostsLoading=manual;if(manual)renderHosts();
  try{const data=await api('portal',null,signal);if(version!==portalRequest||stopped)return;if(!data.summary?.primary||!data.summary?.username||!Array.isArray(data.servers)||!Array.isArray(data.devices))throw Error();const time=Date.parse(data.summary.server_now);clockOffset=Number.isFinite(time)?time-Date.now():0;const signature=({server_now,...value})=>JSON.stringify(value),changed=!summaryData||signature(data.summary)!==signature(summaryData);summaryData=data.summary;if(changed)renderSummary();else timeLeft();devicesData={devices:data.devices,limit:Number.isSafeInteger(data.limit)?data.limit:0};devicesError='';renderDevices();if(hostsData===null){hostsData=data.servers;renderHosts();}initialDone('portal');const measured=await measure(data.servers,signal,(ids,abortSignal)=>api('hosts?icmp='+encodeURIComponent(ids.join(',')),null,abortSignal));if(stopped||version!==portalRequest)return;hostsData=measured;hostsError='';}
  catch(e){if(!signal.aborted&&version===portalRequest){hostsError=e.message||text('Не удалось загрузить хосты','Unable to load hosts');devicesError=hostsError;}}
  finally{initialDone('portal');if(controller===activeController)controller=null;hostsLoading=false;if(!stopped){renderHosts();renderDevices();}if(!stopped&&!document.hidden)timer=setTimeout(()=>refresh(),30000);}
 }
 let layoutFrame=0,guideTimer=0;const watched=new Set(),resizeObserver=new ResizeObserver(()=>queueLayout());
 function queueLayout(){if(!stopped&&!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;fitColumns();});}
 function fitColumns(){
  const container=root.closest('.subpage-portal-layout'),guide=container?.querySelector('.subpage-portal-guide'),stack=guide?.querySelector(':scope > .mantine-Stack-root');if(!container||!stack)return;
  const nodes=[container,summary,...stack.children,...guide.querySelectorAll('.mantine-Timeline-itemBody'),...devices.children,...devices.querySelectorAll('.subpage-device-row'),serverColumn,...hosts.children,...hosts.querySelectorAll('.subpage-host-list > *'),...(keysPanel?[keysPanel.card,...keysPanel.body.children]:[])];
  for(const node of watched)if(!nodes.includes(node)){resizeObserver.unobserve(node);watched.delete(node);}for(const node of nodes)if(!watched.has(node)){watched.add(node);resizeObserver.observe(node);}
  // Ограничиваем содержимое до анимации: её высота зависит от окна, а не от скрытых ключей.
  const limitPanelBodies=available=>{
   const cards=[...serverColumn.children].filter(card=>!card.hidden),number=value=>parseFloat(value)||0;
   const overhead=cards.reduce((total,card)=>{const style=getComputedStyle(card);return total+card.querySelector('.subpage-collapse-heading').getBoundingClientRect().height+number(style.borderTopWidth)+number(style.borderBottomWidth);},0)+Math.max(0,cards.length-1)*number(getComputedStyle(serverColumn).rowGap);
   const px=Math.max(0,Math.floor(available-overhead))+'px';if(serverColumn.style.getPropertyValue('--subpage-panel-body-room')!==px)serverColumn.style.setProperty('--subpage-panel-body-room',px);
  };
  if(!matchMedia('(min-width:1101px)').matches){
   container.classList.remove('subpage-bounded-columns');container.style.removeProperty('--subpage-column-room');
   // Высоту строки с карточкой распределяет grid в тот же кадр, что и раскрытие паспорта.
   if(mobileQuery.matches){const height=Math.max(0,Math.floor((window.visualViewport?.height||innerHeight)-container.getBoundingClientRect().top-scrollY));const px=height+'px';if(container.style.getPropertyValue('--subpage-mobile-layout-height')!==px)container.style.setProperty('--subpage-mobile-layout-height',px);const rows=getComputedStyle(container).gridTemplateRows.split(' '),row=parseInt(getComputedStyle(serverColumn).gridRowStart,10)||3;limitPanelBodies(parseFloat(rows[row-1])||0);}
   else serverColumn.style.removeProperty('--subpage-panel-body-room');
   return;
  }
  const size=node=>node.getBoundingClientRect().height,num=value=>parseFloat(value)||0,outer=node=>{const c=getComputedStyle(node);return num(c.paddingTop)+num(c.paddingBottom)+num(c.borderTopWidth)+num(c.borderBottomWidth);};
  const timeline=stack.querySelector('.mantine-Timeline-root'),steps=timeline?[...timeline.querySelectorAll(':scope > .mantine-Timeline-item')]:[];
  const naturalTimeline=steps.reduce((total,node)=>total+size(node),0)+Math.max(0,steps.length-1)*12+(timeline?outer(timeline):0);
  const visible=[...stack.children].filter(node=>getComputedStyle(node).display!=='none');
  const heading=guide.querySelector(':scope > .subpage-guide-heading');
  const naturalGuide=outer(guide)+(heading?size(heading):0)+outer(stack)+visible.reduce((total,node)=>total+(node===timeline?naturalTimeline:size(node)),0)+Math.max(0,visible.length-1)*num(getComputedStyle(stack).rowGap);
  const room=Math.max(0,Math.floor(innerHeight-(container.getBoundingClientRect().top+scrollY)-outer(container)-4));
  limitPanelBodies(room);
  const set=(node,name,value)=>{const px=Math.ceil(value)+'px';if(node.style.getPropertyValue(name)!==px)node.style.setProperty(name,px);};
  const cardHeight=(card,list)=>outer(card)+[...card.children].filter(node=>getComputedStyle(node).display!=='none').reduce((total,node)=>total+(node===list?outer(list)+[...list.children].reduce((sum,row)=>sum+size(row),0):size(node)+num(getComputedStyle(node).marginTop)+num(getComputedStyle(node).marginBottom)),0);
  const account=summary.parentElement,gap=num(getComputedStyle(account).rowGap),deviceRoom=Math.max(60,room-size(summary)-gap);
  set(container,'--subpage-column-room',room);set(guide,'--subpage-card-height',Math.min(room,naturalGuide));
  set(devices,'--subpage-card-height',Math.min(deviceRoom,cardHeight(devices,devices.querySelector('.subpage-device-list'))));
  container.classList.add('subpage-bounded-columns');
 }
 function guideChanged(event){const guide=event.target.closest?.('.subpage-portal-guide');if(!guide||!event.target.matches('select.mantine-NativeSelect-input'))return;clearTimeout(guideTimer);guide.classList.add('subpage-guide-changing');guideTimer=setTimeout(()=>guide.classList.remove('subpage-guide-changing'),650);queueLayout();}
 document.addEventListener('change',guideChanged,true);
 window.addEventListener('resize',queueLayout);window.visualViewport?.addEventListener('resize',queueLayout);
 function mount(){const container=[...document.querySelectorAll('main .mantine-Container-root')].find(el=>!el.closest('.header-wrapper'));if(!container)return;const fresh=!root.isConnected;if(fresh)container.append(root);
  const stack=container.querySelector(':scope > .mantine-Stack-root'),guide=stack?.querySelector('.subpage-os-heading')?.closest('.mantine-Card-root');
  if(stack&&guide){container.classList.add('subpage-portal-layout');container.closest('main').classList.add('subpage-portal-main');stack.classList.add('subpage-portal-content');guide.classList.add('subpage-portal-guide');if(mobileGuide!==guide){mobileGuide=guide;syncSections();}const info=stack.querySelector(':scope > .mantine-Card-root');if(info&&info!==guide)info.classList.add('subpage-portal-summary');}
  keysPanel?.render();queueLayout();const lang=getLanguage();if(language!==lang||fresh){language=lang;renderHosts();renderDevices();renderSummary();renderSections();}if(fresh)refresh();}
 const countdown=setInterval(()=>{if(!stopped&&!document.hidden)timeLeft();},30000);
 hostPanel.setCollapsible(false);
 const observer=new MutationObserver(()=>mount());observer.observe(document.querySelector('#root')||document.body,{childList:true,subtree:true});mount();
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);controller?.abort();}else refresh();});
 window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(guideTimer);document.querySelector('.subpage-guide-changing')?.classList.remove('subpage-guide-changing');clearTimeout(timer);controller?.abort();observer.disconnect();resizeObserver.disconnect();watched.clear();cancelAnimationFrame(layoutFrame);layoutFrame=0;});
 window.addEventListener('pageshow',event=>{if(event.persisted){stopped=false;observer.observe(document.querySelector('#root')||document.body,{childList:true,subtree:true});mount();refresh();}});
 return {ready};
}
