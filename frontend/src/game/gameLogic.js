import {INITIAL_LIVES,PLAYER_INTERVAL,RECOVERY_MS,DIFFICULTIES} from './config.js';
import {createMaze,createDots,legalDirections,isJunction} from './maze.js';
import {createPlayer,bufferDirection,advancePlayer} from './player.js';
import {createGhosts,advanceGhosts} from './ghosts.js';
import {collectDot,hasCollision} from './collision.js';
let state,playerClock=0,ghostClock=0,recovery=0,visit=0;
export function initializeGame(){const maze=createMaze();state={maze,player:createPlayer(),ghosts:createGhosts(),dots:createDots(maze),score:0,lives:INITIAL_LIVES,difficulty:'NORMAL',status:'READY',aiPrediction:null};playerClock=ghostClock=recovery=0;visit++;return getGameState();}
export const getGameState=()=>structuredClone(state);
export function startGame(){if(state.status==='READY')state.status='PLAYING';}
export function pauseGame(){if(state.status==='PLAYING')state.status='PAUSED';}
export function resumeGame(){if(state.status==='PAUSED')state.status='PLAYING';}
export function restartGame(){return initializeGame();}
export function movePlayer(direction){return bufferDirection(state.player,direction);}
export function setDifficulty(level){if(!Object.hasOwn(DIFFICULTIES,level))return false;state.difficulty=level;ghostClock=0;return true;}
export function getAIInput(){if(state.status!=='PLAYING'||!isJunction(state.maze,state.player))return null;return {currentDirection:state.player.direction,recentDirections:[...state.player.recentDirections],legalDirections:legalDirections(state.maze,state.player),junctionId:visit};}
export function setAIPrediction(p){const input=getAIInput();if(!input||!p||p.junctionId!==input.junctionId||!input.legalDirections.includes(p.predictedDirection)||!['OPENVINO','JAVASCRIPT'].includes(p.source)||!Number.isFinite(p.latencyMs)||p.latencyMs<0||typeof p.device!=='string')return false;state.aiPrediction=structuredClone(p);return true;}
function resolve(oldP,oldG){if(recovery<=0&&hasCollision(state.player,state.ghosts,oldP,oldG)){state.lives--;state.aiPrediction=null;visit++;if(state.lives===0){state.status='GAME_OVER';return;}state.player=createPlayer();state.ghosts=createGhosts();playerClock=ghostClock=0;recovery=RECOVERY_MS;}if(state.dots.length===0&&state.status==='PLAYING')state.status='WON';}
export function updateGhosts(){if(state.status!=='PLAYING')return;const oldP={...state.player},oldG=state.ghosts.map(g=>({...g}));advanceGhosts(state.ghosts,state.player,state.maze,state.aiPrediction);resolve(oldP,oldG);}
export function updateGame(deltaMs){if(state.status!=='PLAYING'||!Number.isFinite(deltaMs)||deltaMs<=0)return;let remaining=Math.min(deltaMs,250);while(remaining>0&&state.status==='PLAYING'){const interval=DIFFICULTIES[state.difficulty];const dt=Math.min(remaining,PLAYER_INTERVAL-playerClock,interval-ghostClock);remaining-=dt;playerClock+=dt;ghostClock+=dt;recovery=Math.max(0,recovery-dt);const oldP={...state.player},oldG=state.ghosts.map(g=>({...g}));if(playerClock>=PLAYER_INTERVAL){playerClock=0;if(advancePlayer(state.player,state.maze)){visit++;state.aiPrediction=null;collectDot(state);}}if(ghostClock>=interval){ghostClock=0;advanceGhosts(state.ghosts,state.player,state.maze,state.aiPrediction);}resolve(oldP,oldG);}}
initializeGame();
