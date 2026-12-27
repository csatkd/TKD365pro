import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const web = 'artifacts/tkd365pro/src';
const api = 'artifacts/api-server/src/legacy';
const read = relative => readFileSync(join(root, relative), 'utf8');
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'dist', '.git'].includes(entry.name) ? [] : sourceFiles(path);
    return entry.isFile() && /\.(?:[cm]?[jt]sx?|json)$/.test(entry.name) ? [path] : [];
  });
}

test('paid AI clients and the external provider endpoint are physically absent', () => {
  for (const path of [
    web + '/lib/hooks/useChat.ts', web + '/lib/ai/chatCompletion.ts', web + '/lib/ai/aiClient.ts',
    api + '/routes/ai/chat-completion/route.ts', api + '/llmCompletion.ts',
  ]) assert.equal(existsSync(join(root, path)), false, path);
});

test('active sources do not call the removed paid AI integration', () => {
  const patterns = [
    /\/api\/ai\/chat-completion|\/ai\/chat-completion|\b(?:getChatCompletion|getStreamingChatCompletion|callAIEndpoint|useChat|llmCompletion)\b/,
    /\b(?:ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|PERPLEXITY_API_KEY)\b/,
    /api\.anthropic\.com|api\.openai\.com|api\.perplexity\.ai|generativelanguage\.googleapis\.com|@rocketnew\/llm-sdk|@ai-sdk\/|@anthropic-ai\/sdk|@google\/generative-ai|@google\/genai/,
  ];
  const mandatory = [web, 'artifacts/api-server/src'];
  const otherSources = ['artifacts/mockup-sandbox/src', 'lib/api-client-react/src', 'lib/api-zod/src', 'lib/db/src', 'scripts/src'];
  // A complete Git checkout must scan all active runtime roots; the isolated
  // source subset used for targeted local checks may omit unrelated packages.
  const completeCheckout = existsSync(join(root, '.git'));
  if (completeCheckout) for (const dir of otherSources) assert.ok(existsSync(join(root, dir)), 'Missing checkout source: ' + dir);
  for (const dir of [...mandatory, ...otherSources.filter(dir => existsSync(join(root, dir)))]) {
    const files = sourceFiles(join(root, dir));
    assert.ok(files.length > 0, dir);
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      for (const pattern of patterns) assert.ok(!pattern.test(content), 'Retired integration reference: ' + file);
    }
  }
});

test('lockfile and active package manifests have no retired generative-provider SDK', () => {
  const pattern = /(?:@rocketnew\/llm-sdk|@ai-sdk\/[^\s:'"]+|@anthropic-ai\/sdk|@google\/(?:generative-ai|genai)|(?:^|[\s/'"])openai(?:@|['":])|perplexity-ai|@langchain\/)/mi;
  assert.doesNotMatch(read('pnpm-lock.yaml'), pattern);
  const manifests = ['package.json', 'artifacts/tkd365pro/package.json', 'artifacts/api-server/package.json', 'scripts/package.json'];
  for (const parent of ['artifacts','lib']) {
    if (!existsSync(join(root,parent))) continue;
    for (const item of readdirSync(join(root,parent),{withFileTypes:true})) {
      const relative = parent+'/'+item.name+'/package.json';
      if (item.isDirectory() && existsSync(join(root,relative))) manifests.push(relative);
    }
  }
  for (const manifest of new Set(manifests)) assert.doesNotMatch(read(manifest),pattern,manifest);
});

test('local competition assistant remains mounted and uses no external client or direct network requests', () => {
  const center = read(web + '/app/competition-command-center/page.tsx');
  const assistant = read(web + '/components/CompetitionAssistantPanel.tsx');
  const engine = read(web + '/lib/competitionAssistant.ts');
  assert.match(center, /<CompetitionAssistantPanel\b/);
  assert.match(center, /integrityVerdict === 'ready' && !readWarning \? snapshot : null/);
  assert.match(assistant, /Assistant intelligent de compétition/);
  assert.match(assistant, /buildCompetitionAssistant\(snapshot, buffer\)/);
  assert.match(assistant, /assistantSnapshotFresh/);
  assert.match(assistant, /compareAssistantScenarios\(snapshot\)/);
  for (const contents of [assistant, engine]) {
    assert.doesNotMatch(contents, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|\b(?:supabase|axios|openai|anthropic)\b/i);
  }
});

test('manual registration, documents and independent admin integrations remain available', () => {
  const registration = read(web + '/app/club-competition-registration/page.tsx');
  for (const name of ['saveRegistrant', 'saveDocument', 'openNewVersionModal', 'Téléverser un document']) {
    assert.ok(registration.includes(name), name);
  }
  assert.doesNotMatch(registration, /Scan PDF \(IA\)|extractionDone|aiSendMessage|Claude AI/);
  const admin = read(web + '/app/admin-system-config/page.tsx');
  assert.match(admin, /int-resend/);
  assert.match(admin, /int-analytics/);
  assert.doesNotMatch(admin, /int-anthropic|Anthropic Claude/);
});
