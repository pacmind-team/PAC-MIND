import {PLAYER_START,DIRECTIONS,step} from './config.js';
import {isWalkable} from './maze.js';
export const createPlayer=()=>({...PLAYER_START,direction:'RIGHT',requestedDirection:null,recentDirections:[]});
export function bufferDirection(player,input){const keys={arrowup:'UP',arrowdown:'DOWN',arrowleft:'LEFT',arrowright:'RIGHT',w:'UP',s:'DOWN',a:'LEFT',d:'RIGHT'};const d=keys[String(input).toLowerCase()]??String(input).toUpperCase();if(!Object.hasOwn(DIRECTIONS,d))return false;player.requestedDirection=d;return true;}
export function advancePlayer(player,maze){if(player.requestedDirection&&isWalkable(maze,step(player,player.requestedDirection)))player.direction=player.requestedDirection;const next=step(player,player.direction);if(!isWalkable(maze,next))return false;Object.assign(player,next);player.recentDirections.push(player.direction);player.recentDirections=player.recentDirections.slice(-8);return true;}
