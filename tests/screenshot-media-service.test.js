import test from "node:test";
import assert from "node:assert/strict";
import { createScreenshotMediaService } from "../bot/src/features/territories/screenshot-media-service.js";

test("saving a screenshot and all Telegram source messages is one atomic D1 batch", async () => {
  const calls=[];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        sql:statement,values:[],
        bind(...values){this.values=values;return this;},
        async run(){calls.push({sql:statement,values:this.values});return {meta:{changes:1}};},
      };
    },
    async batch(statements){
      calls.push({type:"batch",statements:statements.map(item=>({sql:item.sql,values:item.values}))});
      return statements.map(()=>({meta:{changes:1}}));
    },
  };
  const service=createScreenshotMediaService({telegram:async()=>({response:{ok:true},data:{ok:true}})});
  const screenshotStatement=DB.prepare("INSERT INTO screenshots(id,file_id) VALUES(?,?)").bind("shot-1","telegram-file");
  const refs=await service.saveScreenshotWithMediaMessages({DB},screenshotStatement,"shot-1",[
    {chatId:"-100123",messageId:101,kind:"storage"},
    {chatId:"9001",messageId:202,kind:"moderation"},
    {chatId:"9002",messageId:203,kind:"moderation"},
  ]);
  assert.equal(refs.length,3);
  assert.equal(calls.length,1,"the screenshot row and media references are submitted in one D1 batch");
  const batch=calls.find(item=>item.type==="batch");
  assert.ok(batch);
  assert.equal(batch.statements.length,4);
  assert.match(batch.statements[0].sql,/INSERT INTO screenshots/);
  assert.ok(batch.statements.slice(1).every(item=>item.sql.includes("INSERT OR IGNORE INTO screenshot_media_messages")));
  assert.deepEqual(batch.statements.slice(1).map(item=>item.values.slice(0,4)),[
    ["shot-1","-100123",101,"storage"],
    ["shot-1","9001",202,"moderation"],
    ["shot-1","9002",203,"moderation"],
  ]);
});

test("failed screenshot insert persists orphan media refs for compensation and diagnostics", async () => {
  const calls=[];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        sql:statement,values:[],
        bind(...values){this.values=values;return this;},
      };
    },
    async batch(statements){
      calls.push(statements.map(item=>({sql:item.sql,values:item.values})));
      if(calls.length===1)throw new Error("simulated screenshot insert failure");
      return statements.map(()=>({meta:{changes:1}}));
    },
  };
  const service=createScreenshotMediaService({telegram:async()=>({response:{ok:false},data:{ok:false}})});
  const screenshot=DB.prepare("INSERT INTO screenshots(id,file_id) VALUES(?,?)").bind("shot-fail","telegram-file");
  await assert.rejects(service.saveScreenshotWithMediaMessages({DB},screenshot,"shot-fail",[
    {chatId:"-100123",messageId:101,kind:"storage"},
    {chatId:"9001",messageId:202,kind:"moderation"},
  ]),/simulated screenshot insert failure/);
  assert.equal(calls.length,2);
  assert.match(calls[0][0].sql,/INSERT INTO screenshots/);
  assert.equal(calls[1].length,2,"fallback persists only Telegram coordinates, not a screenshot row");
  assert.ok(calls[1].every(item=>item.sql.includes("INSERT OR IGNORE INTO screenshot_media_messages")));
  assert.deepEqual(calls[1].map(item=>item.values.slice(0,4)),[
    ["shot-fail","-100123",101,"storage"],
    ["shot-fail","9001",202,"moderation"],
  ]);
});

test("incomplete or duplicate message references cannot be persisted", async () => {
  let batchCalls=0;
  const DB={
    prepare(sql){return {sql:String(sql),values:[],bind(...values){this.values=values;return this;}}},
    async batch(){batchCalls+=1;return [];},
  };
  const service=createScreenshotMediaService({telegram:async()=>({response:{ok:true},data:{ok:true}})});
  const statement=DB.prepare("INSERT INTO screenshots(id) VALUES(?)").bind("shot-1");
  await assert.rejects(
    service.saveScreenshotWithMediaMessages({DB},statement,"shot-1",[
      {chatId:"9001",messageId:10,kind:"moderation"},
      {chatId:"9002",messageId:null,kind:"moderation"},
    ]),
    /message reference is missing or incomplete/,
  );
  assert.equal(batchCalls,0);
  await assert.rejects(
    service.saveScreenshotWithMediaMessages({DB},statement,"shot-1",[
      {chatId:"9001",messageId:10,kind:"moderation"},
      {chatId:"9001",messageId:10,kind:"moderation"},
    ]),
    /message reference is missing or incomplete/,
  );
  assert.equal(batchCalls,0);
});

