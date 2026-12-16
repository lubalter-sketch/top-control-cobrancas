import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('docs/vendor',{recursive:true});
for(const file of ['pdf.min.mjs','pdf.worker.min.mjs']) {
  await copyFile('node_modules/pdfjs-dist/build/'+file,'docs/vendor/'+file);
}
await copyFile('node_modules/pdfjs-dist/LICENSE','docs/vendor/LICENSE');
await copyFile('node_modules/exceljs/LICENSE','docs/vendor/LICENSE-exceljs');
await copyFile('core.mjs','docs/vendor/core.mjs');
await build({entryPoints:['browser.mjs'],bundle:true,platform:'browser',format:'esm',
  external:['./vendor/*'],outfile:'docs/app.mjs'});
