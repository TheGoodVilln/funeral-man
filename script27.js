const canvas=document.getElementById('gameCanvas'),ctx=canvas.getContext('2d');
const ground=460, characterScale=230/120, characterHeight=230, player={x:450,y:ground-230,width:40,height:230,direction:1};
// Scale sprites around their feet; keep horizontal collision widths for the existing game balance.
function characterStyle(){ctx.scale(characterScale,characterScale);ctx.filter="brightness(125%) contrast(108%)";ctx.shadowBlur=0;}
const cityBackground=new Image(); cityBackground.src='assets/downtown_la_002.webp';
const sprite=new Image(); sprite.src='assets/funeral_man.png';
const walkSheet=new Image(); walkSheet.src='assets/funeral_man_walk_sheet_021.png';
const frameWidth=440,frameHeight=640,walkFPS=4;
const attackSheet=new Image(); attackSheet.src="assets/funeral_man_attack_022.png";
let roseContour=null;
const roseSprite=new Image(); roseSprite.src="assets/rose_shuriken.png";
const zombieSheets=[1,2,3,4].map(n=>{const img=new Image(); img.src="assets/zombie_"+String(n).padStart(3,"0")+".png"; return img;});
const pigSheets=[1,2,3,4].map(n=>{const img=new Image(); img.src="assets/pig_"+String(n).padStart(3,"0")+".png"; return img;});
let attackTime=-1,attackDirection=1;
let walkTime=0,walking=false;
let gameState='start',score=0,health=3,timeLeft=60,inv=0,cd=0,spawn=1,roses=[],enemies=[],keys={};
// Update 027: local audio only; bounded sound pools prevent unlimited overlap.
const audioSpec={rose_throw:[.42,4],rose_impact:[.45,4],zombie_groan:[.25,1],pig_squeal:[.25,1],player_hit:[.65,1],enemy_death:[.28,3],city_ambience:[.18,1],game_start:[.65,1],game_over:[.65,1],victory:[.65,1],player_walk:[.28,2],player_attack:[.38,3],zombie_walk:[.12,1],pig_walk:[.17,1],game_music:[.25,1],police_siren:[.22,1],police_engine:[.19,1],police_crash:[.55,1],police_explosion:[.55,2]};
const audioPools=Object.fromEntries(Object.entries(audioSpec).map(([name,[volume,count]])=>[name,Array.from({length:count},()=>{const a=new Audio('assets/'+name+((name==='game_music'||name==='police_siren')?'.mp3':'.wav'));a.preload='auto';a.volume=volume;a.loop=['game_music','city_ambience','police_siren','police_engine'].includes(name);return a;})]));
// Update 038: mobile WAV playback via Web Audio; MP3 and desktop retain original playback.
const mobileAudio=(matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0)&&location.protocol!=='file:';
const AudioContextClass=window.AudioContext||window.webkitAudioContext;
let mobileContext=null;
const decodedSounds=new Map(), loadingSounds=new Map(), activeSounds=new Map(), soundEpoch=new Map();
function usesMobileAudio(name){return mobileAudio&&AudioContextClass&&name!=='game_music'&&name!=='police_siren';}
function loadMobileSound(name){
 if(!loadingSounds.has(name))loadingSounds.set(name,fetch('assets/'+name+'.wav').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();}).then(b=>mobileContext.decodeAudioData(b)).then(b=>{decodedSounds.set(name,b);return b;}).catch(e=>{loadingSounds.delete(name);console.warn('Mobile audio load failed:',name,e);return null;}));
 return loadingSounds.get(name);
}
function unlockMobileAudio(){
 if(!mobileAudio||!AudioContextClass)return;
 try{if(!mobileContext)mobileContext=new AudioContextClass();mobileContext.resume().catch(e=>console.warn('Audio resume failed',e));for(const name of Object.keys(audioSpec))if(usesMobileAudio(name))loadMobileSound(name);}catch(e){console.warn('Mobile audio initialization failed',e);}
}
function playMobileSound(name){
 const buffer=decodedSounds.get(name), epoch=soundEpoch.get(name)||0;
 if(!buffer){if(['city_ambience','game_start','police_engine','victory','game_over'].includes(name))loadMobileSound(name).then(b=>{if(b&&(soundEpoch.get(name)||0)===epoch)playMobileSound(name);});return;}
 const [volume,count]=audioSpec[name];let voices=activeSounds.get(name);if(!voices){voices=new Set();activeSounds.set(name,voices);}if(voices.size>=count)return;
 const source=mobileContext.createBufferSource(),gain=mobileContext.createGain();source.buffer=buffer;source.loop=['city_ambience','police_engine'].includes(name);gain.gain.value=volume;source.connect(gain);gain.connect(mobileContext.destination);voices.add(source);source.onended=()=>{voices.delete(source);source.disconnect();gain.disconnect();};source.start();
}
function stopMobileSound(name){soundEpoch.set(name,(soundEpoch.get(name)||0)+1);const voices=activeSounds.get(name);if(voices){for(const source of voices){try{source.stop();}catch(e){}}voices.clear();}}
function sound(name){if(usesMobileAudio(name)&&mobileContext){playMobileSound(name);return;}const pool=audioPools[name];const a=pool.find(a=>a.paused||a.ended);if(!a)return;try{a.currentTime=0;a.play().catch(()=>{});}catch(e){console.warn('Audio unavailable:',name,e);}}
function stopSounds(){for(const name of Object.keys(audioSpec))stopMobileSound(name);for(const pool of Object.values(audioPools))for(const a of pool){a.pause();try{a.currentTime=0;}catch(e){}}}
const cruiserImage=new Image();cruiserImage.src="assets/police_cruiser.png";let cruiser=null,carSpawn=8,blasts=[];
let nextVoice=0,nextZombieStep=0,nextPigStep=0;
function startAudio(){stopSounds();nextVoice=1.5;nextZombieStep=nextPigStep=0;sound('game_music');sound('city_ambience');sound('game_start');}
function endAudio(){stopSounds();sound(gameState==='won'?'victory':'game_over');}
function enemyAudio(dt){nextVoice-=dt;nextZombieStep-=dt;nextPigStep-=dt;const z=enemies.some(e=>e.variant<4),p=enemies.some(e=>e.variant>=4);if(nextVoice<=0&&(z||p)){sound(p&&(!z||Math.random()<.5)?'pig_squeal':'zombie_groan');nextVoice=2+Math.random()*2;}if(z&&nextZombieStep<=0){sound('zombie_walk');nextZombieStep=.55;}if(p&&nextPigStep<=0){sound('pig_walk');nextPigStep=.5;}}