test("deleting screenshot media attempts every known chat message and retains refs for failed Telegram deletions", async () => {
  const calls={telegram:[],sql:[]};
  const mediaRows=[
    {chat_id:"-100123",message_id:101,kind:"storage"},
    {chat_id:"9001",message_id:202,kind:"moderation"},
    {chat_id:"9002",message_id:203,kind:"moderation"},
  ];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){
          calls.sql.push({method:"all",sql:statement,values:this.values});
          return {results:mediaRows};
        },
        async run(){
          calls.sql.push({method:"run",sql:statement,values:this.values});
          return {meta:{changes:3}};
        },
      };
    },
  };
  const service=createScreenshotMediaService({
    telegram:async(_env,method,args)=>{
      calls.telegram.push({method,args});
      return args.message_id===202
        ? {response:{ok:false,status:400},data:{ok:false,error_code:400,description:"message can't be deleted after 48 hours"}}
        : {response:{ok:true},data:{ok:true,result:true}};
    },
  });
  const result=await service.deleteScreenshotMediaMessages({DB},"shot-1");
  assert.deepEqual(result,{attempted:3,deleted:2,failed:1});
  assert.equal(calls.telegram.length,3);
  assert.deepEqual(calls.telegram.map(item=>item.method),["deleteMessage","deleteMessage","deleteMessage"]);
  assert.deepEqual(calls.telegram.map(item=>[item.args.chat_id,item.args.message_id]),[
    ["-100123",101],["9001",202],["9002",203],
  ]);
  const pointerDeletes=calls.sql.filter(item=>item.method==="run");
  assert.equal(pointerDeletes.length,2,"only Telegram-confirmed deletions lose their D1 pointers");
  assert.ok(pointerDeletes.every(item=>/DELETE FROM screenshot_media_messages\s+WHERE screenshot_id=\? AND chat_id=\? AND message_id=\?/.test(item.sql)));
  assert.deepEqual(pointerDeletes.map(item=>item.values),[
    ["shot-1","-100123",101],
    ["shot-1","9002",203],
  ]);
  assert.ok(!pointerDeletes.some(item=>item.values[1]==="9001"),"failed 48-hour deletion keeps its media pointer for diagnosis/retry");
});

test("retry treats a Telegram message already absent as deleted and removes its D1 pointer", async () => {
  const calls=[];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){return {results:[{chat_id:"9001",message_id:7,kind:"moderation"}]};},
        async run(){calls.push({sql:statement,values:this.values});return {meta:{changes:1}};},
      };
    },
  };
  const service=createScreenshotMediaService({telegram:async()=>({
    response:{ok:false,status:400},
    data:{ok:false,error_code:400,description:"Bad Request: message to delete not found"},
  })});
  const result=await service.deleteScreenshotMediaMessages({DB},"shot-1");
  assert.deepEqual(result,{attempted:1,deleted:1,failed:0});
  assert.equal(calls.length,1);
  assert.match(calls[0].sql,/DELETE FROM screenshot_media_messages/);
});

test("D1 pointer cleanup failure does not stop attempts for other Telegram messages", async () => {
  const calls=[];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){return {results:[
          {chat_id:"9001",message_id:7,kind:"moderation"},
          {chat_id:"9002",message_id:8,kind:"moderation"},
        ]};},
        async run(){
          calls.push({sql:statement,values:this.values});
          if(this.values[1]==="9001")throw new Error("simulated D1 error");
          return {meta:{changes:1}};
        },
      };
    },
  };
  const service=createScreenshotMediaService({telegram:async()=>({response:{ok:true},data:{ok:true}})});
  const result=await service.deleteScreenshotMediaMessages({DB},"shot-1");
  assert.deepEqual(result,{attempted:2,deleted:2,failed:1});
  assert.equal(calls.length,2);
  assert.deepEqual(calls.map(call=>call.values),[
    ["shot-1","9001",7],["shot-1","9002",8],
  ]);
});

