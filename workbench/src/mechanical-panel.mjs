import {Vector3} from 'three';
import {assemblyBoard,decodeMesh,emptyMechanical,eulerOrientation,isStandardMate,mateHasTravel,mateTypes,measuredJointDrive,normalizeMechanical,originDatum,
  poseAngles,removeMechanicalBody,solveMechanical,worldDatum} from './mechanical-assembly.mjs';
import {importMesh,newShape} from './mechanical-import.mjs';
import {defaultMount,nextPartMount} from './free-assembly.mjs';
import {partModel} from './parts.mjs';

const coordinates=(prefix,unit)=>['X','Y','Z'].map(axis=>'<label>'+axis+' <input type="number" step="any" required data-'+prefix+
  '="'+axis+'" aria-label="'+(unit??prefix)+' '+axis+'"></label>').join('');
const directions={'y+':[0,1,0],'y-':[0,-1,0],'x+':[1,0,0],'x-':[-1,0,0],'z+':[0,0,1],'z-':[0,0,-1]};
const side=(key,name)=>`
  <fieldset class="mate-reference" data-mate-reference="${key}">
    <legend>${name}基准</legend>
    <div class="mate-pick"><select data-mate-body="${key}" aria-label="${name}零件"></select>
      <button type="button" data-mate-pick="${key}" aria-pressed="false" aria-label="在 3D 选择${name}基准">拾取</button>
      <button type="button" data-mate-focus="${key}" aria-label="定位${name}">定位</button></div>
    <output data-datum-label>等待选择</output>
    <details data-datum-coordinates><summary>局部坐标</summary>
      <div class="mate-fields-3">${coordinates('point',name+'基准 mm')}</div>
      <label>轴向<select data-mate-direction aria-label="${name}基准轴向">
        <option value="y+">+Y</option><option value="y-">−Y</option><option value="x+">+X</option>
        <option value="x-">−X</option><option value="z+">+Z</option><option value="z-">−Z</option>
        <option value="surface">当前拾取方向</option></select></label>
    </details>
  </fieldset>`;

