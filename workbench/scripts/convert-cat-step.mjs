import {readFile,writeFile} from 'node:fs/promises';
import {basename,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const [source,output,converter]=process.argv.slice(2);
if(!source||!output)throw new Error('用法：node scripts/convert-cat-step.mjs <装配.step> <模型.json> [occt-import-js.js]');
const {default:load}=await import(converter?pathToFileURL(resolve(converter)).href:'occt-import-js');
const occt=await load();
const input=await readFile(source);
const model=occt.ReadStepFile(input,{linearUnit:'millimeter',linearDeflectionType:'absolute',linearDeflection:.22,angularDeflection:.35});
if(!model.success||!model.meshes.length)throw new Error('无法转换 STEP。');
const meshes=model.meshes.map(mesh=>({
  name:mesh.name,color:mesh.color,
  position:mesh.attributes.position.array.map(value=>Number(value.toFixed(4))),index:mesh.index.array,
}));
await writeFile(output,JSON.stringify({format:'workbench-cat-cad-v1',source:basename(source),
  sha256:createHash('sha256').update(input).digest('hex'),meshes})+'\n',{encoding:'utf8',flag:'wx'});