function startGame(){unlockMobileAudio();player.x=450;player.direction=1;score=0;health=3;timeLeft=60;inv=cd=0;spawn=1;roses=[];enemies=[];keys={};walkTime=0;walking=false;attackTime=-1;gameState='playing';cruiser=null;carSpawn=8;blasts=[];startAudio();}
window.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Space','Enter'].includes(e.code)){e.preventDefault();keys[e.code]=true;}if(e.code==='Enter'&&!e.repeat&&gameState!=='playing')startGame();});
window.addEventListener('keyup',e=>keys[e.code]=false);window.addEventListener('blur',()=>keys={});
function update(dt){if(gameState!=='playing')return;timeLeft=Math.max(0,timeLeft-dt);inv=Math.max(0,inv-dt);cd=Math.max(0,cd-dt);
const previousX=player.x;
if(keys.ArrowLeft){player.x-=300*dt;player.direction=-1;}if(keys.ArrowRight){player.x+=300*dt;player.direction=1;}player.x=Math.max(0,Math.min(canvas.width-40,player.x));
const previousWalkTime=walkTime;walking=player.x!==previousX;walkTime=walking?walkTime+dt:0;if(walking&&(previousWalkTime===0||Math.floor(previousWalkTime*2)!==Math.floor(walkTime*2)))sound('player_walk');
if(keys.Space&&attackTime<0){attackTime=0;attackDirection=player.direction;sound('player_attack');}
if(attackTime>=0){const before=attackTime;attackTime+=dt;if(before<.10&&attackTime>=.10){sound('rose_throw');roses.push({x:player.x+20+attackDirection*67*characterScale,y:ground-86*characterScale,v:attackDirection*720,r:0});}if(attackTime>=.25)attackTime=-1;}
roses.forEach(s=>{s.x+=s.v*dt;s.r+=12*dt;});roses=roses.filter(s=>s.x>-20&&s.x<canvas.width+20);
spawn-=dt;if(spawn<=0){if(enemies.length<30)enemies.push({x:Math.random()<.5?-36:canvas.width,walk:0,direction:1,variant:Math.floor(Math.random()*8),speed:timeLeft>40?90:timeLeft>20?130:180});spawn=timeLeft>40?2:timeLeft>20?1.3:.8;}
enemies.forEach(e=>{let d=player.x+20-e.x-18;e.x+=Math.sign(d)*Math.min(Math.abs(d),e.speed*dt*(e.variant===3||e.variant===4?1.15:1));if(d!==0)e.direction=Math.sign(d);e.walk+=dt*(e.variant===3||e.variant===4?1.15:1);});
for(let i=roses.length-1;i>=0;i--){let s=roses[i],j=enemies.findIndex(e=>s.x+13>=e.x&&s.x-13<=e.x+36&&s.y+13>=ground-characterHeight&&s.y-13<=460);if(j>=0){enemies.splice(j,1);roses.splice(i,1);score+=100;sound('rose_impact');sound('enemy_death');}}
if(inv===0){let j=enemies.findIndex(e=>e.x<player.x+40&&e.x+36>player.x);if(j>=0){health--;inv=2;sound('player_hit');enemies.splice(j,1);}}
updateCruiser(dt);if(health<=0)gameState='lost';else if(timeLeft<=0)gameState='won';if(gameState!=='playing')endAudio();else enemyAudio(dt);}

