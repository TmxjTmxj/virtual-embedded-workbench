const codeToken=/(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|^[ \t]*#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b(?:0x[\da-fA-F]+|\d+(?:\.\d+)?)(?:[uUlLfF]+)?\b|\b(?:if|else|for|while|return|switch|case|break|continue|static|const|constexpr|volatile|struct|class|namespace|true|false|unsigned|void|bool|char|short|int|long|float|double|uint\d+_t|int\d+_t)\b)/gm;

export function setupSourceEditor(textarea) {
  const surface=document.createElement('div');
  surface.className='source-surface';
  const gutter=document.createElement('div');
  gutter.className='source-gutter';
  gutter.setAttribute('aria-hidden','true');
  const layer=document.createElement('pre');
  layer.className='source-highlight';
  layer.setAttribute('aria-hidden','true');
  textarea.before(surface);
  surface.append(gutter,layer,textarea);
  textarea.wrap='off';
  let rendered;
  let line=1;

  function scroll() {
    layer.scrollTop=textarea.scrollTop;
    layer.scrollLeft=textarea.scrollLeft;
    gutter.scrollTop=textarea.scrollTop;
    surface.style.setProperty('--editor-scroll',textarea.scrollTop+'px');
  }

  function activeLine() {
    line=textarea.value.slice(0,textarea.selectionEnd).split('\n').length;
    surface.style.setProperty('--active-line',line-1);
    for(const selected of gutter.querySelectorAll('.active-line'))selected.classList.remove('active-line');
    gutter.children[line-1]?.classList.add('active-line');
  }

  function sync() {
    const source=textarea.value;
    if(source===rendered) return;
    rendered=source;
    const content=document.createDocumentFragment();
    let index=0;
    for(const match of source.matchAll(codeToken)) {
      const token=match[0];
      content.append(source.slice(index,match.index));
      const span=document.createElement('span');
      span.className=token.startsWith('/')?'syntax-comment':token.trimStart().startsWith('#')?'syntax-directive':
        /^['"]/.test(token)?'syntax-string':/^\d/.test(token)?'syntax-number':'syntax-keyword';
      span.textContent=token;
      content.append(span);
      index=match.index+token.length;
    }
    content.append(source.slice(index)+'\n');
    layer.replaceChildren(content);
    gutter.replaceChildren(...source.split('\n').map((_,i)=>Object.assign(document.createElement('div'),{textContent:i+1})));
    activeLine();
    scroll();
  }

  textarea.addEventListener('scroll',scroll);
  textarea.addEventListener('input',sync);
  textarea.addEventListener('keyup',activeLine);
  textarea.addEventListener('click',activeLine);
  textarea.addEventListener('select',activeLine);
  return {sync,setDiagnostics(diagnostics) {
    const errors=new Set(diagnostics.filter(item=>item.severity.includes('error')).map(item=>item.line));
    [...gutter.children].forEach((entry,index)=>entry.classList.toggle('has-error',errors.has(index+1)));
  },goTo(target,column=1) {
    const lines=textarea.value.split('\n');
    if(target<1||target>lines.length)return;
    const offset=lines.slice(0,target-1).reduce((sum,value)=>sum+value.length+1,0);
    const position=offset+Math.max(0,Math.min(lines[target-1].length,column-1));
    textarea.focus();
    textarea.setSelectionRange(position,position);
    textarea.scrollTop=Math.max(0,(target-4)*20);
    activeLine();
    scroll();
  }};
}

export function buildDiagnostics(log) {
  return log.split(/\r?\n/).flatMap(line=>{
    const match=line.match(/:(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.+)/);
    return match?[{line:Number(match[1]),column:Number(match[2]),severity:match[3],message:match[4]}]:[];
  });
}
