import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { qualityPlan, qualityEnvironment, unmetDependencies, qualityVerdict, reportMarkdown } from './plan.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const mode = process.argv[2] ?? 'quick';
const plan = qualityPlan(mode);
const output = resolve(root,'quality-results',mode);
const guard = fileURLToPath(new URL('./guard-local-network.mjs',import.meta.url));
// Only accept a hex revision from Git; never copy arbitrary env content into reports.
const git = spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
const top=spawnSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'});
const revision = top.stdout?.trim() === root && /^[0-9a-f]{40}$/.test(git.stdout?.trim()??'') ? git.stdout.trim() : 'workspace partiel / non vérifié';
const results = [];
await mkdir(output,{recursive:true});
for (const check of plan) {
  const missing = unmetDependencies(check,results);
  if (missing.length) {
    results.push({id:check.id,label:check.label,status:'skipped',durationMs:0,detail:'Dépendances non réussies : '+missing.join(', ')});
    continue;
  }
  const begin=Date.now();
  console.log('\n=== '+check.label+' ===');
  const [cmd,...args] = check.command;
  // No shell interpolation, no secrets forwarded, no production check scripts.
  const result = spawnSync(cmd,args,{cwd:resolve(root,check.cwd),stdio:'inherit',
    env:qualityEnvironment(process.env,check.fixture,check.networkGuard ? guard : null),
    timeout: check.id==='chromium' ? 480000 : check.id==='install' ? 600000 : 300000,
  });
  results.push({id:check.id,label:check.label,status:result.status===0 && !result.error?'passed':'failed',
    durationMs:Date.now()-begin,
    detail:result.error ? ('Commande non exécutée ou interrompue ('+(result.error.code??'erreur')+')') : result.signal ? 'Signal '+result.signal : 'Code '+String(result.status),
  });
  // Save progress if a later check is interrupted; incomplete reports cannot pass.
  const interim={revision,mode,results,verdict:qualityVerdict(mode,plan,results)};
  await writeFile(resolve(output,'report.json'),JSON.stringify(interim,null,2)+'\n');
  await writeFile(resolve(output,'report.md'),reportMarkdown(interim));
}
const report={revision,mode,results,verdict:qualityVerdict(mode,plan,results)};
await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
await writeFile(resolve(output,'report.md'),reportMarkdown(report));
console.log(reportMarkdown(report));
process.exitCode=report.verdict==='failed'?1:0;
