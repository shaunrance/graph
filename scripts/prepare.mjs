import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('public/graph',{recursive:true});
// Build output is intentionally restricted to the application files.
for (const name of ['index.html','graph.js','sidebar.js','style.css']) {
  await copyFile(`src/${name}`,`public/graph/${name}`);
}
await writeFile('public/graph/robots.txt','User-agent: *\nDisallow: /graph/edit\n');
