export const DIRECTIONS = Object.freeze({UP:{row:-1,col:0},DOWN:{row:1,col:0},LEFT:{row:0,col:-1},RIGHT:{row:0,col:1}});
export const ROWS=19, COLS=19, INITIAL_LIVES=3, DOT_POINTS=10, PLAYER_INTERVAL=150, RECOVERY_MS=1200;
export const DIFFICULTIES=Object.freeze({EASY:350,NORMAL:260,HARD:180});
export const PLAYER_START={row:17,col:9};
export const GHOST_STARTS=[{id:'blinky',color:'#FF0000',row:1,col:1},{id:'pinky',color:'#FF69B4',row:1,col:17},{id:'inky',color:'#00FFFF',row:9,col:1},{id:'clyde',color:'#FFA500',row:9,col:17}];
export const key=p=>`${p.row},${p.col}`;
export const same=(a,b)=>a.row===b.row&&a.col===b.col;
export const step=(p,d)=>({row:p.row+DIRECTIONS[d].row,col:p.col+DIRECTIONS[d].col});
