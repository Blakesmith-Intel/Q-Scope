// Isolated fixed-slot direct FTP probe, reuse accepted radar socket pattern without changing radar.
const HOST="ftp.bom.gov.au",ROOT="/anon/gen/fwo",MAX_FTP_SECONDS=12,MAX_GML_BYTES=3000000;
const UTF8=new TextEncoder(),DEC=new TextDecoder();
export async function fetchCycloneGml(operation,{connectSocket}={}){
 if(!/^IDQ652(?:48|49|50|52)\.gml$/.test(operation))throw Error("Unsupported cyclone GML slot");
 const connectFn=connectSocket||(await import("cloudflare:sockets")).connect;
 const sockets=[];
 let control,ctrlReader,ctrlWriter,buffer="";
 let stage="start";
 let deadlineTimer;
 const deadline=new Promise((_,reject)=>{
  deadlineTimer=setTimeout(()=>{
   for(const sock of sockets){try{sock.close()}catch{}}
   reject(Error("FTP transport deadline exceeded at "+stage));
  },MAX_FTP_SECONDS*1000);
 });
 async function run(){
  try{
   stage="ftp-control-connect";
   control=connectFn({hostname:HOST,port:21});sockets.push(control);
   await control.opened;
   stage="ftp-control-banner";
   ctrlReader=control.readable.getReader();ctrlWriter=control.writable.getWriter();
   async function reply(){
    let multiline=null,readBytes=0;
    for(;;){
     let idx=buffer.indexOf("\n");
     if(idx<0){
      const chunk=await ctrlReader.read();
      if(chunk.done)throw Error("FTP control connection closed unexpectedly");
      readBytes+=chunk.value.byteLength;
      if(readBytes>65000)throw Error("Oversized FTP control reply");
      buffer+=DEC.decode(chunk.value,{stream:true});
      continue;
     }
     const line=buffer.slice(0,idx).trimEnd();buffer=buffer.slice(idx+1);
     const m=/^(\d{3})([- ])/.exec(line);
     if(!m)continue;
     if(!multiline&&m[2]==="-"){multiline=m[1];continue;}
     if(multiline&&(m[1]!==multiline||m[2]!==" "))continue;
     return {code:+m[1],line};
    }
   }
   async function command(line){
    await ctrlWriter.write(UTF8.encode(line+"\r\n"));
    const out=await reply();
    if(out.code>=400)throw Error("FTP source response "+out.code);
    return out;
   }
   if((await reply()).code!==220)throw Error("BoM FTP did not welcome client");
   stage="ftp-login";
   const user=await command("USER anonymous");
   if(user.code===331)await command("PASS stormtracker-public@example.com");
   else if(user.code!==230)throw Error("BoM FTP anonymous login declined");
   stage="ftp-binary";
   if((await command("TYPE I")).code!==200)throw Error("FTP binary type rejected");
   stage="ftp-directory";
   if((await command("CWD "+ROOT)).code!==250)throw Error("BoM warning directory unavailable");
   // BoM's anonymous FTP service can advertise either EPSV or classic PASV.
   stage="ftp-passive-command";
   let passive=null,port=0;
   try{passive=await command("EPSV")}catch{}
   let portMatch=passive?.code===229?/\(\|\|\|(\d+)\|\)/.exec(passive.line):null;
   if(portMatch){port=+portMatch[1]}
   else{
    passive=await command("PASV");
    const parts=/\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(passive.line);
    if(passive.code!==227||!parts)throw Error("BoM FTP passive mode unavailable");
    port=Number(parts[5])*256+Number(parts[6]);
   }
   if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid FTP passive port");
   stage="ftp-passive-data-connect";
   const data=connectFn({hostname:HOST,port});sockets.push(data);
   await data.opened;
   const reader=data.readable.getReader();
   stage="ftp-transfer-start";
   let preliminary=await command("RETR "+operation);
   if(preliminary.code!==150&&preliminary.code!==125)
    throw Error("FTP transfer not started: "+preliminary.code);
   const chunks=[];let count=0;
   const limit=MAX_GML_BYTES;
   stage="ftp-transfer-data";
   for(;;){
    const part=await reader.read();
    if(part.done)break;
    count+=part.value.byteLength;
    if(count>limit)throw Error("Oversized BoM FTP transfer");
    chunks.push(part.value);
   }
   try{reader.releaseLock()}catch{}
   const finish=await reply();
   if(finish.code!==226&&finish.code!==250)throw Error("Incomplete FTP transfer: "+finish.code);
   const bytes=new Uint8Array(count);let offset=0;
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
   return bytes;
  }finally{
   try{ctrlReader?.releaseLock()}catch{}
   try{ctrlWriter?.releaseLock()}catch{}
   for(const sock of sockets){try{sock.close()}catch{}}
  }
 }
 try{return await Promise.race([run(),deadline]);}
 finally{clearTimeout(deadlineTimer)}
}

export default {async fetch(request){
 if(new URL(request.url).pathname!=="/__cyclone-gml-probe"||new URL(request.url).search)return new Response(null,{status:404});
 try{const raw=await fetchCycloneGml("IDQ65248.gml");const xml=new TextDecoder().decode(raw);
 return Response.json({transport:"ok",bytes:raw.length,hasNativeCone:/tcForecastArea/.test(xml),hasWatchArea:/tcWatchArea/.test(xml),hasWarningArea:/tcWarningArea/.test(xml)});
 }catch(e){return Response.json({transport:"unavailable",error:String(e.message).slice(0,250)});}
}};
