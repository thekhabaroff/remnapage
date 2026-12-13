/* Встроенная защита первого показа не зависит от отдельного запроса к CDN. */
(() => {
 if(window.subpageThemeBoot)return;
 const root=document.documentElement,style=document.createElement("style");
 style.textContent="html[data-subpage-theme-pending],html[data-subpage-theme-pending] body{background:#000!important;overflow:hidden!important}html[data-subpage-theme-pending] body,html[data-subpage-theme-pending] body *{visibility:hidden!important}html[data-subpage-theme-pending] body *,html[data-subpage-theme-pending] body::before,html[data-subpage-theme-pending] body *::before,html[data-subpage-theme-pending] body *::after{transition:none!important;animation:none!important}html[data-subpage-theme-pending] .animated-background{display:none!important}html[data-subpage-theme-pending] [data-subpage-boot-message],html[data-subpage-theme-pending] [data-subpage-boot-message] *{visibility:visible!important}[data-subpage-boot-message]{position:fixed;inset:0 auto auto 0;width:100vw;height:100vh;height:100dvh;box-sizing:border-box;z-index:2147483647;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:16px;padding:24px;text-align:center;background:#000;color:#abb9c5;font:14px/1.5 system-ui,sans-serif}[data-subpage-boot-message] .subpage-boot-title{margin:0;max-width:480px;color:#e9f0f3;font:600 24px/1.3 system-ui,sans-serif}[data-subpage-boot-message] .subpage-boot-description{margin:0;max-width:420px;font:400 14px/1.6 system-ui,sans-serif}[data-subpage-boot-message] button:hover,[data-subpage-boot-message] button:focus-visible{background:#0c3039;border-color:#00b7d1;outline:none}[data-subpage-boot-message] button{padding:9px 20px;border:1px solid #075e6b;border-radius:6px;background:#071b21;color:#dfe9ec;font:inherit;cursor:pointer}[data-subpage-boot-message] .subpage-boot-spinner{box-sizing:border-box;width:24px;height:24px;border:2px solid #223039;border-top-color:#00b7d1;border-radius:50%;animation:subpage-boot-spin 1s linear infinite!important}@keyframes subpage-boot-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){[data-subpage-boot-message] .subpage-boot-spinner{animation:none!important}}";
 document.head.append(style);root.setAttribute("data-subpage-theme-pending","");
 let timer,messageTimer,observer,message,phase="pending";
 const retryKey="subpage-theme-boot-retry",isActive=()=>phase==="pending"||phase==="initializing";
 const ru=()=>!navigator.language||navigator.language.startsWith("ru");
 const show=(retry=false)=>{
  if(!root.hasAttribute("data-subpage-theme-pending"))return;
  if(!document.body){document.addEventListener("DOMContentLoaded",()=>show(retry),{once:true});return;}
  if(!message){message=document.createElement("div");message.setAttribute("data-subpage-boot-message","");message.setAttribute("role","status");document.body.append(message);}
  message.replaceChildren();
  if(!retry){const spinner=document.createElement("span");spinner.className="subpage-boot-spinner";spinner.setAttribute("aria-hidden","true");message.append(spinner);}
  const text=document.createElement(retry?"h1":"span");text.textContent=retry?(ru()?"Упс, что-то пошло не так":"Oops, something went wrong"):(ru()?"Загрузка страницы…":"Loading page…");if(retry)text.className="subpage-boot-title";message.append(text);
  if(retry){const description=document.createElement("p");description.className="subpage-boot-description";description.textContent=ru()?"Страница подписки сейчас недоступна. Пожалуйста, попробуйте позже.":"The subscription page is currently unavailable. Please try again later.";message.append(description);}
  if(retry){const button=document.createElement("button");button.type="button";button.textContent=ru()?"Повторить":"Retry";button.addEventListener("click",()=>{try{sessionStorage.removeItem(retryKey);}catch{}location.reload();});message.append(button);}
 };
 const fail=()=>{
  if(!isActive())return;clearTimeout(timer);clearTimeout(messageTimer);phase="waiting";observer?.disconnect();
  let retry=false;try{const previous=Number(sessionStorage.getItem(retryKey)||0);retry=Date.now()-previous>60000;if(retry)sessionStorage.setItem(retryKey,String(Date.now()));}catch{}
  if(retry){phase="reloading";show();setTimeout(()=>location.reload(),350);}else show(true);
 };
 const finish=()=>{
  if(!isActive())return;phase="ready";clearTimeout(timer);clearTimeout(messageTimer);observer?.disconnect();
  window.subpageThemeBoot.finished=true;try{sessionStorage.removeItem(retryKey);}catch{}
  document.body?.getBoundingClientRect();message?.remove();root.removeAttribute("data-subpage-theme-pending");style.remove();
 };
 window.subpageThemeBoot={finish,fail,active:isActive,finished:false,begin(){if(!isActive())return false;phase="initializing";clearTimeout(timer);timer=setTimeout(fail,12000);return true;}};
 /* Сохраняем только подписи и типы выданных подключений, без адресов и паролей. */
 const connectionLabels=links=>(Array.isArray(links)?links:[]).filter(link=>typeof link==="string").map(link=>{
  const scheme=link.split(":")[0].toLowerCase(),hash=link.lastIndexOf("#");let name=hash<0?"Unknown":link.slice(hash+1),network="",security="";
  try{name=decodeURIComponent(name);}catch{}
  const protocols={vless:"VLESS",vmess:"VMess",trojan:"Trojan",ss:"Shadowsocks",hysteria2:"Hysteria2",hy2:"Hysteria2",hysteria:"Hysteria",tuic:"TUIC"};
  const networks={tcp:"TCP",raw:"TCP",xhttp:"XHTTP",splithttp:"XHTTP",ws:"WebSocket",grpc:"gRPC",h2:"HTTP/2",http:"HTTP",httpupgrade:"HTTPUpgrade",quic:"QUIC",kcp:"mKCP"};
  try{
   if(scheme==="vmess"){const data=JSON.parse(atob(link.slice(8).split("#")[0]));network=data.net||"tcp";security=data.tls;}
   else if(scheme==="vless"||scheme==="trojan"){const url=new URL(link);network=url.searchParams.get("type")||"tcp";security=url.searchParams.get("security")||(scheme==="trojan"?"tls":"");}
  }catch{}
  return {name,protocol:[protocols[scheme]||"",networks[network]||"",security==="reality"?"Reality":security==="tls"?"TLS":""].filter(Boolean).join(" · ")};
 });
 /* React удаляет служебный элемент после чтения; ключ подписки остаётся только в памяти. */
 const capture=()=>{const encoded=document.querySelector("#sbpg")?.dataset.panel;if(!encoded)return;
  try{const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))),response=data.response||data,key=response.user.shortUuid;if(typeof key==="string"&&key.length>=8&&key.length<=128&&!/[^A-Za-z0-9_-]/.test(key))window.subpageThemeBoot.subscriptionKey=key;window.subpageThemeBoot.connectionKeys=connectionLabels(response.links);}catch{}observer.disconnect();
 };
 observer=new MutationObserver(capture);observer.observe(root,{childList:true,subtree:true});capture();
 const load=async()=>{if(!isActive())return;for(let attempt=0;attempt<3&&isActive();attempt++){
  try{await import("/theme/loader.js"+(attempt?"?subpage_retry="+attempt:""));return;}catch{await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));}
 }fail();};
 timer=setTimeout(fail,45000);messageTimer=setTimeout(()=>show(),600);
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",load,{once:true});else load();
})();
