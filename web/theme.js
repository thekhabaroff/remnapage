import { createAmbient } from './ambient.engine.js';
import { initializeQr } from './qr.js';
export function detectedPlatform(device=navigator) {
 const ua=device.userAgent||'';
 if(/AppleTV|Apple TV/i.test(ua))return 'appleTV';
 if(/Android/i.test(ua)&&/TV|AFT|BRAVIA|SHIELD/i.test(ua))return 'androidTV';
 if(/Android/i.test(ua))return 'android';
 if(/iPhone|iPad|iPod/i.test(ua)||(/Mac/i.test(device.platform||'')&&device.maxTouchPoints>1))return 'ios';
 if(/Windows/i.test(ua))return 'windows';
 if(/Mac/i.test(ua))return 'macos';
 if(/Linux/i.test(ua))return 'linux';
 return '';
}

export function initialize(config) {
let ambient;
// Оформление вкладки меняется только для профиля с включённым оформлением страницы.
for(const link of document.head.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]'))link.remove();
const favicon=document.createElement('link');favicon.rel='icon';favicon.type='image/svg+xml';favicon.sizes='any';favicon.href='https://docs.rw/img/logo.svg';document.head.append(favicon);
// Палитра и длительности совпадают с PublicPreferences и PublicHeader Manager.
const themes=[
 ['aurora','#00B7D1','Аврора','Aurora'],['lagoon','#00E0C7','Лагуна','Lagoon'],
 ['electric','#00B9F2','Электрический синий','Electric Blue'],['deepblue','#3B82F6','Глуб. синий','Deep Blue'],
 ['violet','#8B5CF6','Фиолетовая','Violet'],['emerald','#10B981','Изумрудная','Emerald'],
 ['amber','#F59E0B','Янтарная','Amber'],['rose','#EC4899','Розовая','Rose'],
 ['red','#EF4444','Красная','Red'],['purple','#A855F7','Пурпурная','Purple']
];
const colors=Object.fromEntries(themes.map(([key,hex])=>[key,hex]));
const aliases={cyan:'aurora',blue:'deepblue',green:'emerald','':'aurora'};
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const mobileLayout=matchMedia('(max-width:760px)');
mobileLayout.addEventListener('change',refreshPage);
const root=document.documentElement;
let color='aurora',colorFrame=0,colorTimer=0,colorSequence=0;
try{const saved=localStorage.getItem('subpage-subscription-color'),key=aliases[saved]||saved;if(Object.hasOwn(colors,key)){color=key;if(saved!==key)localStorage.setItem('subpage-subscription-color',key);}}catch{}
function finishColor(){
 cancelAnimationFrame(colorFrame);clearTimeout(colorTimer);colorFrame=0;colorTimer=0;
 root.style.removeProperty('transition');root.classList.remove('subpage-theme-transitioning');
 ambient?.setColor(colors[color]);
}
function applyColor(value,animate=false){
 if(!Object.hasOwn(colors,value))return;
 const previous=color;const sequence=++colorSequence;
 finishColor();color=value;
 const duration=animate&&previous!==value&&!reducedMotion.matches&&!document.hidden&&document.hasFocus()?2000:0;
 root.classList.toggle('subpage-theme-transitioning',!!duration);
 if(duration)root.style.transition='--subpage-accent 2000ms ease-in-out';
 void root.offsetWidth;root.style.setProperty('--subpage-accent',colors[value]);
 const paint=()=>{if(sequence!==colorSequence)return;ambient?.setColor(getComputedStyle(root).getPropertyValue('--subpage-accent').trim());if(duration)colorFrame=requestAnimationFrame(paint);};
 paint();if(duration)colorTimer=setTimeout(finishColor,duration+40);
 else ambient?.setColor(colors[value]);
}
applyColor(color);
window.addEventListener('blur',finishColor);window.addEventListener('pagehide',finishColor);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishColor();});
reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)finishColor();});
window.addEventListener('storage',event=>{if(event.key==='subpage-subscription-color'){const key=aliases[event.newValue]||event.newValue;if(Object.hasOwn(colors,key))applyColor(key,true);refreshPage();}});
// Тот же фон и параметры, что в PublicVisualsComponent Manager.
if (!document.getElementById('subpage-subscription-background')) {
 const host=document.createElement('div');host.id='subpage-subscription-background';host.setAttribute('aria-hidden','true');document.body.prepend(host);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const engine=createAmbient({container:host,color:colors[color],opacity:.24,radiusMax:1.3,speed:.75,linkOpacity:.25,linkWidth:1,grabOpacity:.55,breakpoint:640,maxDpr:1,renderScale:1,maxFps:30,tiltEnabled:false,baseYawDegrees:0,basePitchDegrees:0,gyroControls:false,desktop:{target:100,hardMax:150,linkDistance:200,grabDistance:160},mobile:{target:30,hardMax:40,linkDistance:160,grabDistance:130},clickToAdd:true,clickIgnoreSelector:'header,a,button,input,textarea,select,[role="button"]',autoStart:!reduced.matches});
 ambient=engine;
 const update=()=>{if(reduced.matches||document.hidden)engine.pause();else engine.resume();};
 reduced.addEventListener('change',update);document.addEventListener('visibilitychange',update);
 window.addEventListener('pagehide',()=>{engine.pause();});window.addEventListener('pageshow',update);
}