function stopCruiserAudio(){stopMobileSound('police_engine');for(const name of ['police_siren','police_engine'])for(const a of audioPools[name]){a.pause();a.currentTime=0;}}
function updateCruiser(dt){
 blasts=blasts.filter(b=>(b.t+=dt)<.75);
 if(!cruiser){carSpawn-=dt;if(carSpawn<=0){const left=Math.random()<.5;cruiser={x:left?-240:canvas.width+240,dir:left?1:-1,hp:3,t:0};sound('police_siren');sound('police_engine');}return;}
 const c=cruiser;c.t+=dt;c.x+=c.dir*245*dt;
 for(let i=roses.length-1;i>=0;i--){const r=roses[i];if(Math.abs(r.x-c.x)<200&&r.y>=ground-269&&r.y<=ground){roses.splice(i,1);sound('rose_impact');if(--c.hp===0){score+=300;blasts.push({x:c.x,t:0});sound('police_explosion');stopCruiserAudio();cruiser=null;carSpawn=10;return;}}}
 if(inv===0&&Math.abs(player.x+20-c.x)<184){health--;inv=2;sound('player_hit');sound('police_crash');}
 if(c.x< -256||c.x>canvas.width+256){stopCruiserAudio();cruiser=null;carSpawn=8;}
}
function drawCruiser(){
 if(cruiser){const c=cruiser;ctx.save();ctx.translate(c.x,ground+Math.sin(c.t*20)*1.5);ctx.scale(-c.dir*1.6,1.6);ctx.imageSmoothingEnabled=false;
 if(cruiserImage.complete&&cruiserImage.naturalWidth){ctx.drawImage(cruiserImage,-150,-168,300,168); // wheel hubs follow the original perspective
 for(const [x,y,rx,ry] of [[-4,-24,13,17],[116,-28,10,15]]){ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);ctx.rotate(c.t*16);ctx.strokeStyle='rgba(120,135,165,.65)';ctx.lineWidth=.12;for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.beginPath();ctx.moveTo(.22,0);ctx.lineTo(.83,0);ctx.stroke();}ctx.restore();}
 const blue=Math.floor(c.t*7)%2===0;for(const [x,y,col] of [[14,-141,'0,130,255'],[43,-143,'255,25,35']]){const on=(x===14)===blue;const g=ctx.createRadialGradient(x,y,0,x,y,on?29:13);g.addColorStop(0,`rgba(${col},${on?.85:.12})`);g.addColorStop(1,`rgba(${col},0)`);ctx.fillStyle=g;ctx.fillRect(x-30,y-30,60,60);}
 }else{ctx.fillStyle='#252534';ctx.fillRect(-125,-75,250,75);}ctx.restore();}
 for(const b of blasts){ctx.save();ctx.globalAlpha=1-b.t/.75;for(let i=0;i<14;i++){const a=i*2.4,dist=b.t*(60+i*8);ctx.fillStyle=i%3===0?'#fff0a0':i%3===1?'#ff9020':'#e83b24';ctx.beginPath();ctx.arc(b.x+Math.cos(a)*dist,ground-70+Math.sin(a)*dist,Math.max(2,25*(1-b.t/.75)),0,Math.PI*2);ctx.fill();}ctx.restore();}
}

