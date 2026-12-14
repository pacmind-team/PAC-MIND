import {same,DOT_POINTS} from './config.js';
export function collectDot(state){const i=state.dots.findIndex(d=>same(d,state.player));if(i<0)return false;state.dots.splice(i,1);state.score+=DOT_POINTS;return true;}
export function hasCollision(player,ghosts,previousPlayer=player,previousGhosts=ghosts){return ghosts.some((g,i)=>same(player,g)||(same(previousPlayer,g)&&same(player,previousGhosts[i])));}