test("media cleanup for an account or territory processes every screenshot without failing on Telegram deletion errors", async () => {
  const calls=[];
  const idsByOwner={
    author:[{id:"shot-a"},{id:"shot-b"}],
    territory:[{id:"shot-b"},{id:"shot-c"}],
  };
  const rowsByScreenshot={
    "shot-a":[{chat_id:"9001",message_id:11,kind:"moderation"}],
    "shot-b":[{chat_id:"-100123",message_id:12,kind:"storage"}],
    "shot-c":[{chat_id:"9002",message_id:13,kind:"moderation"}],
  };
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){
          if(statement.includes("SELECT id FROM screenshots WHERE telegram_id=?"))return {results:idsByOwner.author};
          if(statement.includes("SELECT id FROM screenshots WHERE territory_id=?"))return {results:idsByOwner.territory};
          if(statement.includes("FROM screenshot_media_messages"))return {results:rowsByScreenshot[this.values[0]]||[]};
          return {results:[]};
        },
        async run(){calls.push({sql:statement,values:this.values});return {meta:{changes:1}};},
      };
    },
  };
  const service=createScreenshotMediaService({
    telegram:async(_env,_method,args)=>{
      calls.push({delete:args.message_id});
      throw new Error("Telegram unavailable");
    },
  });
  await service.deleteScreenshotMediaForAuthor({DB},44);
  await service.deleteScreenshotMediaForTerritory({DB},"city-1");
  assert.deepEqual(calls.filter(item=>item.delete).map(item=>item.delete),[11,12,12,13]);
  assert.equal(calls.filter(item=>item.sql?.includes("DELETE FROM screenshot_media_messages")).length,0,"failed Telegram deletions retain their D1 pointers");
});


test("ID-batch media cleanup continues after one screenshot reference read fails", async () => {
  const calls=[];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){
          calls.push({method:"all",sql:statement,values:this.values});
          if(this.values[0]==="shot-broken")throw new Error("simulated D1 read failure");
          return {results:[{chat_id:"9002",message_id:22,kind:"moderation"}]};
        },
        async run(){
          calls.push({method:"run",sql:statement,values:this.values});
          return {meta:{changes:1}};
        },
      };
    },
  };
  const telegramCalls=[];
  const service=createScreenshotMediaService({
    telegram:async(_env,_method,args)=>{
      telegramCalls.push(args.message_id);
      return {response:{ok:true},data:{ok:true}};
    },
  });
  const result=await service.deleteScreenshotMediaForIds({DB},["shot-broken","shot-good"]);
  assert.deepEqual(result,{attempted:1,deleted:1,failed:1});
  assert.deepEqual(telegramCalls,[22],"the second screenshot is still cleaned after the first D1 read fails");
  assert.deepEqual(calls.filter(call=>call.method==="all").map(call=>call.values[0]),["shot-broken","shot-good"]);
});


test("rejection clears keyboards on every tracked moderation copy but preserves media refs and storage messages", async () => {
  const calls={telegram:[],sql:[]};
  const mediaRows=[
    {chat_id:"9001",message_id:11,kind:"moderation"},
    {chat_id:"9002",message_id:22,kind:"moderation"},
    {chat_id:"-100123",message_id:33,kind:"storage"},
  ];
  const DB={
    prepare(sql){
      const statement=String(sql);
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){calls.sql.push({sql:statement,values:this.values});return {results:statement.includes("kind='moderation'")?mediaRows.filter(row=>row.kind==="moderation"):mediaRows};},
        async run(){calls.sql.push({sql:statement,values:this.values});return {meta:{changes:1}};},
      };
    },
  };
  const service=createScreenshotMediaService({telegram:async(_env,method,args)=>{
    calls.telegram.push({method,args});
    return {response:{ok:true},data:{ok:true}};
  }});
  const result=await service.removeScreenshotModerationButtons({DB},"shot-1",[
    {chatId:"9001",messageId:11,kind:"moderation"},
  ]);
  assert.deepEqual(result,{attempted:2,cleared:2,failed:0});
  assert.equal(calls.telegram.length,2,"tracked manager copies are deduplicated");
  assert.ok(calls.telegram.every(item=>item.method==="editMessageReplyMarkup"));
  assert.deepEqual(calls.telegram.map(item=>[item.args.chat_id,item.args.message_id]),[["9001",11],["9002",22]]);
  assert.ok(calls.telegram.every(item=>JSON.stringify(item.args.reply_markup)==='{"inline_keyboard":[]}'));
  assert.equal(calls.sql.length,1,"the helper reads media refs but never deletes them");
  assert.match(calls.sql[0].sql,/kind='moderation'/);
});
