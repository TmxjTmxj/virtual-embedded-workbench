importScripts('occt-import-js.js');

self.onmessage=async ({data})=>{
  try {
    const occt=await occtimportjs();
    const input=new Uint8Array(data);
    const model=occt.ReadStepFile(input,{linearUnit:'millimeter',linearDeflectionType:'absolute_value',
      linearDeflection:.18,angularDeflection:.45});
    if(!model.success||!model.meshes.length)throw new Error('STEP 文件没有可显示的实体。');
    const triangles=model.meshes.reduce((sum,mesh)=>sum+mesh.index.array.length/3,0);
    if(triangles>24000)throw new Error('STEP 超过 24000 个三角面，请按零件导入或简化模型。');
    const positions=new Float32Array(triangles*9);
    let cursor=0;
    for(const mesh of model.meshes) {
      const points=mesh.attributes.position.array;
      for(const index of mesh.index.array) {
        positions[cursor++]=points[index*3];
        positions[cursor++]=points[index*3+1];
        positions[cursor++]=points[index*3+2];
      }
    }
    self.postMessage({positions},[positions.buffer]);
  } catch(error) {
    self.postMessage({error:error instanceof Error?error.message:'STEP 模型转换失败。'});
  }
};
