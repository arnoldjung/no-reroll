import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = new Map([['index.html','text/html'],['style.css','text/css'],['app.mjs','text/javascript'],['draw.mjs','text/javascript']]);
types.set('favicon.svg','image/svg+xml');
createServer(async (request,response)=>{
  const file = request.url.slice(1).split('?')[0] || 'index.html';
  if (!types.has(file)) return response.writeHead(404).end();
  try {
    const body = await readFile(new URL(file, import.meta.url));
    response.writeHead(200,{'Content-Type':types.get(file)+'; charset=utf-8','Cache-Control':'no-store'}).end(body);
  } catch {
    response.writeHead(500).end();
  }
}).listen(4174,'127.0.0.1',()=>console.log('NoReroll running at http://127.0.0.1:4174'));