// Local effects only. The smoke texture is sampled from the existing background.
let ambientTime=0;
const fireSites=[[.22,.21,65,65],[.15,.72,85,110],[.76,.72,65,85],[.82,.79,115,65],[.48,.88,120,45]];
const embers=Array.from({length:125},(_,i)=>({site:i%5,phase:Math.random(),drift:Math.random()*2-1,speed:.10+Math.random()*.23,size:.6+Math.random()*1.6}));
const smokeTexture=document.createElement('canvas'), smokeWork=document.createElement('canvas');
let smokeReady=false;
function prepareSmoke(){
 const W=cityBackground.naturalWidth,H=cityBackground.naturalHeight;
 smokeTexture.width=smokeWork.width=W;smokeTexture.height=smokeWork.height=H;
 const c=smokeTexture.getContext('2d');
 c.drawImage(cityBackground,0,0);
 const mask=document.createElement('canvas');mask.width=W;mask.height=H;
 const m=mask.getContext('2d');m.scale(W/900,H/504);m.filter='blur(7px)';m.fillStyle='white';m.beginPath();
 // Trace the blue smoke plume, avoiding the moon, flames and building silhouettes.
 [[270,125],[310,125],[340,145],[363,176],[377,207],[390,238],[421,259],[449,275],[480,294],[518,310],[535,326],[490,332],[445,320],[410,304],[378,283],[350,265],[319,245],[292,230],[265,208],[251,184],[257,157]].forEach(([a,b],i)=>i?m.lineTo(a,b):m.moveTo(a,b));m.closePath();m.fill();
 c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);c.globalCompositeOperation='source-over';smokeReady=true;
}
function drawRollingSmoke(x,y,w,h){
 if(!smokeReady)prepareSmoke();
 const W=smokeTexture.width,H=smokeTexture.height,c=smokeWork.getContext('2d');c.clearRect(0,0,W,H);c.imageSmoothingEnabled=true;
 // Overlapping horizontal strips move at different phases to produce a rolling texture.
 const step=12;
 for(let sy=Math.floor(H*.21);sy<H*.70;sy+=step){
 const v=sy/H,dx=W*(.008*Math.sin(ambientTime*.85+v*24)+.005*Math.sin(ambientTime*1.4-v*39));
 const dy=H*.008*Math.sin(ambientTime*.95+v*19);
 const stretch=1+.025*Math.sin(ambientTime*.7+v*22);
 c.drawImage(smokeTexture,0,sy,W,step+2,dx-(stretch-1)*W*.35,sy+dy,W*stretch,step+3);
 }
 ctx.save();ctx.globalAlpha=.94;ctx.filter='saturate(90%) brightness(92%)';ctx.drawImage(smokeWork,x,y,w,h);ctx.restore();
}
function drawAtmosphere(x,y,w,h){
 ctx.save();ctx.beginPath();ctx.rect(0,0,canvas.width,ground);ctx.clip();
 drawRollingSmoke(x,y,w,h);
 for(let i=0;i<fireSites.length;i++){
 const [u,v,spread,height]=fireSites[i],fx=x+u*w,fy=y+v*h;
 const flicker=.5+.25*Math.sin(ambientTime*8+i*2)+.25*Math.sin(ambientTime*13+i*3);
 const radius=spread*.72,glow=ctx.createRadialGradient(fx,fy,0,fx,fy,radius);
 glow.addColorStop(0,`rgba(255,110,25,${.07+flicker*.13})`);glow.addColorStop(1,'rgba(255,70,15,0)');ctx.fillStyle=glow;ctx.fillRect(fx-radius,fy-radius,radius*2,radius*2);
 for(let j=0;j<24;j++){
 const p=(ambientTime*(.6+(j%5)*.11)+j*.173)%1;
 const xx=fx+Math.sin(j*17.3)*spread*.38*(1-p*.55)+Math.sin(p*9+j)*7,yy=fy-p*height*(.55+.45*Math.sin(j*2.1)**2);
 const a=(1-p)*4+1,b=a*(2+Math.sin(j*3.2+ambientTime*8)*.65),bend=Math.sin(j+ambientTime*6)*a;
 ctx.globalAlpha=Math.sin(p*Math.PI)*.72;ctx.fillStyle=p<.3?'#ffe174':p<.65?'#ff9228':'#e64a28';
 ctx.beginPath();ctx.moveTo(xx-a,yy);ctx.quadraticCurveTo(xx-a*1.3,yy-b*.45,xx+bend,yy-b);ctx.quadraticCurveTo(xx+a*.4,yy-b*.4,xx+a,yy);ctx.quadraticCurveTo(xx,yy+a*.55,xx-a,yy);ctx.fill();
 }ctx.globalAlpha=1;
 }
 for(const e of embers){const [u,v,spread]=fireSites[e.site],p=(e.phase+ambientTime*e.speed)%1;const ex=x+u*w+e.drift*spread*.5+p*85+Math.sin(p*12+e.phase*8)*17,ey=y+v*h-p*250;ctx.globalAlpha=Math.sin(p*Math.PI)*(.55+.35*Math.sin(ambientTime*9+e.phase*40)**2);ctx.fillStyle=e.size>1.7?'#ffcf72':'#f47736';ctx.beginPath();ctx.ellipse(ex,ey,e.size*.65,e.size*1.3,.6+Math.sin(p*8+e.phase)*.8,0,Math.PI*2);ctx.fill();}
 ctx.restore();
}