// Меняем только представление штатного select: React по-прежнему выбирает инструкции.
const osPhone='<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 5h4m-3 14h2"/>';
const osAndroid='<path d="m7 5-2-3m12 3 2-3M5 11a7 7 0 0 1 14 0v7H5Zm3 7v3m8-3v3M2 11v6m20-6v6"/><path d="M9 8h.01M15 8h.01"/>';
const osMonitor='<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8m-4-4v4"/>';
const osIcons={
 ios:osPhone,
 android:osAndroid,
 macos:'<rect x="5" y="3" width="14" height="12" rx="1.5"/><path d="m5 15-3 5h20l-3-5M9 18h6"/>',
 windows:'<path d="m3 5 8-1v7H3Zm10-1 8-1v8h-8ZM3 13h8v7l-8-1Zm10 0h8v8l-8-1Z"/>',
 androidTV:'<rect x="1" y="3" width="22" height="15" rx="2"/><path d="M8 22h8m-4-4v4"/><g transform="translate(6 4) scale(.5)">'+osAndroid+'</g>',
 appleTV:'<rect x="1" y="3" width="22" height="15" rx="2"/><path d="M8 22h8m-4-4v4M5 8h6m-3 0v6m5-6 3 6 3-6"/>',
 linux:'<path d="M8 9V7a4 4 0 0 1 8 0v2l3 8-3 2H8l-3-2Zm0 10-3 2h5m6-2 3 2h-5M10 7h.01M14 7h.01m-4 3 2 2 2-2"/>'
};
const osControls=new Map();
let appDefaultFrame=0;
function refreshDefaultApplication(){
 if(appDefaultFrame)return;
 // Ждём обновления React после выбора ОС; последующие перерисовки не меняют ручной выбор.
 appDefaultFrame=requestAnimationFrame(()=>{
  appDefaultFrame=0;
  for(const [select,state] of osControls){
   if(!select.isConnected||state.appPlatform===select.value)continue;
   const apps=select.closest('.mantine-Card-root')?.querySelector('[class*="appsGrid"]');
   if(!apps)continue;
   if(select.value!=='ios'){state.appPlatform=select.value;continue;}
   const configured=(config.platforms?.ios?.apps||[]).map(app=>String(app.name||'').toLowerCase());
   const rendered=[...apps.querySelectorAll(':scope > button [class*="appName"]')].map(name=>name.textContent.trim().toLowerCase());
   if(JSON.stringify(configured)!==JSON.stringify(rendered))continue;
   state.appPlatform=select.value;
   const incy=[...apps.querySelectorAll(':scope > button')].find(button=>button.querySelector('[class*="appName"]')?.textContent.trim().toLowerCase()==='incy');
   if(incy&&!incy.disabled&&!incy.className.includes('appButtonActive'))incy.click();
  }
 });
}
function refreshOperatingSystems(){
 for(const [select,state] of osControls){
  if(!select.isConnected){state.strip.remove();state.prompt.remove();osControls.delete(select);}
 }
 for(const select of document.querySelectorAll('select.mantine-NativeSelect-input')){
  const options=[...select.options];
  if(!options.some(option=>Object.hasOwn(osIcons,option.value)))continue;
  const host=select.closest('.mantine-NativeSelect-root');if(!host)continue;
  let state=osControls.get(select);
  if(!state){
   const strip=document.createElement('div');strip.className='subpage-os-picker';
   const prompt=document.createElement('span');prompt.className='subpage-device-prompt';host.before(prompt);
   const trigger=document.createElement('button');trigger.type='button';trigger.className='subpage-device-trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
   const icon=document.createElement('span');icon.className='subpage-device-icon';icon.setAttribute('aria-hidden','true');
   const value=document.createElement('span');value.className='subpage-device-value';
   const arrow=document.createElement('span');arrow.className='subpage-device-arrow';arrow.setAttribute('aria-hidden','true');arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' ;trigger.append(icon,value,arrow);
   const panel=document.createElement('div');panel.className='subpage-device-options';panel.setAttribute('role','listbox');panel.id='subpage-device-options-'+osControls.size;panel.hidden=true;trigger.setAttribute('aria-controls',panel.id);
   let closeTimer=0,openTimer=0;
   // Скроллбар включается только у полностью раскрытого списка, которому не хватает места.
   const settle=()=>{clearTimeout(openTimer);if(!panel.classList.contains('is-open'))return;if(parseFloat(getComputedStyle(panel).maxHeight)+.5<parseFloat(panel.style.getPropertyValue('--subpage-device-room'))){openTimer=setTimeout(settle,50);return;}const scrollable=panel.scrollHeight>panel.clientHeight+1;panel.classList.toggle('is-scrollable',scrollable);if(scrollable&&panel.contains(document.activeElement)){const active=document.activeElement,top=active.offsetTop,bottom=top+active.offsetHeight;if(top<panel.scrollTop)panel.scrollTop=top;else if(bottom>panel.scrollTop+panel.clientHeight)panel.scrollTop=bottom-panel.clientHeight;}};
   panel.addEventListener('transitionend',event=>{if(event.target===panel&&event.propertyName==='max-height')settle();});
   const close=(focus=false)=>{clearTimeout(closeTimer);clearTimeout(openTimer);panel.classList.remove('is-open','is-scrollable');panel.inert=true;panel.setAttribute('aria-hidden','true');trigger.setAttribute('aria-expanded','false');if(reducedMotion.matches)panel.hidden=true;else closeTimer=setTimeout(()=>{panel.hidden=true;},280);if(focus)trigger.focus({preventScroll:true});};
   state={strip,prompt,trigger,icon,value,panel,close,signature:'',buttons:[],detected:false,current:''};osControls.set(select,state);
   strip.append(trigger,panel);host.append(strip);host.classList.add('subpage-os-control');host.parentElement?.classList.add('subpage-os-heading');
   const open=()=>{
    clearTimeout(closeTimer);clearTimeout(openTimer);panel.hidden=false;panel.inert=false;panel.classList.remove('is-scrollable');panel.setAttribute('aria-hidden','false');
    const rect=strip.getBoundingClientRect(),viewport=window.visualViewport,viewTop=viewport?.offsetTop||0,viewBottom=viewTop+(viewport?.height||innerHeight),guide=strip.closest('.subpage-portal-guide')?.querySelector(':scope > .mantine-Stack-root'),bounds=guide?.getBoundingClientRect(),top=Math.max(viewTop,bounds?.top||viewTop),bottom=Math.min(viewBottom,bounds?.bottom||viewBottom),below=bottom-rect.bottom-17,above=rect.top-top-17,useAbove=below<Math.min(300,panel.scrollHeight+8)&&above>below;
    panel.classList.toggle('is-above',useAbove);panel.style.setProperty('--subpage-device-room',Math.max(40,Math.min(300,useAbove?above:below))+'px');
    panel.scrollTop=0;void panel.offsetWidth;panel.classList.add('is-open');trigger.setAttribute('aria-expanded','true');(state.buttons.find(b=>b.getAttribute('aria-selected')==='true'&&!b.disabled)||state.buttons.find(b=>!b.disabled))?.focus({preventScroll:true});
    if(reducedMotion.matches||!getComputedStyle(panel).transitionDuration.split(',').some(value=>parseFloat(value)>0))settle();else openTimer=setTimeout(settle,300);
   };
   trigger.addEventListener('click',()=>trigger.getAttribute('aria-expanded')==='true'?close():open());
   select.addEventListener('change',()=>queueMicrotask(refreshOperatingSystems));
   document.addEventListener('pointerdown',event=>{if(!strip.contains(event.target))close();});
   strip.addEventListener('keydown',event=>{
    if(event.key==='Escape'){close(true);event.preventDefault();return;}
    if(event.key==='Tab'){close();return;}
    if(document.activeElement===trigger&&['ArrowDown','ArrowUp'].includes(event.key)){open();event.preventDefault();return;}
    const available=state.buttons.filter(button=>!button.disabled);let index=available.indexOf(document.activeElement);if(index<0)return;
    if(event.key==='ArrowDown')index=(index+1)%available.length;
    else if(event.key==='ArrowUp')index=(index+available.length-1)%available.length;
    else if(event.key==='Home')index=0;else if(event.key==='End')index=available.length-1;else return;
    event.preventDefault();available[index].focus();
   });
  }
  const signature=JSON.stringify(options.map(option=>[option.value,option.label,option.disabled]));
  if(signature!==state.signature){
   state.signature=signature;state.buttons=options.map(option=>{
    const button=document.createElement('button');button.type='button';button.className='subpage-os-button';
    button.setAttribute('role','option');button.setAttribute('aria-label',option.label);button.dataset.platform=option.value;
    button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(osIcons[option.value]||osMonitor)+'</svg>';
    const tip=document.createElement('span');tip.className='subpage-os-label';tip.setAttribute('aria-hidden','true');tip.textContent=option.label;button.append(tip);
    button.addEventListener('click',()=>{
     if(select.disabled||option.disabled)return;
     select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));state.close(true);queueMicrotask(refreshOperatingSystems);
    });return button;
   });state.panel.replaceChildren(...state.buttons);
  }
  if(!state.detected){
   state.detected=true;
   const detected=detectedPlatform(),option=options.find(item=>item.value===detected&&!item.disabled);
   if(option&&!select.disabled&&select.value!==detected){select.value=detected;select.dispatchEvent(new Event('change',{bubbles:true}));}
  }
  for(const [index,button] of state.buttons.entries()){
   const selected=options[index].value===select.value;
   button.setAttribute('aria-selected',String(selected));button.tabIndex=-1;button.disabled=select.disabled||options[index].disabled;
  }
  state.trigger.disabled=select.disabled;
  const selected=options.find(option=>option.value===select.value),value=selected?.label||'';
  if(state.value.textContent!==value)state.value.textContent=value;
  if(state.current!==select.value){state.current=select.value;state.icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(osIcons[select.value]||osMonitor)+'</svg>';}
 }
}
let osRefreshQueued=false;
new MutationObserver(()=>{
 if(osRefreshQueued)return;osRefreshQueued=true;
 queueMicrotask(()=>{osRefreshQueued=false;refreshOperatingSystems();refreshPage();});
}).observe(document.body,{childList:true,subtree:true,characterData:true});
refreshOperatingSystems();

const paletteIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 2a10 10 0 100 20c1.66 0 3-1.34 3-3v-1a2 2 0 012-2h2a3 3 0 003-3 10 10 0 00-10-11z"/><circle cx="7.5" cy="10.5" r="1" fill="currentColor"/><circle cx="10" cy="6.5" r="1" fill="currentColor"/><circle cx="15" cy="6.5" r="1" fill="currentColor"/></svg>';
const flags={
 ru:['0 0 9 6','<path fill="#fff" d="M0 0h9v2H0z"/><path fill="#0039A6" d="M0 2h9v2H0z"/><path fill="#D52B1E" d="M0 4h9v2H0z"/>'],
 en:['0 0 60 30','<path fill="#012169" d="M0 0h60v30H0z"/><path d="m0 0 60 30m0-30L0 30" stroke="#fff" stroke-width="6"/><path d="m0 0 60 30m0-30L0 30" stroke="#C8102E" stroke-width="2"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/>'],
 de:['0 0 5 3','<path fill="#000" d="M0 0h5v1H0z"/><path fill="#D00" d="M0 1h5v1H0z"/><path fill="#FFCE00" d="M0 2h5v1H0z"/>'],
 tr:['0 0 30 20','<path fill="#E30A17" d="M0 0h30v20H0z"/><circle cx="11" cy="10" r="4" fill="#fff"/><circle cx="12" cy="10" r="3.2" fill="#E30A17"/><path fill="#fff" d="m17 6 1 2.6 2.8.2-2.2 1.8.7 2.7-2.3-1.5-2.3 1.5.7-2.7-2.2-1.8 2.8-.2Z"/>'],
 pl:['0 0 8 5','<path fill="#fff" d="M0 0h8v2.5H0z"/><path fill="#DC143C" d="M0 2.5h8V5H0z"/>'],
 fr:['0 0 3 2','<path fill="#002395" d="M0 0h1v2H0z"/><path fill="#fff" d="M1 0h1v2H1z"/><path fill="#ED2939" d="M2 0h1v2H2z"/>'],
 fa:['0 0 9 6','<path fill="#239f40" d="M0 0h9v2H0z"/><path fill="#fff" d="M0 2h9v2H0z"/><path fill="#da0000" d="M0 4h9v2H0z"/><path d="M4.5 2.3v1.4m-.65-1.25a.85.85 0 0 0 .65 1.15.85.85 0 0 0 .65-1.15" fill="none" stroke="#da0000" stroke-width=".22"/>'],
 zh:['0 0 30 20','<path fill="#DE2910" d="M0 0h30v20H0z"/><path fill="#FFDE00" d="m5 3 .9 2.7h2.8L6.4 7.4l.9 2.7L5 8.4l-2.3 1.7.9-2.7L1.3 5.7h2.8Z"/><g fill="#FFDE00"><circle cx="10" cy="2" r=".7"/><circle cx="12" cy="4" r=".7"/><circle cx="12" cy="7" r=".7"/><circle cx="10" cy="9" r=".7"/></g>']
};
const regions={az:'AZ',be:'BY',tk:'TM',uk:'UA',es:'ES',it:'IT',pt:'PT',ja:'JP',ko:'KR',ar:'SA',nl:'NL',cs:'CZ',fi:'FI',sv:'SE',id:'ID',vi:'VN',th:'TH',he:'IL',bn:'BD',hi:'IN',ro:'RO',hu:'HU',el:'GR',bg:'BG',uz:'UZ'};
// Список поддерживаемых языков Subscription Page 8.0.0; порядок задаёт конфиг.
const nativeNames={en:'English',ru:'Русский',zh:'中文',fr:'Français',fa:'فارسی',uz:'Ўзбек',de:'Deutsch',hi:'हिन्दी',tr:'Türkçe',az:'azərbaycan dili',es:'Español',vi:'Tiếng Việt',ja:'日本語',be:'беларуская мова',uk:'Українська',pt:'Português',pl:'Polski',id:'Bahasa Indonesia',tk:'Türkmençe',th:'ไทย'};
const locales=[...new Set((config.locales||[]).filter(value=>Object.hasOwn(nativeNames,value)))];
let themeWheel,languageWheel,pendingLanguage='',pendingLanguageTimer=0;
function currentLanguage(){
 const heading=document.querySelector('.subpage-os-heading > .mantine-Title-root');
 const translations=config.baseTranslations?.installationGuideHeader||{};
 const rendered=locales.filter(lang=>translations[lang]===heading?.textContent?.trim());
 const html=root.lang;let saved='';try{saved=localStorage.getItem('i18nextLng')||'';}catch{}
 if(rendered.length)return rendered.includes(saved)?saved:rendered[0];
 return locales.find(lang=>lang===saved)||locales.find(lang=>lang===html)||locales.find(lang=>lang===html.split('-')[0])||locales[0]||'en';
}
const guideTranslations={
 en:{step:'Step',chooseDevice:'Choose your device',chooseOs:'Choose your device’s operating system',connectionInstructions:'Connection instructions',chooseApp:'Choose an app',chooseAppToInstall:'Choose an app to install'},
 ru:{step:'Шаг',chooseDevice:'Выберите устройство',chooseOs:'Выберите систему вашего устройства',connectionInstructions:'Инструкция по подключению',chooseApp:'Выберите приложение',chooseAppToInstall:'Выберите приложение для установки'},
 zh:{step:'步骤',chooseDevice:'选择设备',chooseOs:'选择设备的操作系统',connectionInstructions:'连接说明',chooseApp:'选择应用',chooseAppToInstall:'选择要安装的应用'},
 fa:{step:'مرحله',chooseDevice:'دستگاه خود را انتخاب کنید',chooseOs:'سیستم‌عامل دستگاه خود را انتخاب کنید',connectionInstructions:'راهنمای اتصال',chooseApp:'یک برنامه را انتخاب کنید',chooseAppToInstall:'برنامه‌ای را برای نصب انتخاب کنید'},
 fr:{step:'Étape',chooseDevice:'Choisissez votre appareil',chooseOs:'Choisissez le système d’exploitation de votre appareil',connectionInstructions:'Instructions de connexion',chooseApp:'Choisissez une application',chooseAppToInstall:'Choisissez une application à installer'},
 uz:{step:'Bosqich',chooseDevice:'Qurilmangizni tanlang',chooseOs:'Qurilmangizning operatsion tizimini tanlang',connectionInstructions:'Ulanish bo‘yicha ko‘rsatmalar',chooseApp:'Ilovani tanlang',chooseAppToInstall:'O‘rnatish uchun ilovani tanlang'},
 hi:{step:'चरण',chooseDevice:'अपना डिवाइस चुनें',chooseOs:'अपने डिवाइस का ऑपरेटिंग सिस्टम चुनें',connectionInstructions:'कनेक्शन के निर्देश',chooseApp:'ऐप चुनें',chooseAppToInstall:'इंस्टॉल करने के लिए ऐप चुनें'},
 de:{step:'Schritt',chooseDevice:'Gerät auswählen',chooseOs:'Betriebssystem Ihres Geräts auswählen',connectionInstructions:'Verbindungsanleitung',chooseApp:'App auswählen',chooseAppToInstall:'App zur Installation auswählen'},
 tr:{step:'Adım',chooseDevice:'Cihazınızı seçin',chooseOs:'Cihazınızın işletim sistemini seçin',connectionInstructions:'Bağlantı talimatları',chooseApp:'Bir uygulama seçin',chooseAppToInstall:'Yüklenecek bir uygulama seçin'},
 az:{step:'Addım',chooseDevice:'Cihazınızı seçin',chooseOs:'Cihazınızın əməliyyat sistemini seçin',connectionInstructions:'Bağlantı təlimatları',chooseApp:'Tətbiq seçin',chooseAppToInstall:'Quraşdırmaq üçün tətbiq seçin'},
 vi:{step:'Bước',chooseDevice:'Chọn thiết bị của bạn',chooseOs:'Chọn hệ điều hành của thiết bị',connectionInstructions:'Hướng dẫn kết nối',chooseApp:'Chọn ứng dụng',chooseAppToInstall:'Chọn ứng dụng để cài đặt'},
 es:{step:'Paso',chooseDevice:'Elige tu dispositivo',chooseOs:'Elige el sistema operativo de tu dispositivo',connectionInstructions:'Instrucciones de conexión',chooseApp:'Elige una aplicación',chooseAppToInstall:'Elige una aplicación para instalar'},
 ja:{step:'ステップ',chooseDevice:'デバイスを選択',chooseOs:'お使いのデバイスのOSを選択',connectionInstructions:'接続手順',chooseApp:'アプリを選択',chooseAppToInstall:'インストールするアプリを選択'},
 pt:{step:'Etapa',chooseDevice:'Escolha seu dispositivo',chooseOs:'Escolha o sistema operacional do seu dispositivo',connectionInstructions:'Instruções de conexão',chooseApp:'Escolha um aplicativo',chooseAppToInstall:'Escolha um aplicativo para instalar'},
 pl:{step:'Krok',chooseDevice:'Wybierz swoje urządzenie',chooseOs:'Wybierz system operacyjny swojego urządzenia',connectionInstructions:'Instrukcje połączenia',chooseApp:'Wybierz aplikację',chooseAppToInstall:'Wybierz aplikację do zainstalowania'},
 id:{step:'Langkah',chooseDevice:'Pilih perangkat Anda',chooseOs:'Pilih sistem operasi perangkat Anda',connectionInstructions:'Petunjuk koneksi',chooseApp:'Pilih aplikasi',chooseAppToInstall:'Pilih aplikasi untuk dipasang'},
 tk:{step:'Ädim',chooseDevice:'Enjamyňyzy saýlaň',chooseOs:'Enjamyňyzyň operasiýa ulgamyny saýlaň',connectionInstructions:'Birikme boýunça görkezmeler',chooseApp:'Programmanyň birini saýlaň',chooseAppToInstall:'Gurmak üçin programmany saýlaň'},
 th:{step:'ขั้นตอนที่',chooseDevice:'เลือกอุปกรณ์ของคุณ',chooseOs:'เลือกระบบปฏิบัติการของอุปกรณ์',connectionInstructions:'คำแนะนำการเชื่อมต่อ',chooseApp:'เลือกแอป',chooseAppToInstall:'เลือกแอปที่จะติดตั้ง'}
};
function guideText(key){const language=currentLanguage().split(/[-_]/)[0].toLowerCase();return guideTranslations[language]?.[key]||guideTranslations.en[key];}
function label(ru,en){return currentLanguage().split('-')[0]==='ru'?ru:en;}
function nativeLanguageTrigger(){return document.querySelector('.tabler-icon-language')?.closest('button');}
function nativeLanguageMenu(){const trigger=nativeLanguageTrigger();return trigger?.id?[...document.querySelectorAll('.mantine-Menu-dropdown')].find(item=>item.getAttribute('aria-labelledby')===trigger.id):null;}
function refreshLanguageMenu(){
 const menu=nativeLanguageMenu();if(!menu)return;
 menu.classList.add('subpage-native-language-menu');
 if(!pendingLanguage)return;
 const index=locales.indexOf(pendingLanguage),items=menu.querySelectorAll('[data-menu-item],[role="menuitem"]'),item=items[index];
 if(!item||item.disabled)return;
 // Вызывает реальный обработчик React; язык не подменяется атрибутом или localStorage.
 pendingLanguage='';clearTimeout(pendingLanguageTimer);item.click();
}
function selectLanguage(value){
 if(!locales.includes(value))return;
 const trigger=nativeLanguageTrigger();if(!trigger)return;
 pendingLanguage=value;clearTimeout(pendingLanguageTimer);
 pendingLanguageTimer=setTimeout(()=>{pendingLanguage='';if(nativeLanguageMenu())trigger.click();refreshPage();},1500);
 if(!nativeLanguageMenu())trigger.click();refreshLanguageMenu();
}
function languageName(value){return nativeNames[value]||value;}
function languageIcon(value){
 const base=value.split(/[-_]/)[0],flag=flags[base];
 if(flag)return '<span class="subpage-flag" aria-hidden="true"><svg viewBox="'+flag[0]+'">'+flag[1]+'</svg></span>';
 const region=regions[base];const span=document.createElement('span');span.className=region?'subpage-flag subpage-flag-emoji':'subpage-language-code';span.setAttribute('aria-hidden','true');span.textContent=region?[...region].map(c=>String.fromCodePoint(127397+c.charCodeAt(0))).join(''):base.toUpperCase();return span.outerHTML;
}
function createWheel(kind,choices,current,choose){
 const host=document.createElement('div');host.className='subpage-preference-wheel subpage-'+kind+'-wheel';
 const menu=document.createElement('div');menu.className='subpage-wheel-menu';menu.id='subpage-'+kind+'-choices';host.append(menu);
 let rows=[],open=false,moving=false,sequence=0,timer=0,frame=0;
 const buttons=()=>[...menu.querySelectorAll('button')];
 const reorder=value=>{rows=[...rows.filter(row=>row.key===value),...rows.filter(row=>row.key!==value)];for(const [index,row] of rows.entries())if(menu.children[index]!==row.button)menu.insertBefore(row.button,menu.children[index]||null);};
 const sync=()=>{for(const [index,row] of rows.entries()){const selected=row.key===current();row.button.setAttribute('aria-pressed',String(selected));row.button.tabIndex=open||index===0?0:-1;if(index===0){row.button.setAttribute('aria-expanded',String(open));row.button.setAttribute('aria-controls',menu.id);}else{row.button.removeAttribute('aria-expanded');row.button.removeAttribute('aria-controls');}}};
 function clear(){++sequence;clearTimeout(timer);cancelAnimationFrame(frame);moving=false;menu.classList.remove('subpage-wheel-moving');menu.querySelectorAll('.subpage-wheel-copy').forEach(item=>item.remove());for(const button of buttons()){button.style.removeProperty('transform');button.style.removeProperty('transition');}menu.scrollTop=0;}
 function close(focus=false){clear();open=false;host.classList.remove('open');reorder(current());sync();if(focus)buttons()[0]?.focus({preventScroll:true});}
 function show(){for(const wheel of [themeWheel,languageWheel])if(wheel?.host!==host)wheel?.close();open=true;const height=buttons()[0]?.offsetHeight||40;menu.style.setProperty('--subpage-wheel-room',Math.max(height,Math.min(rows.length*height+2,(visualViewport?.height||innerHeight)-menu.getBoundingClientRect().top-8))+'px');host.classList.add('open');sync();}
 function select(key){
  if(moving||kind==='theme'&&colorTimer)return;if(!open){show();return;}
  const index=rows.findIndex(row=>row.key===key);if(index<1){close();return;}
  const commit=()=>{clear();open=false;host.classList.remove('open');choose(key);reorder(current());sync();buttons()[0]?.focus({preventScroll:true});};
  if(reducedMotion.matches){commit();return;}
  moving=true;menu.classList.add('subpage-wheel-moving');const token=++sequence,height=buttons()[0].offsetHeight,scroll=menu.scrollTop;
  rows.slice(0,index).forEach((row,i)=>{const copy=document.createElement('span');copy.className='subpage-wheel-option subpage-wheel-copy';copy.innerHTML=row.button.innerHTML;copy.setAttribute('aria-hidden','true');copy.style.top=(rows.length+i)*height+'px';menu.append(copy);});
  const items=[...menu.children];for(const item of items)item.style.transition='transform 460ms cubic-bezier(.33,1,.68,1)';
  frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{if(token!==sequence)return;for(const item of items)item.style.transform='translateY('+(-index*height+scroll)+'px)';timer=setTimeout(()=>{if(token!==sequence)return;host.classList.remove('open');timer=setTimeout(()=>{if(token===sequence)commit();},390);},520);});});
 }
 rows=choices.map(choice=>{const button=document.createElement('button');button.type='button';button.className='subpage-wheel-option';button.dataset[kind==='theme'?'subpageColor':'subpageLanguage']=choice.key;button.setAttribute('aria-label',choice.label());button.title=choice.label();button.innerHTML=choice.icon;button.addEventListener('click',()=>select(choice.key));menu.append(button);return {...choice,button};});
 host.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}if(event.key==='Tab'){close();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();if(moving)return;if(!open)show();
  const nodes=buttons(),index=nodes.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?nodes.length-1:(index+(event.key==='ArrowUp'?-1:1)+nodes.length)%nodes.length;nodes[next]?.focus();
 });
 document.addEventListener('pointerdown',event=>{if(!host.contains(event.target))close();});
 window.addEventListener('resize',()=>close());window.addEventListener('blur',()=>close());
 const update=()=>{if(!moving)reorder(current());for(const row of rows){const name=row.label();if(row.button.getAttribute('aria-label')!==name){row.button.setAttribute('aria-label',name);row.button.title=name;}}sync();};
 update();return {host,close,update};
}
function refreshPage(){
 refreshLanguageMenu();
 refreshDefaultApplication();
 for(const button of document.querySelectorAll('[class*="appsGrid"]>button')){
  const name=button.querySelector('[class*="appName"]')?.textContent.trim().toLowerCase();
  if(name==='happ'||name==='incy')button.dataset.subpageApp=name;
  else delete button.dataset.subpageApp;
 }
 const recommendation=label('Рекомендовано','Recommended');
 for(const badge of document.querySelectorAll('[class*="featuredBadge"]')){
  if(badge.textContent!=='★')badge.textContent='★';
  badge.setAttribute('role','img');badge.setAttribute('aria-label',recommendation);
 }
 const header=document.querySelector('.header-wrapper');
 const group=header?.querySelector('.mantine-Container-root > .mantine-Group-root');
 if(group){
  group.firstElementChild?.classList.add('subpage-header-brand');
  const actions=group.lastElementChild;
  if(actions&&actions!==group.firstElementChild){
   actions.classList.add('subpage-header-actions');
   const native=nativeLanguageTrigger();
   if(native&&locales.length){
    native.classList.add('subpage-native-language');native.tabIndex=-1;native.setAttribute('aria-hidden','true');
    if(!languageWheel)languageWheel=createWheel('language',locales.map(key=>({key,label:()=>languageName(key),icon:languageIcon(key)})),currentLanguage,selectLanguage);
    if(languageWheel.host.parentElement!==actions)actions.append(languageWheel.host);languageWheel.update();
   }
   if(!themeWheel)themeWheel=createWheel('theme',themes.map(([key,hex,ru,en])=>({key,label:()=>label(ru,en),icon:'<span class="subpage-theme-color" style="color:'+hex+'">'+paletteIcon+'</span>'})),()=>color,key=>{applyColor(key,true);try{localStorage.setItem('subpage-subscription-color',key);}catch{}});
   if(themeWheel.host.parentElement!==actions)actions.append(themeWheel.host);themeWheel.update();
  }
 }
 for(const state of osControls.values()){
  const stepWord=guideText('step');
  const text=guideText('chooseDevice');
  if(state.prompt.dataset.label!==text){
   state.prompt.dataset.label=text;
   const copy=document.createElement('span');copy.className='subpage-device-copy';
   const strong=document.createElement('strong');strong.className='subpage-device-choice';strong.textContent=text;
   const description=document.createElement('span');description.className='subpage-step-description';description.textContent=guideText('chooseOs');copy.append(strong,description);
   const icon=document.createElement('span');icon.className='subpage-setup-icon';icon.setAttribute('aria-hidden','true');
   icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+osMonitor+'</svg>';
   state.prompt.replaceChildren(icon,copy);
  }
  state.prompt.querySelector('.subpage-device-choice').setAttribute('data-subpage-step',stepWord+' 1');
  state.trigger.setAttribute('aria-label',text+': '+state.value.textContent);state.panel.setAttribute('aria-label',text);
  const card=state.strip.closest('.mantine-Card-root');if(!card)continue;
  const stack=card.querySelector(':scope > .mantine-Stack-root');
  if(stack){
   let heading=card.querySelector(':scope > .subpage-guide-heading')||stack.querySelector(':scope > .subpage-guide-heading');
   if(!heading){
    heading=document.createElement('div');heading.className='subpage-portal-heading subpage-guide-heading';
    const title=document.createElement('h2'),icon=document.createElement('span'),copy=document.createElement('span');
    icon.className='subpage-portal-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3h12l4 4v14H4Zm12 0v5h4M8 12h8M8 16h6"/></svg>';
    copy.className='subpage-guide-title-copy';title.append(icon,copy);heading.append(title);
   }
   // Переносим только собственную шапку: выбор ОС и инструкции остаются под управлением React.
   if(heading.parentElement!==card)card.prepend(heading);
   const title=guideText('connectionInstructions'),copy=heading.querySelector('.subpage-guide-title-copy');if(copy.textContent!==title)copy.textContent=title;
  }
  const apps=card.querySelector('[class*="appsGrid"]');
  let appStep=card.querySelector('.subpage-app-step');
  if(apps){
   if(!appStep){
    appStep=document.createElement('div');appStep.className='subpage-app-step';
    const icon=document.createElement('span');icon.className='subpage-setup-icon';icon.setAttribute('aria-hidden','true');
    icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
    const copy=document.createElement('span');copy.className='subpage-app-copy';
    const title=document.createElement('strong');title.className='subpage-app-choice';
    const description=document.createElement('span');description.className='subpage-step-description';copy.append(title,description);appStep.append(icon,copy);
   }
   if(apps.previousElementSibling!==appStep)apps.before(appStep);
   const title=appStep.querySelector('.subpage-app-choice'),text=guideText('chooseApp');
   if(title.textContent!==text)title.textContent=text;title.setAttribute('data-subpage-step',stepWord+' 2');
   const description=appStep.querySelector('.subpage-step-description'),copy=guideText('chooseAppToInstall');if(description.textContent!==copy)description.textContent=copy;
  }else appStep?.remove();
  // Уже назначенные профили получают новую краткую подпись без изменения пользовательских инструкций.
  for(const description of card.querySelectorAll('.mantine-Text-root')){
   if(!description.childElementCount&&['Нажмите кнопку ниже — приложение откроется, и подписка добавится автоматически.','Нажмите кнопку ниже — приложение INCY откроется, и подписка добавится автоматически!','Нажмите кнопку ниже, чтобы добавить подписку','Нажмите кнопку ниже, чтобы автоматически добавить подписку.'].includes(description.textContent.trim()))description.textContent='Нажмите кнопку ниже для добавления подписки.';
  }
  const steps=card.querySelectorAll('.mantine-Card-root h6,.mantine-Accordion-control .mantine-Text-root,.mantine-Timeline-itemTitle,[class*="stepBlock"] > .mantine-Group-root > .mantine-Text-root');
  steps.forEach((step,index)=>step.setAttribute('data-subpage-step',`${stepWord} ${index+(apps?3:2)}`));
 }
}
refreshPage();
initializeQr(config,currentLanguage);
return currentLanguage;
}
