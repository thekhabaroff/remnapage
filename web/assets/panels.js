// Сворачиваемые карточки используют кнопки и данные штатной страницы, не меняя DOM React.
function node(tag, className, text) {
 const value=document.createElement(tag);value.className=className;
 if(text!==undefined)value.textContent=text;
 return value;
}

export function collapsibleCard(className, headingIcon, onChange, initiallyExpanded=true) {
 const card=node('section','subpage-portal-card subpage-collapsible-card is-collapsible '+className);
 const heading=node('div','subpage-portal-heading subpage-collapse-heading'),title=node('h2','');
 const toggle=node('button','subpage-card-toggle'),label=node('span','subpage-card-title');toggle.type='button';
 const chevron=node('span','subpage-card-chevron');chevron.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
 toggle.append(headingIcon,label,chevron);title.append(toggle);heading.append(title);
 const collapse=node('div','subpage-card-collapse'),body=node('div','subpage-card-body');
 collapse.id=className+'-body';collapse.append(body);card.append(heading,collapse);
 let transitionTimer=0;
 const finishTransition=()=>{clearTimeout(transitionTimer);card.classList.remove('is-toggling');};
 collapse.addEventListener('transitionrun',event=>{if(event.target===collapse&&event.propertyName==='grid-template-rows')clearTimeout(transitionTimer);});
 collapse.addEventListener('transitionend',event=>{if(event.target===collapse&&event.propertyName==='grid-template-rows')finishTransition();});
 collapse.addEventListener('transitioncancel',event=>{if(event.target===collapse&&event.propertyName==='grid-template-rows')requestAnimationFrame(()=>{if(!collapse.getAnimations().some(animation=>animation.transitionProperty==='grid-template-rows'))finishTransition();});});
 const setExpanded=open=>{
  if(card.isConnected&&card.classList.contains('is-expanded')!==open&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
   clearTimeout(transitionTimer);card.classList.add('is-toggling');transitionTimer=setTimeout(finishTransition,300);
  }
  toggle.setAttribute('aria-expanded',String(open));card.classList.toggle('is-expanded',open);body.inert=!open;
 };
 toggle.setAttribute('aria-controls',collapse.id);setExpanded(initiallyExpanded);
 toggle.dataset.focus=className+'-toggle';
 toggle.addEventListener('click',()=>{
  if(toggle.disabled)return;
  const open=toggle.getAttribute('aria-expanded')!=='true';setExpanded(open);onChange(open);
 });
 return {card,heading,toggle,body,setExpanded,setTitle(text){if(label.textContent!==text)label.textContent=text;},setCollapsible(enabled){
  if(toggle.disabled===!enabled)return;toggle.disabled=!enabled;card.classList.toggle('is-collapsible',enabled);
  if(!enabled)setExpanded(true);onChange();
 }};
}

