import { execSync } from 'child_process';
import fs from 'fs';

const envContent = fs.readFileSync('apps/web/.env.local', 'utf-8');
const lines = envContent.split('\n');

const envs = {};
for (const line of lines) {
  if (line.trim().startsWith('#') || !line.includes('=')) continue;
  const firstEq = line.indexOf('=');
  const key = line.substring(0, firstEq).trim();
  let value = line.substring(firstEq + 1).trim();
  if (value.startsWith('"') && value.endsWith('"')) {
    value = value.substring(1, value.length - 1).replace(/\\n/g, '\n');
  }
  envs[key] = value;
}

for (const [key, value] of Object.entries(envs)) {
  console.log(`Adding ${key}...`);
  const environments = ['production', 'preview', 'development'];
  for (const env of environments) {
    try {
      try {
        execSync(`vercel env rm ${key} ${env} -y`, { stdio: 'pipe' });
      } catch (e) {}
      execSync(`vercel env add ${key} ${env} --yes`, { input: value, stdio: 'pipe' });
      console.log(`Success! Added ${key} to ${env}`);
    } catch (err) {
      console.error(`Failed to add ${key} to ${env}: ${err.stderr ? err.stderr.toString() : err.message}`);
    }
  }
}
