import {ROWS,COLS,DIRECTIONS,PLAYER_START,same,step} from './config.js';
export function createMaze(){return Array.from({length:ROWS},(_,r)=>Array.from({length:COLS},(_,c)=>Number(r===0||c===0||r===ROWS-1||c===COLS-1||([3,7,11,15].includes(r)&&![1,5,9,13,17].includes(c))||([3,7,11,15].includes(c)&&[4,5,8,12,13].includes(r)))));}
export const isWalkable=(maze,p)=>maze[p.row]?.[p.col]===0;
export const legalDirections=(maze,p)=>Object.keys(DIRECTIONS).filter(d=>isWalkable(maze,step(p,d)));
export const isJunction=(maze,p)=>legalDirections(maze,p).length>=3;
export function createDots(maze){return maze.flatMap((row,r)=>row.flatMap((v,c)=>v===0&&!same({row:r,col:c},PLAYER_START)?[{row:r,col:c}]:[]));}
