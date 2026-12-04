import { endpointName } from './circuit.mjs';
import {partModel} from './parts.mjs';

const symbolPaths = {
  resistor:'M-28 0h8l4-7 7 14 7-14 7 14 7-14 5 7h8',
  capacitor:'M-25 0h19m0-12v24m12-24v24m0-12h19',
  button:'M-26 0h12m28 0h12m-28 0 26-12M-14 0h2m24 0h2',
  diode:'M-25 0h13m0-10 21 10-21 10zM9-10v20m0-10h16',
  led:'M-25 0h13m0-10 21 10-21 10zM9-10v20m0-10h16M2-13l7-8m-1 1 2-2m2 11 7-8',
};
const symbolFamily={electrolytic:'capacitor',schottky1n5819:'diode'};
const symbolKind=kind=>kind.toLowerCase().includes('led')?'led':symbolFamily[kind]??kind;

export function connectedNets(netlist) {
  return (netlist?.nets ?? []).filter(net=>net.wires.length || net.terminals.some(terminal=>terminal.id));
}

export function netLabel(net,board,refs) {
  const names=net.terminals.filter(item=>!item.id).map(item=>item.endpoint);
  if(names.includes(board.ground)) return 'GND';
  const supply=names.find(name=>Object.hasOwn(board.supplies??{},name));
  if(supply) return '+'+supply;
  if(!names.length&&board.breadboard?.unmounted) {
    const terminal=net.terminals.find(item=>item.id);
    if(terminal)return (refs?.get(terminal.id)??terminal.component)+'.'+terminal.signal;
  }
  return names.length?'NET_'+names[0]:net.wires.length?'NET_'+endpointName(net.id):endpointName(net.id);
}

export function designators(parts,assigned=new Map()) {
  const prefix={resistor:'R',capacitor:'C',electrolytic:'C',button:'SW',pot:'RV',diode:'D',schottky1n5819:'D',switchSpdt:'SW',switchDip4:'SW'};
  const used=new Set(['U1',...assigned.values()]);
  for(const part of parts) {
    if(assigned.has(part.id))continue;
    const group=part.kind.toLowerCase().includes('led')?'LED':prefix[part.kind]??'U';
    let number=1;
    while(used.has(group+number))number++;
    assigned.set(part.id,group+number);
    used.add(group+number);
  }
  return assigned;
}

const ns='http://www.w3.org/2000/svg';
function svg(tag,attributes={},value) {
  const node=document.createElementNS(ns,tag);
  for(const [name,attribute] of Object.entries(attributes)) node.setAttribute(name,attribute);
  if(value!==undefined) node.textContent=value;
  return node;
}
const text=(x,y,value,attrs)=>svg('text',{x,y,...attrs},value);
const colorSet=['#1478ae','#d07e00','#008269','#9765a9','#bc542c','#526a8b','#a64578','#7b762c'];

function interactive(item,type,id,label,choose) {
  item.dataset[type]=id;
  item.setAttribute('role','button');
  item.setAttribute('tabindex','0');
  item.setAttribute('aria-label',label);
  item.addEventListener('click',()=>choose(type,id));
  item.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' ') { event.preventDefault();choose(type,id); }
  });
  return item;
}

