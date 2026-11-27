import { FileBlob, SpreadsheetFile } from '@oai/artifact-tool';
import fs from 'node:fs';
const [input,output]=process.argv.slice(2);
const workbook=await SpreadsheetFile.importXlsx(await FileBlob.load(input));
const summary=await workbook.inspect({kind:'workbook',include:'id,name',maxChars:8000});
if(!output){console.log(summary.ndjson);process.exit(0);}
const sheets=[];
for(let i=0;i<100;i++){
 let sheet;try{sheet=workbook.worksheets.getItemAt(i);}catch{break;}if(!sheet)break;
 const values=sheet.getUsedRange().values;
 if(values.length>10001||values.some(r=>r.length>150))throw Error('Workbook exceeds 10,000 rows or 150 columns.');
 sheets.push({name:sheet.name,values});
}
fs.writeFileSync(output,JSON.stringify(sheets));
console.log(JSON.stringify(sheets.map(s=>({name:s.name,rows:s.values.length,headers:s.values[0],sample:s.values.slice(1,2)}))));
