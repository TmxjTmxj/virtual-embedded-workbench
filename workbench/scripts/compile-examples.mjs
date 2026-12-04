import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { compile } from './compiler.mjs';

const defaultExamples=['button','thermal','i2cLogger'];
const supported=[...defaultExamples,'thermal-d6','i2cDisplay','spiStorage','servoPosition','nanoDivider','dualBusLogger'];
const names=process.argv.length>2?process.argv.slice(2):defaultExamples;
if (names.some(name=>!supported.includes(name))) throw new Error('Unknown built-in sketch');
const sha = value => createHash('sha256').update(value).digest('hex');
for (const name of names) {
  const base = new URL('../firmware/' + name + '/' + name, import.meta.url).href;
  const source = await readFile(new URL(base + '.ino'), 'utf8');
  const { hex, elf, log } = await compile(source,name==='nanoDivider'?'arduino:avr:nano':undefined);
  const executable = Buffer.from(elf, 'base64');
  await writeFile(new URL(base + '.hex'), hex);
  await writeFile(new URL(base + '.elf'), executable);
  console.log(name, 'HEX', sha(hex), 'ELF', sha(executable), '\n' + log);
}