export function renderSchematic(host,{board,project,nets,refs,choose,wiring,connect}) {
  const shown=nets.filter(net=>net.terminals.length&&(net.wires.length||
    net.terminals.length>1&&(!board.connectors||net.terminals.some(terminal=>terminal.id))));
  const netOrder=net=>{
    const label=netLabel(net,board,refs);
    return label.startsWith('+')?0:label==='GND'?3:label.startsWith('NET_A')?2:1;
  };
  shown.sort((left,right)=>netOrder(left)-netOrder(right));
  const namedBoardPorts=shown.map(net=>net.terminals.find(item=>!item.id&&Object.hasOwn(board.supplies,item.endpoint))??
    net.terminals.find(item=>!item.id));
  const unlisted=wiring?Object.keys(board.anchors).filter(pin=>!namedBoardPorts.some(port=>port?.endpoint===pin)):[];
  const boardPins=new Map();
  const portPositions=new Map();
  const pitch=wiring||shown.length>7?24:43;
  const boardSpan=Math.max(wiring?168:260,shown.length*pitch+unlisted.length*19+29);
  const h=Math.max(476,85+Math.max(boardSpan,project.parts.length*76));
  const sheet=svg('svg',{viewBox:'0 0 920 '+h,class:'schematic-sheet','aria-label':'工程原理图'});
  if(wiring&&unlisted.length>36)sheet.style.minHeight=(h*.67)+'px';
  const c=svg('g',{class:'schematic-components'});
  const w=svg('g',{class:'schematic-wires'});
  const ports=svg('g',{class:'schematic-ports'});
  sheet.append(w,c,ports);
  function connectAt(pin,x,y,label) {
    if(!wiring)return;
    const terminal=interactive(svg('g',{class:'schematic-terminal'}),'terminal',pin,'接线端点 '+label,(_,value)=>connect(value));
    terminal.append(svg('circle',{cx:x,cy:y,r:10,class:'terminal-hit'}),svg('circle',{cx:x,cy:y,r:4,class:'terminal-mark'}));
    ports.append(terminal);
  }
  const mcu=interactive(svg('g',{class:'schematic-part'}),'board',board.id,board.name,choose);
  const boardY=Math.max(38,(h-boardSpan)/2-(wiring?0:18));
  mcu.append(svg('rect',{x:70,y:boardY,width:190,height:boardSpan,rx:1}),
    text(70,boardY-12,'U1  '+board.shortName+'  /  '+board.mcu,{class:'symbol-title'}));
  c.append(mcu);
  shown.forEach((net,index)=>{
    const pin=namedBoardPorts[index];
    if(!pin) return;
    const y=boardY+31+index*pitch;
    boardPins.set(net.id,{x:260,y,direction:1});
    mcu.append(text(248,y+4,pin.signal,{'text-anchor':'end',class:'symbol-pin'}));
    connectAt(pin.endpoint,260,y,'U1 '+pin.signal);
  });
  unlisted.forEach((pin,index)=>{
    const y=boardY+26+shown.length*pitch+index*19;
    mcu.append(text(248,y+4,pin,{'text-anchor':'end',class:'symbol-pin'}));
    connectAt(pin,260,y,'U1 '+pin);
  });
  const netByEndpoint=new Map(shown.flatMap(net=>net.terminals.map(terminal=>[terminal.endpoint,net])));
  const inlineParts=project.parts.filter(part=>part.pins.length===2&&symbolPaths[symbolKind(part.kind)]);
  const chainRows=new Map();
  const seen=new Set();
  for(const net of shown) {
    const port=boardPins.get(net.id);
    const supply=net.terminals.some(item=>!item.id&&Object.hasOwn(board.supplies??{},item.endpoint));
    if(!port||supply)continue;
    let current=net;
    for(let column=0;column<3;column++) {
      const part=inlineParts.find(item=>!seen.has(item.id)&&item.pins.some(pin=>netByEndpoint.get(pin)===current));
      if(!part)break;
      const fromIndex=part.pins.findIndex(pin=>netByEndpoint.get(pin)===current);
      chainRows.set(part.id,{x:400+column*107,y:port.y,fromIndex});
      seen.add(part.id);
      current=netByEndpoint.get(part.pins[1-fromIndex]);
      if(!current||boardPins.has(current.id))break;
    }
  }
  let partY=Math.max(32,(h-(project.parts.length-chainRows.size)*76)/2);
  for(const part of project.parts) {
    const kind=symbolKind(part.kind);
    const shape=symbolPaths[kind];
    const model=partModel(part);
    const ref=refs.get(part.id);
    const group=interactive(svg('g',{class:'schematic-part'}),'part',part.id,ref+' '+model.label,choose);
    const at=chainRows.get(part.id);
    if(at) {
      const {x,y,fromIndex}=at;
      portPositions.set(part.pins[fromIndex],{x:x-30,y,direction:-1});
      portPositions.set(part.pins[1-fromIndex],{x:x+30,y,direction:1});
      connectAt(part.pins[fromIndex],x-30,y,ref+'.'+model.pins[fromIndex]);
      connectAt(part.pins[1-fromIndex],x+30,y,ref+'.'+model.pins[1-fromIndex]);
      group.classList.add('inline-symbol');
      group.append(svg('rect',{x:x-33,y:y-20,width:66,height:40,rx:1,class:'symbol-hit'}),
        svg('path',{d:shape,transform:'translate('+x+' '+y+')'+(fromIndex===1?' scale(-1 1)':''),class:'device-glyph'}),
        text(x,y-14,ref,{'text-anchor':'middle',class:'symbol-title'}));
      if(model.unit)group.append(text(x,y+19,part.value+' '+model.unit,{'text-anchor':'middle',class:'symbol-pin'}));
      c.append(group);
      continue;
    }
    const x=683;
    group.append(svg('rect',{x,y:partY,width:204,height:62,rx:1}),
      text(x+12,partY+19,ref+'  '+model.label,{class:'symbol-title'}));
    if(shape) group.append(svg('path',{d:shape,transform:'translate('+(x+165)+' '+(partY+39)+')',class:'device-glyph'}));
    model.pins.forEach((name,index)=>{
      const y=partY+31+index*(26/Math.max(1,model.pins.length-1));
      portPositions.set(part.pins[index],{x,y,direction:-1});
      connectAt(part.pins[index],x,y,ref+'.'+name);
      if(index<4)group.append(text(x+12,y+3,name,{class:'symbol-pin'}));
    });
    c.append(group);
    partY+=76;
  }
  shown.forEach((net,index)=>{
    const contacts=net.terminals.filter(item=>item.id).map(item=>portPositions.get(item.endpoint)).filter(Boolean);
    const start=boardPins.get(net.id);
    const points=start?[start,...contacts]:contacts;
    if(!points.length) return;
    const name=netLabel(net,board,refs);
    const rail=name==='GND'?h-36:name.startsWith('+')?24+index%3*12:undefined;
    const left=Math.min(...points.map(point=>point.x)),right=Math.max(...points.map(point=>point.x));
    const lane=points.length===2&&left!==right?(left+right)/2:285+index*365/Math.max(1,shown.length-1);
    const y1=Math.min(...points.map(point=>point.y)),y2=Math.max(...points.map(point=>point.y));
    const taps=points.map(point=>({...point,exit:point.x+point.direction*(16+index%4*7)}));
    const path=rail===undefined?'M'+lane+' '+y1+'V'+y2+points.map(({x,y})=>'M'+lane+' '+y+'H'+x).join(''):
      'M'+Math.min(...taps.map(point=>point.exit))+' '+rail+'H'+Math.max(...taps.map(point=>point.exit))+
      taps.map(({x,y,exit})=>'M'+x+' '+y+'H'+exit+'V'+rail).join('');
    const group=interactive(svg('g',{class:'schematic-net',style:'--net-color:'+colorSet[index%colorSet.length]}),'net',net.id,name,choose);
    group.append(svg('path',{d:path,class:'wire-stroke'}),svg('path',{d:path,class:'wire-hit'}),
      text(start?270:lane+6,(start?.y??y1)-5,name,{class:'net-label'}));
    if(start)group.append(text(324,start.y-5,'',{class:'net-value','data-net-voltage':net.id}));
    if(rail!==undefined&&taps.length>2)for(const x of new Set(taps.map(point=>point.exit))) {
      group.append(svg('circle',{cx:x,cy:rail,r:2.1,class:'net-junction'}));
    }
    w.append(group);
  });
  host.replaceChildren(sheet);
}

