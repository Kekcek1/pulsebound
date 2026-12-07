const fs=require('fs');const md=fs.readFileSync('store/listing.md','utf8');
const blocks=[...md.matchAll(/\*\*(Короткое описание|SEO-описание|Об игре|Как играть|Short description|SEO description|About|How to play|Kısa açıklama|SEO açıklaması|Oyun hakkında|Nasıl oynanır)[^*]*:\*\*\n([\s\S]*?)(?=\n\n|\n\*\*)/g)];
for(const b of blocks){console.log(b[1],b[2].trim().length)}
