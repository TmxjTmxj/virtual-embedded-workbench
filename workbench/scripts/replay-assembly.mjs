import { readFile,writeFile } from 'node:fs/promises';
import { replayAssemblyJournal } from '../src/assembly-journal.mjs';

const [projectFile,journalFile,outputFile]=process.argv.slice(2);
if(!projectFile||!journalFile||!outputFile) {
  console.error('用法：node scripts/replay-assembly.mjs <工程.json> <装配日志.json> <输出工程.json>');
  process.exitCode=2;
} else {
  try {
    const [project,journal]=await Promise.all([projectFile,journalFile].map(async path=>JSON.parse(await readFile(path,'utf8'))));
    const result=replayAssemblyJournal(project,journal);
    await writeFile(outputFile,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    console.log('已回放 '+journal.steps.length+' 步装配。');
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