const unoLeft=[
  [null,'PC6 RESET'],['D0','PD0 RXD'],['D1','PD1 TXD'],['D2','PD2 D2'],['D3','PD3 D3'],
  ['D4','PD4 D4'],['5V','VCC'],['GND1','GND'],[null,'PB6 XTAL1'],[null,'PB7 XTAL2'],
  ['D5','PD5 D5'],['D6','PD6 D6'],['D7','PD7 D7'],['D8','PB0 D8'],
];
const unoRight=[
  ['D9','PB1 D9/OC1A'],['D10','PB2 D10'],['D11','PB3 D11/MOSI'],['D12','PB4 D12/MISO'],
  ['D13','PB5 D13/SCK'],[null,'AVCC'],['AREF','AREF'],['GND2','GND'],['A0','PC0 A0'],
  ['A1','PC1 A1'],['A2','PC2 A2'],['A3','PC3 A3'],['A4','PC4 A4/SDA'],['A5','PC5 A5/SCL'],
];

function renderConnectorPinout(host,{board,project,choose,wiring,connect}) {
  const element=(tag,className,content='')=>{
    const item=document.createElement(tag);
    item.className=className;
    item.textContent=content;
    return item;
  };
  const wrapper=element('div','connector-pinout');
  const searchBar=element('div','connector-search');
  const search=element('input','');
  search.type='search';
  search.placeholder='引脚、MCU 管脚或座号';
  search.setAttribute('aria-label','搜索排针端点');
  const occupied=new Set(project.wires.flatMap(({a,b})=>[a,b]));
  const summary=element('small','','');
  summary.setAttribute('role','status');
  searchBar.append(search,summary);
  const groups=element('div','connector-groups');
  const applySearch=[];
  for(const {name,columns,contacts} of board.connectors) {
    const group=element('section','connector-card');
    const heading=element('h3','',name);
    const list=element('div','connector-contacts');
    const entries=contacts.map(({number,endpoint,label,mcu})=>{
      const contact=element(endpoint?'button':'span','connector-contact');
      const isOccupied=occupied.has(endpoint);
      if(endpoint) {
        contact.type='button';
        contact.dataset.pin=endpoint;
        contact.classList.toggle('is-wired',isOccupied);
        const nameplate=[name+'.'+number,label,mcu===label?null:mcu,isOccupied?'已接线':null].filter(Boolean).join(' ');
        contact.setAttribute('aria-label',nameplate);
        contact.title=nameplate;
        contact.onclick=()=>wiring?connect(endpoint):choose('pin',endpoint);
      } else contact.classList.add('unavailable');
      contact.append(element('small','contact-number',String(number)),element('strong','contact-name',label));
      if(mcu&&mcu!==label)contact.append(element('small','contact-mcu',mcu));
      return {contact,query:[name,name+'.'+number,label,mcu].filter(Boolean).join(' ').toLowerCase()};
    });
    const rows=[];
    for(let start=0;start<entries.length;start+=columns) {
      const row=element('div','connector-row');
      const entriesInRow=entries.slice(start,start+columns);
      if(columns===2)row.classList.add('connector-pair');
      row.append(...entriesInRow.map(({contact})=>contact));
      list.append(row);
      rows.push({row,entriesInRow});
    }
    group.append(heading,list);
    groups.append(group);
    applySearch.push(value=>{
      let matches=0;
      for(const {row,entriesInRow} of rows) {
        let rowMatches=0;
        for(const {contact,query} of entriesInRow) {
          const match=query.includes(value);
          contact.classList.toggle('non-matching',!match);
          if(match)rowMatches++;
        }
        row.hidden=rowMatches===0;
        matches+=rowMatches;
      }
      group.hidden=matches===0;
      return matches;
    });
  }
  function filter() {
    const value=search.value.trim().toLowerCase();
    host.dataset.connectorSearch=search.value;
    const count=applySearch.reduce((sum,update)=>sum+update(value),0);
    summary.textContent=value?(count?count+' 个匹配端点':'无匹配端点'):board.pins.length+' 个 GPIO 接点';
  }
  search.value=host.dataset.connectorBoard===board.id?host.dataset.connectorSearch??'':'';
  host.dataset.connectorBoard=board.id;
  search.oninput=filter;
  filter();
  wrapper.append(searchBar,groups);
  host.replaceChildren(wrapper);
}

