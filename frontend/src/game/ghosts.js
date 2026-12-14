import {GHOST_STARTS,DIRECTIONS,step,same} from './config.js';
import {isWalkable} from './maze.js';
import {findPath,manhattan} from './pathfinding.js';
export const createGhosts=()=>GHOST_STARTS.map(g=>({...g,direction:'DOWN'}));
function ahead(maze,p,d,count){let t={row:p.row,col:p.col};for(let i=0;i<count;i++){const n=step(t,d);if(!isWalkable(maze,n))break;t=n;}return t;}
export function ghostTarget(g,p,maze,prediction){const d=prediction?.predictedDirection??p.direction;switch(g.id){case 'pinky':return ahead(maze,p,d,2);case 'inky':{const t=ahead(maze,p,d,3);const sides=d==='UP'||d==='DOWN'?['LEFT','RIGHT']:['UP','DOWN'];return sides.map(s=>step(t,s)).filter(n=>isWalkable(maze,n)).sort((a,b)=>manhattan(g,a)-manhattan(g,b))[0]??t;}case 'clyde':return manhattan(g,p)>6?p:{row:17,col:17};default:return p;}}
export function advanceGhosts(ghosts,p,maze,prediction){for(const g of ghosts){const next=findPath(maze,g,ghostTarget(g,p,maze,prediction))[1];if(!next)continue;g.direction=Object.keys(DIRECTIONS).find(d=>same(step(g,d),next));Object.assign(g,next);}}
