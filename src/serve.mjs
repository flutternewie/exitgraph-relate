import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve,relative,extname,isAbsolute } from 'node:path';
const root=fileURLToPath(new URL('../web/dist/',import.meta.url));
const arg=process.argv[2], port=Number(process.env.PORT || 4173);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
http.createServer(async(req,res)=>{
  try{
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file=resolve(root,'.'+(path==='/'?'/index.html':path)), rel=relative(root,file);
    if(rel.startsWith('..')||isAbsolute(rel)){res.writeHead(404).end();return;}
    const data=await readFile(path==='/report.json'&&arg?resolve(arg):file);
    res.writeHead(200,{'content-type':types[extname(file)] || 'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff',
      ...(arg && path==='/report.json'?{'x-exitgraph-source':'local-recording'}:{})});
    res.end(req.method==='HEAD'?undefined:data);
  }catch{res.writeHead(404).end();}
}).listen(port,'127.0.0.1',()=>console.log('ExitGraph replay: http://127.0.0.1:'+port));
