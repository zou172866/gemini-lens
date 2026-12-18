// The Windows tray application owns the lifetime of this local server.
import {join} from 'node:path';
import {start} from '../server.mjs';

const dir=join(process.env.LOCALAPPDATA,'GeminiLens','data');
const {server,origin}=await start({dir});
function stop() {
  if (server.listening) server.close();
}
process.stdin.on('end',stop);
process.stdin.on('error',stop);
process.stdin.on('data',stop);
server.once('close',()=>process.stdin.destroy());
process.stdout.write(origin+'\n');
