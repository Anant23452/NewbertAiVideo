"use client";
import {useState,useEffect} from "react";
import Link from "next/link";
import {api} from "../lib/api";
import {mutate} from "../lib/projects";
import type {Social} from "./campaigns";

export function useAutoPost(key:string,caption:string,enabled=true){
 const [data,setData]=useState<Social>();
 const [approved,approve]=useState("");
 const [result,show]=useState("");
 useEffect(()=>{
  if(!enabled)return;
  let live=true;
  const refresh=()=>api<Social>("/api/v1/social").then(x=>{if(live)setData(x)}).catch(()=>{if(live)setData(undefined)});
  void refresh();
  window.addEventListener("focus",refresh);
  return ()=>{live=false;window.removeEventListener("focus",refresh)};
 },[enabled]);
 const account=enabled && data?.publishing ? data.connection:null;
 const valid=!!account && !!caption.trim() && caption.length<=2000;
 const id=JSON.stringify([key,caption,account?.id,account?.revision]);
 useEffect(()=>{approve("");show("")},[id]);
 const selected=valid && approved===id;
 async function send(blob:Blob,csrf:string){
  if(!selected || !account)return;
  approve("");
  if(blob.size>3000000 || !blob.type.startsWith("video/mp4"))
   throw Error("Video saved. Instagram needs an H.264 MP4 up to 3 MB. Try a shorter video.");
  show("Sending to Instagram…");
  try{
   const video=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(",")[1]);
    reader.onerror=()=>reject(Error("Could not read the rendered video."));
    reader.readAsDataURL(blob);
   });
   const row=await mutate<{id:string;state:string}>("/api/v1/social/reels",{publishNow:true,caption,connectionId:account.id,revision:account.revision,video},csrf);
   let state=row.state;
   for(let n=0;n<30 && ["queued","starting","processing","publishing"].includes(state);n++){
    show("Instagram is processing the Reel. Keep this tab open for confirmation.");
    await new Promise(r=>setTimeout(r,5000));
    const info=await api<Social>("/api/v1/social");
    state=info.deliveries.find(d=>d.id===row.id)?.state??state;
   }
   show(state==="published"?"Published on @"+account.display_name+".":"Instagram status — "+state.replaceAll("_"," ")+". Check delivery history before retrying.");
  }catch(e){show("Publication unconfirmed. Check Instagram before retrying.");throw e}
 }
 function option(busy:boolean){
  if(!enabled)return null;
  if(!account)return <p className="fine"><Link href="/app/publishing">Connect Instagram with publishing permission</Link> to post automatically after rendering.</p>;
  return <label className="checkbox-label"><input type="checkbox" disabled={busy||!valid} checked={selected} onChange={e=>approve(e.target.checked?id:"")}/>Post this video and caption publicly to @{account.display_name} as soon as rendering finishes. Keep this tab open. MP4 limit 3 MB.</label>
 }
 return {option,selected,send,status:result?<p role="status">{result} <Link href="/app/replies">Comment replies</Link></p>:null};
}
