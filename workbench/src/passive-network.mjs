const OPEN_G = 1e-9;
const EPSILON = 1e-8;
export const MAX_ANALOG_STEP_US = 50;

function linearSystem(matrix, rhs) {
  const n=rhs.length;
  for(let i=0;i<n;i++) {
    let best=i;
    for(let j=i+1;j<n;j++) if(Math.abs(matrix[j][i])>Math.abs(matrix[best][i])) best=j;
    if(Math.abs(matrix[best][i])<1e-14) throw new Error('外部电路矩阵无法求解。');
    [matrix[i],matrix[best]]=[matrix[best],matrix[i]];
    [rhs[i],rhs[best]]=[rhs[best],rhs[i]];
    for(let j=i+1;j<n;j++) {
      if(!matrix[j][i]) continue;
      const factor=matrix[j][i]/matrix[i][i];
      for(let k=i+1;k<n;k++) matrix[j][k]-=factor*matrix[i][k];
      rhs[j]-=factor*rhs[i];
    }
  }
  for(let i=n-1;i>=0;i--) {
    for(let j=i+1;j<n;j++) rhs[i]-=matrix[i][j]*rhs[j];
    rhs[i]/=matrix[i][i];
  }
  return rhs;
}

function reachable(fixed, links, physicallyConductive) {
  const adjacent=new Map();
  for(const link of links) {
    if(physicallyConductive && !physicallyConductive(link)) continue;
    for(const [a,b] of [[link.a,link.b],[link.b,link.a]]) {
      if(!adjacent.has(a)) adjacent.set(a,[]);
      adjacent.get(a).push(b);
    }
  }
  const queue=[...fixed.keys()];
  const nodes=new Set(queue);
  for(let i=0;i<queue.length;i++) for(const neighbor of adjacent.get(queue[i])??[]) {
    if(!nodes.has(neighbor)) { nodes.add(neighbor);queue.push(neighbor); }
  }
  return nodes;
}

function stampSolve(fixed, links, nodes) {
  const ids=new Map([...nodes].filter(node=>!fixed.has(node)).map((node,i)=>[node,i]));
  const matrix=Array.from({length:ids.size},()=>new Float64Array(ids.size));
  const rhs=new Float64Array(ids.size);
  for(const {a,b,g,offset} of links) {
    if(!nodes.has(a)) continue;
    for(const [p,q,sign] of [[a,b,1],[b,a,-1]]) {
      if(!ids.has(p)) continue;
      const i=ids.get(p);
      matrix[i][i]+=g;
      if(ids.has(q)) matrix[i][ids.get(q)]-=g;
      else rhs[i]+=g*fixed.get(q);
      rhs[i]+=g*offset*sign;
    }
  }
  const solved=linearSystem(matrix,rhs);
  return new Map([...fixed,...[...ids].map(([node,index])=>[node,solved[index]])]);
}

// Each link is oriented a -> b; i = g * (va - vb - offset).
// Capacitors use a backward-Euler companion (g = C / dt, offset = previous V).
export function solveNetwork(fixed, elements, memory=new Map(), seconds=0) {
  const active=new Set();
  let voltages;
  let links;
  for(let iteration=0;iteration<16;iteration++) {
    links=elements.filter(element=>element.a!==element.b).map(element=>{
      const {type,id}=element;
      if(type==='capacitor') {
        return {...element,g:seconds>0?element.farads/seconds:1e6,offset:memory.get(id)??0};
      }
      if(type==='diode') return {...element,g:active.has(id)?1:OPEN_G,offset:active.has(id)?element.forward:0};
      return {...element,g:1/element.ohms,offset:0};
    });
    voltages=stampSolve(fixed,links,reachable(fixed,links));
    let changed=false;
    for(const link of links) if(link.type==='diode' && voltages.has(link.a)) {
      const drop=voltages.get(link.a)-voltages.get(link.b);
      if(active.has(link.id) && drop<link.forward-EPSILON) {active.delete(link.id);changed=true;}
      else if(!active.has(link.id) && drop>link.forward+EPSILON) {active.add(link.id);changed=true;}
    }
    if(changed) continue;
    // Numerical leakage lets a diode string settle. It does not qualify a floating node for measurement.
    const referenced=reachable(fixed,links,link=>link.type!=='diode'||active.has(link.id));
    const readings=new Map([...voltages].filter(([node])=>referenced.has(node)));
    const currents={};
    for(const link of links) {
      const delta=readings.get(link.a)-readings.get(link.b);
      const current=Number.isFinite(delta)?link.g*(delta-link.offset):0;
      currents[link.id]=link.type==='diode'?(active.has(link.id)?Math.max(0,current):0):current;
      if(link.type==='capacitor' && seconds>0 && Number.isFinite(delta)) memory.set(link.id,delta);
    }
    return {voltages:readings,currents};
  }
  throw new Error('二极管模型未收敛。请检查该电路的偏置与回路。');
}
