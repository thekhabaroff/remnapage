// Тема применяется только после подтверждения профиля и готовности всех ресурсов.
const marker='<svg xmlns="http://www.w3.org/2000/svg" data-subscription-theme="v1"/>';
const boot=window.subpageThemeBoot;
const cssLinks=[];
let initialized=false;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function retry(action){let error;for(let attempt=0;attempt<3;attempt++){
 if(boot&&!boot.active())throw Error('Inactive boot');
 try{return await action(attempt);}catch(e){error=e;if(attempt<2)await delay(300*(attempt+1));}
}throw error;}
async function stylesheet(path){return retry(attempt=>new Promise((resolve,reject)=>{
 const css=document.createElement('link');css.rel='stylesheet';css.media='print';css.href=path+(attempt?'?subpage_retry='+attempt:'');cssLinks.push(css);
 const complete=error=>{clearTimeout(timer);css.onload=css.onerror=null;if(error){css.remove();reject(error);}else resolve();};
 const timer=setTimeout(()=>complete(Error('Stylesheet timeout')),6500);css.onload=()=>complete();css.onerror=()=>complete(Error('Stylesheet unavailable'));document.head.append(css);
}));}
try {
 const config=await retry(async()=>{const response=await fetch('/assets/.app-config-v2.json',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(6000)});if(!response.ok)throw Error('Config unavailable');const value=await response.json();if(!value||typeof value!=='object'||!value.svgLibrary||typeof value.svgLibrary!=='object')throw Error('Invalid config');return value;});
 if(config.svgLibrary.SubscriptionTheme!==marker){boot?.finish();}
 else {
  // Сбой вложенного ES-модуля восстанавливается одной перезагрузкой, без цикла.
  const [,,theme,portal]=await Promise.all([stylesheet('/theme/theme.css'),stylesheet('/theme/portal.css'),import('./theme.js'),import('./portal.js')]);
  if(!boot||boot.begin()){
   cssLinks.forEach(link=>{if(link.isConnected)link.media='all';});initialized=true;const language=theme.initialize(config),cabinet=portal.initializePortal(language,config);
   const guideReady=new Promise((resolve,reject)=>{
    let timer;const check=()=>{if(document.querySelector('.subpage-header-actions')&&document.querySelector('.subpage-portal-guide')){clearTimeout(timer);observer.disconnect();resolve();}};
    const observer=new MutationObserver(check);observer.observe(document.body,{childList:true,subtree:true});timer=setTimeout(()=>{observer.disconnect();reject(Error('Application not ready'));},8000);check();
   });
   await Promise.all([cabinet?.ready,guideReady]);
   await Promise.race([document.fonts.ready,delay(1200)]);
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   if(!boot||boot.active()){document.documentElement.setAttribute('data-subpage-theme-ready','');boot?.finish();}
  }
 }
} catch {
 console.warn('Повторная загрузка оформления страницы подписки.');boot?.fail();
} finally {
 if(!initialized)cssLinks.forEach(link=>link.remove());
}
