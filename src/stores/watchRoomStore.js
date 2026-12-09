import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { createWatchRoom, joinWatchRoom, leaveWatchRoom, watchRoomSocket, roomsEnabled } from '@/services/watchRoomClient'

export const useWatchRoomStore = defineStore('watchRoom', () => {
  const roomId=ref(''), state=ref(null), connected=ref(false), error=ref(''), clockOffset=ref(0), latency=ref(null)
  const messages=ref([])
  const CHAT_LIMIT=60
  const active=computed(()=>Boolean(roomId.value)), isOwner=computed(()=>state.value && state.value.memberId===state.value.leaderMemberId)
  function sendChat(text) { send({type:'chat',text}) }
  let socket, retry, heartbeat, generation=0, attempts=0, samples=[]
  function disconnect() {
    generation++; clearTimeout(retry); clearInterval(heartbeat); socket?.close(); socket=null
    state.value=null; roomId.value=''; connected.value=false; attempts=0; samples=[]; latency.value=null; clockOffset.value=0; messages.value=[]
  }
  function send(message) {
    if(socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify({...message,stateVersion:state.value?.stateVersion}))
  }
  function leave() {
    const id = roomId.value
    if (id) void leaveWatchRoom(id).catch(() => {})
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      disconnect()
      return
    }
    send({type:'leave'})
    const currentSocket = socket
    window.setTimeout(() => {
      if (socket === currentSocket) disconnect()
    }, 120)
  }
  async function connect(id, invite = '', alreadyJoined = false) {
    if (!roomsEnabled.value || !/^[a-f0-9]{32}$/.test(id)) throw Error('后端未启用房间或链接无效')
    if (roomId.value===id && socket) return
    disconnect(); error.value=''; roomId.value=id
    const epoch=generation
    async function open() {
      try {
        if (!alreadyJoined) { await joinWatchRoom(id, invite); alreadyJoined = true }
        if (epoch!==generation) return
        const ws=await watchRoomSocket(id)
        if (epoch!==generation) { ws.close(); return }
        socket=ws
        let lastMessageAt=Date.now()
        ws.onopen=()=>{
          if(epoch!==generation) return
          connected.value=true; attempts=0; error.value=''
          const ping=()=> {
            if (Date.now()-lastMessageAt>75000) { ws.close(); return }
            send({type:'ping',sent:Date.now()})
          }
          ping(); heartbeat=setInterval(ping,30000)
        }
        ws.onmessage=({data})=>{
          if(epoch!==generation) return
          lastMessageAt=Date.now()
          let m
          try { m=JSON.parse(data) } catch { error.value='房间消息格式错误'; return }
          if(m.type==='room_state') {
            if (!samples.length) clockOffset.value=m.serverAt-Date.now()
            state.value=m
          } else if(m.type==='chat_message') {
            messages.value=[...messages.value.slice(-(CHAT_LIMIT-1)), m.message]
          } else if(m.type==='pong') {
            const at=Date.now(),rtt=at-m.sent
            samples=[...samples.slice(-4),{rtt,offset:m.serverAt-(at+m.sent)/2}]
            clockOffset.value=samples.reduce((a,b)=>a.rtt<b.rtt?a:b).offset; latency.value=rtt
          } else if(m.type==='error') error.value=m.message
        }
        ws.onclose=({code,reason})=>{
          if(epoch!==generation) return
          clearInterval(heartbeat); connected.value=false
          if([4001,4003,4004,1008,1009].includes(code)) {disconnect(); error.value=reason; return}
          schedule()
        }
      } catch(e) {
        if(epoch!==generation) return
        error.value=e.message
        if ([401,403,404,409,410].includes(e.status)) {disconnect(); return}
        schedule()
      }
    }
    function schedule() { retry=setTimeout(open,Math.min(10000,500*2**Math.min(5,attempts++))*(0.8+Math.random()*0.4)) }
    await open()
  }
  return {roomId,state,connected,error,clockOffset,latency,messages,active,isOwner,connect,disconnect,leave,send,sendChat,create:createWatchRoom}
})