export function setupMechanicalPanel(host,actions) {
  host.innerHTML=`
    <div class="mate-panel-heading"><h3>机械装配</h3><button type="button" data-mate-new>新建配合</button></div>
    <div class="mate-tools">
      <details><summary>加入机械零件</summary>
        <label>形状<select data-shape><option value="plate">安装板</option><option value="shaft">圆轴</option>
          <option value="sleeve">套筒</option><option value="block">方块</option></select></label>
        <div class="mate-fields-3" data-shape-dimensions>${coordinates('size','尺寸 mm')}</div>
        <button type="button" data-add-shape>加入零件</button>
      </details>
      <details><summary>导入 STEP / STL / OBJ</summary>
        <div class="mate-import-settings"><label>向上轴<select data-import-up><option value="z">Z</option><option value="y">Y</option></select></label>
          <label>等比缩放<input data-import-scale type="number" min=".0001" max="1000" step="any" value="1"></label></div>
        <input data-import-mesh type="file" accept=".step,.stp,.stl,.obj" aria-label="导入机械模型">
      </details>
    </div>
    <p class="mate-feedback" role="status" data-mate-feedback></p>
    <section class="mate-body-controls" aria-label="零件与自由度">
      <label>查看零件<select data-body-selected></select></label>
      <div class="mate-body-state"><output data-body-state></output>
        <button type="button" data-body-focus>定位</button>
        <button type="button" data-body-ground>固定</button>
        <button type="button" data-body-isolate aria-pressed="false">隔离</button>
        <button type="button" data-body-copy>复制</button>
        <button type="button" data-related-mates aria-pressed="false">查看配合</button></div>
      <output data-body-drive hidden></output>
      <details class="mate-transform" data-body-transform hidden><summary>自由位置与姿态</summary>
        <form data-body-form><small>位置 · mm</small><div class="mate-fields-3">${coordinates('mount','位置 mm')}</div>
          <small>旋转 · °</small><div class="mate-fields-3">${coordinates('euler','旋转 °')}</div>
          <div class="mate-buttons"><button type="submit">应用位姿</button>
            <button type="button" data-remove-model>移除零件</button></div>
        </form>
      </details>
    </section>
    <section class="mate-list" aria-label="配合列表"><output data-mate-count></output><div data-mate-list></div></section>
    <form class="mate-editor" data-mate-form hidden>
      <label>配合类型<select data-mate-type>
        <optgroup label="标准配合">${['plane','distance','parallel','concentric'].map(type=>'<option value="'+type+'">'+mateTypes[type]+'</option>').join('')}</optgroup>
        <optgroup label="机械配合">${['rigid','hinge','slider'].map(type=>'<option value="'+type+'">'+mateTypes[type]+'</option>').join('')}</optgroup>
      </select></label>
      <p class="mate-selection-guide" data-mate-prompt role="status"></p>
      ${side('a','基准件')}${side('b','从动件')}
      <div class="mate-buttons">
        <button type="button" data-mate-swap>交换基准</button>
        <button type="button" data-mate-isolate aria-pressed="false">隔离两件</button>
      </div>
      <div class="mate-fields-2" data-mate-dimensions><label data-offset-field><span data-offset-name>轴向偏移 mm</span><input type="number" data-mate-offset min="-400" max="400" step="any" required></label>
        <label data-twist-field>轴向对正角 °<input type="number" data-mate-twist min="-180" max="180" step="any" required></label></div>
      <div class="mate-options">
        <label class="mate-inline"><input type="checkbox" data-mate-flip>反向对齐</label>
        <label class="mate-inline"><input type="checkbox" data-mate-preview checked>实时预览</label>
      </div>
      <output class="mate-reference-measure" data-mate-measure hidden></output>
      <div data-mate-range hidden><label data-servo-label>驱动源<select data-mate-servo></select></label>
        <label class="mate-inline" data-servo-direction hidden><input type="checkbox" data-servo-reverse>舵机驱动反向</label>
        <div class="mate-fields-3"><label><span data-limit-min>最小</span><input type="number" data-mate-min step="any"></label>
          <label><span data-limit-max>最大</span><input type="number" data-mate-max step="any"></label>
          <label><span data-limit-drive>试动</span><input type="number" data-mate-drive step="any"></label></div>
        <input aria-label="拖动试配合" data-mate-scrub type="range" step="any">
      </div>
      <p class="mate-validation" data-mate-validation role="status"></p>
      <div class="mate-buttons"><button type="submit" data-mate-save class="primary">应用配合</button>
        <button type="submit" data-mate-continue>应用并继续</button>
        <button data-mate-stop type="button">取消</button>
        <button data-mate-suppress type="button" hidden>停用</button>
        <button data-mate-remove type="button" hidden>移除配合</button></div>
    </form>`;

  const find=selector=>host.querySelector(selector);
  const get=key=>find('[data-'+key+']');
  const form=get('mate-form'),bodyPicker=get('body-selected'),feedback=get('mate-feedback'),list=get('mate-list');
  const refs=Object.fromEntries(['a','b'].map(key=>[key,find('[data-mate-reference="'+key+'"]')]));
  const editorValue=key=>get('mate-'+key).valueAsNumber;
  const writeVector=(container,attr,vector)=>[...container.querySelectorAll('[data-'+attr+']')].forEach((field,i)=>field.value=vector[i]);
  const readVector=(container,attr)=>[...container.querySelectorAll('[data-'+attr+']')].map(field=>field.valueAsNumber);
  const option=(name,value,selected)=>new Option(name,value,false,value===selected);
  const shapeDefaults={plate:[65,2,40],shaft:[5,16,5],sleeve:[14,10,5],block:[18,14,18]};
  let project,board,readOnly=false,sceneAvailable=false,editing,selecting,poses,lookup=new Map(),importing=false,lastFrame;
  const references={a:originDatum,b:originDatum};
  let related=false,isolation, editingVisibility=false;
  let lastParts,lastState,lastReadOnly,lastPoseBody;
  const state=()=>project?.mechanical??emptyMechanical;
  const apply=next=>{
    const error=actions.commit(next);
    if(error)feedback.textContent=error;
    return !error;
  };
  const activeChild=id=>state().mates.find(mate=>mate.child===id&&!mate.suppressed);
  function readDrive() {
    const link=activeChild(bodyPicker.value);
    const value=link?.servo&&lastFrame?.actuators?.find(item=>item.id===link.servo);
    const output=get('body-drive');
    output.hidden=!link?.servo;
    const angle=link&&measuredJointDrive(link,lastFrame?.actuators);
    const text=angle===undefined?'驱动源未收到有效 PWM':'舵机驱动 '+angle.toFixed(1)+'° · '+value.pulseUs.toFixed(0)+' µs';
    if(output.value!==text)output.value=text;
  }
  const surface=(key,datum)=>{
    const field=refs[key].querySelector('[data-mate-direction]');
    const exact=Object.entries(directions).find(([,n])=>n.every((v,i)=>v===datum.normal[i]));
    const actual=datum.point.map(n=>Number(n.toFixed(4)));
    writeVector(refs[key],'point',actual);
    references[key]=datum;
    field.value=datum.feature?'surface':exact?.[0]??'surface';
    field.querySelector('[value=surface]').disabled=!datum.feature&&Boolean(exact);
  };
  const readDatum=key=>{
    const selected=refs[key].querySelector('[data-mate-direction]').value;
    const datum=references[key];
    return {point:readVector(refs[key],'point'),normal:directions[selected]??datum.normal,
      ...(datum.feature?{feature:datum.feature,...(datum.radius?{radius:datum.radius}:{})}:{})};
  };
  const refPicker=key=>refs[key].querySelector('[data-mate-body]');
  function updateIsolation(next) {
    isolation=next;
    get('body-isolate').setAttribute('aria-pressed',String(next==='body'));
    get('mate-isolate').setAttribute('aria-pressed',String(next==='pair'));
    get('body-isolate').textContent=next==='body'?'显示全部':'隔离';
    get('mate-isolate').textContent=next==='pair'?'显示全部':'隔离两件';
    actions.isolate?.(next==='body'?[bodyPicker.value]:next==='pair'?[refPicker('a').value,refPicker('b').value].filter(Boolean):undefined);
  }
  const stopPick=()=>{
    selecting=undefined;
    host.querySelectorAll('[data-mate-pick]').forEach(button=>button.setAttribute('aria-pressed','false'));
    actions.pickMode(false);
  };
  function startPick(key) {
    if(!sceneAvailable)return;
    selecting=key;
    host.querySelectorAll('[data-mate-pick]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.matePick===key)));
    actions.pickMode({side:key,axis:get('mate-type').value==='concentric'});
    preview();
  }
  const stopEdit=()=>{
    editing=undefined;form.hidden=true;
    host.classList.remove('mate-active');
    if(isolation==='pair')updateIsolation(undefined);
    stopPick();actions.preview([],undefined);
  };
  function bodyState() {
    if(!project?.breadboard||!lookup.size)return;
    const id=bodyPicker.value,link=activeChild(id),fixed=state().ground.includes(id);
    const dof=poses.dofs.get(id)??6;
    const standard=link&&isStandardMate(link.type);
    const selectedPose=poses.get(id);
    const position=selectedPose?[selectedPose.x,selectedPose.y,selectedPose.z].map(n=>Number(n.toFixed(2))).join(' / '):'—';
    get('body-state').textContent=(fixed?'已固定':standard?'标准配合':link?mateTypes[link.type]+'配合':'浮动')+' · '+dof+' 自由度 · '+position+' mm';
    const control=get('body-ground');
    control.textContent=fixed?'设为浮动':'固定';
    control.disabled=Boolean(link)||!id;
    const model=state().models.find(item=>item.id===id);
    const mount=id===assemblyBoard?project.boardMount??defaultMount:model?.mount??project.parts.find(item=>item.id===id)?.mount;
    get('body-transform').hidden=!mount;
    get('remove-model').hidden=!model;
    get('body-focus').disabled=!sceneAvailable;
    get('body-isolate').disabled=!sceneAvailable;
    get('body-copy').disabled=readOnly||id===assemblyBoard;
    if(mount) {
      const fields=get('body-form');
      if(lastPoseBody!==id||!fields.matches(':focus-within')) {
        const {x,y,z}=mount;
        writeVector(host,'mount',[x,y,z]);
        writeVector(host,'euler',poseAngles(mount));
      }
      fields.querySelectorAll('input,button[type=submit]').forEach(input=>input.disabled=dof===0||Boolean(link&&!standard));
    }
    lastPoseBody=id;
    readDrive();
  }
  function renderList() {
    const id=bodyPicker.value;
    const visible=state().mates.filter(mate=>!related||mate.parent===id||mate.child===id);
    get('mate-count').textContent=visible.length?visible.length+' 条'+(related?'相关':'')+'配合':related?'所选零件暂无配合':'';
    list.replaceChildren(...visible.map(mate=>{
      const button=document.createElement('button'),summary=document.createElement('strong'),path=document.createElement('span');
      button.type='button';button.dataset.mateId=mate.id;
      button.disabled=readOnly;
      button.setAttribute('aria-pressed',String(editing===mate.id));
      summary.textContent=mateTypes[mate.type]+'配合'+(mate.suppressed?' · 已停用':'');
      path.textContent=lookup.get(mate.parent)+' → '+lookup.get(mate.child);
      button.append(summary,path);
      button.onclick=()=>openEditor(mate);
      return button;
    }));
  }
  function proposed() {
    const type=get('mate-type').value,servo=get('mate-servo').value;
    const original=state().mates.find(mate=>mate.id===editing);
    return {id:editing,type,parent:refPicker('a').value,child:refPicker('b').value,a:readDatum('a'),b:readDatum('b'),
      offset:type==='distance'||!isStandardMate(type)?editorValue('offset'):0,
      twist:isStandardMate(type)?0:editorValue('twist'),flip:get('mate-flip').checked,suppressed:original?.suppressed??false,
      ...(mateHasTravel(type)?{min:editorValue('min'),max:editorValue('max'),drive:editorValue('drive')}:{}),
      ...(type==='hinge'&&servo?{servo,servoReverse:get('servo-reverse').checked}:{})};
  }
  const withMate=mate=>({...state(),mates:state().mates.some(item=>item.id===mate.id)?
    state().mates.map(item=>item.id===mate.id?mate:item):[...state().mates,mate]});
  function preview() {
    if(!editing||form.hidden)return;
    const entry=proposed(),unit=entry.type==='hinge'?' °':' mm';
    const range=get('mate-range');
    const standard=isStandardMate(entry.type);
    range.hidden=!mateHasTravel(entry.type);
    get('twist-field').hidden=standard;
    get('offset-field').hidden=standard&&entry.type!=='distance';
    get('mate-dimensions').hidden=standard&&entry.type!=='distance';
    get('offset-name').textContent=entry.type==='distance'?'有符号距离 mm':'轴向偏移 mm';
    get('mate-swap').disabled=!standard||!entry.parent||!entry.child;
    get('mate-isolate').disabled=!sceneAvailable||!entry.parent||!entry.child;
    get('mate-prompt').textContent=selecting?(selecting==='a'?'在视口选择基准件':'在视口选择从动件')+
      (entry.type==='concentric'?'的圆柱面':'的平面')+'。按住 Alt 可选择后方零件。':'可重新拾取，或展开局部坐标。';
    get('servo-label').hidden=entry.type!=='hinge';
    get('servo-direction').hidden=entry.type!=='hinge'||!entry.servo;
    for(const [key,label] of [['min','最小'],['max','最大'],['drive','试动']])get('limit-'+key).textContent=label+unit;
    const scrub=get('mate-scrub');
    if(Number.isFinite(entry.min)&&Number.isFinite(entry.max)&&entry.min<=entry.max) {
      scrub.min=entry.min;scrub.max=entry.max;scrub.value=entry.drive;
    }
    for(const [key,id] of [['a',entry.parent],['b',entry.child]]) {
      const reference=references[key],text=reference.feature==='axis'?'圆柱轴'+(reference.radius?' · Ø'+(reference.radius*2).toFixed(2)+' mm':''):
        reference.feature==='plane'?'已选平面':'局部基准';
      refs[key].querySelector('[data-datum-label]').textContent=id?text:'等待选择';
      refs[key].querySelector('[data-mate-focus]').disabled=!sceneAvailable||!id;
    }
    let solved,error;
    try {
      if(!entry.parent||!entry.child)throw new Error('请选择两个配合基准。');
      const candidate=normalizeMechanical(withMate(entry),project.parts);
      if(!entry.suppressed)solved=solveMechanical(candidate,project.boardMount??defaultMount,project.parts,lastFrame?.actuators);
    } catch(issue) {error=issue.message;}
    get('mate-save').disabled=get('mate-continue').disabled=Boolean(error)||readOnly;
    get('mate-validation').textContent=error??(entry.suppressed?'已停用':'预估剩余 '+solved.dofs.get(entry.child)+' 自由度');
    get('mate-validation').classList.toggle('invalid',Boolean(error&&entry.parent&&entry.child));
    const live=editingVisibility&&!selecting&&get('mate-preview').checked?solved:undefined;
    const displayed=live??poses,datums=[];
    for(const [key,id,datum,color] of [['a',entry.parent,entry.a,0x4ba5ef],['b',entry.child,entry.b,0xf2ad47]]) {
      if(displayed.has(id)&&datum.point.every(Number.isFinite))datums.push({id,...worldDatum(datum,displayed.get(id)),color,visual:references[key].visual});
    }
    const measure=get('mate-measure');
    measure.hidden=datums.length!==2||!standard;
    if(!measure.hidden) {
      const [a,b]=datums,axisA=new Vector3(...a.normal),axisB=new Vector3(...b.normal);
      const angle=axisA.angleTo(axisB)*180/Math.PI;
      const separation=new Vector3(...b.point).sub(new Vector3(...a.point));
      const along=separation.dot(axisA),cross=axisA.clone().cross(axisB);
      const axisGap=cross.lengthSq()>1e-7?
        Math.abs(separation.dot(cross.normalize())):separation.addScaledVector(axisA,-along).length();
      const distance=entry.type==='concentric'?'轴线间距 '+axisGap.toFixed(3):'法向间距 '+along.toFixed(3);
      measure.value=(live?'预览':'当前')+' · '+distance+' mm · 夹角 '+angle.toFixed(1)+'°';
    }
    if(editingVisibility)actions.preview(datums,live);
  }
  let flipEdited=false;
  function openEditor(saved,carry) {
    if(readOnly||lookup.size<2)return;
    stopPick();
    editing=saved?.id??crypto.randomUUID();
    const parent=saved?.parent??carry?.parent;
    const child=saved?.child;
    for(const [key,id,datum] of [['a',parent,saved?.a??carry?.a??originDatum],['b',child,saved?.b??originDatum]]) {
      const picker=refPicker(key);
      picker.replaceChildren(option('选择零件','',id??''),...[...lookup].map(([body,label])=>option(label,body,id)));
      surface(key,datum);
      refs[key].querySelector('[data-datum-coordinates]').open=false;
      refs[key].querySelector('[data-mate-pick]').disabled=!sceneAvailable;
    }
    const servos=project.parts.filter(part=>part.kind==='rcServo');
    get('mate-servo').replaceChildren(option('手动试动','',saved?.servo??''),...servos.map(item=>option(lookup.get(item.id),item.id,saved?.servo)));
    get('mate-type').value=saved?.type??carry?.type??'plane';
    get('servo-reverse').checked=saved?.servoReverse??false;
    for(const [key,initial] of Object.entries({offset:0,twist:0,min:-90,max:90,drive:0}))get('mate-'+key).value=saved?.[key]??carry?.[key]??initial;
    get('mate-flip').checked=saved?.flip??carry?.flip??(get('mate-type').value==='plane');
    flipEdited=false;
    get('mate-suppress').hidden=get('mate-remove').hidden=!saved;
    get('mate-suppress').textContent=saved?.suppressed?'恢复':'停用';
    form.hidden=false;
    host.classList.add('mate-active');
    for(const details of host.querySelectorAll('.mate-tools details'))details.open=false;
    renderList();
    if(!saved&&sceneAvailable)startPick(carry?'b':'a');
    else preview();
  }
  function report(action) {
    try {feedback.textContent='';action();} catch(error) {feedback.textContent=error.message;}
  }
  const addModel=(name,vertices)=>{
    const id=crypto.randomUUID();
    const bounds=decodeMesh({vertices});
    const {x,y,z}=nextPartMount(board,project.parts);
    const mount={x,y:Math.max(-400,Math.min(400,y-bounds.min[1])),z,orientation:[0,0,0,1]};
    if(apply({...state(),models:[...state().models,{id,name,mount,vertices}]})) {
      bodyPicker.value=id;bodyState();
      actions.fit();
      actions.added?.(id);
    }
  };
  const shape=get('shape');
  const resetSize=()=>{
    writeVector(host,'size',shapeDefaults[shape.value]);
    const shaft=shape.value==='shaft',sleeve=shape.value==='sleeve';
    const labels=shaft?['直径','长度','Z']:sleeve?['外径','长度','内径']:['X','Y','Z'];
    for(const [index,axis] of ['X','Y','Z'].entries()) {
      const field=find('[data-size="'+axis+'"]');
      field.parentElement.firstChild.nodeValue=labels[index]+' ';
      field.parentElement.hidden=shaft&&axis==='Z';
    }
  };
  resetSize();shape.onchange=resetSize;
  get('add-shape').onclick=()=>report(()=>addModel(shape.selectedOptions[0].textContent,newShape(shape.value,readVector(host,'size'))));
  const fileControl=get('import-mesh');
  fileControl.onchange=async()=>{
    const file=fileControl.files[0];
    fileControl.value='';
    if(!file||importing||readOnly)return;
    const target=project;
    importing=true;fileControl.disabled=true;
    feedback.textContent='正在读取 '+file.name+'…';
    try {
      const vertices=await importMesh(file,get('import-scale').valueAsNumber,get('import-up').value);
      if(project!==target||readOnly)return;
      feedback.textContent='';
      addModel(file.name.replace(/\.[^.]+$/,'').slice(0,80)||'机械零件',vertices);
    } catch(error) {if(project===target)feedback.textContent=error.message;}
    finally {importing=false;fileControl.disabled=readOnly;}
  };
  bodyPicker.onchange=()=>{
    bodyState();actions.selected?.(bodyPicker.value);
    if(related)renderList();
    if(isolation==='body')updateIsolation('body');
  };
  get('body-focus').onclick=()=>actions.focus(bodyPicker.value);
  get('body-copy').onclick=()=>report(()=>{
    const id=bodyPicker.value,model=state().models.find(item=>item.id===id);
    if(model)addModel(model.name.slice(0,76)+' 副本',model.vertices);
    else actions.duplicate?.(id);
  });
  get('body-isolate').onclick=()=>updateIsolation(isolation==='body'?undefined:'body');
  get('related-mates').onclick=()=>{
    related=!related;
    get('related-mates').setAttribute('aria-pressed',String(related));
    get('related-mates').textContent=related?'全部配合':'查看配合';
    renderList();
  };
  get('body-ground').onclick=()=>report(()=>{
    const id=bodyPicker.value,ground=state().ground;
    apply({...state(),ground:ground.includes(id)?ground.filter(item=>item!==id):[...ground,id]});
  });
  get('body-form').onsubmit=event=>{
    event.preventDefault();
    report(()=>{
      const [x,y,z]=readVector(host,'mount'),euler=readVector(host,'euler');
      const mount={x,y,z,euler,orientation:eulerOrientation(...euler)};
      const id=bodyPicker.value;
      if(state().models.some(model=>model.id===id)) {
        apply({...state(),models:state().models.map(model=>model.id===id?{...model,mount}:model)});
      } else {
        const error=actions.move(id,mount);
        if(error)feedback.textContent=error;
      }
    });
  };
  get('remove-model').onclick=()=>report(()=>apply(removeMechanicalBody(state(),bodyPicker.value)));
  get('mate-new').onclick=()=>{
    if(isolation)updateIsolation(undefined);
    openEditor();
  };
  get('mate-stop').onclick=()=>{stopEdit();renderList();};
  get('mate-isolate').onclick=()=>updateIsolation(isolation==='pair'?undefined:'pair');
  get('mate-swap').onclick=()=>{
    const a=refPicker('a'),b=refPicker('b'),savedA={...readDatum('a'),visual:references.a.visual},
      savedB={...readDatum('b'),visual:references.b.visual};
    [a.value,b.value]=[b.value,a.value];
    surface('a',savedB);
    surface('b',savedA);
    if(get('mate-type').value==='distance'&&!get('mate-flip').checked)get('mate-offset').value=-editorValue('offset');
    stopPick();preview();
  };
  get('mate-suppress').onclick=()=>report(()=>{
    const current=state().mates.find(mate=>mate.id===editing);
    if(current&&apply(withMate({...current,suppressed:!current.suppressed})))openEditor(state().mates.find(mate=>mate.id===current.id));
  });
  get('mate-remove').onclick=()=>report(()=>{
    if(apply({...state(),mates:state().mates.filter(mate=>mate.id!==editing)})){stopEdit();renderList();}
  });
  form.onsubmit=event=>{
    event.preventDefault();
    report(()=>{
      const mate=proposed();
      if(apply(withMate(mate))) {
        if(event.submitter===get('mate-continue')) {
          if(isolation)updateIsolation(undefined);
          openEditor(undefined,{...mate,a:{...mate.a,visual:references.a.visual}});
        } else {stopEdit();renderList();}
      }
    });
  };
  form.oninput=event=>{
    if(event.target===get('mate-flip'))flipEdited=true;
    if(event.target===get('mate-type')&&!flipEdited)get('mate-flip').checked=event.target.value==='plane';
    if(event.target===get('mate-scrub'))get('mate-drive').value=event.target.value;
    if(event.target===get('mate-type')&&get('mate-type').value==='slider'&&editorValue('min')===-90&&editorValue('max')===90) {
      get('mate-min').value=0;get('mate-max').value=20;get('mate-drive').value=0;
    }
    for(const key of ['a','b']) {
      if(event.target===refPicker(key)) {
        surface(key,originDatum);
        if(selecting===key&&refPicker(key).value) {
          if(key==='a'&&!refPicker('b').value)startPick('b');
          else stopPick();
        }
        if(isolation==='pair')updateIsolation('pair');
      } else if(event.target.matches('[data-point],[data-mate-direction]')&&refs[key].contains(event.target)) {
        references[key]={normal:references[key].normal};
      }
    }
    if(event.target===get('mate-type')&&selecting)startPick(selecting);
    preview();
  };
  for(const key of ['a','b']) {
    refs[key].querySelector('[data-mate-pick]').onclick=()=>{
      if(selecting===key) {stopPick();preview();}
      else startPick(key);
    };
    refs[key].querySelector('[data-mate-focus]').onclick=()=>actions.focus(refPicker(key).value);
  }
  return {
    sync(next,model,{historical=false,scene=false}={}) {
      if(next!==project) {
        stopEdit();updateIsolation(undefined);related=false;
        get('related-mates').setAttribute('aria-pressed','false');
        get('related-mates').textContent='查看配合';
        feedback.textContent='';lastParts=lastState=lastFrame=lastPoseBody=undefined;
      }
      project=next;board=model;sceneAvailable=scene;readOnly=historical;
      host.classList.toggle('mate-readonly',readOnly);
      if(!board.breadboard.unmounted)return;
      poses=board.poses??solveMechanical(emptyMechanical,next.boardMount??defaultMount,next.parts);
      if(lastParts===next.parts&&lastState===state()&&lastReadOnly===readOnly) {bodyState();return;}
      if(editing&&lastState?.mates.some(item=>item.id===editing)&&!state().mates.some(item=>item.id===editing))stopEdit();
      lastParts=next.parts;lastState=state();lastReadOnly=readOnly;
      lookup=new Map([[assemblyBoard,'U1 · '+board.shortName],...next.parts.map((part,index)=>
        [part.id,(index+1)+' · '+partModel(part).label]),...state().models.map(model=>[model.id,model.name])]);
      const selected=bodyPicker.value;
      bodyPicker.replaceChildren(...[...lookup].map(([id,label])=>option(label,id,selected)));
      get('mate-new').disabled=readOnly||lookup.size<2;
      fileControl.disabled=importing||readOnly;
      renderList();bodyState();preview();
    },
    chooseBody(id) {
      if(!lookup.has(id))return;
      bodyPicker.value=id;
      bodyState();
      if(related)renderList();
    },
    chooseMate(id) {
      const mate=state().mates.find(item=>item.id===id);
      if(mate)openEditor(mate);
    },
    createMate() {get('mate-new').click();},
    acceptDatum(datum) {
      if(!selecting||!lookup.has(datum.id))return;
      const key=selecting;
      if(datum.id===refPicker(key==='a'?'b':'a').value) {
        get('mate-validation').textContent='请选择另一个零件。可按住 Alt 选择后方零件。';
        return;
      }
      refPicker(key).value=datum.id;
      surface(key,datum);
      if(key==='a'&&!refPicker('b').value)startPick('b');
      else {stopPick();preview();}
    },
    cancelPick() {
      if(!editingVisibility)return false;
      if(selecting){stopPick();preview();return true;}
      if(editing){stopEdit();renderList();return true;}
      return false;
    },
    read(frame) {lastFrame=frame;if(!host.hidden&&lookup.size)readDrive();},
    visibility(visible) {
      editingVisibility=visible;
      if(!visible){stopPick();actions.preview([],undefined);if(isolation)updateIsolation(undefined);}
      else preview();
    },
  };
}
