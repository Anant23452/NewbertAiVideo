// Run after build:api. No network access or live grants.
import assert from "node:assert/strict";
import {instagramConfig} from "../../dist/apps/api/src/modules/instagram/config.js";
import {exchangeCode} from "../../dist/apps/api/src/modules/instagram/provider.js";
const env = {INSTAGRAM_APP_ID:"123456789", INSTAGRAM_APP_SECRET:"fixture",
 INSTAGRAM_API_VERSION:"v26.0", INSTAGRAM_LOGIN_CONFIG_ID:"987654321",
 INSTAGRAM_TOKEN_KEY:"a".repeat(64),INSTAGRAM_REPLIES_ENABLED:"true"};
const cfg = instagramConfig("https://example.test",env);
assert.ok(cfg.configured);
assert.deepEqual(cfg.required,["instagram_basic","instagram_manage_comments","instagram_manage_messages"]);
assert.equal(instagramConfig("https://example.test",{...env,INSTAGRAM_LOGIN_CONFIG_ID:"wrong"}).configured,false);
const account={id:"12345678",username:"example"};
async function run(info={},accounts=[account]){
 const mock=async(url,init)=>{
   const u=new URL(url);
   assert.equal(u.origin,"https://graph.facebook.com");
   assert.equal(init.redirect,"error");
   if(u.pathname.endsWith("/oauth/access_token")){
     assert.equal(init.body.get("redirect_uri"),cfg.redirect);
     return Response.json({access_token:"example-token"});
   }
   if(u.pathname.endsWith("/debug_token"))
     return Response.json({data:{app_id:cfg.appId,is_valid:true,expires_at:0,scopes:cfg.required,...info}});
   assert.equal(u.pathname,"/v26.0/me/assigned_instagram_accounts");
   assert.equal(init.headers.Authorization,"Bearer example-token");
   return Response.json({data:accounts});
 };
 return exchangeCode(cfg,"example-code",mock);
}
const grant=await run();
assert.equal(grant.expiresAt,null);
assert.equal(grant.remoteAccountId,account.id);
await assert.rejects(run({is_valid:false}),/REAUTH/);
await assert.rejects(run({app_id:"other"}),/REAUTH/);
await assert.rejects(run({expires_at:1}),/REAUTH/);
await assert.rejects(run({scopes:["instagram_basic"]}),/PERMISSIONS/);
await assert.rejects(run({},[]),/SELECT_ONE/);
await assert.rejects(run({},[account,account]),/SELECT_ONE/);
console.log("Unified login fixtures passed");
