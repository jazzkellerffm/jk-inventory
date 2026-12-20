import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { storeReceipt } from '../lib/staff/receipts.ts';
import { maxReceiptBytes } from '../lib/staff/receipt-limits.ts';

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
