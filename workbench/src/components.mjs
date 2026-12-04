const theme=document.getElementById('preview-theme');
theme.onclick=()=>{
  const dark=document.body.classList.toggle('dark-workbench');
  theme.setAttribute('aria-pressed',String(dark));
  theme.textContent=dark?'浅色主题':'深色主题';
};

const tabs=[...document.querySelectorAll('[role=tab]')];
for(const tab of tabs) {
  tab.onclick=()=>{
    for(const item of tabs) {
      item.setAttribute('aria-selected',String(item===tab));
      item.tabIndex=item===tab?0:-1;
      document.getElementById(item.getAttribute('aria-controls')).hidden=item!==tab;
    }
  };
  tab.onkeydown=event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const target=event.key==='Home'?tabs[0]:event.key==='End'?tabs.at(-1):tabs.find(item=>item!==tab);
    target.click();
    target.focus();
  };
}
const context=document.getElementById('preview-context');
const items=document.getElementById('preview-context-items');
context.onclick=()=>{items.hidden=!items.hidden;context.setAttribute('aria-expanded',String(!items.hidden));};
for(const control of document.querySelectorAll('[data-preview]'))control.onclick=()=>{
  document.getElementById('preview-message').textContent='提示  '+control.dataset.preview;
};
