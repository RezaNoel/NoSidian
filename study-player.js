// Separate origin with no access to the vault. Only timing and transport cross this boundary.
const send=(message)=>parent.postMessage({study:true,...message},"*")
window.onYouTubeIframeAPIReady=()=>{
 const id=location.hash.slice(1)
 if(!/^[\w-]{11}$/.test(id))return
 const player=new YT.Player("player",{videoId:id,playerVars:{playsinline:1,rel:0},events:{
 onError:e=>send({error:e.data}),onAutoplayBlocked:()=>send({blocked:true}),
 onReady:()=>{
 window.addEventListener("message",e=>{
 if(e.source!==parent)return
 const {action,value}=e.data||{}
 if(action==="seek"&&Number.isFinite(value))player.seekTo(value,true)
 if(action==="play")player.playVideo()
 if(action==="pause")player.pauseVideo()
 if(action==="speed"&&Number.isFinite(value))player.setPlaybackRate(value)
 })
 send({ready:true,rates:player.getAvailablePlaybackRates()})
 setInterval(()=>send({time:player.getCurrentTime(),state:player.getPlayerState(),speed:player.getPlaybackRate()}),80)
 }
 }})
}
