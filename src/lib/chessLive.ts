/* chessLive — the position on Andy Chess's board, for anything else that
   shows it: the stone chess table on the campus mirrors the game you're
   playing. A plain module store (one page, one game). */

export const START_POSITION = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const chessLive = {
  /** the position, as FEN */
  fen: START_POSITION,
  /** bumped whenever it changes */
  version: 0,
  /** the side the visitor plays (Andy plays the other) */
  userColor: 'white' as 'white' | 'black',
};

export function publishChess(fen: string, userColor: 'white' | 'black' = chessLive.userColor) {
  if (fen === chessLive.fen && userColor === chessLive.userColor) return;
  chessLive.fen = fen;
  chessLive.userColor = userColor;
  chessLive.version++;
}

/** Who made the move that just changed the position (null for a new game) */
export function lastMover(): 'user' | 'andy' | null {
  if (chessLive.fen === START_POSITION) return null;
  const toMove = chessLive.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  return toMove === chessLive.userColor ? 'andy' : 'user';
}