export function renderPinout(host,{board,nets,refs,choose,...options}) {
  if(board.connectors)return renderConnectorPinout(host,{board,choose,...options});
  const uno=board.render.kind==='uno-r3';
  const names=Object.keys(board.anchors);
  const half=Math.ceil(names.length/2);
  const sides=uno?[unoLeft,unoRight]:[names.slice(0,half),names.slice(half)].map(side=>side.map(name=>[name,name]));
  const height=Math.max(...sides.map(side=>side.length))*25+22;
  const chipTop=80,chipMiddle=chipTop+height/2;
  const sheet=svg('svg',{viewBox:'0 0 740 '+(height+154),class:'pinout-sheet','aria-label':uno?'ATmega328P DIP-28 引脚':'板卡已建模排针'});
  sheet.append(svg('rect',{x:289,y:chipTop,width:162,height,rx:4,class:'chip'}),
    svg('circle',{cx:370,cy:chipTop,r:11,class:'chip-notch'}),
    text(370,chipMiddle,uno?'ATmega328P-PU DIP-28':board.shortName+' 排针',{class:'chip-name','text-anchor':'middle',transform:'rotate(-90 370 '+chipMiddle+')'}));
  sides.forEach((side,column)=>side.forEach(([pin,label],index)=>{
    const y=chipTop+11+index*25;
    const net=nets.find(net=>pin&&net.endpoints.includes(pin));
    const occupied=net?.wires.length>0;
    const fixed=!pin||pin===board.ground||Object.hasOwn(board.supplies,pin)||/^GND/.test(pin);
    const type=fixed?'fixed':occupied?(board.adcPins?.includes(pin)?'analog':'wired'):'free';
    const row=svg('g',{class:'pin-row '+type});
    if(pin) interactive(row,'pin',pin,label,choose);
    row.append(svg('rect',{x:column?451:266,y,width:23,height:16,class:'pin-pad'}),
      text(column?480:260,y+12,label,{'text-anchor':column?'start':'end'}));
    if(occupied) {
      const target=net.terminals.find(item=>item.id);
      row.append(text(column?603:137,y+12,target?refs.get(target.id)+' '+target.signal:netLabel(net,board,refs),
        {'text-anchor':column?'start':'end',class:'pin-target'}));
    }
    sheet.append(row);
  }));
  const legend=svg('g',{class:'pinout-legend'});
  const y=chipTop+height+13;
  const entries=[['已接线 GPIO','#d29614',245],['已接线 ADC','#2b69b0',326],['电源与专用','#aab7c3',410],['可接线','#cbd4df',492]];
  for(const [label,fill,x] of entries)legend.append(svg('rect',{x,y,width:9,height:9,fill}),text(x+14,y+8,label));
  sheet.append(legend);
  host.replaceChildren(sheet);
}