function draw(){ctx.fillStyle='#2a2a2a';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#353535';ctx.fillRect(0,ground,canvas.width,canvas.height-ground);
if(cityBackground.complete&&cityBackground.naturalWidth){const scale=Math.max(canvas.width/cityBackground.naturalWidth,ground/(cityBackground.naturalHeight*0.965));const w=cityBackground.naturalWidth*scale,h=cityBackground.naturalHeight*scale;ctx.fillStyle='#08070d';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;ctx.save();ctx.filter="saturate(90%) brightness(92%)";ctx.drawImage(cityBackground,(canvas.width-w)/2,ground-h*0.965,w,h);ctx.restore();
// Soften only the street-level detail, preserving the skyline and moon.
ctx.save();ctx.beginPath();ctx.rect(0,ground-190-12,canvas.width,190+28);ctx.clip();ctx.filter="saturate(78%) brightness(88%) blur(1px)";ctx.drawImage(cityBackground,(canvas.width-w)/2,ground-h*0.965,w,h);ctx.restore();
const haze=ctx.createLinearGradient(0,ground-190-12,0,ground+16);haze.addColorStop(0,"rgba(70,85,105,0)");haze.addColorStop(.35,"rgba(70,85,105,0.12)");haze.addColorStop(1,"rgba(70,85,105,0.16)");ctx.fillStyle=haze;ctx.fillRect(0,ground-190-12,canvas.width,190+28);drawAtmosphere((canvas.width-w)/2,ground-h*0.965,w,h);}
// Contact shadows sit behind every character, not around their silhouettes.
function contactShadow(x,w){ctx.save();ctx.fillStyle='rgba(8,5,15,0.45)';ctx.beginPath();ctx.ellipse(x,ground+1,w*230/190,4*230/190,0,0,Math.PI*2);ctx.fill();ctx.restore();}
enemies.forEach(e=>contactShadow(e.x+18,26));contactShadow(player.x+20,19);
enemies.forEach(e=>{const zombieSheet=e.variant<4?zombieSheets[e.variant]:pigSheets[e.variant-4];if(zombieSheet.complete&&zombieSheet.naturalWidth===1600){const f=Math.floor(e.walk*4)%4;ctx.save();ctx.translate(e.x+18,ground);ctx.scale(e.direction,1);characterStyle();ctx.imageSmoothingEnabled=false;if(e.variant<4)ctx.drawImage(zombieSheet,f*400,0,400,520,-48,-122.4,96,124.8);else ctx.drawImage(zombieSheet,f*400,0,400,520,-48,-122.4,96,124.8);ctx.restore();}else{ctx.fillStyle='#769b50';ctx.fillRect(e.x,ground-characterHeight,36,characterHeight);}});
drawCruiser();
if(inv===0||Math.floor(inv*10)%2===0){
if(attackTime>=0&&attackTime<.25&&attackSheet.complete&&attackSheet.naturalWidth===1950&&attackSheet.naturalHeight===640){const f=attackTime<.10?0:attackTime<.17?1:2;ctx.save();ctx.translate(player.x+20,ground);ctx.scale(attackDirection,1);characterStyle();ctx.imageSmoothingEnabled=false;ctx.drawImage(attackSheet,f*650,0,650,640,-325*120/609,-620*120/609,650*120/609,640*120/609);ctx.restore();}else if(walkSheet.complete&&walkSheet.naturalWidth===2200&&walkSheet.naturalHeight===640){
const frame=walking&&gameState==='playing'?1+Math.floor(walkTime*walkFPS)%4:0;
// Preserve a 120-pixel visible character height and align the feet to ground.
const [top,bottom]=[11, 620];
const scale=120/(bottom-top),w=frameWidth*scale,h=frameHeight*scale;
ctx.save();ctx.translate(player.x+20,ground);ctx.scale(player.direction,1);characterStyle();ctx.imageSmoothingEnabled=false;
ctx.drawImage(walkSheet,frame*frameWidth,0,frameWidth,frameHeight,-w/2,-bottom*scale,w,h);ctx.restore();
}else if(sprite.complete&&sprite.naturalWidth){const h=120,w=h*sprite.naturalWidth/sprite.naturalHeight;ctx.save();ctx.translate(player.x+20,ground);ctx.scale(player.direction,1);characterStyle();ctx.imageSmoothingEnabled=false;ctx.drawImage(sprite,-w/2,-h,w,h);ctx.restore();}else{ctx.fillStyle='#d62839';ctx.fillRect(player.x,ground-characterHeight,40,characterHeight);}}
roses.forEach(s=>{ctx.save();ctx.translate(s.x,s.y);ctx.rotate(s.r);if(roseSprite.complete&&roseSprite.naturalWidth){ctx.imageSmoothingEnabled=false;
// Draw a compact silhouette outline from the original sprite alpha.
if(!roseContour){
  roseContour=document.createElement('canvas');roseContour.width=30;roseContour.height=30;
  const c=roseContour.getContext('2d');c.imageSmoothingEnabled=false;
  for(let i=0;i<8;i++){const a=i*Math.PI/4;c.drawImage(roseSprite,2+Math.round(Math.cos(a)),2+Math.round(Math.sin(a)),26,26);}
  c.globalCompositeOperation='source-in';c.fillStyle='#ff385b';c.fillRect(0,0,30,30);
}
ctx.shadowColor='#ff2448';ctx.shadowBlur=3;ctx.drawImage(roseContour,-15,-15);ctx.shadowBlur=0;
ctx.drawImage(roseSprite,-13,-13,26,26);ctx.restore();return;}ctx.strokeStyle='#7b9a4d';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-12,0);ctx.lineTo(12,0);ctx.stroke();ctx.fillStyle='#ed344a';for(let i=0;i<5;i++){ctx.rotate(Math.PI*2/5);ctx.beginPath();ctx.ellipse(6,0,7,4,0,0,Math.PI*2);ctx.fill();}ctx.restore();});
ctx.fillStyle='#f2eee6';ctx.font='bold 25px Arial';ctx.textAlign='left';ctx.fillText('LIVES: '+health,24,40);ctx.textAlign='center';let s=Math.ceil(timeLeft);ctx.fillText(String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'),canvas.width/2,40);ctx.textAlign='right';ctx.fillText('SCORE: '+score,canvas.width-24,40);
if(gameState!=='playing'){ctx.fillStyle='rgba(0,0,0,.85)';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.textAlign='center';ctx.fillStyle=gameState==='lost'?'#d62839':'#f2eee6';ctx.font='bold 52px Arial';ctx.fillText(gameState==='start'?'MEET YOUR MAKER':gameState==='won'?'YOU SURVIVED':'GAME OVER',canvas.width/2,210);ctx.fillStyle='#f2eee6';ctx.font='24px Arial';ctx.fillText(gameState==='start'?'Survive Downtown Los Angeles for 60 seconds.':'FINAL SCORE: '+score,canvas.width/2,270);ctx.fillText((touchMode?'TAP START TO ':'PRESS ENTER TO ')+(gameState==='start'?'START':'PLAY AGAIN'),canvas.width/2,350);}ctx.textAlign='left';}
// Update 036: local touch input; independent pointers allow movement and attack together.
const mobileWidth=matchMedia('(max-width: 900px)');
let touchMode=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0||mobileWidth.matches;
const touchStart=document.getElementById('touchStart');
const touchButtons=[...document.querySelectorAll('[data-key]')];
const heldPointers=new Map();
function enableTouch(){touchMode=true;document.body.classList.add('touch');}
if(touchMode)enableTouch();
mobileWidth.addEventListener('change',e=>{if(e.matches)enableTouch();});
function releasePointer(id){const button=heldPointers.get(id);if(!button)return;heldPointers.delete(id);if(![...heldPointers.values()].includes(button)){keys[button.dataset.key]=false;button.classList.remove('active');}}
function clearTouch(){heldPointers.clear();keys={};touchButtons.forEach(b=>b.classList.remove('active'));}
for(const button of touchButtons){button.addEventListener('pointerdown',e=>{e.preventDefault();if(gameState!=='playing')return;button.setPointerCapture(e.pointerId);heldPointers.set(e.pointerId,button);keys[button.dataset.key]=true;button.classList.add('active');});for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,e=>releasePointer(e.pointerId));}
document.addEventListener('touchend',()=>{if(mobileContext&&mobileContext.state!=='running')mobileContext.resume().catch(()=>{});},{passive:true});
touchStart.addEventListener('click',()=>{if(gameState!=='playing'){clearTouch();startGame();}});
canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'){enableTouch();if(gameState!=='playing'){clearTouch();startGame();}}});
window.addEventListener('blur',clearTouch);document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTouch();});
function syncTouch(){const playing=gameState==='playing';touchStart.disabled=playing;touchStart.textContent=gameState==='start'?'START':'RESTART';if(!playing&&heldPointers.size)clearTouch();}
let last=null;function loop(t){let dt=last===null?0:Math.min((t-last)/1000,.05);last=t;ambientTime+=dt;update(dt);syncTouch();draw();requestAnimationFrame(loop);}requestAnimationFrame(loop);
