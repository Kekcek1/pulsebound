const fs=require('fs'),path=require('path');const {PNG}=require('pngjs');
const files=['../store/icon-512.png','../store/cover-800x470.png','../store/hero-1560x520.png',...fs.readdirSync('../store/screenshots').map(f=>'../store/screenshots/'+f)];
for(const f of files){const p=PNG.sync.read(fs.readFileSync(f));console.log(path.basename(f),p.width+'x'+p.height,'alpha:'+p.alpha,'colorType:'+p.colorType,'size:'+fs.statSync(f).size)}
