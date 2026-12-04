import {readFile,writeFile} from 'node:fs/promises';
import {applyProposal} from '../src/project-proposal.mjs';

try {
  const [file,output]=process.argv.slice(2);
  if(!file||!output) throw new Error('用法：node scripts/replay-proposal.mjs <提案包.json> <新工程.json>');
  const {project,proposal,permissions}=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
  const result=await applyProposal(project,proposal,permissions);
  await writeFile(output,JSON.stringify(result.project,null,2)+'\n',{encoding:'utf8',flag:'wx'});
  console.log(JSON.stringify({revision:result.revision,parts:result.project.parts.length,wires:result.project.wires.length}));
} catch(error) {
  console.error(error.message);
  process.exitCode=2;
}
