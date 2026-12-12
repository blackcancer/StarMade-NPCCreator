import { generate } from './server-profile.mjs';
process.stdout.write(JSON.stringify(generate(process.argv.slice(2))) + '\n');
