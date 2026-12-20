import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { storeReceipt } from '../lib/staff/receipts.ts';
import { maxReceiptBytes } from '../lib/staff/receipt-limits.ts';
import { detectPaper, rectify } from '../app/staff/receipts/scan.ts';

const target = 'https://hook.eu1.make.com/test-only';
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCABgACgBAREA/8QAFgABAQEAAAAAAAAAAAAAAAAAAAcF/8QALBABAAACBgcJAAAAAAAAAAAAABESAQIEBRMVAwcUGGal4wYIFhclMURhYv/aAAgBAQAAPwC/gCf6zNWfmNlfq+X7Bi/GxZ55P3VhCT790/3ZuLuW9U3ZuLuW9VoXF3eck7Q3Ze3inG2G16K04WXyzyV6K0scSmEYQjClcAAAAAAAAAAAAAAAAAf/2Q==','base64');

function capture(list) {
  return async (_url,request)=>{
    assert.equal(request.redirect,'error');
    const data=JSON.parse(request.body);
    list.push(data);
    return Response.json({stored:true,receiptId:data.receiptId,bytes:data.bytes});
  };
}

test('camera JPEG becomes a portrait PDF and retries reuse exactly the same bytes', async ()=>{
  const sent=[];
  for(let i=0;i<2;i++)assert.equal(await storeReceipt(jpeg,'image/jpeg',target,capture(sent)),'stored');
  assert.deepEqual(sent[0],sent[1]);
  assert.match(sent[0].receiptId,/^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(sent[0]).sort(),['bytes','pdf','receiptId']);
  const buf=Buffer.from(sent[0].pdf,'base64');
  assert.equal(sent[0].bytes,buf.length);
  const doc=await PDFDocument.load(buf);
  assert.equal(doc.getPageCount(),1);
  assert.deepEqual(doc.getPage(0).getSize(),{width:40,height:96});
});

test('multi-page PDF remains byte-for-byte identical', async ()=>{
  const doc=await PDFDocument.create();
  doc.addPage(); doc.addPage();
  const file=Buffer.from(await doc.save());
  const sent=[];
  assert.equal(await storeReceipt(file,'application/pdf',target,capture(sent)),'stored');
  assert.deepEqual(Buffer.from(sent[0].pdf,'base64'),file);
});

test('invalid, oversized or wrongly labelled input never goes to Make', async ()=>{
  const sent=[];
  for (const [file,mime,reason] of [[jpeg,'application/pdf','invalid'],[jpeg,'image/png','invalid'],
    [Buffer.from('bad'),'image/jpeg','invalid'],[Buffer.alloc(maxReceiptBytes+1),'application/pdf','large']]) {
    assert.equal(await storeReceipt(file,mime,target,capture(sent)),reason);
  }
  assert.equal(await storeReceipt(jpeg,'image/jpeg','https://example.org/',capture(sent)),'unconfirmed');
  assert.equal(sent.length,0);
});

test('a queue acknowledgement, incorrect file, size mismatch, error or timeout cannot confirm storage', async ()=>{
  for(const send of [async()=>new Response('Accepted'),async()=>new Response('',{status:500}),
    async()=>{throw new Error('timeout');},
    async(_,req)=>Response.json({...JSON.parse(req.body),stored:true,receiptId:'wrong'}),
    async(_,req)=>Response.json({...JSON.parse(req.body),stored:true,bytes:0})]) {
    assert.equal(await storeReceipt(jpeg,'image/jpeg',target,send),'unconfirmed');
  }
});


function fixture({background=36,partial=false,printed=true}={}) {
  const width=300,height=400;
  const data=new Uint8ClampedArray(width*height*4);
  for (let y=0;y<height;y++) {
    for(let x=0;x<width;x++) {
      const paper=x>60-y*.06 && x<235+y*.04 && y>25+x*.06 && (partial || y<370-x*.03);
      const ink=printed && x>78 && x<215 && ((y>100 && y<320 && y%16<4) ||
        (y>338 && y<358 && x%5<2));
      const i=(y*width+x)*4;
      data.fill(paper ? ink ? 18 : 220 : background,i,i+3);
      data[i+3]=255;
    }
  }
  return {width,height,data};
}

test('skewed paper keeps the barcode and a margin after perspective correction',()=>{
  const photo=fixture(), paper=detectPaper(photo);
  assert.ok(paper);
  for(const [i,[x,y]] of [[58,28],[236,39],[250,362],[38,369]].entries()){
    assert.ok(Math.hypot(paper.corners[i].x-x,paper.corners[i].y-y)<5);
  }
  const scan=rectify(photo,paper);
  assert.ok(scan && scan.width<photo.width && scan.height<photo.height);
  const at=(x,y)=>scan.data[(y*scan.width+x)*4];
  assert.ok(at(4,4)<80 && at(scan.width-4,scan.height-4)<80);
  const ink=[];
  for(let y=Math.floor(scan.height*.87);y<scan.height-17;y++){
    for(let x=55;x<scan.width-55;x++)if(at(x,y)<85)ink.push(x);
  }
  assert.ok(ink.length>350);
});

test('missing edge, flat light surface, blank page and tiny image fall back to original',()=>{
  for (const options of [{partial:true},{background:220},{printed:false}])
    assert.equal(detectPaper(fixture(options)),undefined);
  assert.equal(detectPaper({width:1,height:1,data:new Uint8ClampedArray(4)}),undefined);
});

test('narrow receipt moves across a reflective grid without losing the barcode', () => {
  const width = 300, height = 400;
  for (const left of [92, 111, 158]) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const onPaper = x >= left && x < left + 58 && y >= 46 && y < 376;
        const ink = x > left + 7 && x < left + 51 &&
          ((y > 72 && y < 325 && y % 13 < 3) || (y > 333 && y < 358 && x % 4 < 2));
        const grid = x % 21 < 2 || y % 21 < 2 ? 195 : (x % 21 - 11)**2 + (y % 21 - 11)**2 < 36 ? 8 : 66;
        const i = (y * width + x) * 4;
        data.fill(onPaper ? ink ? 55 : 148 : grid, i, i+3);
        data[i+3] = 255;
      }
    }
    const paper = detectPaper({width, height, data});
    assert.ok(paper, 'paper should be recognised at x=' + left);
    for (const [i, [x, y]] of [[left, 46], [left+58, 46], [left+58, 376], [left, 376]].entries()) {
      assert.ok(Math.hypot(paper.corners[i].x-x, paper.corners[i].y-y) < 5);
    }
  }
});