// Меню использует оформление выбора ОС; отдельный слой не обрезается карточкой ключей.
function protocolPicker(icon,onSelect){
 const element=node('span','subpage-key-filter'),trigger=node('button','subpage-device-trigger subpage-key-protocol-filter'),value=node('span','subpage-device-value'),arrow=node('span','subpage-device-arrow');
 trigger.type='button';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');arrow.append(icon('chevron'));trigger.append(value,arrow);element.append(trigger);
 const menu=node('div','subpage-device-options subpage-key-protocol-options');menu.id='subpage-key-protocol-options';menu.setAttribute('role','listbox');menu.hidden=true;menu.inert=true;trigger.setAttribute('aria-controls',menu.id);document.body.append(menu);
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');let buttons=[],signature='',selected='',closeTimer=0,openTimer=0,opensAbove=false;
 const isOpen=()=>trigger.getAttribute('aria-expanded')==='true';
 const anchorObserver=new ResizeObserver(()=>{if(isOpen())position();});
 function revealActive(){
  const active=document.activeElement;if(!menu.contains(active))return;
  const top=active.offsetTop,bottom=top+active.offsetHeight;
  if(top<menu.scrollTop)menu.scrollTop=top;else if(bottom>menu.scrollTop+menu.clientHeight)menu.scrollTop=bottom-menu.clientHeight;
 }
 function settle(){if(!isOpen())return;if(Math.abs(parseFloat(getComputedStyle(menu).maxHeight)-parseFloat(menu.style.getPropertyValue('--subpage-device-room')))>1){openTimer=setTimeout(settle,50);return;}menu.classList.toggle('is-scrollable',menu.scrollHeight>menu.clientHeight+1);revealActive();}
 function close(focus=false){
  if(!isOpen())return;anchorObserver.disconnect();clearTimeout(closeTimer);clearTimeout(openTimer);menu.classList.remove('is-open','is-scrollable');menu.inert=true;menu.setAttribute('aria-hidden','true');trigger.setAttribute('aria-expanded','false');
  if(reduced.matches)menu.hidden=true;else closeTimer=setTimeout(()=>{menu.hidden=true;},280);
  if(focus)trigger.focus({preventScroll:true});
 }
 function position(initial=false){
  const rect=trigger.getBoundingClientRect(),viewport=window.visualViewport,top=viewport?.offsetTop||0,left=viewport?.offsetLeft||0,width=viewport?.width||innerWidth,height=viewport?.height||innerHeight;
  if(rect.bottom<=top||rect.top>=top+height||trigger.closest('[inert]')){close();return;}
  const below=top+height-rect.bottom-13,above=rect.top-top-13;
  if(initial)opensAbove=below<Math.min(300,buttons.length*40+10)&&above>below;
  const room=Math.max(0,Math.min(300,opensAbove?above:below)),menuWidth=Math.min(Math.max(168,rect.width),width-16);
  menu.style.width=menuWidth+'px';menu.style.left=Math.max(left+8,Math.min(rect.right-menuWidth,left+width-menuWidth-8))+'px';menu.style.top=opensAbove?'auto':rect.bottom+5+'px';menu.style.bottom=opensAbove?innerHeight-rect.top+5+'px':'auto';menu.style.setProperty('--subpage-device-room',room+'px');
 }
 function open(){
  if(!buttons.length||trigger.closest('[inert]'))return;
  clearTimeout(closeTimer);clearTimeout(openTimer);menu.hidden=false;menu.inert=false;menu.setAttribute('aria-hidden','false');menu.classList.remove('is-scrollable');position(true);
  menu.scrollTop=0;void menu.offsetWidth;menu.classList.add('is-open');trigger.setAttribute('aria-expanded','true');(buttons.find(button=>button.dataset.value===selected)||buttons[0]).focus({preventScroll:true});
  anchorObserver.observe(trigger.closest('.subpage-keys-card')||element);
  if(reduced.matches)settle();else openTimer=setTimeout(settle,300);
 }
 function sync(){
  for(const button of buttons)button.setAttribute('aria-selected',String(button.dataset.value===selected));
  const label=buttons.find(button=>button.dataset.value===selected)?.textContent||'';if(value.textContent!==label)value.textContent=label;trigger.dataset.value=selected;
 }
 trigger.addEventListener('click',()=>isOpen()?close():open());
 function keydown(event){
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}
  if(event.key==='Tab'){if(menu.contains(document.activeElement))trigger.focus({preventScroll:true});close();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();
  if(!isOpen()){open();return;}
  const current=buttons.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(current+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length;
  buttons[next]?.focus({preventScroll:true});revealActive();
 }
 trigger.addEventListener('keydown',keydown);menu.addEventListener('keydown',keydown);
 document.addEventListener('pointerdown',event=>{if(!element.contains(event.target)&&!menu.contains(event.target))close();});
 document.addEventListener('scroll',event=>{if(isOpen()&&!menu.contains(event.target))position();},true);
 window.addEventListener('resize',()=>close());window.visualViewport?.addEventListener('resize',()=>close());window.addEventListener('blur',()=>close());window.addEventListener('pagehide',()=>close());
 return {element,close,update(protocols,current,title,allLabel){
  const nextSignature=JSON.stringify([protocols,title,allLabel]);selected=current;trigger.title=title;trigger.setAttribute('aria-label',title);menu.setAttribute('aria-label',title);
  if(signature!==nextSignature){signature=nextSignature;close();buttons=['',...protocols].map(protocol=>{
   const button=node('button','subpage-os-button subpage-protocol-option',protocol||allLabel);button.type='button';button.tabIndex=-1;button.dataset.value=protocol;button.setAttribute('role','option');
   button.addEventListener('click',()=>{selected=protocol;sync();close(true);onSelect(protocol);});return button;
  });menu.replaceChildren(...buttons);}
  sync();
 }};
}

export function connectionKeysCard(getLanguage,onChange,headingIcon,{countryName,hostLabel,icon,onAvailability,initiallyExpanded=false,expandedCountries=[],onCountriesChange=()=>{}}) {
 const panel=collapsibleCard('subpage-keys-card',headingIcon,onChange,initiallyExpanded),list=node('ul','subpage-portal-list subpage-key-list');
 panel.card.hidden=true;
 let sources=[],rows=[],groups=[],signature='',selectedProtocol='',sortDirection=0;const expanded=new Set(expandedCountries);
 let modalObserver=null;
 const text=(ru,en)=>getLanguage()==='ru'?ru:en;
 const toolbar=node('div','subpage-host-legend subpage-key-toolbar'),sort=node('button','subpage-sort subpage-sort-name'),sortLabel=node('span','');sort.type='button';sort.append(sortLabel);
 const expansion=node('span','subpage-host-expansion');
 const expansionButtons=[true,false].map(open=>{
  const button=node('button','subpage-expand-all');button.type='button';button.append(icon(open?'plus':'minus'));
  button.addEventListener('click',()=>{
   expanded.clear();if(open)for(const group of groups)expanded.add(group.id);
   syncGroups();onCountriesChange([...expanded]);onChange();
  });expansion.append(button);return button;
 });
 const picker=protocolPicker(icon,protocol=>{
  selectedProtocol=protocol;expanded.clear();
  if(protocol)for(const group of groups)if(group.items.some(entry=>entry.shortProtocol===protocol))expanded.add(group.id);
  syncGroups();onCountriesChange([...expanded]);
  applyView();list.scrollTop=0;
 });
 toolbar.append(sort,expansion,picker.element);panel.body.append(toolbar,list);
 panel.toggle.addEventListener('click',()=>{if(!panel.card.classList.contains('is-expanded'))picker.close();});
 function syncGroups(){
  for(const group of groups){const open=expanded.has(group.id);group.element.classList.toggle('is-open',open);group.toggle.setAttribute('aria-expanded',String(open));group.wrap.inert=!open;}
 }
 function renderControls(){
  sortLabel.textContent=text('Сервер','Server');
  sort.querySelector('.subpage-portal-icon')?.remove();sort.append(icon(sortDirection===1?'sortDesc':'sortAsc'));
  sort.dataset.direction=sortDirection===0?'none':sortDirection===1?'asc':'desc';
  sort.title=sortLabel.textContent+text(': сортировать ',': sort ')+(sortDirection===1?text('по убыванию','descending'):text('по возрастанию','ascending'));
  sort.setAttribute('aria-label',sort.title);
  expansionButtons.forEach((button,index)=>{button.title=index?text('Свернуть все','Collapse all'):text('Развернуть все','Expand all');button.setAttribute('aria-label',button.title);});
  const protocols=[...new Set(rows.map(row=>row.shortProtocol))];
  if(!protocols.includes(selectedProtocol))selectedProtocol='';
  picker.update(protocols,selectedProtocol,text('Протокол','Protocol'),text('Все протоколы','All protocols'));
 }
 function applyView(){
  for(const group of groups){let count=0;
   for(const entry of group.items){entry.row.hidden=!!selectedProtocol&&entry.shortProtocol!==selectedProtocol;if(!entry.row.hidden)count++;}
   group.element.hidden=count===0;group.count.textContent=String(count);
  }
  const collator=new Intl.Collator(getLanguage(),{numeric:true,sensitivity:'base'});
  const ordered=sortDirection?[...groups].sort((a,b)=>sortDirection*collator.compare(a.name,b.name)):groups;
  if(list.children.length!==ordered.length||ordered.some((group,index)=>list.children[index]!==group.element))list.replaceChildren(...ordered.map(group=>group.element));
  onChange();
 }
 sort.addEventListener('click',()=>{sortDirection=sortDirection===1?-1:1;renderControls();applyView();});
 function render(){
  panel.setTitle(text('Ключи подключения','Connection keys'));
  const nativeRows=[...document.querySelectorAll('main .mantine-Card-root [class*="keyBox"]')]
   .filter(row=>row.querySelector('[class*="keyName"]')&&row.querySelectorAll('button').length===2);
  for(const row of nativeRows)row.closest('.mantine-Card-root').classList.add('subpage-native-keys');
  const names=nativeRows.map(row=>row.querySelector('[class*="keyName"]').textContent.trim());
  const nextSignature=JSON.stringify([getLanguage(),names]);
  const available=nativeRows.length>0;
  if(!available)picker.close();
  if(panel.card.hidden===available){panel.card.hidden=!available;onAvailability(available);onChange();}
  if(nextSignature!==signature||nativeRows.length!==sources.length||nativeRows.some((row,index)=>row!==sources[index])){
   signature=nextSignature;
   const scroll=list.scrollTop,labels=new Map();
   for(const label of window.subpageThemeBoot?.connectionKeys||[]){if(!labels.has(label.name))labels.set(label.name,[]);labels.get(label.name).push(label.protocol);}
   sources=nativeRows;
   rows=sources.map(source=>{
    const row=node('li','subpage-key-row'),name=node('span','subpage-key-name'),actions=node('span','subpage-key-actions');
    const buttons=[...source.querySelectorAll('button')].map((original,index)=>{
     const button=node('button','subpage-key-action');button.type='button';button.dataset.keyAction=index?'qr':'copy';
     // Сохраняем штатное копирование, обработку ошибок и локальную генерацию QR.
     button.addEventListener('click',()=>{
      if(!original.isConnected)return;
      if(index){
       modalObserver?.disconnect();let seen=false;
       const observer=new MutationObserver(()=>{
        if(document.querySelector('[role="dialog"]'))seen=true;
        else if(seen){observer.disconnect();if(button.isConnected)button.focus({preventScroll:true});}
       });
       modalObserver=observer;observer.observe(document.body,{childList:true,subtree:true});
       setTimeout(()=>{if(!seen)observer.disconnect();},5000);
      }
      original.click();
     });
     if(index)button.setAttribute('aria-haspopup','dialog');actions.append(button);
     return {button,original};
    });
    const fullName=source.querySelector('[class*="keyName"]').textContent.trim(),protocol=labels.get(fullName)?.shift()||'';
    row.append(name,actions);return {row,name,buttons,source,fullName,protocol};
   });
   const countryGroups=new Map(),regions=new Intl.DisplayNames([getLanguage()],{type:'region'});
   for(const item of rows){const country=countryName(item.fullName),groupId=country.code||country.name.replace(/\s+\d+\s*$/,'');
    if(!countryGroups.has(groupId))countryGroups.set(groupId,{id:groupId,code:country.code,name:country.code?regions.of(country.code.toUpperCase()):groupId,items:[]});
    countryGroups.get(groupId).items.push(item);
   }
   groups=[...countryGroups.values()];
   for(const [index,group] of groups.entries()){
    const item=node('li','subpage-country-group subpage-key-group'),toggle=node('button','subpage-country-toggle subpage-host-row');toggle.type='button';item.dataset.group=group.id;
    const label=hostLabel(group.name,group.code),count=node('span','subpage-country-count',String(group.items.length));label.append(count,icon('chevron'));toggle.append(label);
    const wrap=node('div','subpage-country-collapse'),inner=node('div','subpage-country-inner'),children=node('ul','subpage-country-hosts subpage-key-protocols');
    wrap.id='subpage-key-country-'+index;toggle.setAttribute('aria-controls',wrap.id);
    Object.assign(group,{element:item,toggle,wrap,count});
    toggle.addEventListener('click',()=>{
     const open=!expanded.has(group.id);expanded.clear();
     if(open)expanded.add(group.id);syncGroups();onCountriesChange([...expanded]);onChange();
    });
    const counts=new Map(),versions=new Map();
    for(const entry of group.items){
     const parts=entry.protocol.split(' · ');
     entry.shortProtocol=parts[0]==='Hysteria2'?'Hysteria 2':parts[0]==='Shadowsocks'?'ShadowSocks':parts[0]==='Trojan'?(parts[1]==='WebSocket'?'Trojan WebSocket':'Trojan'):parts[1]==='XHTTP'?'xHTTP':parts[1]||parts[0]||countryName(entry.fullName).name;
     counts.set(entry.shortProtocol,(counts.get(entry.shortProtocol)||0)+1);
    }
    for(const entry of group.items){
     const version=(versions.get(entry.shortProtocol)||0)+1;versions.set(entry.shortProtocol,version);
     const repeated=counts.get(entry.shortProtocol)>1,title=entry.shortProtocol+(repeated?' (v'+version+')':'');
     entry.displayName=group.name+': '+title;
     const protocol=node('span','subpage-key-protocol',entry.shortProtocol);protocol.dataset.protocol=entry.shortProtocol;entry.name.append(protocol);
     if(repeated){const badge=node('sup','subpage-key-version','v'+version);badge.dataset.version=String(version);entry.name.append(badge);}
     children.append(entry.row);
    }
    inner.append(children);wrap.append(inner);item.append(toggle,wrap);
   }
   syncGroups();renderControls();applyView();list.scrollTop=scroll;
  }
  for(const item of rows){
   const label=item.displayName||item.fullName;
   item.buttons.forEach(({button,original},index)=>{
    const icon=original.querySelector('svg');
    if(icon&&button.innerHTML!==icon.outerHTML)button.replaceChildren(icon.cloneNode(true));
    const title=(index?text('Показать QR-код: ','Show QR code: '):text('Скопировать ключ: ','Copy key: '))+label;
    if(button.title!==title){button.title=title;button.setAttribute('aria-label',title);}
    button.disabled=original.disabled;
   });
  }
 }
 window.addEventListener('pagehide',()=>modalObserver?.disconnect());
 return {...panel,render,setExpanded(open){if(!open)picker.close();panel.setExpanded(open);}};
}
